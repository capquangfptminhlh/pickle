// Running score strip on the tournament page (the home page lists live matches itself): live + just finished matches only,
// hidden when there are none, decorative, pauses on hidden tab and stays still with reduced motion.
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
      const full=resolve(root,"."+(pathname==="/"?"/index.html":pathname));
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

const state=matches=>({
  tournaments:[{id:"t1",name:"Giải thử",publicVisible:true,status:"live"}],
  divisions:[{id:"d1",tournamentId:"t1",name:"Đôi nam",scoringMode:"rally"}],
  courts:[{id:"c1",tournamentId:"t1",name:"Sân 1",active:true,sortOrder:1}],
  teams:[{id:"a",name:"Minh / Anh"},{id:"b",name:"Hà / Nam"}],players:[],teamPlayers:{},audit:[],
  matches:matches.map((m,i)=>({id:"m"+i,divisionId:"d1",courtId:"c1",a:"a",b:"b",stage:"Vòng bảng",current:[0,0],sets:[],...m}))
});
const running=[{status:"live",current:[7,5]},{status:"done",sets:[[11,9]],completedAt:new Date().toISOString()}];
const idle=[{status:"paused",courtState:"paused",current:[3,2]},{status:"done",sets:[[11,4]],completedAt:"2020-01-01T00:00:00Z"},{status:"scheduled"}];

async function open(path,matches,options={}){
  const ctx=await browser.newContext({viewport:{width:390,height:800},serviceWorkers:"block",...options});
  const page=await ctx.newPage();
  await page.route("**/api/public/state",r=>r.fulfill({json:state(matches)}));
  await page.goto(base+path,{waitUntil:"load"});
  return {ctx,page};
}

test("home page has no ticker: live matches have their own section",async()=>{
  const {ctx,page}=await open("/index.html",running);
  try{
    await page.locator("#publicMatches .public-match").waitFor();
    assert.equal(await page.locator("#scoreTicker").count(),0);
  }finally{await ctx.close()}
});

for(const path of ["/tournament.html?id=t1"]){
  test(`${path}: ticker shows live and just finished scores`,async()=>{
    const {ctx,page}=await open(path,running);
    try{
      const ticker=page.locator("#scoreTicker");
      await ticker.waitFor();
      const items=await ticker.locator(".ds-ticker__half").first().locator(".ds-ticker__sc").allTextContents();
      assert.deepEqual(items.slice(0,2),["7 – 5","11 – 9"]);
      assert.equal(await ticker.getAttribute("aria-hidden"),"true");
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,"no page overflow");
      await page.evaluate(()=>{Object.defineProperty(document,"hidden",{configurable:true,get:()=>true});document.dispatchEvent(new Event("visibilitychange"))});
      assert.equal(await ticker.locator(".ds-ticker__track").evaluate(n=>getComputedStyle(n).animationPlayState),"paused");
    }finally{await ctx.close()}
  });
  test(`${path}: ticker stays hidden with nothing running`,async()=>{
    const {ctx,page}=await open(path,idle);
    try{
      await page.waitForLoadState("networkidle");
      assert.equal(await page.locator("#scoreTicker").isVisible(),false);
    }finally{await ctx.close()}
  });
}

test("reduced motion: ticker does not move",async()=>{
  const {ctx,page}=await open("/tournament.html?id=t1",running,{reducedMotion:"reduce"});
  try{
    await page.locator("#scoreTicker").waitFor();
    assert.equal(await page.locator(".ds-ticker__track").evaluate(n=>getComputedStyle(n).animationName),"none");
  }finally{await ctx.close()}
});
