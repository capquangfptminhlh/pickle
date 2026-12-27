// Trang giải: tab thật, tab mặc định theo trạng thái, địa chỉ cũ, chiều cao với giải cỡ thật.
import assert from "node:assert/strict";
import {before,after,test} from "node:test";
import {mkdir} from "node:fs/promises";
import {startSite,tournamentFixture,root} from "./lib/site-harness.mjs";

let site;
const fixtures={};
before(async()=>{
  site=await startSite();
  for(const state of ["upcoming","ongoing","done"])fixtures[state]=await tournamentFixture(state);
  await mkdir(root+".agent/shots",{recursive:true}).catch(()=>{});
});
after(async()=>{await site?.close()});

const TABS=["overview","schedule","knockout","standings","participants"];
const open=async(page,hash="")=>{
  await page.goto(site.base+"/tournament.html?id=cup"+hash,{waitUntil:"domcontentloaded"});
  await page.locator("#tourDivisions > *").first().waitFor({state:"attached"});
  await page.evaluate(()=>document.fonts.ready);
  await page.waitForTimeout(250);
};
const state=page=>page.evaluate(()=>({
  panels:[...document.querySelectorAll('[role="tabpanel"]')].filter(p=>p.getClientRects().length).map(p=>p.id),
  selected:[...document.querySelectorAll('[role="tab"][aria-selected="true"]')].map(t=>t.getAttribute("aria-controls")),
  tabs:[...document.querySelectorAll('[role="tab"]')].filter(t=>t.getClientRects().length).map(t=>t.getAttribute("aria-controls")),
  height:document.documentElement.scrollHeight,overflow:document.documentElement.scrollWidth-innerWidth,hash:location.hash,history:history.length
}));
const onlyPanel=(s,key,label)=>{assert.deepEqual(s.panels,[key],label+": đúng một tabpanel hiện");assert.deepEqual(s.selected,[key],label)};

for(const [name,fallback] of [["upcoming","overview"],["ongoing","schedule"],["done","overview"]]){
  test(`giải ${name}: tab mặc định, mỗi tab ≤ 4500px và không tràn ngang`,async()=>{
    for(const width of [390,320,768,1440]){
      await site.withPage(fixtures[name],{width},async(page,errors)=>{
        await open(page);
        const first=await state(page);
        onlyPanel(first,fallback,name+" mặc định");
        assert.deepEqual(first.tabs,TABS,name+": tab có dữ liệu (album trống nên không có Ảnh)");
        for(const key of TABS){
          await page.locator("#tab-"+key).click();
          const s=await state(page);
          onlyPanel(s,key,name+" "+key);
          if(width===390){
            assert.ok(s.height<=4500,`${name} ${key} cao ${s.height}px`);
            console.log(`height ${name} ${key} ${s.height}`);
          }
          assert.ok(s.overflow<=2,`${name} ${key} @${width} tràn ngang ${s.overflow}px`);
        }
        assert.deepEqual(errors,[]);
      });
    }
  });
}

test("đầu trang: một nút chính theo trạng thái",async()=>{
  for(const [name,label,href] of [["upcoming","Đăng ký",/zalo\.me|#dang-ky/],["ongoing","Xem lịch & tỉ số",/#schedule/],["done","Xem kết quả",/#overview/]]){
    await site.withPage(fixtures[name],{},async page=>{
      await open(page);
      const main=page.locator(".tournament-summary-actions .tournament-register-cta:visible");
      assert.equal(await main.count(),1,name);
      assert.equal((await main.innerText()).trim(),label,name);
      assert.match(await main.getAttribute("href"),href,name);
    });
  }
});

test("giải đã xong: đội vô địch, á quân, hạng ba nằm ở đầu, vô địch trong 1000px đầu",async()=>{
  await site.withPage(fixtures.done,{},async page=>{
    await open(page);
    const champion=page.locator("#tourChampions .champion-name").first();
    await champion.waitFor();
    const box=await champion.boundingBox();
    assert.ok(box.y+box.height<=1000,"vô địch ở "+Math.round(box.y+box.height)+"px");
    const podium=await page.locator("#tourPodium").innerText();
    assert.match(podium,/Á quân/);assert.match(podium,/Hạng ba/);
    const infoTop=(await page.locator("#tourEventFacts").boundingBox()).y;
    assert.ok((await page.locator("#tourPodium").boundingBox()).y<infoTop,"kết quả đứng trước thông tin");
  });
});

test("bảy địa chỉ cũ mở đúng tab",async()=>{
  const cases={"#overview":"overview","#participants":"participants","#memories":"memories","#knockout":"knockout","#standings":"standings","#schedule":"schedule","#dang-ky":"overview"};
  for(const [hash,key] of Object.entries(cases)){
    await site.withPage(fixtures.ongoing,{},async page=>{
      await open(page,hash);
      const s=await state(page);
      onlyPanel(s,key,hash);
      assert.equal(s.hash,hash,"giữ nguyên địa chỉ");
      assert.ok(s.tabs.includes(key),hash+": tab đang mở phải hiện trên thanh");
      if(hash!=="#overview"&&hash!=="#dang-ky"){
        const [nav,panel]=await Promise.all([page.locator(".tournament-tabs").boundingBox(),page.locator("#"+key).boundingBox()]);
        assert.ok(panel.y>=nav.y+nav.height-2&&panel.y<844,hash+": cuộn tới đúng phần ("+Math.round(panel.y)+")");
      }
    });
  }
});

test("đổi tab cập nhật địa chỉ nhưng không thêm lịch sử; Back một lần là rời trang",async()=>{
  await site.withPage(fixtures.ongoing,{},async page=>{
    await page.goto(site.base+"/about.html");
    await open(page);
    const start=(await state(page)).history;
    for(const key of ["standings","participants","overview","knockout"]){
      await page.locator("#tab-"+key).click();
      const s=await state(page);
      assert.equal(s.hash,"#"+key);assert.equal(s.history,start,"không đầy lịch sử");
    }
    await page.goBack();
    assert.match(page.url(),/about\.html$/);
  });
});

test("thanh tab dính, tab đang chọn luôn trong tầm nhìn; bàn phím đổi tab, focus thấy được",async()=>{
  await site.withPage(fixtures.ongoing,{width:320,height:700},async page=>{
    await open(page);
    await page.locator("#tab-schedule").focus();
    for(const key of ["knockout","standings","participants"]){
      await page.keyboard.press("ArrowRight");
      const s=await state(page);
      onlyPanel(s,key,"mũi tên phải");
      assert.equal(await page.evaluate(()=>document.activeElement.getAttribute("aria-controls")),key);
      const [nav,tab]=await Promise.all([page.locator(".tournament-tabs").boundingBox(),page.locator("#tab-"+key).boundingBox()]);
      assert.ok(tab.x>=nav.x-1&&tab.x+tab.width<=nav.x+nav.width+1,key+" nằm trong khung thanh tab");
    }
    const ring=await page.evaluate(()=>{const s=getComputedStyle(document.activeElement);return {style:s.outlineStyle,width:parseFloat(s.outlineWidth)}});
    assert.ok(ring.style!=="none"&&ring.width>=2,"focus nhìn thấy được "+JSON.stringify(ring));
    await page.keyboard.press("ArrowLeft");
    onlyPanel(await state(page),"standings","mũi tên trái");
    assert.equal(await page.locator('[role="tab"][tabindex="-1"]').count(),5,"chỉ tab đang chọn nằm trong thứ tự Tab");
    await page.evaluate(()=>scrollTo({top:document.body.scrollHeight,behavior:"instant"}));
    const [header,nav]=await Promise.all([page.locator(".public-header").boundingBox(),page.locator(".tournament-tabs").boundingBox()]);
    assert.ok(Math.abs(nav.y-(header.y+header.height))<=2,"thanh tab dính dưới đầu trang");
  });
});

test("cập nhật tỉ số trực tiếp không đổi tab đang xem và giữ phần Xem thêm đang mở",async()=>{
  const fixture=await tournamentFixture("ongoing");
  await site.withPage(fixture,{},async page=>{
    await open(page);
    await page.locator("#tourMatches .court-more > summary").first().click();
    fixture.db.exec("UPDATE matches SET current_score_a=9 WHERE id='cup-m12'");
    await page.evaluate(()=>load());
    assert.equal(await page.locator("#tourMatches .court-more").first().getAttribute("open"),"");
    assert.ok((await page.locator("#tourMatches .is-live strong").allInnerTexts()).includes("9"),"tỉ số mới");
    onlyPanel(await state(page),"schedule","giữ tab");
  });
});

test("giải chưa bốc thăm: chỉ có Tổng quan và Đội",async()=>{
  const fixture=await tournamentFixture("upcoming",{drawn:false,poster:null});
  await site.withPage(fixture,{},async(page,errors)=>{
    await open(page);
    const s=await state(page);
    assert.deepEqual(s.tabs,["overview","participants"]);
    assert.match(await page.locator(".tournament-banner-fallback").innerText(),/Giải Pickleup Mở Rộng/i,"không poster: ô thay thế có tên giải");
    assert.deepEqual(errors,[]);
  });
});

// Sơ đồ dự kiến nằm trong tab đang ẩn: GSAP tạm gắn phần tử ẩn vào DOM để đo, từng làm
// bracket-motion.js chạy lại mãi và treo trang trên máy bật chuyển động.
test("a planned bracket inside a hidden tab never freezes the page",async()=>{
  const fixture=await tournamentFixture("upcoming");
  fixture.db.exec("DELETE FROM matches WHERE bracket_slot IS NOT NULL");
  await site.withPage(fixture,{reducedMotion:"no-preference"},async(page,errors)=>{
    for(const hash of ["","#knockout","#overview"]){
      await page.goto(site.base+"/tournament.html?id=cup"+hash,{waitUntil:"domcontentloaded",timeout:8000});
      await page.locator("#tourBracket .bracket-round-pro").first().waitFor({state:"attached",timeout:8000});
      const answered=await Promise.race([page.evaluate(()=>new Promise(r=>setTimeout(()=>r(true),600))),new Promise(r=>setTimeout(()=>r(false),5000))]);
      assert.ok(answered,"main thread stays responsive "+hash);
    }
    assert.deepEqual(errors,[]);
  });
});
