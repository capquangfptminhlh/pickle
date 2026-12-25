// Mobile public pages must expose exactly ONE bottom navigation (visible + in the accessibility tree).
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

for(const path of ["/","/tournament.html","/ranking.html","/player.html","/about.html"]){
  test(`only one bottom nav is visible and exposed on mobile: ${path}`,async()=>{
    const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:"block"});
    try{
      const page=await context.newPage();
      await page.goto(base+path,{waitUntil:"domcontentloaded"});
      await page.waitForTimeout(600);
      const docks=await page.evaluate(()=>[...document.querySelectorAll(".public-mobile-dock,.arena-public-dock")].map(el=>{
        const s=getComputedStyle(el),r=el.getBoundingClientRect();
        return {cls:el.className,shown:s.display!=="none"&&s.visibility!=="hidden"&&r.width>0&&r.height>0,hidden:!!el.closest("[aria-hidden='true'],[hidden],[inert]")};
      }));
      const exposed=docks.filter(d=>d.shown&&!d.hidden);
      assert.equal(exposed.length,1,path+" must expose exactly one bottom nav, got "+JSON.stringify(docks));
      assert.equal(docks.length,1,path+" must not keep a second (covered) dock in the DOM: "+JSON.stringify(docks));
    }finally{await context.close()}
  });
}
