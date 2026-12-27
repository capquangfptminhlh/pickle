// Knockout bracket: connectors between rounds for 4/8/16 teams and with byes, loser/TBD styling, live match red + LIVE label,
// winner accent, horizontal scroll inside the bracket only at 390 (page never overflows), live round scrolled into view.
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

async function draw({size,width,bye=false,live=true,theme="light",reduced=false}){
  const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:"block",reducedMotion:reduced?"reduce":"no-preference"});
  const page=await ctx.newPage();
  await page.goto(base+"/tournament.html",{waitUntil:"domcontentloaded"});
  await page.waitForLoadState("load");await page.waitForFunction(()=>window.PickleBracket);
  const info=await page.evaluate(({size,bye,live,theme})=>{
    document.documentElement.dataset.theme=theme;
    const matches=[],rounds=Math.log2(size);
    for(let r=1;r<=rounds;r++)for(let i=0;i<size/2**r;i++){
      const m={id:`m${r}_${i}`,divisionId:"d",bracketSlot:`SE-R${r}-M${i+1}`,a:null,b:null,status:"scheduled",sets:[],time:"09:00",court:"1"};
      if(r===1){m.a=`t${i*2}`;m.b=`t${i*2+1}`}
      matches.push(m);
    }
    const first=matches.find(m=>m.id==="m1_0");
    if(bye){first.b=null;first.status="completed";first.winner=first.a;matches.find(m=>m.id==="m2_0").a=first.a}
    else{first.status="done";first.winner=first.a;first.sets=[[11,5]];if(rounds>1)matches.find(m=>m.id==="m2_0").a=first.a}
    if(live){const l=matches.find(m=>m.id==="m1_"+(size/2-1));l.status="live"}
    const host=document.createElement("div");host.id="tourBracket";
    document.body.innerHTML="";document.body.appendChild(host);
    host.innerHTML=PickleBracket.render(matches,id=>id?"Đội "+id.slice(1):"Chờ xác định",{showChampions:true});
    return {total:matches.length,rounds};
  },{size,bye,live,theme});
  await page.waitForSelector("#tourBracket .bracket-connectors [data-connector-source]",{state:"attached",timeout:5000});
  await page.waitForTimeout(700);
  return {ctx,page,info};
}

for(const size of [4,8,16]){
  test(`${size} teams: one connector line per non-final match, rounds are columns`,async()=>{
    const {ctx,page,info}=await draw({size,width:1440});
    try{
      const r=await page.evaluate(()=>({
        rounds:document.querySelectorAll("#tourBracket .bracket-round-pro").length,
        lines:document.querySelectorAll("#tourBracket .bracket-connector-line").length,
        glow:getComputedStyle(document.querySelector("#tourBracket .bracket-connector-glow")).display,
        cols:new Set([...document.querySelectorAll("#tourBracket .bracket-round-pro")].map(e=>Math.round(e.getBoundingClientRect().left))).size,
        font:getComputedStyle(document.querySelector("#tourBracket .bracket-round-pro > h3")).fontStyle,
        stroke:getComputedStyle(document.querySelector("#tourBracket .bracket-connector-line")).strokeDasharray,
      }));
      assert.equal(r.rounds,info.rounds);
      assert.equal(r.lines,info.total-1,"each match except the final feeds the next round");
      assert.equal(r.cols,info.rounds);
      assert.equal(r.font,"normal","round headings are plain text on public pages");
      assert.equal(r.glow,"none");
    }finally{await ctx.close()}
  });
}

test("bye: the match with a missing opponent keeps its slot, the TBD side is dimmed and the winner advances",async()=>{
  const {ctx,page,info}=await draw({size:8,width:1440,bye:true,live:false});
  try{
    const r=await page.evaluate(()=>{
      const lines=document.querySelectorAll("#tourBracket .bracket-connector-line").length;
      const m=document.querySelector('[data-bracket-match="m1_0"]');
      const teams=[...m.querySelectorAll(".bracket-team")];
      return {lines,winCls:teams[0].classList.contains("win"),tbdOpacity:getComputedStyle(teams[1]).opacity,tbdTeam:teams[1].dataset.teamId,
        next:document.querySelector('[data-bracket-match="m2_0"] .bracket-team')?.dataset.teamId};
    });
    assert.equal(r.lines,info.total-1);
    assert.ok(r.winCls);assert.equal(r.tbdTeam,"");assert.ok(Number(r.tbdOpacity)<1);assert.equal(r.next,"t0");
  }finally{await ctx.close()}
});

test("winner row gets the accent background, live match is red with a LIVE label, no blue anywhere on pending labels",async()=>{
  for(const theme of ["light","dark"]){
    const {ctx,page}=await draw({size:8,width:1440,theme});
    try{
      const r=await page.evaluate(()=>{
        const css=n=>getComputedStyle(n);
        const win=css(document.querySelector("#tourBracket .bracket-team.win")).backgroundImage;
        const live=document.querySelector("#tourBracket .bracket-match.is-live");
        const lbl=live.querySelector(".bracket-match-meta b");
        const wait=document.querySelector("#tourBracket .bracket-match.is-wait .bracket-match-meta b");
        const rgb=c=>c.match(/\d+(\.\d+)?/g).slice(0,3).map(Number);
        const blue=c=>{const [r,g,b]=rgb(c);return b>r+40&&b>g+10};
        return {win,liveBorder:css(live).borderTopColor,label:lbl.textContent,labelBg:css(lbl).backgroundColor,
          waitBlue:blue(css(wait).backgroundColor)||blue(css(wait).color),pt:css(document.querySelector("#tourBracket .bracket-team > b")).fontStyle};
      });
      assert.match(r.win,/linear-gradient/);
      assert.equal(r.label,"TRỰC TIẾP");
      const [lr,lg,lb]=r.liveBorder.match(/\d+/g).map(Number);assert.ok(lr>lg+60&&lr>lb+60,"live border is red: "+r.liveBorder);
      assert.ok(!r.waitBlue,"pending label must not be blue");
      assert.equal(r.pt,"italic");
    }finally{await ctx.close()}
  }
});

test("390px: bracket scrolls horizontally with scroll-snap, page does not overflow, live round is brought into view",async()=>{
  const {ctx,page}=await draw({size:16,width:390,live:true});
  try{
    // live match is in the first round for this fixture, so also check a live match in a later round
    const r=await page.evaluate(()=>{
      const t=document.querySelector("#tourBracket .bracket");
      return {page:document.documentElement.scrollWidth<=innerWidth,scrolls:t.scrollWidth>t.clientWidth,snap:getComputedStyle(t).scrollSnapType,ox:getComputedStyle(t).overflowX};
    });
    assert.ok(r.page,"page must not overflow horizontally");assert.ok(r.scrolls);assert.match(r.snap,/x/);assert.equal(r.ox,"auto");
  }finally{await ctx.close()}
  const ctx2=await browser.newContext({viewport:{width:390,height:900},serviceWorkers:"block"});
  try{
    const page2=await ctx2.newPage();
    await page2.goto(base+"/tournament.html",{waitUntil:"domcontentloaded"});
    await page2.waitForLoadState("load");await page2.waitForFunction(()=>window.PickleBracket);
    await page2.evaluate(()=>{
      const mk=(r,i,o={})=>({id:`m${r}_${i}`,divisionId:"d",bracketSlot:`SE-R${r}-M${i+1}`,a:"t"+i,b:"u"+i,status:"scheduled",sets:[],time:"09:00",court:"1",...o});
      const matches=[mk(1,0,{status:"done",winner:"t0",sets:[[11,3]]}),mk(1,1,{status:"done",winner:"t1",sets:[[11,3]]}),mk(1,2,{status:"done",winner:"t2",sets:[[11,3]]}),mk(1,3,{status:"done",winner:"t3",sets:[[11,3]]}),
        mk(2,0,{status:"done",winner:"t0",sets:[[11,3]]}),mk(2,1,{status:"live"}),mk(3,0,{a:"t0",b:null})];
      const host=document.createElement("div");host.id="tourBracket";document.body.innerHTML="";document.body.appendChild(host);
      host.innerHTML=PickleBracket.render(matches,id=>id||"Chờ xác định",{});
    });
    await page2.waitForSelector("#tourBracket .bracket-connectors [data-connector-source]",{state:"attached"});
    await page2.waitForTimeout(400);
    const v=await page2.evaluate(()=>{
      const t=document.querySelector("#tourBracket .bracket"),live=document.querySelector("#tourBracket .is-live").getBoundingClientRect(),tr=t.getBoundingClientRect();
      return {scrollLeft:t.scrollLeft,inView:live.left>=tr.left-1&&live.right<=tr.right+1};
    });
    assert.ok(v.scrollLeft>0,"tree scrolled toward the live round");assert.ok(v.inView,"live match fully visible");
  }finally{await ctx2.close()}
});

test("reduced motion: connectors are drawn immediately with no animation",async()=>{
  const {ctx,page}=await draw({size:8,width:1440,reduced:true});
  try{
    const a=await page.evaluate(()=>{const s=getComputedStyle(document.querySelector("#tourBracket .bracket-connectors"));return {name:s.animationName,op:s.opacity}});
    assert.equal(a.name,"none");assert.equal(a.op,"1");
  }finally{await ctx.close()}
});

test("running and paused matches show the current game points, roll only on a real change; missing time/court is left out",async()=>{
  const ctx=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:"block"});
  try{
    const page=await ctx.newPage();
    await page.goto(base+"/tournament.html",{waitUntil:"domcontentloaded"});
    await page.waitForLoadState("load");await page.waitForFunction(()=>window.PickleBracket&&window.PickleScoreMotion);
    await page.evaluate(()=>{
      const mk=(r,i,o={})=>({id:`s${r}_${i}`,divisionId:"d",bracketSlot:`SE-R${r}-M${i+1}`,a:"t"+i,b:"u"+i,status:"wait",sets:[],time:"—",court:"—",...o});
      const host=document.createElement("div");host.id="tourBracket";document.body.innerHTML="";document.body.appendChild(host);
      window.matches_=[mk(1,0,{status:"live",current:[6,3],time:"09:00",court:2}),mk(1,1,{status:"paused",current:[4,8],court:"Sân 3"}),
        mk(1,2,{status:"done",winner:"t2",sets:[[11,3]],current:[11,3]}),mk(1,3),mk(2,0),mk(2,1),mk(3,0)];
      window.draw_=()=>{host.innerHTML=PickleBracket.render(window.matches_,id=>id||"Chờ xác định",{})};
      window.draw_();
    });
    const read=()=>page.evaluate(()=>Object.fromEntries(["s1_0","s1_1","s1_2","s1_3"].map(id=>{
      const m=document.querySelector(`#tourBracket [data-bracket-match="${id}"]`);
      return [id,{pts:[...m.querySelectorAll(".bracket-team > b")].map(b=>b.textContent),meta:m.querySelector(".bracket-match-meta span").textContent,
        label:m.querySelector(".bracket-match-meta b").textContent,ticks:m.querySelectorAll(".is-tick").length,scored:m.querySelectorAll(".is-scored").length}];
    })));
    let v=await read();
    assert.deepEqual(v.s1_0.pts,["6","3"]);assert.equal(v.s1_0.label,"TRỰC TIẾP");assert.equal(v.s1_0.meta,"09:00 • Sân 2");
    assert.deepEqual(v.s1_1.pts,["4","8"]);assert.equal(v.s1_1.label,"TẠM DỪNG");assert.equal(v.s1_1.meta,"Sân 3");
    assert.deepEqual(v.s1_2.pts,["1","0"],"finished match keeps games won");
    assert.deepEqual(v.s1_3.pts,["",""]);assert.equal(v.s1_3.meta,"");
    assert.equal(v.s1_0.ticks+v.s1_0.scored,0,"no motion on first draw");
    // Re-render without a change: nothing flashes. State is read in the same task, before any class can expire.
    const same=await page.evaluate(async()=>{window.draw_();await null;return document.querySelectorAll("#tourBracket :is(.is-tick,.is-scored)").length});
    assert.equal(same,0);
    const changed=await page.evaluate(async()=>{window.matches_[0].current=[7,3];window.draw_();await null;
      return {tick:[...document.querySelectorAll("#tourBracket .is-tick")].map(e=>e.textContent),scored:document.querySelectorAll("#tourBracket .is-scored").length}});
    assert.deepEqual(changed,{tick:["7"],scored:1});
  }finally{await ctx.close()}
});

test("390px: live updates rebuild the bracket without losing the scroll position",async()=>{
  const ctx=await browser.newContext({viewport:{width:390,height:900},serviceWorkers:"block"});
  try{
    const page=await ctx.newPage();
    await page.goto(base+"/tournament.html",{waitUntil:"domcontentloaded"});
    await page.waitForLoadState("load");await page.waitForFunction(()=>window.PickleBracket);
    await page.evaluate(()=>{
      const mk=(r,i,o={})=>({id:`k${r}_${i}`,divisionId:"d",bracketSlot:`SE-R${r}-M${i+1}`,a:"t"+i,b:"u"+i,status:"wait",sets:[],current:[0,0],...o});
      const host=document.createElement("div");host.id="tourBracket";document.body.innerHTML="";document.body.appendChild(host);
      window.matches_=[mk(1,0,{status:"done",winner:"t0",sets:[[11,3]]}),mk(1,1,{status:"done",winner:"t1",sets:[[11,3]]}),mk(2,0,{status:"live"})];
      window.draw_=()=>{host.innerHTML=PickleBracket.render(window.matches_,id=>id||"Chờ xác định",{})};
      window.draw_();
    });
    const left=()=>page.evaluate(async()=>{await new Promise(d=>requestAnimationFrame(()=>requestAnimationFrame(d)));return document.querySelector("#tourBracket .bracket").scrollLeft});
    const centred=await left();
    assert.ok(centred>0,"live final is brought into view");
    await page.evaluate(()=>{window.matches_[2].current=[1,0];window.draw_()});
    assert.ok(Math.abs(await left()-centred)<=2,"position survives a re-render");
    await page.evaluate(()=>{document.querySelector("#tourBracket .bracket").scrollLeft=0});
    await left();
    await page.evaluate(()=>{window.matches_[2].current=[2,0];window.draw_()});
    assert.equal(await left(),0,"a viewer who swiped back is not pulled away");
  }finally{await ctx.close()}
});

test("a bye shows no score and a dimmed empty slot; unplayed matches have no winner row",async()=>{
  const {ctx,page}=await draw({size:8,width:1440,bye:true,live:false});
  try{
    const r=await page.evaluate(()=>{
      const m=document.querySelector('[data-bracket-match="m1_0"]'),later=document.querySelector('[data-bracket-match="m3_0"]');
      return {label:m.querySelector(".bracket-match-meta b").textContent,pts:[...m.querySelectorAll(".bracket-team > b")].map(b=>b.textContent),
        other:m.querySelectorAll(".bracket-team > span")[1].textContent,wins:later.querySelectorAll(".bracket-team.win").length,
        dim:getComputedStyle(later.querySelector(".bracket-team")).opacity};
    });
    assert.deepEqual(r,{label:"SUẤT MIỄN",pts:["",""],other:"Không có đối thủ",wins:0,dim:"0.75"});
  }finally{await ctx.close()}
});
