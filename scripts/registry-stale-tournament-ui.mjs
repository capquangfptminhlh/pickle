// Browser rehearsal for an old tournament left open (production case 11/10):
// public pages show "Đã diễn ra" and never count a 2-month-old "live" match as
// LIVE; the organizer resolves "Trận treo" (cancel / enter result, with reason)
// and then presses "Kết thúc giải". Real browser -> real Worker -> in-memory D1.
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {resolve,extname} from "node:path";
import {chromium} from "playwright";
import worker from "../cloudflare/src/index.js";
import {accountFixture} from "../cloudflare/tests/helpers/accounts-fixture.mjs";

const root=fileURLToPath(new URL("../",import.meta.url));
const server=createServer(async(req,res)=>{
  try{
    const path=new URL(req.url,"http://localhost").pathname;
    if(["/socket.io/socket.io.js","/assets/pwa.js"].includes(path)){res.end("");return}
    const full=resolve(root,"."+(path==="/"?"/index.html":path));if(!full.startsWith(root)){res.writeHead(403).end();return}
    res.setHeader("Content-Type",({".js":"application/javascript",".mjs":"application/javascript",".html":"text/html",".css":"text/css",".svg":"image/svg+xml"})[extname(full)]||"application/octet-stream");
    res.end(await readFile(full));
  }catch{res.writeHead(404).end()}
});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const base=`http://127.0.0.1:${server.address().port}`;
// Nút phụ của thẻ giải nằm trong "Thêm"; mở bằng cách bấm như người dùng.
const openTourMore=async page=>{const more=page.locator('.tour-card[data-open-tournament="own"] .tour-more');await more.waitFor();if(!await more.evaluate(d=>d.open))await more.locator("summary").click()};
const recent=()=>new Date(Date.now()-10*60000).toISOString();

async function fixture(){
  const f=await accountFixture();
  f.env.ROOMS={idFromName:x=>x,get:()=>({fetch:async()=>new Response(null,{status:204})})};
  f.db.exec(`UPDATE tournaments SET name='Giải Bình Lợi 11/10',status='registration',public_visible=1,start_at='2026-10-11T01:00:00.000Z' WHERE id='own';
    UPDATE tournaments SET name='Giải 15/10',status='live',public_visible=1,start_at='2026-10-15T01:00:00.000Z' WHERE id='other';
    INSERT INTO divisions(id,tournament_id,name,best_of,points_to_win,win_by_two) VALUES('d','own','Đôi nam',1,11,1),('od','other','Đôi khác',1,11,1);
    INSERT INTO teams(id,division_id,name,status,group_code) VALUES('a','d','Minh / Anh','active','A'),('b','d','Hà / Nam','active','A'),('c','d','Long / Tú','active','A'),('e','d','Bảo / Ngọc','active','A'),('oa','od','Khác A','active','A'),('ob','od','Khác B','active','A');
    INSERT INTO courts(id,tournament_id,name) VALUES('c1','own','Sân 1'),('c2','own','Sân 2'),('oc','other','Sân khác');
    INSERT INTO matches(id,division_id,team_a_id,team_b_id,court_id,stage,status,court_state,current_score_a,current_score_b,started_at,created_at,version)
      VALUES('stale','d','a','b','c1','Bảng A','live','live',2,2,'2026-10-11T02:00:00.000Z','2026-10-10 10:00:00',5),
            ('fresh','d','c','e','c2','Bảng A','live','live',1,0,'${recent()}','2026-10-10 10:00:00',2),
            ('other-stale','od','oa','ob','oc','Bảng A','live','live',3,1,'2026-10-15T02:00:00.000Z','2026-10-14 10:00:00',3);
    INSERT INTO score_events(match_id,actor_user_id,event_type,payload,match_version,created_at)
      VALUES('stale','admin','POINT','{}',5,'2026-10-11 02:40:00'),('fresh','admin','POINT','{}',2,datetime('now','-5 minutes')),('other-stale','admin','POINT','{}',3,'2026-10-15 02:10:00');`);
  return f;
}
async function open(browser,f,path,{width=390,token=null}={}){
  const context=await browser.newContext({viewport:{width,height:900},reducedMotion:"reduce"}),page=await context.newPage(),errors=[];
  page.setDefaultTimeout(10000);page.on("pageerror",e=>errors.push(e.message));
  if(token)await page.addInitScript(t=>localStorage.setItem("pickle-api-token-v1",t),token);
  await page.route("**/api/**",async route=>{
    const r=route.request();
    const response=await worker.fetch(new Request(r.url(),{method:r.method(),headers:r.headers(),...(r.postData()?{body:r.postData()}:{})}),f.env);
    await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
  });
  await page.goto(base+path);
  return {page,context,errors};
}
const toast=(page,text)=>page.locator(".toast").filter({hasText:text}).last().waitFor();

const browser=await chromium.launch({headless:true});
try{
  // 1. Public pages.
  {
    const f=await fixture();
    try{
      const {page,context,errors}=await open(browser,f,"/tournament.html?id=own#schedule");
      await page.locator("#tourStatus").getByText("ĐÃ DIỄN RA").waitFor();
      assert.equal(await page.locator("#tourRegisterLink").isVisible(),false,"no registration invitation after the event");
      await page.locator(".court-match-card").filter({hasText:"Tạm dừng"}).first().waitFor();
      assert.equal(await page.locator(".court-match-card.is-live").count(),1,"only the fresh match is live");
      assert.deepEqual(errors,[]);await context.close();

      const home=await open(browser,f,"/index.html",{width:1440});
      await home.page.waitForFunction(()=>document.querySelectorAll("#publicMatches .public-match").length===1);
      const card=home.page.locator('#publicTours [data-tour-status="past"]');
      await card.first().waitFor();
      assert.match(await card.first().innerText(),/ĐÃ DIỄN RA/);
      assert.deepEqual(home.errors,[]);await home.context.close();

      const match=await open(browser,f,"/match.html?id=stale");
      await match.page.getByText("TẠM DỪNG").first().waitFor();
      assert.equal(await match.page.getByText("ĐANG ĐẤU").count(),0,"stale match is never labelled live");
      assert.deepEqual(match.errors,[]);await match.context.close();
      console.log("PASS public past tournament + stale match hidden from LIVE");
    }finally{f.db.close()}
  }

  // 2. Organizer resolves stale matches and finishes the tournament.
  for(const width of [390,1440]){
    const f=await fixture();
    try{
      const {page,context,errors}=await open(browser,f,"/admin.html",{width,token:f.tokens.admin});
      if(width<=760)await page.locator("#mobileMenu").click();
      await page.locator('[data-page="tournaments"]').click();
      const staleRow=page.locator('[data-stale-match="stale"]');
      await staleRow.waitFor();
      assert.match(await staleRow.innerText(),/2 – 2/);
      assert.equal(await page.locator('[data-stale-match="fresh"]').count(),0,"a match scored 5 minutes ago is not stale");

      // Finishing is refused while a match still claims to be live.
      page.once("dialog",d=>{assert.match(d.message(),/Kết thúc giải “Giải Bình Lợi 11\/10”/);d.accept()});
      await openTourMore(page);await page.locator('[data-finish-tournament="own"]').click();
      await toast(page,"Giải còn trận đang đá");
      assert.equal(f.db.prepare("SELECT status FROM tournaments WHERE id='own'").get().status,"registration");

      // Cancel needs a reason, then a confirmation.
      await staleRow.locator("[data-stale-cancel]").click();
      await page.locator("#staleSubmit").click();
      await toast(page,"Cần ghi lý do");
      await page.locator("#staleReason").fill("Đội Hà / Nam bỏ về, BTC xác nhận");
      page.once("dialog",d=>d.dismiss());
      await page.locator("#staleSubmit").click();
      assert.equal(f.db.prepare("SELECT status FROM matches WHERE id='stale'").get().status,"live","dismissed confirmation writes nothing");
      page.once("dialog",d=>d.accept());
      await page.locator("#staleSubmit").click();
      await toast(page,"Đã huỷ trận treo.");
      assert.equal(f.db.prepare("SELECT status FROM matches WHERE id='stale'").get().status,"cancelled");
      assert.equal(f.db.prepare("SELECT reason FROM audit_logs WHERE entity_id='stale' AND action='CANCEL_MATCH'").get().reason,"Huỷ trận treo: Đội Hà / Nam bỏ về, BTC xác nhận");

      // Enter the confirmed result of the other tournament's stale match.
      const other=page.locator('[data-stale-match="other-stale"]');
      await other.locator("[data-stale-result]").click();
      await page.locator("#staleSetA0").fill("11");await page.locator("#staleSetB0").fill("7");
      await page.locator("#staleReason").fill("Trọng tài xác nhận 11-7 qua điện thoại");
      page.once("dialog",d=>{assert.match(d.message(),/11-7/);d.accept()});
      await page.locator("#staleSubmit").click();
      await toast(page,"Đã lưu kết quả trận treo.");
      assert.deepEqual({...f.db.prepare("SELECT status,winner_team_id FROM matches WHERE id='other-stale'").get()},{status:"completed",winner_team_id:"oa"});
      await page.locator("#staleMatches").waitFor({state:"hidden"}); // hết trận treo thì khung tự ẩn

      // The fresh match finishes normally, then the tournament can be closed.
      f.db.exec("UPDATE matches SET status='completed',winner_team_id='c',court_state='done' WHERE id='fresh'");
      await page.locator('[data-page="dashboard"]').evaluate(b=>b.click());
      await page.locator('[data-page="tournaments"]').evaluate(b=>b.click());
      page.once("dialog",d=>{assert.match(d.message(),/ghi nhật ký/);d.accept()});
      await openTourMore(page);await page.locator('[data-finish-tournament="own"]').click();
      await toast(page,"Đã kết thúc giải");
      assert.equal(f.db.prepare("SELECT status FROM tournaments WHERE id='own'").get().status,"completed");
      assert.equal(f.db.prepare("SELECT COUNT(*) n FROM audit_logs WHERE entity_id='own' AND action='FINISH_TOURNAMENT'").get().n,1);
      await page.locator('#tournamentHistory [data-open-tournament="own"]').waitFor();
      assert.equal(await page.locator('[data-finish-tournament="own"]').count(),0,"finished tournaments have no finish button");
      assert.deepEqual(errors,[]);
      await context.close();
      console.log("PASS organizer stale resolution + finish tournament",width);
    }finally{f.db.close()}
  }

  // 3. Referees never see the stale tools.
  {
    const f=await fixture();
    try{
      f.db.exec("UPDATE matches SET referee_user_id='local' WHERE id='fresh'");
      const {page,context}=await open(browser,f,"/admin.html",{width:1440,token:f.tokens.local});
      await page.locator("#nav .nav-btn").first().waitFor();
      assert.equal(await page.locator('[data-page="tournaments"]').count(),0);
      assert.equal(await page.locator("#staleMatches,[data-finish-tournament]").count(),0);
      await context.close();
      console.log("PASS referee has no stale/finish controls");
    }finally{f.db.close()}
  }
}finally{await browser.close();server.close()}
console.log("STALE_TOURNAMENT_UI_OK");
