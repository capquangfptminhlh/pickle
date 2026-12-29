import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile, mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve, extname} from 'node:path';
import {chromium} from 'playwright';
import worker from '../cloudflare/src/index.js';
import {accountFixture} from '../cloudflare/tests/helpers/accounts-fixture.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const server=createServer(async(req,res)=>{
  try{
    const path=new URL(req.url,'http://localhost').pathname;
    if(['/socket.io/socket.io.js','/assets/pwa.js'].includes(path)){res.end('');return}
    const full=resolve(root,'.'+path);if(!full.startsWith(root)){res.writeHead(403).end();return}
    res.setHeader('Content-Type',({'.js':'application/javascript','.html':'text/html','.css':'text/css'})[extname(full)]||'application/octet-stream');res.end(await readFile(full));
  }catch{res.writeHead(404).end()}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH}:{})}),failures=[];
await mkdir(resolve(root,'ui-artifacts/operator-center'),{recursive:true});
try{
  for(const actor of ['admin','organizer'])for(const width of [1440,375]){
    const f=await accountFixture();
    const broadcasts=[];
    f.env.ROOMS={idFromName:x=>x,get:()=>({fetch:async(url,opts)=>{broadcasts.push(JSON.parse(opts.body));return new Response(null,{status:204})}})};
    f.db.exec("INSERT INTO divisions(id,tournament_id,name,event_type) VALUES('division','own','MLP 3 nữ','team')");
    for(let i=0;i<16;i++)f.db.prepare('INSERT INTO teams(id,division_id,name) VALUES(?,?,?)').run('team-'+i,'division','Đội '+(i+1));
    const page=await browser.newPage({viewport:{width,height:900}}),errors=[];
    page.setDefaultTimeout(4000);page.on('pageerror',e=>errors.push(e.stack||e.message));page.on('dialog',d=>d.accept());
    await page.addInitScript(token=>localStorage.setItem('pickle-api-token-v1',token),f.tokens[actor]);
    let failCreation=false,creationRequests=0;
    await page.route('**/api/**',async route=>{
      const r=route.request();
      if(r.method()==='POST'&&r.url().endsWith('/api/users/referees')){
        creationRequests++;
        if(failCreation){failCreation=false;await route.abort('failed');return}
      }
      const response=await worker.fetch(new Request(r.url(),{method:r.method(),headers:r.headers(),...(r.postData()?{body:r.postData()}:{})}),f.env);
      await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
    });
    // Entrance/page-transition animations and the drawer close outlast the 4s action timeout on a
    // loaded machine; the click then sees a moving target. Wait for that condition, not a sleep.
    const settled=()=>page.waitForFunction(()=>!document.documentElement.dataset.navDirection&&!document.querySelector('#sidebar.open')
      &&document.getAnimations().every(a=>a.playState!=='running'||a.effect?.getTiming?.().iterations===Infinity),null,{timeout:15000});
    const center=async()=>{
      await page.goto(base+'/admin.html');
      if(width<=760){await page.locator('#mobileMenu').waitFor();await settled();await page.locator('#mobileMenu').click()}
      await page.locator('[data-page="tournaments"]').click();
      await page.locator('.tour-card[data-open-tournament="own"]').waitFor();await settled();
      await page.locator('.tour-card[data-open-tournament="own"]').click();
      await page.locator('[data-center-draw]').waitFor();
    };
    const check=async(name,fn)=>{
      try{await fn();console.log('PASS',actor,width,name)}catch(e){failures.push(`${actor} ${width} ${name}: ${e.message}`);console.error('FAIL',failures.at(-1));await page.screenshot({path:resolve(root,`ui-artifacts/operator-center/${actor}-${width}-${name}.png`)});}
    };
    try{
      await check('dashboard-entry',async()=>{
        await page.goto(base+'/admin.html');
        await page.locator('button[data-open-tournament="own"]').waitFor();await settled();
        await page.locator('button[data-open-tournament="own"]').click();
        await page.locator('[data-center-draw]').waitFor();
        assert.match(await page.locator('#genericTitle').innerText(),/Giải của tôi/);
      });
      await check('zero-courts-draw',async()=>{
        await center();await page.locator('[data-center-draw]').click();
        await page.locator('#courtCountValue').waitFor();
        assert.equal(await page.locator('#courtCountTournament').inputValue(),'own');
        await page.locator('#courtCountValue').fill('4');await page.locator('#saveCourtCount').click();
        await page.locator('[data-flex-run]').waitFor();
        assert.equal(f.db.prepare("SELECT COUNT(*) n FROM courts WHERE tournament_id='own' AND active=1").get().n,4);
        await page.locator('[data-flex-custom] > summary').click();
        await Promise.all([page.waitForResponse(r=>r.url().includes('/draw-config')&&r.request().method()==='PUT'),page.locator('[data-flex-save]').click()]);
        const toast=page.locator('.toast').filter({hasText:'Đã lưu thiết lập'});
        await toast.waitFor();
        assert.equal(await toast.evaluate(el=>{
          // Probe visual stacking without turning a passive notification into a permanent click target.
          const previous=el.style.pointerEvents;el.style.pointerEvents='auto';
          try{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}finally{el.style.pointerEvents=previous}
        }),true,'draw feedback must be above both dialogs');
        assert.equal(await toast.evaluate(el=>getComputedStyle(el).pointerEvents),'none','feedback must not block the draw button');
        await page.locator('[data-flex-run]').click();
        await page.waitForFunction(()=>document.querySelector('[data-center-draw]')&&!document.querySelector('.draw-setup-overlay'),null,{timeout:12000});
        // Closing the spinner precedes the final refresh. Wait for the center's persisted result.
        await page.locator('#genericBody .tournament-insight-grid strong').filter({hasText:/^0\/24$/}).waitFor();
        assert.equal(f.db.prepare("SELECT COUNT(*) n FROM matches WHERE division_id='division'").get().n,24);
        assert.equal(f.db.prepare("SELECT COUNT(DISTINCT group_code) n FROM teams WHERE division_id='division'").get().n,4);
        assert.ok(broadcasts.some(x=>x.event==='draw:complete'));
        const bracketCard=page.locator('.tournament-bracket-card');
        await bracketCard.waitFor();
        const bracketLayout=await bracketCard.evaluate(card=>{
          const grid=card.closest('.tournament-ops-grid'),preview=card.querySelector('.tournament-bracket-preview');
          const cardRect=card.getBoundingClientRect(),gridRect=grid.getBoundingClientRect();
          return {widthRatio:cardRect.width/gridRect.width,overflowY:getComputedStyle(preview).overflowY,clientHeight:preview.clientHeight,scrollHeight:preview.scrollHeight};
        });
        assert.ok(bracketLayout.widthRatio>.95,'bracket must span the operator center width');
        assert.notEqual(bracketLayout.overflowY,'auto','bracket preview must not hide rounds in a nested vertical scroller');
        assert.ok(bracketLayout.scrollHeight<=bracketLayout.clientHeight+2,'bracket preview must show its full vertical content');
        await page.locator('[data-expand-bracket]').click();
        const focus=page.locator('.bracket-focus-dialog');
        await focus.waitFor();
        assert.match(await focus.innerText(),/Tứ kết/);
        assert.match(await focus.innerText(),/Bán kết/);
        assert.match(await focus.innerText(),/Chung kết/);
        await page.screenshot({path:resolve(root,`ui-artifacts/operator-center/${actor}-${width}-bracket-focus.png`)});
        await focus.locator('[data-close-bracket-focus]').click();
        await focus.waitFor({state:'detached'});
        assert.equal(await page.locator('[data-center-assign]').count(),24,'all matches must remain accessible from the center');
        const more=page.locator('[data-center-more-matches]');
        await more.locator('summary').click();
        const last=page.locator('[data-center-assign]').last();
        const matchId=await last.getAttribute('data-center-assign');
        await last.click();await page.locator('#detailRef').waitFor();
        await page.locator('#detailRef').selectOption('local');
        await page.locator('#saveAssignment').click();
        await page.locator('#genericDialog').waitFor({state:'hidden'});
        assert.equal(f.db.prepare('SELECT referee_user_id FROM matches WHERE id=?').get(matchId).referee_user_id,'local','the last match must persist its own assignment');
      });
      await check('referee-create',async()=>{
        await center();await page.locator('[data-center-referees]').click();
        await page.locator('#rName').waitFor();
        assert.equal(await page.locator('#refereeError').isVisible(),false,'the form must not show an empty error panel');
        assert.equal(await page.locator('#rTournament').inputValue(),'own','center creation must retain this tournament even for super admin');
        const generatedPassword=await page.locator('#rPassword').inputValue();
        assert.ok(generatedPassword.length>=12&&generatedPassword.length<=64,'the form must start with a valid temporary password');
        assert.match(await page.locator('#refereePasswordHint').innerText(),/Đã đạt yêu cầu/);
        await page.locator('#generateRefereePassword').click();
        const regeneratedPassword=await page.locator('#rPassword').inputValue();
        assert.ok(regeneratedPassword.length>=12&&regeneratedPassword.length<=64,'regenerated passwords must remain valid');
        assert.notEqual(regeneratedPassword,generatedPassword,'regenerating must replace the temporary password');
        await page.locator('#genericDialog [value="cancel"]').click();
        assert.equal(await page.locator('#genericDialog').evaluate(el=>el.open),false,'empty required fields must not block closing');
        await center();await page.locator('[data-center-referees]').click();
        await page.locator('#saveReferee').click();
        assert.match(await page.locator('#refereeError').innerText(),/Nhập tên/);
        await page.locator('#rName').fill('Trọng tài thử nghiệm');
        await page.locator('#rEmail').fill('bad username');await page.locator('#saveReferee').click();
        assert.match(await page.locator('#refereeError').innerText(),/Tên đăng nhập không hợp lệ/);
        await page.locator('#rEmail').fill('local@test.vn');await page.locator('#rPassword').fill('short');await page.locator('#saveReferee').click();
        assert.match(await page.locator('#refereeError').innerText(),/12–64/);
        assert.match(await page.locator('#refereePasswordHint').innerText(),/5\/12/);
        assert.equal(await page.locator('#rPassword').getAttribute('aria-invalid'),'true');
        assert.equal(await page.locator('#refereeError').evaluate(el=>el.previousElementSibling?.id),'refereePasswordTools','password errors must remain next to the password controls');
        assert.equal(creationRequests,0,'invalid input must not submit');
        await page.locator('#rEmail').fill('local@test.vn');await page.locator('#rPassword').fill('LocalReferee123!');
        await page.locator('#rTournament').selectOption('own');await page.locator('#saveReferee').click();
        const error=page.locator('[role="alert"]').filter({hasText:/(Tên đăng nhập|Email).*(sử dụng|tồn tại)/});
        await error.waitFor();
        assert.equal(await error.evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}),true,'validation must be above the modal');
        const email=`center-${actor}-${width}`;
        await page.locator('#rEmail').fill(email);failCreation=true;await page.locator('#saveReferee').click();
        await page.locator('#refereeError').filter({hasText:/Mất kết nối/}).waitFor();
        assert.equal(await page.locator('#rEmail').inputValue(),email,'a failed request must preserve inputs');
        await page.locator('#rPassword').press('Enter');
        await page.waitForFunction(()=>!document.querySelector('#genericDialog').open);
        const saved=f.db.prepare('SELECT * FROM app_users WHERE email=?').get(email);
        assert.equal(saved.role,'referee');assert.equal(saved.tournament_id_scope,'own');
        const login=await f.api('/api/auth/login',{email,password:'LocalReferee123!'},'POST');
        assert.equal(login.status,200);
        await page.screenshot({path:resolve(root,`ui-artifacts/operator-center/${actor}-${width}-success.png`)});
        assert.deepEqual(errors,[]);
      });
    }finally{await page.close();f.db.close()}
  }
}finally{await browser.close();await new Promise(r=>server.close(r))}
assert.deepEqual(failures,[]);
console.log('OPERATOR_CENTER_UI_OK');
