// Page and section titles (h1, h2) and top menus on every root page use the self-hosted italic Barlow Condensed
// 800/900, and its Latin and Vietnamese faces really load (no system fallback). On public pages, smaller
// headings, buttons and status chips are upright body text that is never forced to uppercase; the work tools
// (admin, referee, Open Play referee, legacy import) keep the display face on those too.
import assert from "node:assert/strict";
import {before,after,test} from "node:test";
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {readdirSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {resolve,extname} from "node:path";
import {chromium} from "playwright";

const root=fileURLToPath(new URL("../",import.meta.url));
let browser,server,base;
before(async()=>{
  server=createServer(async(req,res)=>{
    try{
      const p=new URL(req.url,"http://x").pathname;
      if(p.startsWith("/api/")||p==="/socket.io/socket.io.js"){res.writeHead(p.startsWith("/api/")?503:200).end("{}");return}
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

for(const file of readdirSync(root).filter(f=>f.endsWith(".html"))){
  test(`italic display font: /${file}`,async()=>{
    // Scripts off: the static markup is what is checked, without redirects to the login page.
    const ctx=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:"block",javaScriptEnabled:false});
    try{
      const page=await ctx.newPage();
      await page.goto(`${base}/${file}`,{waitUntil:"load"});
      const r=await page.evaluate(async()=>{
        const sample="Nguyễn Trọng Tài ĐƯỜNG ĐẾN CHỨC VÔ ĐỊCH 0123456789",faces=[];
        for(const weight of [800,900])faces.push(...await document.fonts.load(`italic ${weight} 32px "Barlow Condensed"`,sample));
        const wrong=[];let checked=0;
        const work=document.body.matches(".admin-sport,.referee-arena,.op-referee-page,.legacy-screen");
        // Camera buttons are drawn by script from live data; add one of each where their stylesheet is linked.
        if(document.querySelector('link[href*="court-camera.css"]'))for(const cls of ["court-camera-btn","tv-camera","camera-close"])
          document.body.insertAdjacentHTML("beforeend",'<button type="button" class="'+cls+'">📹 Xem trực tiếp</button>');
        for(const el of document.querySelectorAll("h1,h2,h3,.btn,.mini,.ds-btn,.badge,.ds-chip,.op-chip,.op-btn,.ref-btn,.public-nav nav a,.court-camera-btn,.tv-camera,.camera-close,.op-nav a,.board-brand strong,.match-topbar .brand b")){
          if(!el.textContent.trim())continue;
          const s=getComputedStyle(el);checked++;
          if(!work&&!el.matches("h1,h2,.public-nav nav a,.op-nav a,.match-topbar .brand b")){
            if(s.fontStyle!=="normal"||s.textTransform!=="none"||s.fontFamily.startsWith('"Barlow Condensed"'))wrong.push(`${el.tagName}.${el.className} "${el.textContent.trim().slice(0,30)}" should be plain text: ${s.fontStyle} ${s.textTransform}`);
            continue;
          }
          if(!s.fontFamily.startsWith('"Barlow Condensed"')||s.fontStyle!=="italic"||Number(s.fontWeight)<800)wrong.push(`${el.tagName}.${el.className} "${el.textContent.trim().slice(0,30)}" ${s.fontStyle} ${s.fontWeight} ${s.fontFamily.slice(0,30)}`);
        }
        return {faces:faces.map(f=>[f.style,f.status]),wrong,checked};
      });
      assert.ok(r.faces.length>=4&&r.faces.every(([style,status])=>style==="italic"&&status==="loaded"),"italic Latin and Vietnamese faces load: "+JSON.stringify(r.faces));
      assert.ok(r.checked>0,"something to check");
      assert.deepEqual(r.wrong,[]);
    }finally{await ctx.close()}
  });
}
