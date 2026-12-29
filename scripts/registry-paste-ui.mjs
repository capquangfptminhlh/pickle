import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,extname} from 'node:path';
import {chromium} from 'playwright';
import worker from '../cloudflare/src/index.js';
import {accountFixture} from '../cloudflare/tests/helpers/accounts-fixture.mjs';
import {hashPassword} from '../cloudflare/src/auth.js';

// "Dán danh sách VĐV": dán tin nhắn Zalo ở trang Tổng quan, kiểm dữ liệu lưu thật
// bằng Worker thật trên SQLite riêng.
const root=fileURLToPath(new URL('../',import.meta.url));
const server=createServer(async(req,res)=>{
  try{
    const pathname=new URL(req.url,'http://localhost').pathname;
    if(['/socket.io/socket.io.js','/assets/pwa.js'].includes(pathname)){res.end('');return}
    const path=resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
    if(!path.startsWith(root)){res.writeHead(403).end();return}
    res.setHeader('Content-Type',({'.js':'application/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2'})[extname(path)]||'application/octet-stream');
    res.end(await readFile(path));
  }catch{res.writeHead(404).end()}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH}:{})});
const shots=resolve(root,'ui-artifacts/paste');
await mkdir(shots,{recursive:true});
try{
  for(const width of [375,1440]){
    const f=await accountFixture(),errors=[],password='PasteLocal123!';
    f.db.prepare('UPDATE app_users SET password_hash=? WHERE id=?').run(await hashPassword(password),'admin');
    f.env.ROOMS={idFromName:x=>x,get:()=>({fetch:async()=>new Response(null,{status:204})})};
    const made=await f.api('/api/tournaments',{name:'Giải dán danh sách',venue:'Sân thử',startAt:'2000-01-01T08:00',eventType:'doubles',publicVisible:false},'POST','admin');
    assert.equal(made.status,201,JSON.stringify(made.data));
    const tid=made.data.tournament?.id||made.data.id;
    // Trang Tổng quan làm tiếp giải chưa xong sớm nhất: đẩy giải mẫu (không có nội dung) ra sau.
    f.db.exec("UPDATE tournaments SET start_at='2099-01-01T08:00' WHERE id IN ('own','other')");
    const old=await f.api('/api/players',{fullName:'Đức Anh',gender:'male'},'POST','admin');
    assert.equal(old.status,201);

    const context=await browser.newContext({viewport:{width,height:820}});
    await context.route('**/api/**',async route=>{
      const r=route.request(),body=r.postData();
      const response=await worker.fetch(new Request(r.url(),{method:r.method(),headers:r.headers(),...(body?{body}:{})}),f.env);
      await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
    });
    const page=await context.newPage();
    page.setDefaultTimeout(8000);page.on('pageerror',e=>errors.push(e.message));
    await page.goto(base+'/login.html');await page.locator('#email').fill('admin@test.vn');await page.locator('#password').fill(password);
    await page.locator('#loginForm button').click();await page.waitForURL(/admin\.html/);

    const count=sql=>f.db.prepare(sql).get(tid).n;
    const teams='SELECT COUNT(*) n FROM teams t JOIN divisions d ON d.id=t.division_id WHERE d.tournament_id=?';
    const registrations='SELECT COUNT(*) n FROM registrations r JOIN divisions d ON d.id=r.division_id WHERE d.tournament_id=?';
    const players=()=>f.db.prepare('SELECT COUNT(*) n FROM players').get().n;
    const playersBefore=players();

    await page.locator('[data-organizer-step="roster"]').click();
    await page.locator('#pasteText').fill('DANH SÁCH ĐĂNG KÝ:\n1. đức anh - Hùng Thử\n2) Lan Thử / Mai Thử ✅\n3. Tuấn Thử + Bình Thử\n4. Một Mình Thử');
    assert.equal(await page.locator('#pasteSave').innerText().then(t=>t.toLowerCase()),'thêm 3 cặp vào giải');
    assert.equal(await page.locator('.paste-list li.is-bad').count(),1);
    assert.equal(await page.locator('.paste-list li.is-ok em').count(),5);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no sideways scroll');
    await page.screenshot({path:resolve(shots,`${width}-preview.png`)});
    await page.locator('#pasteSave').click();
    await page.locator('#genericDialog').waitFor({state:'hidden'});
    assert.equal(count(teams),3);
    assert.equal(count(registrations),3);
    assert.equal(players(),playersBefore+5,'existing profile is reused');
    assert.equal(f.db.prepare("SELECT name FROM teams WHERE name LIKE 'Đức Anh%'").get().name,'Đức Anh / Hùng Thử');
    await page.screenshot({path:resolve(shots,`${width}-after.png`)});

    // Dán lại cả danh sách sau khi có thêm người: chỉ cặp mới được thêm.
    await page.locator('[data-organizer-step="roster"]').click();
    await page.locator('#pasteText').fill('Đức Anh - Hùng Thử\nMột Mình Thử - Bạn Mới Thử');
    assert.equal(await page.locator('#pasteSave').innerText().then(t=>t.toLowerCase()),'thêm 1 cặp vào giải');
    assert.match(await page.locator('.paste-list li.is-bad').innerText(),/Đã có trong giải/);
    await page.locator('#pasteSave').click();
    await page.locator('#genericDialog').waitFor({state:'hidden'});
    assert.equal(count(teams),4);
    assert.deepEqual(errors,[]);
    console.log('PASS paste roster',width);
    await context.close();
  }
}finally{await browser.close();server.close()}
