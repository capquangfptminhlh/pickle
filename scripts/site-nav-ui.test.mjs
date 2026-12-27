// Điều hướng công khai: cùng mục, cùng thứ tự, cùng đích trên mọi trang; Open Play chỉ hiện khi có buổi mở.
import assert from "node:assert/strict";
import {before,after,test} from "node:test";
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {resolve,extname} from "node:path";
import {chromium} from "playwright";
import worker from "../cloudflare/src/index.js";
import {scoringFixture} from "../cloudflare/tests/helpers/scoring-fixture.mjs";

const root=fileURLToPath(new URL("../",import.meta.url));
let browser,server,base,fixture;
before(async()=>{
  fixture=await scoringFixture();
  fixture.db.exec(`UPDATE tournaments SET public_visible=1,status='live',name='Giải thử điều hướng' WHERE id='tour';
    UPDATE matches SET status='live' WHERE id='match';
    INSERT INTO players(id,full_name,rating) VALUES('p1','Người Chơi Thử',3.2);`);
  server=createServer(async(req,res)=>{
    try{
      const pathname=new URL(req.url,"http://localhost").pathname;
      if(pathname==="/socket.io/socket.io.js"||pathname==="/assets/pwa.js"){res.setHeader("Content-Type","application/javascript");res.end("");return}
      const full=resolve(root,"."+(pathname==="/"?"/index.html":pathname==="/login"?"/login.html":pathname));
      if(!full.startsWith(root)){res.writeHead(403).end();return}
      res.setHeader("Content-Type",({".js":"application/javascript",".mjs":"application/javascript",".html":"text/html",".css":"text/css",".svg":"image/svg+xml"})[extname(full)]||"application/octet-stream");
      res.end(await readFile(full));
    }catch{res.writeHead(404).end()}
  });
  await new Promise(done=>server.listen(0,"127.0.0.1",done));
  base=`http://127.0.0.1:${server.address().port}`;
  browser=await chromium.launch({headless:true});
});
after(async()=>{await browser?.close();if(server)await new Promise(done=>server.close(done))});

const PAGES=["/","/tournament.html?id=tour","/match.html?id=match","/ranking.html","/player.html?id=p1","/about.html",
  "/court-board.html?tournament=tour","/court-timeline.html?tournament=tour","/register.html?division=division","/registration.html",
  "/submit-tournament.html","/login.html","/checkin.html","/open-play-discover.html","/open-play.html"];
const BASE_ITEMS=[["Trang chủ","/"],["Giải đấu","/#tournaments"],["Xếp hạng","/ranking.html"],["Tài khoản","/login"]];
const OPEN_ITEMS=[BASE_ITEMS[0],BASE_ITEMS[1],["Open Play","/open-play-discover.html"],BASE_ITEMS[2],BASE_ITEMS[3]];
const CURRENT={"/":"Trang chủ","/ranking.html":"Xếp hạng","/player.html?id=p1":"Xếp hạng","/login.html":"Tài khoản","/checkin.html":"Tài khoản","/about.html":"Trang chủ"};

async function withPage(viewport,run){
  const context=await browser.newContext({viewport,serviceWorkers:"block",reducedMotion:"reduce"});
  try{
    const page=await context.newPage();
    await page.route("**/api/**",async route=>{
      const req=route.request();
      const res=await worker.fetch(new Request(req.url(),{method:req.method(),headers:req.headers(),...(req.postData()?{body:req.postData()}:{})}),fixture.env);
      await route.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:await res.text()});
    });
    await page.route(/^https:\/\//,route=>route.abort());
    await run(page);
  }finally{await context.close()}
}
const open=async(page,path)=>{
  await page.goto(base+path,{waitUntil:"domcontentloaded"});
  await page.waitForFunction(()=>window.PickleSiteNav);
  await page.evaluate(()=>window.PickleSiteNav.ready);
};
const visibleNavs=page=>page.evaluate(()=>[...document.querySelectorAll("nav[data-site-nav]")]
  .filter(nav=>nav.getClientRects().length&&getComputedStyle(nav).visibility!=="hidden")
  .map(nav=>({kind:nav.dataset.siteNav,items:[...nav.querySelectorAll("a")].map(a=>{
    const box=a.getBoundingClientRect();
    return {label:a.textContent.trim(),href:a.getAttribute("href"),current:a.getAttribute("aria-current"),w:box.width,h:box.height};
  })})));

async function checkPage(page,path,width,expected,current){
  const navs=await visibleNavs(page),label=width+" "+path;
  assert.equal(navs.length,1,label+": phải thấy đúng một thanh điều hướng");
  assert.equal(navs[0].kind,width<=760?"dock":"top",label);
  assert.deepEqual(navs[0].items.map(i=>[i.label,i.href]),expected,label);
  const marked=navs[0].items.filter(i=>i.current);
  assert.equal(marked.length,1,label+": đúng một mục aria-current");
  assert.equal(marked[0].current,"page",label);
  assert.equal(marked[0].label,current,label);
  for(const item of navs[0].items)assert.ok(item.w>=43.9&&item.h>=43.9,label+": vùng chạm "+item.label+" "+item.w+"x"+item.h);
  const internal=await page.locator("nav a").evaluateAll(links=>links.filter(a=>a.getClientRects().length)
    .map(a=>a.textContent.trim()+" "+a.getAttribute("href")));
  for(const link of internal)assert.doesNotMatch(link,/điều hành|trọng tài|BTC|đăng giải|open-play-admin|open-play-referee|referee\.html|admin\.html|submit-tournament/i,label);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),label+": tràn ngang");
}

for(const viewport of [{width:320,height:700},{width:390,height:844},{width:768,height:1024},{width:1440,height:900}]){
  test(`điều hướng giống hệt nhau trên mọi trang công khai @${viewport.width}`,async()=>{
    await withPage(viewport,async page=>{
      for(const path of PAGES){
        await open(page,path);
        await checkPage(page,path,viewport.width,BASE_ITEMS,CURRENT[path]||(path.startsWith("/open-play")?"Trang chủ":"Giải đấu"));
      }
    });
  });
}

test("link Tìm buổi Open Play đủ lớn để bấm",async()=>{
  await withPage({width:390,height:844},async page=>{
    await open(page,"/open-play.html");
    const box=await page.locator(".op-actions a[href='open-play-discover.html']").boundingBox();
    assert.ok(box.height>=43.9,"cao "+box.height);
  });
});

test("#tournaments trên trang chủ đánh dấu mục Giải đấu",async()=>{
  await withPage({width:390,height:844},async page=>{
    await open(page,"/#tournaments");
    await checkPage(page,"/#tournaments",390,BASE_ITEMS,"Giải đấu");
  });
});

test("không lấy được danh sách buổi chơi thì coi như không có",async()=>{
  await withPage({width:390,height:844},async page=>{
    await page.route("**/api/open-play/public/sessions",route=>route.fulfill({status:500,contentType:"application/json",body:"{}"}));
    await open(page,"/ranking.html");
    await checkPage(page,"/ranking.html",390,BASE_ITEMS,"Xếp hạng");
  });
});

test("tạo một buổi mở bằng API quản trị thì mục Open Play xuất hiện sau khi tải lại",async()=>{
  const call=async(method,path,body)=>{
    const res=await worker.fetch(new Request("https://test.invalid"+path,{method,headers:{Authorization:"Bearer "+fixture.tokens.admin,"Content-Type":"application/json"},body:JSON.stringify(body)}),fixture.env);
    const data=await res.json();
    assert.ok(res.ok,method+" "+path+" "+res.status+" "+JSON.stringify(data));
    return data;
  };
  await withPage({width:390,height:844},async page=>{
    await open(page,"/");
    assert.equal(await page.locator('nav[data-site-nav] a[data-nav="openplay"]').count(),0);
    assert.equal(await page.locator("#homeOpenPlay").isVisible(),false,"no Open Play button without a session");
    const created=await call("POST","/api/open-play/sessions",{title:"Buổi thử tối thứ Hai",startsAt:new Date(Date.now()+3*86400000).toISOString()});
    const id=created.id||created.session?.id;
    await call("PATCH","/api/open-play/sessions/"+id,{selfSignupEnabled:true});
    await page.reload();
    await open(page,"/");
    await checkPage(page,"/",390,OPEN_ITEMS,"Trang chủ");
    await page.locator("#homeOpenPlay").waitFor({state:"visible"});
    assert.equal(await page.locator("#homeOpenPlay").getAttribute("href"),"/open-play-discover.html");
    for(const path of ["/tournament.html?id=tour","/open-play-discover.html","/match.html?id=match"]){
      await open(page,path);
      await checkPage(page,path,390,OPEN_ITEMS,path.startsWith("/open-play")?"Open Play":"Giải đấu");
    }
  });
});
