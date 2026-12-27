// preview/tournament.html dùng chung assets/tournament.js với trang giải thật nhưng giữ bố cục cũ.
// Bài này chặn việc tournament.js đòi phần tử chỉ có ở tournament.html rồi ngừng vẽ giữa chừng
// (bước preview của ui-smoke.mjs chỉ chạy trên CI).
import test from "node:test";
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {extname,resolve,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {chromium} from "playwright";

const root=resolve(fileURLToPath(new URL("..",import.meta.url)));
const types={".html":"text/html; charset=utf-8",".js":"text/javascript",".css":"text/css",".svg":"image/svg+xml",".woff2":"font/woff2",".webmanifest":"application/manifest+json"};
const PNG="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZP2sAAAAASUVORK5CYII=";

test("preview: trang giải vẽ đủ đội, lịch, sơ đồ và không lỗi JS",{timeout:120000},async()=>{
  const server=createServer(async(req,res)=>{
    const file=resolve(root,"."+decodeURIComponent(new URL(req.url,"http://x").pathname));
    try{
      if(!file.startsWith(root+sep))throw new Error("outside root");
      const body=await readFile(file);
      res.writeHead(200,{"content-type":types[extname(file)]||"application/octet-stream"});res.end(body);
    }catch{res.writeHead(404);res.end()}
  });
  await new Promise(done=>server.listen(0,"127.0.0.1",done));
  const base="http://127.0.0.1:"+server.address().port+"/preview/";
  const browser=await chromium.launch();
  try{
    const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:"block"});
    const page=await context.newPage();
    const errors=[];page.on("pageerror",e=>errors.push(e.message));
    await page.addInitScript(()=>localStorage.setItem("pickle-preview-auth-v1",JSON.stringify({user:{id:"local-admin",email:"test@pickle.test",name:"Admin kiểm thử",role:"super_admin"},createdAt:new Date().toISOString()})));
    await page.goto(base+"tournament.html");
    const id=await page.evaluate(async poster=>{
      const api=window.PickleAPI;
      const created=await api.createTournament({name:"Giải thử bản xem trước",venue:"Sân thử",eventType:"doubles"});
      const did=created.division.id,tid=created.tournament.id;
      await api.updateDivisionFull(did,{name:"Đôi thử",eventType:"doubles",format:"pool_to_knockout",bestOf:3,pointsToWin:11,winByTwo:true,advanceCount:2,active:true});
      await api.createCourt(tid,{name:"Sân 1"});
      for(let i=1;i<=8;i++){
        const a=await api.createPlayer({fullName:"Người Thử "+i+"A",rating:3});
        const b=await api.createPlayer({fullName:"Người Thử "+i+"B",rating:3});
        await api.createTeam(did,{name:"Cặp "+i,group:"A",seed:i,playerIds:[a.id,b.id]});
      }
      await api.autoSeedGroups(did,2);
      await api.generateRoundRobin(did);
      for(const m of (await api.adminState()).matches)await api.quickScore(m.id,{sets:[[11,7],[11,8]]});
      await api.generateBracket(did);
      const key="pickle-local-state-v1",saved=JSON.parse(localStorage.getItem(key));
      saved.tournaments.find(t=>t.id===tid).posterUrl=poster;
      localStorage.setItem(key,JSON.stringify(saved));
      return tid;
    },PNG);
    await page.goto(base+"tournament.html?id="+encodeURIComponent(id));
    await page.locator("#tourBracket .bracket-round-pro").first().waitFor({state:"attached"});
    assert.deepEqual(errors,[]);
    assert.equal(await page.locator("#tourTeams .tournament-team-row").count(),8);
    assert.ok(await page.locator("#tourMatches .court-match-card").count()>0,"có trận trong lịch");
    assert.ok(await page.locator("#tourStandings .standing-row").count()>0,"có bảng xếp hạng");
    assert.match((await page.locator("#tourBracket").textContent()).toLocaleLowerCase("vi"),/chung kết/);
    assert.ok(await page.locator("#tourBannerImage").isVisible(),"poster hiện");
  }finally{await browser.close();server.close()}
});
