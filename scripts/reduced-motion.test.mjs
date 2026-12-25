// prefers-reduced-motion: reduce => no decorative animation/transition on any page, content shown at once.
// Also guards the sliding menu underline (motion on by default).
import assert from "node:assert/strict";
import {before,after,test} from "node:test";
import {createServer} from "node:http";
import {readFile,readdir} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {resolve,extname} from "node:path";
import {chromium} from "playwright";

const root=fileURLToPath(new URL("../",import.meta.url));
const pages=[];
for(const dir of ["","preview/"])for(const f of await readdir(resolve(root,dir||".")))if(f.endsWith(".html"))pages.push("/"+dir+f);
let browser,server,base;
before(async()=>{
  server=createServer(async(req,res)=>{
    try{
      const p=new URL(req.url,"http://x").pathname;
      if(p.startsWith("/api/")||p==="/socket.io/socket.io.js"){res.writeHead(p.startsWith("/api/")?503:200).end(p.startsWith("/api/")?"{}":"");return}
      const full=resolve(root,"."+p);if(!full.startsWith(root)){res.writeHead(403).end();return}
      res.setHeader("Content-Type",({".js":"application/javascript",".html":"text/html",".css":"text/css",".svg":"image/svg+xml",".woff2":"font/woff2"})[extname(full)]||"application/octet-stream");
      res.end(await readFile(full));
    }catch{res.writeHead(404).end()}
  });
  await new Promise(d=>server.listen(0,"127.0.0.1",d));
  base=`http://127.0.0.1:${server.address().port}`;
  browser=await chromium.launch({headless:true});
});
after(async()=>{await browser?.close();if(server)await new Promise(d=>server.close(d))});

// Every element and pseudo element, plus a probe carrying the loudest inline animation/transition.
function moving(){
  const probe=document.createElement("div");
  probe.className="badge live ds-chip ds-chip--live is-scored";
  probe.style.cssText="animation:ds-pulse 9s infinite;transition:all 9s";
  probe.textContent="LIVE";document.body.appendChild(probe);
  const out=[];
  for(const el of document.querySelectorAll("*"))for(const pseudo of [null,"::before","::after"]){
    const s=getComputedStyle(el,pseudo);
    const animated=s.animationName!=="none",transitions=s.transitionDuration.split(",").some(v=>parseFloat(v)>0);
    if(animated||transitions)out.push(el.tagName+"."+el.className+(pseudo||"")+" "+(animated?s.animationName:"transition"));
  }
  return {out:out.slice(0,8),running:document.getAnimations().filter(a=>a.playState==="running").length};
}

for(const path of pages){
  test(`reduced motion leaves nothing animating: ${path}`,async()=>{
    const context=await browser.newContext({viewport:{width:1280,height:800},reducedMotion:"reduce",serviceWorkers:"block"});
    try{
      const page=await context.newPage();
      await page.goto(base+path,{waitUntil:"load"});
      await page.waitForTimeout(400);
      const r=await page.evaluate(moving);
      assert.deepEqual(r.out,[],path);
      assert.equal(r.running,0,path+" has running animations");
      const faded=await page.evaluate(()=>[...document.querySelectorAll(".ds-reveal,main h1")].filter(el=>el.getClientRects().length&&Number(getComputedStyle(el).opacity)<1).length);
      assert.equal(faded,0,path+" content must show in its final state");
    }finally{await context.close()}
  });
}

test("menu underline slides to the hovered item and returns to the current page",async()=>{
  const context=await browser.newContext({viewport:{width:1280,height:800},serviceWorkers:"block"});
  try{
    const page=await context.newPage();
    await page.goto(base+"/ranking.html",{waitUntil:"load"});
    await page.locator(".public-nav .ds-nav__ink").waitFor({state:"attached"});
    const under=sel=>page.waitForFunction(sel=>{
      const ink=document.querySelector(".public-nav .ds-nav__ink").getBoundingClientRect(),a=document.querySelector(sel).getBoundingClientRect();
      return Math.abs((ink.left+ink.width/2)-(a.left+a.width/2))<6&&Math.abs(ink.width-(a.width-24))<8;
    },sel,{timeout:4000});
    await under(".public-nav nav a[aria-current]");
    await page.locator(".public-nav nav a").first().hover();
    await under(".public-nav nav a:first-of-type");
    await page.mouse.move(5,600);
    await under(".public-nav nav a[aria-current]");
  }finally{await context.close()}
});
