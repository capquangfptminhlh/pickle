// Trang chủ: đầu trang ngắn với đúng một nút chính theo tình hình, mục đang diễn ra chỉ khi có trận thật,
// giải đã qua thành danh sách gọn có đội vô địch, và không còn ô poster đen. Mọi tên đều bịa.
import assert from "node:assert/strict";
import {before,after,test} from "node:test";
import {startSite,tournamentFixture,LONG_NAME} from "./lib/site-harness.mjs";

let site;
before(async()=>{site=await startSite()});
after(async()=>{await site?.close()});

const open=async(page)=>{
  await page.goto(site.base+"/",{waitUntil:"load"});
  await page.waitForFunction(()=>document.querySelector("#eventResultCount")?.textContent.includes("phù hợp"));
  await page.waitForLoadState("networkidle");
};
const headState=page=>page.evaluate(()=>{
  const hub=document.querySelector(".home-hub");
  const filled=[...hub.querySelectorAll("a,button")].filter(el=>el.getClientRects().length&&getComputedStyle(el).backgroundColor!=="rgba(0, 0, 0, 0)");
  const main=document.querySelector("#homePrimary");
  return {height:hub.getBoundingClientRect().bottom-document.querySelector("#site-main").getBoundingClientRect().top,filled:filled.length,label:main.textContent,href:main.getAttribute("href")};
});

const cases=[
  ["only finished tournaments",async()=>tournamentFixture("done"),"Xem các giải",/^#tournaments$/],
  ["an upcoming tournament",async()=>tournamentFixture("upcoming"),"Xem giải sắp tới",/tournament\.html\?id=cup$/],
  ["open registration",async()=>{const f=await tournamentFixture("upcoming",{drawn:false});f.db.exec("UPDATE divisions SET registration_open=1");return f},"Đăng ký giải",/tournament\.html\?id=cup#dang-ky$/],
  ["a live match",async()=>{const f=await tournamentFixture("ongoing");await tournamentFixture("upcoming",{db:f,id:"next",drawn:false});f.db.exec("UPDATE divisions SET registration_open=1 WHERE id='next-d'");return f},"Xem trực tiếp",/^#live$/]
];
for(const [name,build,label,href] of cases){
  test(`primary button with ${name}: ${label}`,async()=>{
    await site.withPage(await build(),{},async(page,errors)=>{
      await open(page);
      await page.waitForFunction(text=>document.querySelector("#homePrimary").textContent===text,label);
      const head=await headState(page);
      assert.match(head.href,href);
      assert.equal(head.filled,1,"exactly one filled button in the header");
      assert.ok(head.height<=420,"header height "+head.height);
      console.log("home header",name,Math.round(head.height),"px");
      assert.equal(await page.locator(".arena-action,.arena-quickplay").count(),0,"no role cards");
      assert.equal(await page.locator("#live").isVisible(),name==="a live match");
      assert.deepEqual(errors,[]);
    });
  });
}

test("live section lists at most three matches and links to the match page",async()=>{
  await site.withPage(await tournamentFixture("ongoing"),{},async page=>{
    await open(page);
    const cards=page.locator("#publicMatches a.public-match");
    assert.equal(await cards.count(),3);
    assert.match(await cards.first().getAttribute("href"),/match\.html\?id=cup-m\d+$/);
    assert.match(await cards.first().innerText(),/7[\s\S]*5/);
  });
});

test("stale live matches do not make a live section",async()=>{
  const f=await tournamentFixture("ongoing");
  const old=new Date(Date.now()-3*86400000).toISOString();
  f.db.exec(`UPDATE matches SET started_at='${old}',created_at='${old}',warmup_at=NULL,scheduled_at='${old}' WHERE status='live'`);
  await site.withPage(f,{},async page=>{
    await open(page);
    assert.equal(await page.locator("#live").isVisible(),false);
    assert.equal(await page.locator("#publicMatches .public-match").count(),0);
    assert.notEqual(await page.locator("#homePrimary").textContent(),"Xem trực tiếp");
  });
});

test("past tournaments are compact rows with champions, older ones folded away",async()=>{
  const f=await tournamentFixture("done");
  for(let i=1;i<7;i++)await tournamentFixture("done",{db:f,id:"old"+i,name:"Giải cũ số "+i});
  await site.withPage(f,{},async page=>{
    await open(page);
    const rows=page.locator("#publicTours .tour-row");
    assert.equal(await rows.count(),7);
    assert.equal(await page.locator("#publicTours .tour-row:visible").count(),5);
    for(const row of await page.locator("#publicTours .tour-row:visible").all()){
      assert.match(await row.innerText(),/Vô địch: \S/);
      assert.ok((await row.boundingBox()).height<=170,"compact row");
    }
    assert.ok(await page.locator("#homeNoUpcoming").isVisible());
    await page.locator("#pastMore").click();
    assert.equal(await page.locator("#publicTours .tour-row:visible").count(),7);
    assert.equal(await page.locator("#pastMore").isVisible(),false);
  });
});

test("search reaches folded past tournaments",async()=>{
  const f=await tournamentFixture("done");
  for(let i=1;i<7;i++)await tournamentFixture("done",{db:f,id:"old"+i,name:"Giải cũ số "+i});
  await site.withPage(f,{width:1440},async page=>{
    await open(page);
    for(const name of ["số 1","số 6"]){
      await page.locator("#eventSearch").fill(name);
      assert.equal(await page.locator("#publicTours .tour-row:visible").count(),1,name);
    }
    await page.locator("#eventSearch").fill("");
    assert.equal(await page.locator("#publicTours .tour-row:visible").count(),5);
  });
});

test("posters show a real image inside their frame; missing or broken posters show the name",async()=>{
  const f=await tournamentFixture("upcoming");
  await tournamentFixture("upcoming",{db:f,id:"bare",name:"Giải Không Poster",poster:null});
  await tournamentFixture("done",{db:f,id:"broken",name:"Giải Ảnh Hỏng",poster:"/assets/tournaments/khong-co-original.jpg"});
  await site.withPage(f,{},async page=>{
    await open(page);
    const card=id=>page.locator(`#publicTours [data-motion-key="tournament:${id}"] .tour-media`);
    const img=card("cup").locator("img");
    await img.scrollIntoViewIfNeeded();
    await page.waitForFunction(()=>document.querySelector('[data-motion-key="tournament:cup"] img')?.naturalWidth>0);
    const [frame,box]=[await card("cup").boundingBox(),await img.boundingBox()];
    assert.ok(box.width>0&&box.x>=frame.x-1&&box.y>=frame.y-1&&box.x+box.width<=frame.x+frame.width+1&&box.y+box.height<=frame.y+frame.height+1,"image sits inside the frame");
    for(const [id,name] of [["bare","Giải Không Poster"],["broken","Giải Ảnh Hỏng"]]){
      await card(id).scrollIntoViewIfNeeded();
      await page.waitForFunction(id=>!document.querySelector(`[data-motion-key="tournament:${id}"] img`),id);
      const fallback=card(id).locator(".tour-poster-fallback");
      assert.ok(await fallback.isVisible(),id+" placeholder");
      assert.equal(await fallback.textContent(),name);
      assert.notEqual(await fallback.evaluate(el=>getComputedStyle(el).backgroundColor),"rgb(0, 0, 0)");
    }
    // Thẻ to không có poster: ô tên giải phủ hết chiều cao thẻ, không chừa khoảng trắng.
    const gap=await card("bare").evaluate(el=>el.closest(".tour-card").clientHeight-el.getBoundingClientRect().height);
    assert.ok(Math.abs(gap)<=1,"placeholder leaves "+gap+"px");
    const overlap=await card("bare").evaluate(el=>el.getBoundingClientRect().right-el.nextElementSibling.getBoundingClientRect().left);
    assert.ok(overlap<=1,"placeholder covers the text by "+overlap+"px");
  });
});

test("cancelled tournaments are grouped apart and filtering renames the section",async()=>{
  const f=await tournamentFixture("upcoming");
  await tournamentFixture("done",{db:f,id:"old",name:"Giải Đã Đấu"});
  await tournamentFixture("upcoming",{db:f,id:"off",name:"Giải Bị Huỷ",drawn:false});
  f.db.exec("UPDATE tournaments SET status='cancelled' WHERE id='off'");
  await site.withPage(f,{width:1440},async page=>{
    await open(page);
    const groups=page.locator("#publicTours .tour-group:visible"),title=page.locator("#homeUpcomingTitle");
    assert.deepEqual(await groups.allTextContents(),["Giải đã diễn ra","Giải đã huỷ"]);
    const before=await title.textContent();
    await page.locator('#eventFilters [data-filter="done"]').click();
    assert.equal(await title.textContent(),"Giải đấu");
    await page.locator('#eventFilters [data-filter="all"]').click();
    assert.equal(await title.textContent(),before);
    await page.locator("#eventSearch").fill("Đã Đấu");
    assert.deepEqual(await groups.allTextContents(),["Giải đã diễn ra"]);
  });
});

test("an empty site says so and offers the organizer link",async()=>{
  const f=await tournamentFixture("done");
  f.db.exec("DELETE FROM matches; DELETE FROM teams; DELETE FROM divisions; DELETE FROM tournaments");
  await site.withPage(f,{},async(page,errors)=>{
    await page.goto(site.base+"/",{waitUntil:"networkidle"});
    await page.locator("#homeNoUpcoming").waitFor({state:"visible"});
    assert.match(await page.locator("#homeNoUpcoming").innerText(),/Chưa có giải sắp tới[\s\S]*Đăng giải/);
    assert.equal(await page.locator("#homeNoUpcoming a").getAttribute("href"),"/submit-tournament.html");
    assert.equal(await page.locator("#homePrimary").textContent(),"Xem các giải");
    assert.equal(await page.locator("#live").isVisible(),false);
    assert.deepEqual(errors,[]);
  });
});

test("long names and three divisions never overflow sideways",async()=>{
  const f=await tournamentFixture("done",{name:LONG_NAME+" MỞ RỘNG"});
  await tournamentFixture("ongoing",{db:f,id:"long",name:LONG_NAME});
  f.db.exec("INSERT INTO divisions(id,tournament_id,name,event_type,format,best_of) VALUES('x1','cup','Đôi nam 7.0','doubles','round_robin',1),('x2','cup','Đôi nữ 5.0','doubles','round_robin',1)");
  for(const width of [320,390,768,1440])for(const theme of ["light","dark"]){
    await site.withPage(f,{width,theme},async page=>{
      await open(page);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),width+" "+theme);
      const small=await page.evaluate(()=>[...document.querySelectorAll("#site-main a,#site-main button,#site-main summary")].filter(el=>{const r=el.getBoundingClientRect();return r.width&&r.height&&r.height<43.5}).map(el=>el.outerHTML.slice(0,90)));
      assert.deepEqual(small,[],"touch targets");
    });
  }
});
