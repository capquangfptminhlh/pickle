// Camera score overlay on match.html: board shows both teams + current points + previous games, updates with
// live score WITHOUT recreating the iframe, only the changed number ticks, paused match shows no LIVE,
// court without a link shows the compact empty frame.
import assert from "node:assert/strict";
import {before,after,test} from "node:test";
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {resolve,extname} from "node:path";
import {chromium} from "playwright";

const root=fileURLToPath(new URL("../",import.meta.url));
let browser,server,base;
before(async()=>{
  server=createServer(async(req,res)=>{
    try{
      const pathname=new URL(req.url,"http://localhost").pathname;
      if(pathname.startsWith("/api/")||pathname==="/socket.io/socket.io.js"){res.writeHead(pathname.startsWith("/api/")?503:200).end(pathname.startsWith("/api/")?"{}":"");return}
      const full=resolve(root,"."+pathname);
      if(!full.startsWith(root)){res.writeHead(403).end();return}
      res.setHeader("Content-Type",({".js":"application/javascript",".html":"text/html",".css":"text/css",".svg":"image/svg+xml"})[extname(full)]||"application/octet-stream");
      res.end(await readFile(full));
    }catch{res.writeHead(404).end()}
  });
  await new Promise(done=>server.listen(0,"127.0.0.1",done));
  base=`http://127.0.0.1:${server.address().port}`;
  browser=await chromium.launch({headless:true});
});
after(async()=>{await browser?.close();if(server)await new Promise(done=>server.close(done))});

const mk=({current=[3,2],sets=[[11,8]],status="live",courtState="live",stream="https://www.youtube.com/watch?v=dQw4w9WgXcQ"}={})=>({
  tournaments:[{id:"t1",name:"Giải thử",publicVisible:true}],
  divisions:[{id:"d1",tournamentId:"t1",name:"Đôi nam",scoringMode:"rally"}],
  courts:[{id:"c1",tournamentId:"t1",name:"Sân 1",active:true,sortOrder:1,streamUrl:stream}],
  teams:[{id:"a",name:"Minh / Anh"},{id:"b",name:"Hà / Nam"}],
  matches:[{id:"m1",divisionId:"d1",courtId:"c1",a:"a",b:"b",status,courtState,current,sets,stage:"Vòng bảng"}]
});

async function open(page,state,path="/match.html?id=m1"){
  await page.addInitScript(()=>{window.__iframes=0;const c=document.createElement.bind(document);document.createElement=(t,o)=>{if(String(t).toLowerCase()==="iframe")window.__iframes++;return c(t,o)}});
  await page.route("**/api/public/state",r=>r.fulfill({json:state.current}));
  await page.route(/youtube/,r=>r.fulfill({contentType:"text/html",body:"<html></html>"}));
  await page.goto(base+path,{waitUntil:"domcontentloaded"});
}

test("overlay shows score, updates without recreating iframe, ticks only the changed number",async()=>{
  const ctx=await browser.newContext({viewport:{width:390,height:800},serviceWorkers:"block"});
  try{
    const page=await ctx.newPage();const state={current:mk()};
    await open(page,state);
    await page.waitForSelector(".camera-overlay .cam-score-pt");
    await page.waitForTimeout(400);
    const read=()=>page.evaluate(()=>({
      pts:[...document.querySelectorAll(".cam-score-pt")].map(e=>e.textContent),
      names:[...document.querySelectorAll(".cam-score-name")].map(e=>e.textContent),
      sets:[...document.querySelectorAll(".cam-score-set")].map(e=>e.textContent),
      live:!!document.querySelector(".cam-live"),court:document.querySelector(".cam-court")?.textContent,
      ticks:document.querySelectorAll(".cam-score-pt.is-tick").length,
      iframes:window.__iframes,frameCount:document.querySelectorAll("#matchCamera iframe").length,
      pe:getComputedStyle(document.querySelector(".camera-overlay")).pointerEvents,
      ptFont:getComputedStyle(document.querySelector(".cam-score-pt")).fontStyle
    }));
    let r=await read();
    assert.deepEqual(r.pts,["3","2"]);assert.deepEqual(r.names,["Minh / Anh","Hà / Nam"]);assert.deepEqual(r.sets,["11","8"]);
    assert.ok(r.live);assert.equal(r.court,"Sân 1");assert.equal(r.ticks,0,"no tick on first paint");
    assert.equal(r.pe,"none");assert.equal(r.ptFont,"italic");assert.equal(r.frameCount,1);
    const iframesBefore=r.iframes;
    state.current=mk({current:[4,2]});
    await page.evaluate(()=>document.dispatchEvent(new Event("visibilitychange")));
    await page.waitForFunction(()=>document.querySelector(".cam-score-pt")?.textContent==="4");
    r=await read();
    assert.deepEqual(r.pts,["4","2"]);assert.equal(r.ticks,1,"only the changed number ticks");
    assert.equal(r.iframes,iframesBefore,"iframe must not be recreated on score change");
    assert.equal(r.frameCount,1);
  }finally{await ctx.close()}
});

test("paused match shows no LIVE tag; court without link shows compact empty frame",async()=>{
  const ctx=await browser.newContext({viewport:{width:390,height:800},serviceWorkers:"block"});
  try{
    const page=await ctx.newPage();
    await open(page,{current:mk({status:"paused",courtState:"paused"})});
    await page.waitForSelector(".camera-overlay");
    assert.equal(await page.locator(".cam-live").count(),0);
  }finally{await ctx.close()}
  const ctx2=await browser.newContext({viewport:{width:390,height:800},serviceWorkers:"block"});
  try{
    const page=await ctx2.newPage();
    await open(page,{current:mk({stream:""})});
    await page.waitForSelector(".camera-empty");
    assert.equal((await page.textContent(".camera-empty")).trim(),"Sân này chưa có camera");
    const h=await page.evaluate(()=>document.querySelector("#matchCamera").getBoundingClientRect().height);
    assert.ok(h<80,"empty frame is compact, got "+h);
  }finally{await ctx2.close()}
});

for(const [label,path,openSel,host] of [
  ["TV board dock","/court-board.html?tournament=t1",'[data-camera-toggle="c1"]',"#cameraDock"],
  ["tournament dialog","/tournament.html?id=t1",'[data-camera-open]',"dialog.camera-dialog"]
])test(`${label}: score overlay follows live updates without recreating the iframe`,async()=>{
  const ctx=await browser.newContext({viewport:{width:1280,height:800},serviceWorkers:"block"});
  try{
    const page=await ctx.newPage();const state={current:mk()};
    await open(page,state,path);
    await page.locator(openSel).first().click();
    const pts=page.locator(host+" .cam-score-pt");
    await pts.first().waitFor();
    assert.deepEqual(await pts.allTextContents(),["3","2"]);
    const made=await page.evaluate(()=>window.__iframes);
    state.current=mk({current:[4,2]});
    await page.evaluate(()=>document.dispatchEvent(new Event("visibilitychange")));
    await page.waitForFunction(sel=>document.querySelector(sel+" .cam-score-pt")?.textContent==="4",host);
    assert.equal(await page.evaluate(()=>window.__iframes),made,"iframe must not be recreated");
    state.current=mk({status:"done",courtState:"done"});
    await page.evaluate(()=>document.dispatchEvent(new Event("visibilitychange")));
    await page.locator(host+" .camera-overlay").waitFor({state:"detached"});
    assert.equal(await page.locator(host+" iframe").count(),1,"player stays open after the match ends");
  }finally{await ctx.close()}
});
