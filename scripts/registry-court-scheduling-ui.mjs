import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,extname} from 'node:path';
import {chromium} from 'playwright';
import worker from '../cloudflare/src/index.js';
import {accountFixture} from '../cloudflare/tests/helpers/accounts-fixture.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const server=createServer(async(req,res)=>{
  try{
    const path=new URL(req.url,'http://localhost').pathname;
    if(['/socket.io/socket.io.js','/assets/pwa.js'].includes(path)){res.end('');return}
    const full=resolve(root,'.'+path);if(!full.startsWith(root)){res.writeHead(403).end();return}
    res.setHeader('Content-Type',({'.js':'application/javascript','.mjs':'application/javascript','.html':'text/html','.css':'text/css'})[extname(full)]||'application/octet-stream');res.end(await readFile(full));
  }catch{res.writeHead(404).end()}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH}:{})});
try{
  for(const actor of ['admin','organizer'])for(const width of [1440,375])for(const mode of ['new-pools','existing-knockout']){
    const f=await accountFixture(),errors=[],writes=[];
    f.env.ROOMS={idFromName:x=>x,get:()=>({fetch:async()=>new Response(null,{status:204})})};
    f.db.exec("UPDATE tournaments SET start_at='2026-10-11T01:00:00.000Z' WHERE id='own'; INSERT INTO divisions(id,tournament_id,name,format) VALUES('division','own','Đôi','round_robin'); INSERT INTO courts(id,tournament_id,name) VALUES('court','own','Sân 1')");
    for(let i=0;i<4;i++)f.db.prepare('INSERT INTO teams(id,division_id,name,group_code) VALUES(?,?,?,?)').run('t'+i,'division','Đội '+i,'A');
    if(mode==='existing-knockout')f.db.exec("UPDATE divisions SET format='single_elimination' WHERE id='division'; INSERT INTO matches(id,division_id,team_a_id,team_b_id,stage,bracket_slot) VALUES('final','division','t0','t1','Chung kết','SE-R1-M1')");
    const page=await browser.newPage({viewport:{width,height:900}});page.setDefaultTimeout(6000);page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(token=>localStorage.setItem('pickle-api-token-v1',token),f.tokens[actor]);
    await page.route('**/api/**',async route=>{
      const r=route.request();if(['POST','PATCH'].includes(r.method()))writes.push(new URL(r.url()).pathname);
      const response=await worker.fetch(new Request(r.url(),{method:r.method(),headers:r.headers(),...(r.postData()?{body:r.postData()}:{})}),f.env);
      await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
    });
    try{
      await page.goto(`http://127.0.0.1:${server.address().port}/admin.html`);
      if(width<=760)await page.locator('#mobileMenu').click();
      await page.locator('[data-page="matches"]').click();
      await page.locator('[data-action="autoSchedule"]').click();
      await page.locator('#autoDivision').selectOption('division');await page.locator('#autoSubmit').click();
      await page.locator('.toast').filter({hasText:/Đã xếp .* sân/}).waitFor();
      const matches=f.db.prepare("SELECT * FROM matches WHERE division_id='division' ORDER BY scheduled_at").all();
      assert.equal(matches.length,mode==='new-pools'?6:1);
      assert.ok(matches.every(m=>m.court_id==='court'&&m.scheduled_at),'each match must actually get a court and time');
      assert.equal(writes.filter(x=>x.endsWith('/generate-round-robin')).length,mode==='new-pools'?1:0,'an existing knockout must never generate pool matches');
      assert.equal(writes.filter(x=>x.endsWith('/auto-schedule-courts')).length,1);
      for(let i=1;i<matches.length;i++)assert.ok(Date.parse(matches[i].scheduled_at)-Date.parse(matches[i-1].scheduled_at)>=20*60000);
      if(actor==='admin'&&width===1440&&mode==='new-pools'){
        // Real browser => real Worker => in-memory D1: a cancelled confirmation
        // makes no write; an accepted conflicting assignment returns 409
        // without changing the court, time, or audit history.
        const target=matches[1],occupied=matches[0];
        const before=f.db.prepare("SELECT * FROM matches WHERE id=?").get(target.id);
        await page.locator('[data-match-detail="'+target.id+'"]').first().click();
        // The organizer types the occupied slot in Vietnam time (UTC+7), whatever the runner's timezone.
        await page.locator('#detailTime').fill(new Date(Date.parse(occupied.scheduled_at)+7*3600000).toISOString().slice(0,16));
        const assignments=()=>writes.filter(x=>x.endsWith('/assignment')).length;
        const initial=assignments();
        page.once('dialog',dialog=>dialog.dismiss());
        await page.locator('#saveAssignment').click();
        assert.equal(assignments(),initial,'dismissing confirmation must not call assignment API');
        page.once('dialog',dialog=>{
          assert.match(dialog.message(),/Xác nhận đổi lịch trận này/);
          return dialog.accept();
        });
        await page.locator('#saveAssignment').click();
        await page.locator('.toast').filter({hasText:'Sân đã có trận'}).waitFor();
        assert.equal(assignments(),initial+1,'confirmed assignment reaches Worker once');
        assert.deepEqual(f.db.prepare("SELECT * FROM matches WHERE id=?").get(target.id),before,'conflict preserves match');
        assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM audit_logs WHERE entity_id=? AND action='ASSIGN_MATCH'").get(target.id).n,0);
        await page.locator('#genericDialog').evaluate(dialog=>dialog.close());
      }
      assert.deepEqual(errors,[]);console.log('PASS',actor,width,mode,'real Worker scheduling');
    }finally{await page.close();f.db.close()}
  }

  // One complete tournament-day rehearsal across six simultaneous courts.
  // Browser uses the real API client, authenticated Worker and SQLite D1
  // substitute, never production. The spectator shares the same persisted state.
  {
    const f=await accountFixture(),requests=[],errors=[],start="2030-01-01T09:00:00.000Z";
    f.env.ROOMS={idFromName:id=>id,get:()=>({fetch:async()=>new Response(null,{status:204})})};
    f.db.exec("UPDATE tournaments SET public_visible=1 WHERE id='own';"+
      "INSERT INTO divisions(id,tournament_id,name,minimum_rest_minutes,match_slot_minutes)"+
      " VALUES('six','own','Six-court rehearsal',15,20)");
    for(let i=1;i<=7;i++){
      for(const side of ["a","b"]){
        f.db.prepare("INSERT INTO teams(id,division_id,name) VALUES(?,'six',?)")
          .run(side+i,"Team "+side+i);
        f.db.prepare("INSERT INTO players(id,full_name) VALUES(?,?)")
          .run("player-"+side+i,"Player "+side+i);
        f.db.prepare("INSERT INTO team_players(team_id,player_id) VALUES(?,?)")
          .run(side+i,"player-"+side+i);
      }
      if(i<=6)f.db.prepare("INSERT INTO courts(id,tournament_id,name,sort_order,active) VALUES(?,'own',?,?,1)")
        .run("c"+i,"Sân "+i,i);
    }
    const initial=[];
    for(let i=1;i<=6;i++){
      const r=await f.api("/api/divisions/six/matches",{
        teamAId:"a"+i,teamBId:"b"+i,courtId:"c"+i,scheduledAt:start
      },"POST","organizer");
      assert.equal(r.status,201,"six unique court fixtures must be accepted");
      initial.push(r.data);
    }
    const queue=await f.api("/api/divisions/six/matches",{
      teamAId:"a7",teamBId:"b7"
    },"POST","organizer");
    assert.equal(queue.status,201);
    const targetId=queue.data.id,assignmentPath="/api/matches/"+targetId+"/assignment";
    const auditCount=()=>f.db.prepare(
      "SELECT COUNT(*) n FROM audit_logs WHERE entity_id=? AND action='ASSIGN_MATCH'").get(targetId).n;
    const matchRow=()=>f.db.prepare("SELECT * FROM matches WHERE id=?").get(targetId);
    const serve=async page=>{
      await page.route("**/api/**",async route=>{
        const request=route.request(),pathname=new URL(request.url()).pathname;
        if(["POST","PATCH"].includes(request.method()))requests.push({
          method:request.method(),path:pathname
        });
        const response=await worker.fetch(new Request(request.url(),{
          method:request.method(),headers:request.headers(),
          ...(request.postData()?{body:request.postData()}:{})
        }),f.env);
        await route.fulfill({
          status:response.status,
          headers:Object.fromEntries(response.headers),
          body:await response.text()
        });
      });
    };
    const origin="http://127.0.0.1:"+server.address().port;
    const operator=await browser.newPage({viewport:{width:1280,height:850}});
    const visitor=await browser.newPage({viewport:{width:375,height:812}});
    operator.setDefaultTimeout(9000);visitor.setDefaultTimeout(9000);
    for(const page of [operator,visitor])page.on("pageerror",e=>errors.push(e.message));
    await operator.addInitScript(token=>localStorage.setItem("pickle-api-token-v1",token),
      f.tokens.organizer);
    await serve(operator);await serve(visitor);
    try{
      await operator.goto(origin+"/court-timeline.html?tournament=own");
      await operator.locator("#timelineStatus").getByText("Đã kết nối").waitFor();
      assert.equal(await operator.locator("#courtTimeline .court-column").count(),6);
      assert.equal(await operator.locator("#timelineAssigned").textContent(),"6");
      assert.equal(await operator.locator("#timelineUnplacedCount").textContent(),"1");
      const button=operator.locator('#unplacedMatches button[data-assign-match="'+targetId+'"]');
      const assignmentCalls=()=>requests.filter(x=>x.method==="PATCH"&&x.path===assignmentPath).length;
      const before=matchRow(),beforeAudit=auditCount();
      // Cancel before confirmation: no server write, no audit.
      await button.click();
      await operator.locator("#assignCourt").selectOption("c1");
      await operator.locator("#assignTime").fill("2030-01-01T16:00");
      operator.once("dialog",dialog=>dialog.dismiss());
      await operator.locator("#assignSave").click();
      assert.equal(assignmentCalls(),0,"a refused confirmation cannot write");
      await operator.locator("#assignCancel").click();
      assert.deepEqual(matchRow(),before);
      // Confirm an occupied court: Worker rejects 409, UI keeps dialog and queue.
      await button.click();
      await operator.locator("#assignCourt").selectOption("c1");
      await operator.locator("#assignTime").fill("2030-01-01T16:00");
      operator.once("dialog",dialog=>dialog.accept());
      await operator.locator("#assignSave").click();
      await operator.locator("#assignFeedback").getByText(/Sân đã có trận trùng giờ/).waitFor();
      assert.equal(assignmentCalls(),1);
      assert.deepEqual(matchRow(),before);
      assert.equal(auditCount(),beforeAudit);
      assert.equal(await operator.locator("#timelineUnplacedCount").textContent(),"1");
      // Court 6 is free after its 20-minute slot: exactly one successful audit.
      await operator.locator("#assignCourt").selectOption("c6");
      await operator.locator("#assignTime").fill("2030-01-01T16:20");
      operator.once("dialog",dialog=>dialog.accept());
      await operator.locator("#assignSave").click();
      await operator.locator("#assignDialog").waitFor({state:"hidden"});
      await operator.locator("#timelineUnplacedCount").getByText("0").waitFor();
      assert.equal(assignmentCalls(),2);
      assert.equal(matchRow().court_id,"c6");
      assert.equal(matchRow().scheduled_at,"2030-01-01T09:20:00.000Z");
      assert.equal(matchRow().version,before.version+1);
      assert.equal(auditCount(),beforeAudit+1);
      // The spectator must see the same persisted court, without admin UI.
      await visitor.goto(origin+"/court-timeline.html?tournament=own");
      await visitor.locator("#timelineStatus").getByText("Đã kết nối").waitFor();
      assert.equal(await visitor.locator("#courtTimeline .court-column").count(),6);
      assert.equal(await visitor.locator("#timelineAssigned").textContent(),"7");
      assert.equal(await visitor.locator("#timelineUnplacedCount").textContent(),"0");
      assert.equal(await visitor.locator('button[data-assign-match]').count(),0);
      assert.equal(await visitor.locator("[data-drop-court]").count(),0);
      assert.equal(await visitor.locator('#courtTimeline [data-match-id="'+targetId+'"]').count(),1);
      // A second BTC edits this match while the first has a stale dialog open.
      await operator.locator('#courtTimeline button[data-assign-match="'+targetId+'"]').click();
      const current=matchRow();
      const concurrent=await f.api(assignmentPath,{
        courtId:"c5",scheduledAt:"2030-01-01T09:40:00.000Z",
        expectedVersion:current.version
      },"PATCH","admin");
      assert.equal(concurrent.status,200,"second operator can claim an available slot");
      const newer=matchRow(),updatedAudit=auditCount();
      await operator.locator("#assignCourt").selectOption("c4");
      await operator.locator("#assignTime").fill("2030-01-01T17:00");
      operator.once("dialog",dialog=>dialog.accept());
      await operator.locator("#assignSave").click();
      await operator.locator("#assignFeedback").getByText(/Lịch vừa thay đổi từ máy khác/).waitFor();
      assert.deepEqual(matchRow(),newer,"stale operator cannot overwrite the new assignment");
      assert.equal(auditCount(),updatedAudit,"stale write creates no audit event");
      await operator.locator("#assignCancel").click();
      await operator.locator("#timelineReload").click();
      await operator.locator('#courtTimeline .court-column[data-drop-court="c5"] [data-match-id="'+targetId+'"]').waitFor();
      // Scored or started matches remain locked even when directly PATCHed.
      const liveId=initial[0].id;
      f.db.prepare("UPDATE matches SET started_at=?,status='live',court_state='live' WHERE id=?")
        .run(start,liveId);
      const locked=await f.api("/api/matches/"+liveId+"/assignment",{
        courtId:"c2",scheduledAt:"2030-01-01T11:00:00.000Z"
      },"PATCH","organizer");
      assert.equal(locked.status,409);
      assert.equal(locked.data.error,"MATCH_ASSIGNMENT_LOCKED");
      assert.deepEqual(errors,[]);
      console.log("SIX_COURT_WORKER_BROWSER_REHEARSAL_OK");
    }finally{
      await operator.close();await visitor.close();f.db.close();
    }
  }
  const page=await browser.newPage(),boardErrors=[];page.on('pageerror',error=>boardErrors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/court-board.html`);
  await page.setContent('<select id="tournamentSelect"></select><div id="boardTournament"></div><div id="boardMeta"></div><div id="dataMode"></div><div id="courtGrid"></div><div id="boardEmpty"></div><a id="boardLoginLink"></a><div id="boardEmptyTitle"></div><div id="boardEmptyText"></div><div id="callTicker"></div><div id="announceNowBtn"></div><div id="boardConnection"></div><div id="boardClock"></div><button id="voiceBtn"></button><button id="fullscreenBtn"></button><dialog id="qrDialog"><div id="qrMatchTitle"></div><div id="qrImage"></div><a id="qrOpenLink"></a><button id="qrCloseBtn"></button></dialog>');
  const boardState={tournaments:[{id:'tour',name:'Open',publicVisible:true}],divisions:[{id:'div',tournamentId:'tour',name:'Open',scoringMode:'side_out'}],courts:[{id:'c1',tournamentId:'tour',name:'Sân 1'},{id:'c2',tournamentId:'tour',name:'Sân 2'}],teams:[{id:'a',name:'Alpha'},{id:'b',name:'Beta'}],matches:[{id:'match<&',divisionId:'div',a:'a',b:'b',status:'live',current:[4,3],sets:[],courtId:'c1',scheduledAt:'2026-10-14T10:00:00Z',time:'10:00'}]};
  await page.evaluate(()=>{window.__boardState=null;window.__boardFlips=[];window.__boardSockets={};window.PickleMotion={flip:(...args)=>window.__boardFlips.push(args)};window.PickleTeamLineup={match:()=>null};window.io=()=>({on:(name,fn)=>window.__boardSockets[name]=fn});window.PickleAPI={optionalAdminState:async()=>null,publicState:async()=>JSON.parse(JSON.stringify(window.__boardState)),publicMatchQr:async()=>({})};window.__boardState=window.__seedState});
  await page.evaluate(state=>window.__boardState=state,boardState);
  await page.addScriptTag({path:resolve(root,'assets/court-board.js')});
  await page.waitForTimeout(250);
  assert.deepEqual(boardErrors,[],'court board renders without browser errors');
  assert.equal(await page.locator('#courtGrid .tv-court').count(),2,'court cards render from confirmed state');
  assert.equal(await page.evaluate(()=>window.__boardFlips.length),0,'initial board does not animate movement');
  await page.evaluate(()=>window.__boardSockets['match:update']?.({id:'match<&'}));await page.waitForTimeout(240);
  assert.equal(await page.evaluate(()=>window.__boardFlips.length),0,'identical snapshot does not replay movement');
  await page.evaluate(()=>{window.__boardState.matches[0].courtId='c2';window.__boardState.matches[0].scheduledAt='2026-10-14T10:20:00Z';window.__boardState.matches[0].time='10:20';window.__boardSockets['match:update']?.({id:'match<&'})});await page.waitForTimeout(240);
  assert.equal(await page.evaluate(()=>window.__boardFlips.length),1,'confirmed court/time reassignment flips once');
  assert.equal(await page.evaluate(()=>document.querySelectorAll('#courtGrid [data-motion-key]').length),2,'court cards have stable motion keys');
  assert.equal(await page.locator('#courtGrid .tv-court').nth(1).innerText().then(x=>x.includes('Alpha')),true,'moved match lands on its confirmed court');
  await page.evaluate(()=>window.__boardSockets['match:update']?.({id:'match<&'}));await page.waitForTimeout(240);
  assert.equal(await page.evaluate(()=>window.__boardFlips.length),1,'repeated assignment does not replay movement');
  await page.close();console.log('COURT_MOTION_UI_OK');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve))}
console.log('COURT_SCHEDULING_UI_OK');
