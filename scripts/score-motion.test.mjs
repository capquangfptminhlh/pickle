// Score motion: number rolls in and the scoring side flashes only when a value REALLY changes via a live refresh.
// Not on first paint, not on a re-render with the same values; paused matches show "Tạm dừng", never LIVE.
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

const mkState=(live,paused)=>({
  tournaments:[{id:"t1",name:"Giải thử",publicVisible:true}],
  divisions:[{id:"d1",tournamentId:"t1",name:"Đôi nam",scoringMode:"rally"}],
  courts:[{id:"c1",tournamentId:"t1",name:"Sân 1",active:true,sortOrder:1},{id:"c2",tournamentId:"t1",name:"Sân 2",active:true,sortOrder:2}],
  teams:[{id:"a",name:"Đội A"},{id:"b",name:"Đội B"},{id:"c",name:"Đội C"},{id:"d",name:"Đội D"}],
  matches:[
    {id:"m1",divisionId:"d1",courtId:"c1",a:"a",b:"b",status:"live",courtState:"live",current:live,sets:[],stage:"Vòng bảng"},
    {id:"m2",divisionId:"d1",courtId:"c2",a:"c",b:"d",status:"paused",courtState:"paused",current:paused,sets:[],stage:"Vòng bảng"}
  ]
});

test("score animates only on a real change; paused shows Tạm dừng with score",async()=>{
  const context=await browser.newContext({viewport:{width:1280,height:800},serviceWorkers:"block"});
  try{
    const page=await context.newPage();
    let current=mkState([3,2],[7,9]);
    await page.route("**/api/public/state",r=>r.fulfill({json:current}));
    await page.goto(base+"/court-board.html",{waitUntil:"domcontentloaded"});
    await page.waitForSelector('[data-score-key="m1:0"]');
    await page.waitForTimeout(500);
    const ticks=()=>page.evaluate(()=>document.querySelectorAll(".tv-pt.is-tick").length);
    assert.equal(await ticks(),0,"no animation on first paint");
    const refresh=async()=>{await page.evaluate(()=>document.dispatchEvent(new Event("visibilitychange")));await page.waitForTimeout(450)};
    // identical data re-render: no animation
    await refresh();
    assert.equal(await ticks(),0,"no animation when re-rendering the same values");
    // side A scores
    current=mkState([4,2],[7,9]);
    await refresh();
    const info=await page.evaluate(()=>({
      ticked:[...document.querySelectorAll(".tv-pt.is-tick")].map(e=>e.dataset.scoreKey+"="+e.textContent),
      scored:document.querySelectorAll(".is-scored").length,
      font:getComputedStyle(document.querySelector(".tv-pt")).fontStyle,
      paused:document.querySelector('[data-motion-key="match:m2"] .tv-state').textContent,
      pausedClass:document.querySelector('[data-motion-key="match:m2"] .tv-state').className,
      pausedScore:[...document.querySelectorAll('[data-motion-key="match:m2"] .tv-pt')].map(e=>e.textContent)
    }));
    assert.deepEqual(info.ticked,["m1:0=4"]);
    assert.equal(info.scored,1);
    assert.equal(info.font,"italic");
    assert.equal(info.paused,"TẠM DỪNG");
    assert.ok(!/live/.test(info.pausedClass),"paused must never carry the live class");
    assert.deepEqual(info.pausedScore,["7","9"]);
  }finally{await context.close()}
});

test("reduced motion: no tick/flash classes",async()=>{
  const context=await browser.newContext({viewport:{width:1280,height:800},serviceWorkers:"block",reducedMotion:"reduce"});
  try{
    const page=await context.newPage();
    let current=mkState([3,2],[7,9]);
    await page.route("**/api/public/state",r=>r.fulfill({json:current}));
    await page.goto(base+"/court-board.html",{waitUntil:"domcontentloaded"});
    await page.waitForSelector('[data-score-key="m1:0"]');
    await page.waitForTimeout(400);
    current=mkState([4,2],[7,9]);
    await page.evaluate(()=>document.dispatchEvent(new Event("visibilitychange")));
    await page.waitForTimeout(450);
    assert.equal(await page.evaluate(()=>document.querySelector('[data-score-key="m1:0"]').textContent),"4");
    assert.equal(await page.evaluate(()=>document.querySelectorAll(".is-tick,.is-scored").length),0);
  }finally{await context.close()}
});

// The same shared motion on the spectator match page and the tournament court cards.
for(const [name,path,selector,expected] of [
  ["match page","/match.html?id=m1",'[data-score-key="match:m1:0:A"]',"match:m1:0:A=4"],
  ["tournament court card","/tournament.html?id=t1",'[data-score-key="tour:m1:live:0:0"]',"tour:m1:live:0:0=4"]
])test(name+": only the scoring side rolls and flashes, never on first paint",async()=>{
  const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:"block"});
  try{
    const page=await context.newPage();
    let current=mkState([3,2],[7,9]);
    await page.route("**/api/public/state",r=>r.fulfill({json:current}));
    await page.goto(base+path,{waitUntil:"domcontentloaded"});
    await page.waitForSelector(selector,{state:"attached"});
    await page.waitForTimeout(400);
    assert.equal(await page.evaluate(()=>document.querySelectorAll("[data-score-key].is-tick,.is-scored").length),0);
    // The flash classes only live for 760ms: record them in the page, at the moment of the DOM change,
    // so a slow poll on a busy machine cannot miss them.
    await page.evaluate(sel=>{new MutationObserver((_,o)=>{
      if(document.querySelector(sel)?.textContent!=="4")return;
      o.disconnect();
      window.__scoreInfo={
        ticked:[...document.querySelectorAll("[data-score-key].is-tick")].map(e=>e.dataset.scoreKey+"="+e.textContent),
        scored:document.querySelectorAll(".is-scored").length
      };
    }).observe(document.body,{childList:true,subtree:true,characterData:true,attributes:true})},selector);
    current=mkState([4,2],[7,9]);
    await page.evaluate(()=>document.dispatchEvent(new Event("visibilitychange")));
    // tournament.js refreshes from the socket or on reload of state; match.js on resume
    const info=await (await page.waitForFunction(()=>window.__scoreInfo,null,{timeout:20000})).jsonValue();
    assert.deepEqual(info,{ticked:[expected],scored:1});
  }finally{await context.close()}
});
