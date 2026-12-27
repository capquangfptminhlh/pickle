// Phông hiển thị (in hoa nghiêng) chỉ còn cho h1, h2, con số và nhãn rất ngắn: tên đội, tên người, tên giải,
// đoạn mô tả, nút và ô nhập phải là chữ thường, đứng. Mọi tên đều bịa.
import assert from "node:assert/strict";
import {before,after,test} from "node:test";
import {startSite,tournamentFixture,LONG_NAME} from "./lib/site-harness.mjs";

let site,fixture;
before(async()=>{
  site=await startSite();
  fixture=await tournamentFixture("ongoing");
  await tournamentFixture("upcoming",{db:fixture,id:"next",name:LONG_NAME,drawn:false});
  await tournamentFixture("done",{db:fixture,id:"old",name:"Giải Mùa Thu 2026"});
  // Sân 2 có camera: bảng điểm đè lên video cũng phải là chữ thường.
  fixture.db.exec("UPDATE courts SET stream_url='https://www.youtube.com/watch?v=dQw4w9WgXcQ' WHERE id='cup-c2'");
});
after(async()=>{await site?.close()});

// Mỗi bộ chọn phải khớp ít nhất một phần tử đang hiện, để test không rỗng.
const PAGES=[
  ["/",[".public-team-row b:first-child",".public-match-tour",".tour-body h3",".tour-line",".tour-row h3",".top-player-copy b",".home-hero p",".home-actions a",".tour-cta",".cs-mobile-filter"]],
  ["/tournament.html?id=cup",[".court-match-card strong",".court-match-card button, .court-match-card a, .court-more summary"]],
  ["/tournament.html?id=cup#participants",[".tournament-group-head b",".tour-athlete-chip"]],
  ["/tournament.html?id=cup#standings",[".standing-row:not(.head) > span b"]],
  ["/tournament.html?id=old",[".champion-name","#tourPodium dd",".result-actions button",".rule-sheet summary, .rule-sheet-head span"]],
  ["/match.html?id=cup-m12",["#matchTeamA","#matchTeamB","#matchStage",".camera-empty",".share-btn"]],
  ["/match.html?id=cup-m17",[".cam-score-name"]],
  ["/match.html",["#matchNotFound a"]],
  ["/ranking.html",[".ranking-app-player b",".ranking-tabs button","#rankSearch"]]
];

for(const [path,selectors] of PAGES){
  test(`plain upright text for names, copy and controls: ${path}`,async()=>{
    await site.withPage(fixture,{},async(page,errors)=>{
      await page.goto(site.base+path,{waitUntil:"load"});
      await page.waitForLoadState("networkidle");
      for(const selector of selectors){
        await page.locator(selector).filter({visible:true}).first().waitFor();
        const wrong=await page.locator(selector).evaluateAll(els=>els.filter(el=>el.getClientRects().length).map(el=>{const s=getComputedStyle(el);return s.textTransform==="none"&&s.fontStyle==="normal"?null:el.textContent.trim().slice(0,30)+" "+s.textTransform+" "+s.fontStyle}).filter(x=>x!==null));
        assert.deepEqual(wrong,[],selector);
      }
      // Không còn chữ dài (từ ba từ trở lên) bị ép in hoa hoặc nghiêng ngoài h1, h2.
      const loud=await page.evaluate(()=>[...document.querySelectorAll("body *")].filter(el=>{
        if(!el.getClientRects().length||el.closest("h1,h2,script,style,option"))return false;
        const own=[...el.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent).join(" ").trim();
        if(own.split(/\s+/).filter(w=>/\p{L}/u.test(w)).length<3)return false;
        const s=getComputedStyle(el);return s.textTransform==="uppercase"||s.fontStyle==="italic";
      }).map(el=>el.outerHTML.slice(0,100)));
      assert.deepEqual(loud,[]);
      assert.deepEqual(errors,[]);
    });
  });
}
