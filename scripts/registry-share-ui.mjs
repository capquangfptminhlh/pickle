#!/usr/bin/env node
// Link previews, "Chia sẻ" and result pictures against a real local Worker
// (`wrangler dev --local`), in a real browser.
//
//   UI_BASE_URL=http://127.0.0.1:8787 node scripts/registry-share-ui.mjs
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {mkdir,readFile} from "node:fs/promises";
import {resolve,dirname} from "node:path";
import {fileURLToPath} from "node:url";

const require=createRequire(import.meta.url);
const {chromium}=require("playwright");
const root=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const artifacts=resolve(root,"ui-artifacts/share-ui");
await mkdir(artifacts,{recursive:true});
const base=(process.env.UI_BASE_URL||process.env.PICKLE_CF_TEST_URL||"http://127.0.0.1:8787").replace(/\/$/,"");
if(!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(base+"/"))throw Error("This suite writes data: local Worker only, got "+base);
// Addresses in tags are the public site's (PUBLIC_APP_URL); wrangler dev also presents requests as that host.
const SITE="https://pickleup.vn";
const email=process.env.ADMIN_EMAIL||"admin@pickle.test",password=process.env.ADMIN_PASSWORD||"cloudflare-test-password-123";

// ------------------------------------------------------------------ seed
async function api(path,{method="GET",token,body}={}){
  const headers={};if(token)headers.Authorization="Bearer "+token;if(body!==undefined)headers["Content-Type"]="application/json";
  const r=await fetch(base+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});
  const text=await r.text();
  if(!r.ok)throw Error(method+" "+path+" -> "+r.status+" "+text.slice(0,300));
  return JSON.parse(text);
}
const token=(await api("/api/auth/login",{method:"POST",body:{email,password}})).token;
const stamp=Date.now().toString(36);
// Exactly 60 characters or more, three players, Vietnamese diacritics.
const TEAMS=[
  "PHƯƠNG MINH NGUYỄN / NẤM TRẦN THỊ / HOA XƯƠNG RỒNG BÌNH LỢI A",
  "ĐẶNG HOÀNG KHÁNH VÂN / LÝ QUỲNH NHƯ / VÕ THỊ NGỌC ÁNH TUYẾT B",
  "BÙI THANH TÙNG DƯƠNG / HUỲNH NHẬT QUANG / ĐỖ PHƯỚC THỊNH CỰ C",
  "SIÊUDÀIKHÔNGCÓKHOẢNGTRẮNGNÀOCẢĐỂKIỂMTRAXUỐNGDÒNGTHEOKÝTỰDDDDD"
];
for(const name of TEAMS)assert.ok(name.length>=60,name);

let imports=0;
async function tournament(name,{publicVisible=true,divisionName="Đôi nam nữ mở rộng"}={}){
  const tour=await api("/api/tournaments",{method:"POST",token,body:{name,venue:"Cụm sân Bình Lợi",startAt:"2026-10-10T01:00:00Z",format:"single_elimination",divisionName,stageRulesEnabled:false}});
  await api("/api/tournaments/"+tour.id,{method:"PATCH",token,body:{status:"live",publicVisible}});
  const division=(await api("/api/admin/state",{token})).divisions.find(d=>d.tournamentId===tour.id);
  const roster=(await api("/api/import/players",{method:"POST",token,body:{rows:TEAMS.flatMap((_,i)=>[1,2].map(n=>({fullName:"VĐV "+i+"."+n+" "+stamp+" "+(++imports),gender:n===1?"male":"female",rating:3})))}})).ids;
  for(const [i,team] of TEAMS.entries())await api("/api/divisions/"+division.id+"/teams",{method:"POST",token,body:{name:team,seed:i+1,playerIds:[roster[i*2],roster[i*2+1]]}});
  await api("/api/divisions/"+division.id+"/generate-bracket",{method:"POST",token,body:{}});
  const matches=async()=>(await api("/api/admin/state",{token})).matches.filter(m=>m.divisionId===division.id);
  return {id:tour.id,matches};
}
const score=(m,sets)=>api("/api/matches/"+m.id+"/quick-score",{method:"POST",token,body:{sets,expectedVersion:m.version}});
const playable=list=>list.filter(m=>m.a!=="TBD"&&m.b!=="TBD"&&m.status!=="done");

const HOSTILE='Giải "Vô địch" <b>&\'mở rộng\'</b></script> '+stamp;
const champ=await tournament(HOSTILE);
const [semi1,semi2]=playable(await champ.matches());
await score(semi1,[[11,7],[9,11],[11,5]]);
await api("/api/matches/"+semi2.id+"/special-result",{method:"POST",token,body:{winnerTeamId:semi2.a,reason:"retired",expectedVersion:semi2.version}});
const final=playable(await champ.matches())[0];
await score(final,[[11,8],[11,9]]);
const running=await tournament("Giải đang đấu "+stamp);
const [doneSemi,openSemi]=playable(await running.matches());
await score(doneSemi,[[11,3],[11,4]]);
const hidden=await tournament("Giải Bí Mật "+stamp,{publicVisible:false});
// A long tournament and division name push the champion card towards the footer.
const wordy=await tournament("Giải Pickleball Các Câu Lạc Bộ Thành Phố Mở Rộng Tranh Cúp Mùa Xuân Lần 2 "+stamp,
  {divisionName:"Đôi nam nữ mở rộng trình độ 3.5 trở xuống dành cho câu lạc bộ phong trào"});
for(const m of playable(await wordy.matches()))await score(m,[[11,7],[9,11],[11,5]]);
const wordyFinal=playable(await wordy.matches())[0];
await score(wordyFinal,[[11,8],[9,11],[15,13]]);
const player=(await api("/api/import/players",{method:"POST",token,body:{rows:[{fullName:"NGUYỄN HOÀNG PHƯƠNG MINH KHÁNH VÂN THỊ NGỌC ÁNH TUYẾT "+stamp,gender:"female",rating:3.5}]}})).ids[0];
const playerName="NGUYỄN HOÀNG PHƯƠNG MINH KHÁNH VÂN THỊ NGỌC ÁNH TUYẾT "+stamp;

// ------------------------------------------------------------------ browser
const browser=await chromium.launch({headless:true});
let checks=0;
const ok=(value,message)=>{assert.ok(value,message);checks++};
const equal=(a,b,message)=>{assert.deepEqual(a,b,message);checks++};

async function open(path,{width=390,shareMode="none",canShareFiles=false}={}){
  const context=await browser.newContext({viewport:{width,height:width<760?844:900},serviceWorkers:"block",reducedMotion:"reduce",acceptDownloads:true});
  await context.grantPermissions(["clipboard-read","clipboard-write"],{origin:base});
  await context.addInitScript(([mode,files])=>{
    window.__shared=[];window.__violations=[];
    document.addEventListener("securitypolicyviolation",e=>window.__violations.push(e.violatedDirective+" "+e.blockedURI));
    const share=mode==="none"?undefined:async data=>{
      window.__shared.push({...data,files:data.files?.map(f=>({name:f.name,type:f.type,size:f.size}))});
      if(mode==="cancel")throw new DOMException("cancelled","AbortError");
    };
    Object.defineProperty(navigator,"share",{value:share,configurable:true});
    Object.defineProperty(navigator,"canShare",{value:files?()=>true:undefined,configurable:true});
  },[shareMode,canShareFiles]);
  const page=await context.newPage(),errors=[],external=[];
  page.on("pageerror",e=>errors.push(e.message));
  // Other suites sharing this database store player avatars on the example.com placeholder host; the
  // ranking page loads those as data. Every other off-site request (scripts, SDKs, fonts, beacons) fails.
  const seededAvatar=r=>r.resourceType()==="image"&&r.url().startsWith("https://example.com/");
  page.on("request",r=>{const u=r.url();if(!u.startsWith(base+"/")&&!u.startsWith(base.replace("http","ws"))&&!/^(data|blob):/.test(u)&&!seededAvatar(r))external.push(u)});
  await page.route(u=>!u.href.startsWith(base),route=>route.fulfill({status:204,body:""}));
  await page.goto(base+path,{waitUntil:"load"});
  return {context,page,errors,external};
}
const overflow=page=>page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);

const PAGES=[
  {name:"tournament",path:"/tournament.html?id="+champ.id+"&utm_source=x",canonical:"/tournament.html?id="+champ.id,title:HOSTILE,ready:p=>p.waitForFunction(()=>document.querySelector("#tourName")?.textContent!=="Đang tải...")},
  {name:"match",path:"/match.html?id="+semi1.id,canonical:"/match.html?id="+semi1.id,title:null,ready:p=>p.locator("#matchCard").waitFor()},
  {name:"player",path:"/player.html?id="+player,canonical:"/player.html?id="+player,title:playerName,ready:p=>p.waitForFunction(()=>document.querySelector("#playerName")?.textContent!=="Đang tải...")},
  {name:"ranking",path:"/ranking.html?from=zalo",canonical:"/ranking.html",title:"Bảng xếp hạng",ready:p=>p.locator("#rankingRows > *").first().waitFor()}
];

try{
  // ---------------- tags as a browser parses them, on the real asset server
  {
    const {context,page}=await open("/about.html");
    const read=path=>page.evaluate(async path=>{
      const response=await fetch(path,{cache:"no-store"}),doc=new DOMParser().parseFromString(await response.text(),"text/html");
      const meta=key=>[...doc.querySelectorAll('meta[property="'+key+'"],meta[name="'+key+'"]')].map(m=>m.content);
      return {status:response.status,csp:response.headers.get("content-security-policy"),title:[...doc.querySelectorAll("head>title")].map(t=>t.textContent),
        og:meta("og:title"),description:meta("og:description"),image:meta("og:image"),robots:meta("robots"),
        canonical:[...doc.querySelectorAll('link[rel="canonical"]')].map(l=>l.href),bold:doc.querySelectorAll("head b").length,
        ld:[...doc.querySelectorAll('script[type="application/ld+json"]')].map(s=>JSON.parse(s.textContent))};
    },path);
    const tags=await read("/tournament.html?id="+champ.id);
    equal(tags.og,[HOSTILE]);equal(tags.title,[HOSTILE]);equal(tags.canonical,[SITE+"/tournament.html?id="+champ.id]);
    ok(tags.description[0].includes("10/10/2026")&&tags.description[0].includes("Cụm sân Bình Lợi")&&tags.description[0].includes("Vô địch: "),tags.description[0]);
    equal(tags.bold,0,"a name must not create elements");equal(tags.ld[0].name,HOSTILE);equal(tags.ld[0]["@type"],"SportsEvent");
    ok(tags.image[0].startsWith(SITE+"/"),tags.image[0]);
    const image=await fetch(base+new URL(tags.image[0]).pathname);equal([image.status,image.headers.get("content-type")],[200,"image/png"]);
    equal((await read("/tournament?id="+champ.id)).og,[HOSTILE],"clean URL");
    const match=await read("/match.html?id="+semi1.id);
    ok(match.og[0].includes(" 11–7, 9–11, 11–5 ")||match.og[0].includes(" 7–11, 11–9, 5–11 "),match.og[0]);
    for(const path of ["/tournament.html?id="+hidden.id,"/tournament.html?id=%27%22%3E%3Cscript%3E","/match.html?id="+"z".repeat(5000)]){
      const generic=await read(path);
      equal(generic.status,200,path);equal(generic.robots.length,1,path);ok(/noindex/.test(generic.robots[0]),path);
      ok(!JSON.stringify(generic).includes("Bí Mật"),path);
    }
    // The camera CSP of the three camera pages survives the rewrite; nothing was relaxed.
    for(const path of ["/tournament.html","/match.html","/court-board.html"])ok((await read(path)).csp?.includes("frame-src https://www.youtube-nocookie.com"),path);
    const robots=await (await fetch(base+"/robots.txt")).text(),sitemap=await (await fetch(base+"/sitemap.xml")).text();
    ok(robots.includes("Sitemap: "+SITE+"/sitemap.xml"),robots);
    ok(sitemap.includes("/tournament.html?id="+champ.id)&&!sitemap.includes(hidden.id),"sitemap lists public tournaments only");
    await context.close();
  }

  // ---------------- share button
  for(const width of [320,390,1440])for(const spec of PAGES){
    const label=spec.name+" @"+width;
    // With a system share sheet.
    let view=await open(spec.path,{width,shareMode:"ok"});
    await spec.ready(view.page);
    const button=view.page.getByRole("button",{name:/^chia sẻ$/i});
    await button.waitFor();
    ok((await button.boundingBox()).height>=43.5,label+" touch target");
    ok(await overflow(view.page)<=1,label+" overflow");
    await view.page.screenshot({path:resolve(artifacts,spec.name+"-"+width+".png")});
    await button.click();
    const [data]=await view.page.evaluate(()=>window.__shared);
    equal(data.url,SITE+spec.canonical,label);
    if(spec.title)equal(data.title,spec.title,label);else ok(data.title.includes(" vs "),label+" "+data.title);
    ok(data.text.includes(data.title),label);
    equal(await view.page.locator("dialog.share-dialog").count(),0,label);
    equal(view.errors,[],label);equal(view.external,[],label+" no request leaves the site");
    equal(await view.page.evaluate(()=>window.__violations),[],label+" CSP");
    await view.context.close();

    // Closing the system sheet is not an error.
    view=await open(spec.path,{width,shareMode:"cancel"});
    await spec.ready(view.page);
    await view.page.getByRole("button",{name:/^chia sẻ$/i}).click();
    equal(await view.page.locator("dialog.share-dialog").count(),0,label+" cancel");
    equal(view.errors,[],label);
    await view.context.close();

    // Without it: dialog, keyboard only.
    view=await open(spec.path,{width});
    await spec.ready(view.page);
    const share=view.page.locator("[data-share]");
    await share.focus();await view.page.keyboard.press("Enter");
    const dialog=view.page.getByRole("dialog",{name:/chia sẻ/i});
    await dialog.waitFor();
    ok(await overflow(view.page)<=1,label+" overflow with dialog");
    const box=await dialog.boundingBox();ok(box.x>=0&&box.x+box.width<=width,label+" dialog fits");
    equal(await dialog.getByRole("link",{name:/facebook/i}).getAttribute("href"),"https://www.facebook.com/sharer/sharer.php?u="+encodeURIComponent(SITE+spec.canonical),label);
    equal(await dialog.getByRole("link",{name:/facebook/i}).getAttribute("rel"),"noopener");
    await view.page.evaluate(()=>navigator.clipboard.writeText("trước"));
    await view.page.keyboard.press("Enter"); // focus starts on "Sao chép link"
    await view.page.locator(".share-status",{hasText:"Đã sao chép"}).waitFor();
    equal(await view.page.locator(".share-status").getAttribute("aria-live"),"polite");
    equal(await view.page.evaluate(()=>navigator.clipboard.readText()),SITE+spec.canonical,label+" clipboard");
    if(spec.name==="tournament")await view.page.screenshot({path:resolve(artifacts,"dialog-"+width+".png")});
    await view.page.keyboard.press("Escape");
    await dialog.waitFor({state:"hidden"});
    await view.page.waitForFunction(()=>document.activeElement?.matches("[data-share]"));
    equal(view.errors,[],label);equal(view.external,[],label);
    await view.context.close();
    console.log("share ok",label);
  }

  // ---------------- result pictures
  const pngSize=buffer=>[buffer.readUInt32BE(16),buffer.readUInt32BE(20)];
  async function download(page,button,name){
    const [event]=await Promise.all([page.waitForEvent("download"),button.click()]);
    const target=resolve(artifacts,name);await event.saveAs(target);
    const bytes=await readFile(target);
    equal(bytes.subarray(1,4).toString(),"PNG");equal(pngSize(bytes),[1080,1350],name);
    ok(bytes.length>20000,name+" is not blank");
    return event.suggestedFilename();
  }
  // Every text box lies inside the picture and its allowed width, and is really painted.
  async function inspect(page,build,label){
    const result=await page.evaluate(async build=>{
      const state=await window.PickleAPI.publicState();
      const data=build.match?window.PickleResultCard.matchData(state,build.match):window.PickleResultCard.champions(state,build.tournament)[0];
      const {canvas,boxes}=await window.PickleResultCard.draw(data);
      const ctx=canvas.getContext("2d"),measure=document.createElement("canvas").getContext("2d");
      return boxes.map(b=>{
        const x=Math.max(0,Math.floor(b.x)),y=Math.max(0,Math.floor(b.y));
        const pixels=ctx.getImageData(x,y,Math.max(1,Math.ceil(b.width)),b.height).data;
        const count=new Map();
        for(let i=0;i<pixels.length;i+=4){const key=(pixels[i]>>4)+","+(pixels[i+1]>>4)+","+(pixels[i+2]>>4);count.set(key,(count.get(key)||0)+1)}
        const sorted=[...count.values()].sort((a,b)=>b-a),total=pixels.length/4;
        return {...b,painted:(total-sorted[0])/total};
      });
    },build);
    for(const b of result){
      const where=label+" "+b.role+" "+b.text;
      ok(b.width<=b.maxWidth+.5,where+" wider than allowed: "+b.width+" > "+b.maxWidth);
      ok(b.x>=0&&b.x+b.width<=1080&&b.y>=0&&b.y+b.height<=1350,where+" outside the picture");
      if(b.role!=="brand"&&b.role!=="date")ok(b.y+b.height<=1224,where+" runs into the footer");
      ok(b.painted>.03,where+" region is a flat colour");
    }
    for(const [i,a] of result.entries())for(const b of result.slice(i+1))
      ok(a.x+a.width<=b.x+.5||b.x+b.width<=a.x+.5||a.y+a.height<=b.y+.5||b.y+b.height<=a.y+.5,label+" text overlaps: "+a.text+" / "+b.text);
    return result;
  }
  const squash=s=>s.replace(/\s+/g,"");

  let view=await open("/match.html?id="+semi1.id,{canShareFiles:true,shareMode:"ok"});
  await view.page.locator("#matchResult button").first().waitFor();
  const boxes=await inspect(view.page,{match:semi1.id},"match");
  for(const team of [semi1.a,semi1.b]){
    const name=(await api("/api/public/state")).teams.find(t=>t.id===team).name;
    ok(squash(boxes.filter(b=>b.role==="team").map(b=>b.text).join("")).includes(squash(name)),"whole name drawn: "+name);
  }
  equal(boxes.filter(b=>b.role==="score").length,6);
  const file=await download(view.page,view.page.getByRole("button",{name:/tải ảnh kết quả/i}),"match.png");
  ok(/^pickleup-[a-z0-9-]+-vs-[a-z0-9-]+\.png$/.test(file),file);
  await view.page.getByRole("button",{name:/chia sẻ ảnh/i}).click();
  await view.page.waitForFunction(()=>window.__shared.length===1);
  const [shared]=await view.page.evaluate(()=>window.__shared);
  equal([shared.files.length,shared.files[0].type],[1,"image/png"]);ok(shared.files[0].size>20000);
  ok(await overflow(view.page)<=1,"match overflow with result buttons");
  equal(view.errors,[]);equal(view.external,[]);
  await view.context.close();

  view=await open("/match.html?id="+semi2.id,{width:320});
  await view.page.locator("#matchResult button").first().waitFor();
  const forfeit=await inspect(view.page,{match:semi2.id},"forfeit");
  ok(forfeit.some(b=>b.role==="reason"&&b.text.includes("Đối thủ bỏ cuộc")),"forfeit reason replaces the score");
  equal(forfeit.filter(b=>b.role==="score").length,0);
  equal(await view.page.getByRole("button",{name:/chia sẻ ảnh/i}).count(),0,"no file sharing support, no button");
  await download(view.page,view.page.getByRole("button",{name:/tải ảnh kết quả/i}),"forfeit.png");
  ok(await overflow(view.page)<=1);
  await view.context.close();

  view=await open("/match.html?id="+openSemi.id);
  await view.page.locator("#matchCard").waitFor();
  equal(await view.page.locator("#matchResult button").count(),0,"unfinished match has no picture");
  await view.context.close();

  for(const width of [320,390,1440]){
    view=await open("/tournament.html?id="+champ.id,{width});
    const card=view.page.locator("#tourChampions .champion-card");
    await card.waitFor();
    equal(await card.count(),1);
    ok(await overflow(view.page)<=1,"champion overflow @"+width);
    await card.screenshot({path:resolve(artifacts,"champion-card-"+width+".png")});
    if(width===390){
      const drawn=await inspect(view.page,{tournament:champ.id},"champion");
      ok(drawn.some(b=>b.text==="VÔ ĐỊCH"));ok(drawn.some(b=>b.role==="score"&&/11–|–11/.test(b.text)));
      const name=await download(view.page,card.getByRole("button",{name:/tải ảnh kết quả/i}),"champion.png");
      ok(/^pickleup-vo-dich-doi-nam-nu-mo-rong-[a-z0-9-]+\.png$/.test(name),name);
    }
    equal(view.errors,[]);equal(view.external,[]);
    await view.context.close();
  }

  view=await open("/tournament.html?id="+wordy.id);
  await view.page.locator("#tourChampions .champion-card").waitFor();
  await inspect(view.page,{tournament:wordy.id},"long champion");
  await inspect(view.page,{match:wordyFinal.id},"long match");
  await download(view.page,view.page.locator("#tourChampions").getByRole("button",{name:/tải ảnh kết quả/i}),"champion-long.png");
  equal(view.errors,[]);
  await view.context.close();

  view=await open("/tournament.html?id="+running.id);
  await view.page.waitForFunction(()=>document.querySelector("#tourName")?.textContent!=="Đang tải...");
  equal(await view.page.locator("#tourChampions button").count(),0,"no champion yet, no picture");
  equal(await view.page.locator("#tourChampions").isVisible(),false);
  await view.context.close();
}finally{await browser.close()}
console.log("SHARE_UI_OK",JSON.stringify({checks}));
