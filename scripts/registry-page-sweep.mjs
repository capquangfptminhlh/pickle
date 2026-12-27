#!/usr/bin/env node
// Page sweep against a real local Worker (`wrangler dev --local`).
//
//   UI_BASE_URL=http://127.0.0.1:8787 node scripts/registry-page-sweep.mjs
//
// Seeds a realistic tournament through the public HTTP API (6 courts, two full
// pools, a knockout bracket and one live match), then opens every public page
// and the main admin/referee pages at 320, 375, 390, 768 and 1440 px in light and dark
// mode. Every page must load without JavaScript errors, without failed
// same-origin requests, without horizontal overflow, and on phones every
// visible button must be at least 44 px tall.
//
// Optional filters: SWEEP_WIDTHS=375,1440  SWEEP_THEMES=dark  SWEEP_PAGES=match,admin
import {createRequire} from "node:module";
import {mkdir,writeFile} from "node:fs/promises";
import {resolve,dirname} from "node:path";
import {fileURLToPath} from "node:url";

const require=createRequire(import.meta.url);
const {chromium}=require("playwright");
const root=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const artifacts=resolve(root,"ui-artifacts/page-sweep");
await mkdir(artifacts,{recursive:true});
const base=(process.env.UI_BASE_URL||process.env.PICKLE_CF_TEST_URL||"http://127.0.0.1:8787").replace(/\/$/,"");
const adminEmail=process.env.ADMIN_EMAIL||"admin@pickle.test",adminPassword=process.env.ADMIN_PASSWORD||"cloudflare-test-password-123";
const list=(v,def)=>v?v.split(",").map(s=>s.trim()).filter(Boolean):def;
const widths=list(process.env.SWEEP_WIDTHS,["320","375","390","768","1440"]).map(Number);
const themes=list(process.env.SWEEP_THEMES,["light","dark"]);
const pageFilter=list(process.env.SWEEP_PAGES,null);
const MIN_TOUCH=44;

// ------------------------------------------------------------------ seed
async function api(path,{method="GET",token,body,ok=[200,201,204]}={}){
  const headers={};if(token)headers.Authorization="Bearer "+token;if(body!==undefined)headers["Content-Type"]="application/json";
  const r=await fetch(base+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});
  const text=await r.text();let data={};try{data=text?JSON.parse(text):{}}catch{data={text}}
  if(!ok.includes(r.status))throw Error(method+" "+path+" -> "+r.status+" "+text.slice(0,300));
  return data;
}
const stamp=Date.now().toString(36);
const admin=(await api("/api/auth/login",{method:"POST",body:{email:adminEmail,password:adminPassword}})).token;
const tour=await api("/api/tournaments",{method:"POST",token:admin,body:{name:"Giải quét giao diện "+stamp,venue:"Cụm sân Bình Lợi",startAt:new Date().toISOString(),format:"pool_to_knockout",stageRulesEnabled:false}});
await api("/api/tournaments/"+tour.id,{method:"PATCH",token:admin,body:{status:"live",publicVisible:true}});
// A second public tournament with a very long name: selects and headers must still fit a phone.
const longTour=await api("/api/tournaments",{method:"POST",token:admin,body:{name:"XÉ TÚI MÙ – MLP CHỊ ĐẸP 20/10 GIẢI GIAO HỮU MỞ RỘNG CỤM SÂN BÌNH LỢI "+stamp,venue:"Cụm sân Bình Lợi",startAt:new Date().toISOString(),format:"pool_to_knockout",stageRulesEnabled:false}});
await api("/api/tournaments/"+longTour.id,{method:"PATCH",token:admin,body:{status:"live",publicVisible:true}});
let state=await api("/api/admin/state",{token:admin});
const division=state.divisions.find(d=>d.tournamentId===tour.id);
const courts=[];
for(let i=1;i<=6;i++)courts.push(await api("/api/tournaments/"+tour.id+"/courts",{method:"POST",token:admin,body:{name:"Sân "+i,sortOrder:i}}));
const names=["Nguyễn Minh Khang","Trần Thu Hà","Lê Quốc Bảo","Phạm Ngọc Anh","Hoàng Gia Huy","Đỗ Mai Linh","Vũ Đức Thắng","Bùi Thanh Tâm","Ngô Hải Đăng","Đặng Kim Ngân","Phan Văn Long","Huỳnh Bảo Châu","Trương Minh Trí","Lý Hồng Nhung","Võ Thành Đạt","Dương Mỹ Duyên"];
const imported=await api("/api/import/players",{method:"POST",token:admin,body:{rows:names.map((n,i)=>({fullName:n+" "+stamp,gender:i%2?"female":"male",rating:2.8+(i%5)/10}))}});
const teams=[];
for(let i=0;i<8;i++)teams.push(await api("/api/divisions/"+division.id+"/teams",{method:"POST",token:admin,body:{name:names[i*2].split(" ").at(-1)+" / "+names[i*2+1].split(" ").at(-1)+" "+stamp,group:i<4?"A":"B",seed:i+1,playerIds:[imported.ids[i*2],imported.ids[i*2+1]]}}));
await api("/api/divisions/"+division.id+"/auto-seed-groups",{method:"POST",token:admin,body:{groupCount:2}});
await api("/api/divisions/"+division.id+"/generate-round-robin",{method:"POST",token:admin,body:{}});
await api("/api/divisions/"+division.id+"/auto-schedule-courts",{method:"POST",token:admin,body:{}});
state=await api("/api/admin/state",{token:admin});
const pool=state.matches.filter(m=>m.divisionId===division.id&&!m.bracketSlot);
for(const [i,m] of pool.entries())await api("/api/matches/"+m.id+"/quick-score",{method:"POST",token:admin,body:{sets:[[11,4+i%6],[11,3+i%7]],expectedVersion:m.version}});
await api("/api/divisions/"+division.id+"/generate-bracket",{method:"POST",token:admin,body:{}});
const refPassword="referee-sweep-123";
const referee=await api("/api/users/referees",{method:"POST",token:admin,body:{name:"Trọng tài quét",email:"sweep-ref-"+stamp+"@pickle.test",password:refPassword,tournamentId:tour.id}});
state=await api("/api/admin/state",{token:admin});
const playable=state.matches.filter(m=>m.divisionId===division.id&&m.bracketSlot&&m.a!=="TBD"&&m.b!=="TBD");
const liveMatch=playable[0];
await api("/api/matches/"+liveMatch.id+"/assignment",{method:"PATCH",token:admin,body:{courtId:courts[0].id,refereeUserId:referee.id}});
const refToken=(await api("/api/auth/login",{method:"POST",body:{email:referee.email,password:refPassword}})).token;
let live=(await api("/api/admin/state",{token:refToken})).matches.find(m=>m.id===liveMatch.id);
for(const side of ["A","A","B"]){live=await api("/api/matches/"+liveMatch.id+"/point",{method:"POST",token:refToken,body:{side,delta:1,expectedVersion:live.version}})}
const reg=await api("/api/divisions/"+division.id+"/registrations",{method:"POST",token:admin,body:{teamId:teams[0].id,amount:300000}});
const checkinQr=await api("/api/registrations/"+reg.id+"/checkin-qr",{token:admin});
const playerId=imported.ids[0];
// A finished tournament with 60+ character team names: share button, champion card and result buttons.
const longChamp=await api("/api/tournaments",{method:"POST",token:admin,body:{name:"GIẢI VÔ ĐỊCH PICKLEBALL ĐÔI NAM NỮ MỞ RỘNG CỤM SÂN BÌNH LỢI LẦN THỨ NHẤT "+stamp,venue:"Cụm sân Bình Lợi",startAt:new Date().toISOString(),format:"single_elimination",stageRulesEnabled:false}});
await api("/api/tournaments/"+longChamp.id,{method:"PATCH",token:admin,body:{status:"live",publicVisible:true}});
const longDivision=(await api("/api/admin/state",{token:admin})).divisions.find(d=>d.tournamentId===longChamp.id);
const longNames=["PHƯƠNG MINH NGUYỄN / NẤM TRẦN THỊ / HOA XƯƠNG RỒNG BÌNH LỢI "+stamp,"SIÊUDÀIKHÔNGCÓKHOẢNGTRẮNGNÀOCẢĐỂKIỂMTRAXUỐNGDÒNGTHEOKÝTỰDDDDD "+stamp];
for(const [i,name] of longNames.entries())await api("/api/divisions/"+longDivision.id+"/teams",{method:"POST",token:admin,body:{name,seed:i+1,playerIds:[imported.ids[i*2],imported.ids[i*2+1]]}});
await api("/api/divisions/"+longDivision.id+"/generate-bracket",{method:"POST",token:admin,body:{}});
const longFinal=(await api("/api/admin/state",{token:admin})).matches.find(m=>m.divisionId===longDivision.id);
await api("/api/matches/"+longFinal.id+"/quick-score",{method:"POST",token:admin,body:{sets:[[11,9],[11,8]],expectedVersion:longFinal.version}});
// Player self-registration: one open division and one waiting request.
await api("/api/divisions/"+division.id+"/registration-settings",{method:"PATCH",token:admin,body:{open:true}});
const signup=await api("/api/public/divisions/"+division.id+"/register",{method:"POST",body:{
  members:[{fullName:"SIÊUDÀIKHÔNGCÓKHOẢNGTRẮNGNÀOCẢĐỂKIỂMTRAXUỐNGDÒNG "+stamp,gender:"male"},{fullName:"Nguyễn Thị Chờ Duyệt "+stamp,gender:"female"}].slice(0,division.eventType==="singles"?1:2),
  contactName:"Người Liên Hệ Thử",contactPhone:"0900000888",consent:true}});
console.log("seeded",JSON.stringify({tournament:tour.id,courts:courts.length,poolMatches:pool.length,liveMatch:liveMatch.id}));

// ------------------------------------------------------------------ pages
const ADMIN_PAGES=["dashboard","matches","scores","courts","standings","bracket","referees","tournaments","registrations","players","payments"];
const pages=[
  {name:"index",path:"/index.html",ready:"#publicTours"},
  {name:"tournament",path:"/tournament.html?id="+tour.id,ready:"#tourName"},
  {name:"tournament-champion",path:"/tournament.html?id="+longChamp.id,ready:"#tourChampions button"},
  {name:"match-result",path:"/match.html?id="+longFinal.id,ready:"#matchResult button"},
  {name:"ranking",path:"/ranking.html",ready:"#rankingRows"},
  {name:"player",path:"/player.html?id="+playerId,ready:"#playerName"},
  {name:"match",path:"/match.html?id="+liveMatch.id,ready:".live-match-card"},
  {name:"court-board",path:"/court-board.html?tournament="+tour.id,ready:".tv-court"},
  {name:"checkin",path:"/checkin.html?token="+encodeURIComponent(checkinQr.token),ready:"#confirmCheckin"},
  {name:"register",path:"/register.html?tournament="+tour.id+"&division="+division.id,ready:"#signupForm"},
  {name:"registration",path:"/registration.html#"+signup.statusToken,ready:"#signupStatus"},
  {name:"submit-tournament",path:"/submit-tournament.html",ready:"#submitForm"},
  {name:"about",path:"/about.html",ready:"h1"},
  {name:"login",path:"/login.html",ready:"#loginForm"},
  {name:"offline",path:"/offline.html",ready:"h1"},
  {name:"open-play",path:"/open-play.html",ready:"#generate"},
  {name:"open-play-discover",path:"/open-play-discover.html",ready:"main"},
  {name:"admin",path:"/admin.html",ready:"#nav .nav-btn",token:admin,adminPages:ADMIN_PAGES},
  {name:"court-timeline",path:"/court-timeline.html?tournament="+tour.id,ready:"main",token:admin},
  {name:"open-play-admin",path:"/open-play-admin.html",ready:"main",token:admin},
  {name:"referee",path:"/referee.html?match="+liveMatch.id,ready:"#scoreSurface",token:refToken},
  {name:"referee-admin",path:"/admin.html",ready:"#nav .nav-btn",token:refToken},
  {name:"open-play-referee",path:"/open-play-referee.html",ready:"main",token:refToken}
].filter(p=>!pageFilter||pageFilter.includes(p.name));

async function inspect(page,mobile){
  return page.evaluate(({mobile,min})=>{
    const doc=document.documentElement,out={overflow:null,small:[]};
    const sw=Math.max(doc.scrollWidth,document.body?.scrollWidth||0);
    if(sw>doc.clientWidth+1){
      const wide=[...document.body.querySelectorAll("*")].filter(el=>{const r=el.getBoundingClientRect();return r.width&&r.right>doc.clientWidth+1&&getComputedStyle(el).position!=="fixed"})
        .slice(0,4).map(el=>el.tagName.toLowerCase()+(el.id?"#"+el.id:"")+(el.className&&typeof el.className==="string"?"."+el.className.trim().split(/\s+/).slice(0,2).join("."):""));
      out.overflow={scrollWidth:sw,clientWidth:doc.clientWidth,elements:wide};
    }
    if(mobile){
      const visible=el=>{
        const r=el.getBoundingClientRect();if(r.width<1||r.height<1)return false;
        for(let n=el;n&&n!==document;n=n.parentElement){const s=getComputedStyle(n);if(s.display==="none"||s.visibility==="hidden"||Number(s.opacity)===0)return false}
        return !el.closest("[hidden],[inert],dialog:not([open])");
      };
      for(const el of document.querySelectorAll("button,[role=button],input[type=button],input[type=submit],input[type=reset]")){
        if(!visible(el)||el.disabled&&el.getAttribute("aria-hidden")==="true")continue;
        const h=el.getBoundingClientRect().height;
        if(h+0.5<min)out.small.push((el.tagName.toLowerCase()+(el.id?"#"+el.id:"")+(el.className&&typeof el.className==="string"?"."+el.className.trim().split(/\s+/).slice(0,2).join("."):""))+" \""+(el.textContent||el.value||el.getAttribute("aria-label")||"").trim().replace(/\s+/g," ").slice(0,30)+"\" h="+Math.round(h));
      }
    }
    return out;
  },{mobile,min:MIN_TOUCH});
}

const browser=await chromium.launch({headless:true});
const problems=[],report=[];
const sameOrigin=u=>u.startsWith(base);
{
  // Self-check: the detectors must actually catch overflow and small buttons.
  const context=await browser.newContext({viewport:{width:375,height:812},serviceWorkers:"block"}),page=await context.newPage();
  await page.goto(base+"/about.html",{waitUntil:"domcontentloaded"});
  await page.evaluate(()=>{const d=document.createElement("div");d.style.width="2000px";d.style.height="10px";document.body.append(d);const b=document.createElement("button");b.textContent="x";b.style.cssText="height:20px;min-height:0;padding:0";document.body.append(b)});
  const probe=await inspect(page,true);await context.close();
  if(!probe.overflow||!probe.small.some(s=>s.includes("h=20")))throw Error("PAGE_SWEEP_SELF_CHECK_FAILED "+JSON.stringify(probe));
}
try{
  for(const width of widths)for(const theme of themes)for(const p of pages){
    const mobile=width<760;
    const context=await browser.newContext({viewport:{width,height:mobile?812:1000},hasTouch:mobile,isMobile:false,serviceWorkers:"block",reducedMotion:"reduce"});
    await context.addInitScript(([theme,token])=>{localStorage.setItem("pickleup-theme-v2",theme);if(token)localStorage.setItem("pickle-api-token-v1",token)},[theme,p.token||""]);
    // No external network: third-party requests are answered locally so the sweep is deterministic.
    await context.route(u=>!sameOrigin(u.href),route=>route.fulfill({status:204,body:""}));
    const page=await context.newPage();page.setDefaultTimeout(15000);
    // Load speed is not a sweep criterion; a busy machine (wrangler + Chromium + other work) can take >15 s to serve a page.
    page.setDefaultNavigationTimeout(45000);
    const errs=[],bad=[];
    // Track same-origin requests in flight (the realtime WebSocket never "finishes",
    // so Playwright's networkidle would always burn its full timeout).
    const inflight=new Set();let quietSince=Date.now();
    page.on("request",r=>{if(sameOrigin(r.url())&&!["websocket","eventsource"].includes(r.resourceType()))inflight.add(r)});
    const settled=r=>{if(inflight.delete(r)&&!inflight.size)quietSince=Date.now()};
    page.on("requestfinished",settled);page.on("requestfailed",settled);
    const settle=async()=>{const until=Date.now()+10000;while(Date.now()<until&&(inflight.size||Date.now()-quietSince<500))await new Promise(r=>setTimeout(r,50));if(inflight.size&&process.env.SWEEP_DEBUG)console.log("still in flight",[...inflight].map(r=>r.resourceType()+" "+r.url().slice(base.length)).join(", "))};
    const t0=Date.now();
    page.on("pageerror",e=>errs.push(e.message));
    page.on("response",r=>{if(sameOrigin(r.url())&&r.status()>=400)bad.push(r.status()+" "+r.request().method()+" "+r.url().slice(base.length))});
    page.on("requestfailed",r=>{const f=r.failure()?.errorText||"";if(sameOrigin(r.url())&&!/ERR_ABORTED/.test(f))bad.push("failed "+r.url().slice(base.length)+" "+f)});
    const label=`${p.name} @${width} ${theme}`;
    const check=async sub=>{
      const where=sub?label+" ["+sub+"]":label;
      const res=await inspect(page,mobile);
      const issues=[];
      if(res.overflow)issues.push("tràn ngang "+res.overflow.scrollWidth+">"+res.overflow.clientWidth+" "+res.overflow.elements.join(", "));
      if(res.small.length)issues.push("nút thấp hơn 44px: "+res.small.slice(0,8).join(" | ")+(res.small.length>8?` (+${res.small.length-8})`:""));
      report.push({page:p.name,sub:sub||null,width,theme,issues});
      for(const i of issues){problems.push(where+": "+i);console.log("FAIL "+where+": "+i)}
    };
    try{
      await page.goto(base+p.path,{waitUntil:"domcontentloaded"});
      await page.locator(p.ready).first().waitFor({state:"attached",timeout:30000});
      await settle();
      await check();
      if(process.env.SWEEP_SHOTS_DIR){await mkdir(resolve(root,process.env.SWEEP_SHOTS_DIR),{recursive:true});await page.screenshot({path:resolve(root,process.env.SWEEP_SHOTS_DIR,`${p.name}-${width}-${theme}.png`),fullPage:true}).catch(()=>{})}
      for(const sub of p.adminPages||[]){
        const btn=page.locator(`#nav [data-page="${sub}"]`);
        if(!await btn.count()){problems.push(label+": thiếu mục quản trị "+sub);continue}
        if(mobile&&!await btn.isVisible()){const menu=page.locator("#mobileMenu");if(await menu.isVisible())await menu.click()}
        await btn.evaluate(b=>b.click());
        await page.waitForFunction(id=>document.querySelector(`#nav [data-page="${id}"]`)?.classList.contains("active"),sub);
        await settle();
        await check(sub);
      }
    }catch(e){errs.push("không tải được: "+e.message.split("\n")[0])}
    if(mobile&&width===375&&theme==="dark")await page.screenshot({path:resolve(artifacts,`${p.name}-${width}-${theme}.png`),fullPage:false}).catch(()=>{});
    for(const e of errs){problems.push(label+": lỗi JS "+e);console.log("FAIL "+label+": lỗi JS "+e)}
    for(const b of [...new Set(bad)]){problems.push(label+": request hỏng "+b);console.log("FAIL "+label+": request hỏng "+b)}
    await context.close();
    console.log(`checked ${label} ${((Date.now()-t0)/1000).toFixed(1)}s`);
  }
}finally{await browser.close()}
await writeFile(resolve(artifacts,"report.json"),JSON.stringify({base,widths,themes,pages:pages.map(p=>p.name),problems,report},null,2));
if(problems.length){console.error(`PAGE_SWEEP_FAILED ${problems.length} vấn đề (xem ui-artifacts/page-sweep/report.json)`);process.exit(1)}
console.log("PAGE_SWEEP_OK",JSON.stringify({pages:pages.length,adminViews:ADMIN_PAGES.length,widths,themes,checks:report.length}));
