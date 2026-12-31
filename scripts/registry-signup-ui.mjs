#!/usr/bin/env node
// Player self-registration end to end against a real local Worker
// (`wrangler dev --local`), in a real browser, at phone and desktop widths.
//
//   UI_BASE_URL=http://127.0.0.1:8787 node scripts/registry-signup-ui.mjs
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {mkdir} from "node:fs/promises";
import {resolve,dirname} from "node:path";
import {fileURLToPath} from "node:url";

const require=createRequire(import.meta.url);
const {chromium}=require("playwright");
const root=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const artifacts=resolve(root,"ui-artifacts/signup-ui");
await mkdir(artifacts,{recursive:true});
const base=(process.env.UI_BASE_URL||process.env.PICKLE_CF_TEST_URL||"http://127.0.0.1:8787").replace(/\/$/,"");
if(!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(base+"/"))throw Error("This suite writes data: local Worker only, got "+base);
const email=process.env.ADMIN_EMAIL||"admin@pickle.test",password=process.env.ADMIN_PASSWORD||"cloudflare-test-password-123";

async function api(path,{method="GET",token,body}={}){
  const headers={};if(token)headers.Authorization="Bearer "+token;if(body!==undefined)headers["Content-Type"]="application/json";
  const r=await fetch(base+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});
  const text=await r.text();
  if(!r.ok)throw Error(method+" "+path+" -> "+r.status+" "+text.slice(0,300));
  return JSON.parse(text);
}
const admin=(await api("/api/auth/login",{method:"POST",body:{email,password}})).token;
const stamp=Date.now().toString(36);

async function seed(name,divisionName){
  const tour=await api("/api/tournaments",{method:"POST",token:admin,body:{name,venue:"Sân thử",startAt:"2099-10-10T01:00:00Z",divisionName,stageRulesEnabled:false}});
  await api("/api/tournaments/"+tour.id,{method:"PATCH",token:admin,body:{status:"registration",publicVisible:true}});
  const division=(await api("/api/admin/state",{token:admin})).divisions.find(d=>d.tournamentId===tour.id);
  return {id:tour.id,division:division.id};
}

const browser=await chromium.launch({headless:true});
const failures=[];
let visitor=0;
async function open(width,{token="",theme="light"}={}){
  const mobile=width<760;
  const context=await browser.newContext({viewport:{width,height:mobile?844:1000},hasTouch:mobile,serviceWorkers:"block",reducedMotion:"reduce",
    // Each browser is its own visitor for the per-visitor rate limit.
    extraHTTPHeaders:{"CF-Connecting-IP":"198.51.100."+(++visitor)}});
  await context.addInitScript(([theme,token])=>{localStorage.setItem("pickleup-theme-v2",theme);if(token)localStorage.setItem("pickle-api-token-v1",token)},[theme,token]);
  await context.route(u=>!u.href.startsWith(base),route=>route.fulfill({status:204,body:""}));
  const page=await context.newPage();
  page.setDefaultTimeout(20000);page.setDefaultNavigationTimeout(45000);
  page.on("pageerror",e=>failures.push("pageerror "+page.url()+": "+e.message));
  // Only the confirmation the organizer asks for may open a native dialog.
  page.on("dialog",async d=>{if(!/Xoá đơn/.test(d.message()))failures.push("dialog "+d.message());await d.dismiss()});
  return {context,page};
}
async function layout(page,label,{touch=true}={}){
  const issues=await page.evaluate(touch=>{
    const doc=document.documentElement,out=[];
    if(Math.max(doc.scrollWidth,document.body.scrollWidth)>doc.clientWidth+1)out.push("overflow "+doc.scrollWidth+">"+doc.clientWidth);
    if(touch)for(const el of document.querySelectorAll("main :is(button,input:not([type=checkbox]),select,textarea,a.btn,.signup-consent)")){
      const r=el.getBoundingClientRect();
      if(!r.width||el.closest("[hidden],.signup-trap"))continue;
      if(r.height<43.5)out.push("small "+el.tagName+"#"+el.id+" "+Math.round(r.height));
    }
    return out;
  },touch);
  for(const issue of issues)failures.push(label+": "+issue);
}
async function goPayments(page){
  await page.goto(base+"/admin.html",{waitUntil:"domcontentloaded"});
  await page.locator('#nav [data-page="payments"]').waitFor({state:"attached"});
  await page.locator('#nav [data-page="payments"]').evaluate(b=>b.click());
  await page.locator("#regRequests").waitFor();
}
const tourUrl=id=>base+"/tournament.html?id="+id;
async function tournamentReady(page,id){
  await page.goto(tourUrl(id),{waitUntil:"domcontentloaded"});
  await page.waitForFunction(()=>document.querySelector("#tourName")?.textContent!=="Đang tải...");
}

try{
  for(const width of [390,1440]){
    const tour=await seed("Giải tự đăng ký "+width+" "+stamp,"Đôi mở rộng");
    const names=["Người Chơi Một "+width+" "+stamp,"Nguyễn Thị Ánh Hai "+width+" "+stamp];
    const phone=width===390?"0900000390":"0900001440";

    // A closed tournament looks exactly as it did without the sign-up script.
    const snapshot=async blocked=>{
      const {context,page}=await open(width);
      if(blocked)await context.route("**/assets/tournament-signup.js*",route=>route.fulfill({contentType:"application/javascript",body:""}));
      const answered=blocked?null:page.waitForResponse(r=>r.url().includes("/api/public/tournaments/"+tour.id+"/registration"));
      await tournamentReady(page,tour.id);
      if(answered)await answered;
      await page.locator("#tourDivisions > *").first().waitFor();
      const result=await page.evaluate(()=>({block:Boolean(document.querySelector("#dang-ky")),sections:[...document.querySelectorAll("main > *")].map(e=>e.tagName+"#"+e.id),
        cta:document.querySelector("#tourRegisterLink").outerHTML}));
      await context.close();
      return result;
    };
    const plain=await snapshot(true),closed=await snapshot(false);
    assert.equal(closed.block,false);
    assert.deepEqual(closed,plain);

    // Organizer opens registration and writes the payment note.
    const organizer=await open(width,{token:admin});
    await goPayments(organizer.page);
    await organizer.page.locator("#regTournament").selectOption(tour.id);
    const box=organizer.page.locator('[data-reg-division="'+tour.division+'"]');
    await box.locator('[data-field="open"]').check();
    await box.locator('[data-field="maxTeams"]').fill("8");
    await box.locator("[data-reg-save]").click();
    await organizer.page.locator(".toast").filter({hasText:"Đã mở đăng ký"}).first().waitFor();
    await organizer.page.locator("#regNote").fill("Nộp phí cho BTC thử\nNội dung: tên đội");
    await organizer.page.locator("[data-reg-note]").click();
    await organizer.page.locator(".toast").filter({hasText:"Đã lưu ghi chú"}).first().waitFor();
    assert.match(await organizer.page.locator("#regLink").inputValue(),new RegExp("/tournament\\.html\\?id="+tour.id+"#dang-ky$"));
    await layout(organizer.page,"admin settings "+width,{touch:false});

    // Unsaved typing survives saving a division and live updates from elsewhere.
    const note=organizer.page.locator("#regNote"),max=box.locator('[data-field="maxTeams"]'),search=organizer.page.locator("#regSearch");
    const redrawn=async action=>{
      await organizer.page.locator("#regRequests").evaluate(el=>{el.dataset.before="1"});
      await action();
      await organizer.page.waitForFunction(()=>{const el=document.querySelector("#regRequests");return el&&!el.dataset.before});
    };
    const elsewhere=maxTeams=>api("/api/divisions/"+tour.division+"/registration-settings",{method:"PATCH",token:admin,body:{open:true,maxTeams}});
    await note.fill("Ghi chú đang gõ dở");
    await redrawn(()=>box.locator("[data-reg-save]").click());
    assert.equal(await note.inputValue(),"Ghi chú đang gõ dở");
    await max.fill("12");
    await note.focus();await note.evaluate(el=>el.setSelectionRange(3,3));
    await redrawn(()=>elsewhere(8));
    await organizer.page.keyboard.type("X");
    assert.equal(await note.inputValue(),"GhiX chú đang gõ dở");
    assert.equal(await max.inputValue(),"12");
    await search.fill("abc");
    await redrawn(()=>elsewhere(8));
    await organizer.page.keyboard.type("d");
    assert.equal(await search.inputValue(),"abcd");
    await search.fill("");
    // Untouched fields still follow the server.
    await max.fill("8");await redrawn(()=>box.locator("[data-reg-save]").click());
    await redrawn(()=>elsewhere(9));
    await organizer.page.waitForFunction(id=>document.querySelector('[data-reg-division="'+id+'"] [data-field="maxTeams"]').value==="9",tour.division);
    assert.equal(await note.inputValue(),"GhiX chú đang gõ dở");
    await note.fill("Nộp phí cho BTC thử");
    await organizer.page.locator("[data-reg-note]").click();
    await organizer.page.locator(".toast").filter({hasText:"Đã lưu ghi chú"}).first().waitFor();

    // Player: tournament page, form errors, lost connection, success.
    const player=await open(width),page=player.page;
    await tournamentReady(page,tour.id);
    await page.locator("#dang-ky").waitFor();
    // One open division: the hero button goes straight to the form.
    assert.match(await page.locator("#tourRegisterLink").getAttribute("href"),/^register\.html\?tournament=[^&]+&division=/);
    await layout(page,"tournament "+width,{touch:false});
    await page.screenshot({path:resolve(artifacts,"tournament-"+width+".png")});
    await page.locator("#dang-ky a.btn").click();
    await page.locator("#signupForm").waitFor();
    const submit=page.locator(".signup-submit");
    await submit.click();
    for(const id of ["f-members-0-fullName","f-members-1-fullName","f-contactName","f-contactPhone","f-consent"]){
      assert.equal(await page.locator("#"+id).getAttribute("aria-invalid"),"true",id);
      assert.ok((await page.locator("#"+id).getAttribute("aria-describedby")).includes(id+"-error"),id);
      assert.ok((await page.locator("#"+id+"-error").textContent()).length>5,id);
    }
    assert.equal(await page.evaluate(()=>document.activeElement.id),"f-members-0-fullName");
    // Fill with the keyboard only.
    await page.keyboard.type(names[0]);
    // A corrected field loses its error at once; the others keep theirs.
    assert.equal(await page.locator("#f-members-0-fullName").getAttribute("aria-invalid"),null);
    assert.equal(await page.locator("#f-members-0-fullName-error").isHidden(),true);
    assert.equal(await page.locator("#f-contactPhone").getAttribute("aria-invalid"),"true");
    assert.equal(await page.locator("#signupAlert").textContent(),"Còn 4 chỗ cần sửa.");
    await page.locator("#f-members-1-fullName").focus();await page.keyboard.type(names[1].normalize("NFD"));
    await page.locator("#f-contactName").focus();await page.keyboard.type("Người Liên Hệ Thử");
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(()=>document.activeElement.id),"f-contactPhone");
    await page.keyboard.type("12345");
    await page.locator("#f-consent").focus();await page.keyboard.press("Space");
    await submit.focus();await page.keyboard.press("Enter");
    await page.locator("#f-contactPhone-error").filter({hasText:"không hợp lệ"}).waitFor();
    assert.equal(await page.locator("#f-members-0-fullName").inputValue(),names[0]);
    await page.locator("#f-contactPhone").fill(phone);
    await player.context.setOffline(true);
    await submit.click();
    await page.locator("#signupAlert").filter({hasText:"mất mạng"}).waitFor();
    assert.equal(await page.locator("#f-members-0-fullName").inputValue(),names[0]);
    assert.equal(await page.locator("#f-contactPhone").inputValue(),phone);
    assert.equal(await submit.isEnabled(),true);
    await player.context.setOffline(false);
    for(const size of [320,width]){
      await page.setViewportSize({width:size,height:844});await layout(page,"form "+size+" from "+width);
    }
    await page.screenshot({path:resolve(artifacts,"form-"+width+".png"),fullPage:true});
    await submit.click();
    await page.locator("#signupDone").waitFor();
    const link=await page.locator("#signupLink").inputValue();
    assert.match(link,/\/registration\.html#[0-9a-f]{48,64}$/);
    await layout(page,"done "+width);
    const requests=[];page.on("request",r=>requests.push(r.url()));
    await page.goto(link);
    await page.locator("#signupStatus").filter({hasText:"Chờ duyệt"}).waitFor();
    assert.ok(requests.every(url=>!url.includes(link.split("#")[1])),"status code must not appear in a request URL");
    assert.ok((await page.locator("main").innerText()).includes("09xx xxx "+phone.slice(-3)));
    for(const theme of ["light","dark"]){
      await page.evaluate(t=>{document.documentElement.dataset.theme=t},theme);
      for(const size of [320,768,1440,width]){await page.setViewportSize({width:size,height:844});await layout(page,"status "+theme+" "+size)}
      await page.screenshot({path:resolve(artifacts,"status-"+theme+"-"+width+".png")});
    }
    // Cancelling asks first; keeping the request changes nothing.
    await page.locator("#signupCancel").click();
    await page.locator("#signupCancelNo").click();
    assert.equal(await page.locator("#signupConfirm").isHidden(),true);
    await tournamentReady(page,tour.id);
    await page.locator(".signup-mine").filter({hasText:"Chờ duyệt"}).waitFor();

    // Organizer approves it, creating both profiles.
    await goPayments(organizer.page);
    await organizer.page.locator("#nav .nav-count").waitFor({state:"attached"});
    await organizer.page.locator("#regSearch").fill(phone.slice(-6));
    const card=organizer.page.locator(".reg-card").filter({hasText:names[0]});
    await card.waitFor();
    assert.equal(await card.locator(".reg-contact a").getAttribute("href"),"tel:"+phone);
    await layout(organizer.page,"admin requests "+width,{touch:false});
    await organizer.page.screenshot({path:resolve(artifacts,"admin-"+width+".png"),fullPage:true});
    await card.locator('[data-reg-act="approve"]').click();
    await organizer.page.locator("#regConfirm").waitFor();
    for(const select of await organizer.page.locator("#genericBody [data-member]").all())await select.selectOption("new");
    await organizer.page.locator("#regConfirm").click();
    await organizer.page.locator(".toast").filter({hasText:"Đã duyệt"}).first().waitFor();

    await page.goto(link);await page.reload();
    await page.locator("#signupStatus").filter({hasText:"Đã duyệt"}).waitFor();
    assert.equal(await page.locator("#signupCancel").count(),0);
    await tournamentReady(page,tour.id);
    await page.locator("#tab-participants").click();
    await page.locator("#tourTeams").filter({hasText:names[0]}).waitFor();
    await player.context.close();await organizer.context.close();
  }

  // Markup typed by a player stays text on every screen that shows it.
  const tour=await seed("Giải ký tự lạ "+stamp,"Đôi thử ký tự");
  await api("/api/divisions/"+tour.division+"/registration-settings",{method:"PATCH",token:admin,body:{open:true}});
  const hostile=['"><script>alert(1)</script>'+stamp,'</script><img src=x onerror=alert(2)>'+stamp];
  const sent=await api("/api/public/divisions/"+tour.division+"/register",{method:"POST",body:{members:hostile.map(fullName=>({fullName})),
    contactName:'<img src=x onerror=alert(3)>',contactPhone:"0900084567",clubName:'<img src=x onerror=alert(4)>'+stamp,note:'</textarea><script>alert(5)</script>',consent:true}});
  const injected=page=>page.evaluate(()=>document.querySelectorAll('img[src="x"],img[onerror],script:not([src]):not([type])').length);
  const viewer=await open(390),reviewer=await open(1440,{token:admin});
  await viewer.page.goto(base+"/registration.html#"+sent.statusToken);
  await viewer.page.locator("#signupStatus").waitFor();
  assert.ok((await viewer.page.locator(".signup-people").innerText()).includes(hostile[0]));
  assert.equal(await injected(viewer.page),0);
  await goPayments(reviewer.page);
  const card=reviewer.page.locator(".reg-card").filter({hasText:hostile[0]});
  await card.waitFor();
  // Part of a number may start with "84"; "+84…" still means the leading 0.
  for(const [typed,count] of [["84567",1],["+84 900 084 567",1],["84900084",1],["0900 084",1],["84111",0]]){
    await reviewer.page.locator("#regSearch").fill(typed);
    assert.equal(await card.count(),count,"search "+typed);
  }
  await reviewer.page.locator("#regSearch").fill("");
  assert.equal(await injected(reviewer.page),0);
  await card.locator('[data-reg-act="approve"]').click();
  await reviewer.page.locator("#regConfirm").waitFor();
  assert.equal(await injected(reviewer.page),0);
  for(const select of await reviewer.page.locator("#genericBody [data-member]").all())await select.selectOption("new");
  await reviewer.page.locator("#regConfirm").click();
  await reviewer.page.locator(".toast").filter({hasText:"Đã duyệt"}).first().waitFor();
  for(const name of await reviewer.page.locator("#nav [data-page]").evaluateAll(list=>list.map(b=>b.dataset.page))){
    await reviewer.page.locator('#nav [data-page="'+name+'"]').evaluate(b=>b.click());
    await reviewer.page.waitForFunction(id=>document.querySelector('#nav [data-page="'+id+'"]')?.classList.contains("active"),name);
    await reviewer.page.waitForLoadState("networkidle",{timeout:5000}).catch(()=>{});
    if(await injected(reviewer.page))failures.push("markup injected on admin page "+name);
  }
  await tournamentReady(viewer.page,tour.id);
  await viewer.page.locator("#tab-participants").click();
  await viewer.page.locator("#tourTeams").filter({hasText:hostile[0]}).waitFor();
  assert.equal(await injected(viewer.page),0);
  const player=(await api("/api/public/players")).find(p=>(p.fullName||p.full_name)===hostile[0]);
  assert.ok(player,"approved player is public");
  for(const path of ["/index.html","/ranking.html","/player.html?id="+player.id]){
    await viewer.page.goto(base+path,{waitUntil:"domcontentloaded"});
    await viewer.page.waitForLoadState("networkidle",{timeout:8000}).catch(()=>{});
    if(await injected(viewer.page))failures.push("markup injected on "+path);
  }
  await viewer.context.close();await reviewer.context.close();
}finally{await browser.close()}

if(failures.length){console.error("SIGNUP_UI_FAILED\n"+[...new Set(failures)].join("\n"));process.exit(1)}
console.log("SIGNUP_UI_OK");
