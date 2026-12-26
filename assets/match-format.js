// Shared match-format helpers for admin, referee and public pages.
// Keeps rule labels in Vietnamese and in one place so every screen agrees.
(()=>{
  const esc=s=>String(s??"").replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[m]));
  const POINTS=[9,11,15,21,27];
  const RELAY=[0,5,7,9,11];
  const FORMATS={round_robin:"Vòng tròn",pool_to_knockout:"Vòng bảng + loại trực tiếp",single_elimination:"Loại trực tiếp",double_elimination:"Loại kép"};
  const EVENTS={singles:"Đơn",doubles:"Đôi",mixed_doubles:"Đôi nam nữ",team:"Đồng đội"};
  const TEAM_SIZES=[3,4];
  // MLP three-player relay uses independently drawn AB/BC/CA with thresholds 9/18/27,
  // rally, and the final point only counts for the serving side.
  const MLP_RELAY={bestOf:1,winByTwo:false,scoringMode:"rally",relaySegmentPoints:9,relayTeamSize:3,finalPointOnServe:true};
  // Pairs rotate cyclically so every player plays two legs (mirrors shared/scoring-rules.js).
  const relayPairs=n=>{const l="ABCD".slice(0,n);return [...l].map((x,i)=>x+l[(i+1)%n])};
  const relayInfo=(seg,size)=>seg&&size?(Number(size)===3?`Tổng ${seg*size} điểm: đổi cặp tại ${seg} / ${seg*2}; mỗi đội bốc thăm độc lập AB, BC, CA trước trận`:`Tổng ${seg*size} điểm: ${relayPairs(size).map((p,i)=>p+" đến "+seg*(i+1)).join(" → ")}`):"Mỗi game tính điểm riêng.";

  const withCurrent=(list,current)=>[...new Set([...list,Number(current)].filter(v=>Number.isFinite(v)))].sort((a,b)=>a-b);
  function pointOptions(selected){
    return withCurrent(POINTS,selected).map(v=>`<option value="${v}" ${Number(selected)===v?"selected":""}>${v}</option>`).join("");
  }
  function relayOptions(selected){
    return withCurrent(RELAY,selected||0).map(v=>`<option value="${v}" ${Number(selected||0)===v?"selected":""}>${v?`Mỗi lượt ${v} điểm`:"Không chạy điểm"}</option>`).join("");
  }
  function teamSizeOptions(selected){
    const current=Number(selected)||3;
    return TEAM_SIZES.map(v=>`<option value="${v}" ${current===v?"selected":""}>${v} người (${v===3?"bốc thăm AB, BC, CA":relayPairs(v).join(" → ")})</option>`).join("");
  }
  // Extra rule fields; ids are `${prefix}Relay`, `${prefix}TeamSize`, `${prefix}FinalServe`, `${prefix}Third`.
  // fields: CSS selectors of the form's own bestOf/points/scoring/winByTwo controls,
  // used by the MLP preset button.
  function extraFieldsHtml(prefix,d={},{disabled=false,fields={}}={}){
    const dis=disabled?"disabled":"";
    const preset=`data-mlp-preset="${esc(prefix)}" data-best="${esc(fields.bestOf||"")}" data-points="${esc(fields.points||"")}" data-scoring="${esc(fields.scoring||"")}" data-win2="${esc(fields.winByTwo||"")}"`;
    const seg=Number(d.relaySegmentPoints||0),size=Number(d.relayTeamSize||0)||3;
    return `<div class="relay-fields" style="display:contents" data-relay-prefix="${esc(prefix)}" ${preset.replace(/data-mlp-preset="[^"]*" /,"")}>
      <label class="field">Chạy điểm (đổi cặp)<select id="${prefix}Relay" ${dis}>${relayOptions(seg)}</select></label>
      <label class="field">Số người mỗi đội<select id="${prefix}TeamSize" ${dis||(seg?"":"disabled")}>${teamSizeOptions(size)}</select></label>
      <small class="field full field-hint" id="${prefix}RelayInfo">${esc(relayInfo(seg,size))}</small></div>
      <label class="field" style="align-content:end"><span><input id="${prefix}FinalServe" type="checkbox" ${d.finalPointOnServe?"checked":""} ${dis}> Điểm cuối phải ghi khi cầm giao</span></label>
      <label class="field" style="align-content:end"><span><input id="${prefix}Third" type="checkbox" ${d.thirdPlaceMatch?"checked":""} ${dis}> Tranh hạng ba nhánh chính / Serie A</span></label>
      <label class="field"><span><input id="${prefix}SeriesB" type="checkbox" ${d.seriesBEnabled?"checked":""} ${dis}> Bật Serie B: hạng 3 mỗi bảng</span><small class="field-hint">Chỉ dùng với vòng bảng + loại trực tiếp; Serie A lấy Top 1 hoặc Top 2. Mỗi bảng cần ít nhất 3 đội.</small></label>
      <label class="field"><span><input id="${prefix}SeriesBThird" type="checkbox" ${d.seriesBThirdPlaceMatch?"checked":""} ${dis}> Tranh hạng ba Serie B</span><small class="field-hint">Hai đội thua bán kết Serie B đánh riêng.</small></label>
      ${disabled?"":`<div class="field full"><button type="button" class="btn secondary" ${preset}>Áp dụng luật MLP chạy điểm (mỗi lượt 9 điểm)</button><small class="field-hint">1 game rally, mỗi cặp đánh 9 điểm rồi đổi cặp; tổng điểm = 9 × số người (3 người: 27, 4 người: 36); điểm cuối phải ghi khi cầm giao. Đổi "Số người mỗi đội" bất cứ lúc nào, tổng điểm tự cập nhật.</small></div>`}`;
  }
  function readExtra(prefix){
    const el=id=>document.getElementById(prefix+id);
    const seg=Number(el("Relay")?.value||0);
    return {relaySegmentPoints:seg,relayTeamSize:seg?Number(el("TeamSize")?.value||3):0,finalPointOnServe:Boolean(el("FinalServe")?.checked),thirdPlaceMatch:Boolean(el("Third")?.checked),seriesBEnabled:Boolean(el("SeriesB")?.checked),seriesBThirdPlaceMatch:Boolean(el("SeriesBThird")?.checked)};
  }
  document.addEventListener("click",e=>{
    const button=e.target.closest?.("[data-mlp-preset]");if(!button)return;
    const prefix=button.dataset.mlpPreset,q=sel=>sel?document.querySelector(sel):null;
    const set=(el,value)=>{
      if(!el)return;
      if(el.type==="checkbox")el.checked=Boolean(value);
      else{if(el.tagName==="SELECT"&&![...el.options].some(o=>o.value===String(value)))el.add(new Option(String(value),String(value)));el.value=String(value)}
      el.dispatchEvent(new Event("change",{bubbles:true}));
    };
    set(q(button.dataset.scoring),MLP_RELAY.scoringMode);
    // Keep the team size already chosen in the form (3 by default).
    set(document.getElementById(prefix+"Relay"),MLP_RELAY.relaySegmentPoints);set(document.getElementById(prefix+"FinalServe"),MLP_RELAY.finalPointOnServe);
  });
  // Relay total = points per leg × players: keep the form's own target, best-of
  // and win-by-two in step so the admin never types a total by hand.
  document.addEventListener("change",e=>{
    const wrap=e.target.closest?.(".relay-fields");if(!wrap)return;
    const prefix=wrap.dataset.relayPrefix,el=id=>document.getElementById(prefix+id),q=sel=>sel?document.querySelector(sel):null;
    const seg=Number(el("Relay")?.value||0),size=Number(el("TeamSize")?.value||3);
    if(el("TeamSize"))el("TeamSize").disabled=!seg;
    if(el("RelayInfo"))el("RelayInfo").textContent=relayInfo(seg,size);
    if(!seg)return;
    const setVal=(node,value)=>{if(!node)return;if(node.type==="checkbox"){node.checked=Boolean(value);return}if(node.tagName==="SELECT"&&![...node.options].some(o=>o.value===String(value)))node.add(new Option(String(value),String(value)));node.value=String(value)};
    setVal(q(wrap.dataset.points),seg*size);setVal(q(wrap.dataset.best),1);setVal(q(wrap.dataset.win2),false);
  });
  function relayLeg(a,b,d){
    const seg=Number(d?.relaySegmentPoints||0),target=Number(d?.pointsToWin||0);
    if(!seg||!target)return null;
    const count=Math.ceil(target/seg),index=Math.min(count-1,Math.floor(Math.max(Number(a)||0,Number(b)||0)/seg));
    return {index,count,size:Number(d?.relayTeamSize||0)||count,until:Math.min(target,(index+1)*seg)};
  }
  // "Cặp AB/BC/CA" (3 players) or "Cặp AB/BC/CD/DA" (4 players); "Lượt n" otherwise.
  function legName(index,size){
    if(Number(size)===3)return "Lượt "+(index+1)+" (theo bốc thăm từng đội)";
    if(TEAM_SIZES.includes(size))return "Cặp "+relayPairs(size)[index];
    return "Lượt "+(index+1);
  }
  function legText(a,b,d){
    const leg=relayLeg(a,b,d);if(!leg)return "";
    const next=leg.index+1<leg.count?` • tiếp theo: ${legName(leg.index+1,leg.size)}`:"";
    return `Đang đánh: ${legName(leg.index,leg.size)} • đến ${leg.until} điểm${next}`;
  }
  // Sub-match labels for team events: three-player teams rotate AB/BC/CA,
  // classic MLP (four players) uses gender doubles plus Dreambreaker.
  function teamGameLabels(rosterSize){
    if(rosterSize===3)return ["Game 1: Cặp AB","Game 2: Cặp BC","Game 3: Cặp CA"];
    return ["Trận 1: Đôi Nữ","Trận 2: Đôi Nam","Trận 3: Đôi Nam Nữ 1","Trận 4: Đôi Nam Nữ 2","Trận 5: Dreambreaker (nếu 2-2)"];
  }
  function rulesSummary(d){
    if(!d)return "";
    if(d.stageRulesEnabled){
      return "Vòng bảng / tứ kết / bán kết / tranh hạng ba: 1 set 11 điểm, không cách 2 • Chung kết: "+(d.finalFormat==="best3_11"?"Best of 3, mỗi set 11 điểm":"1 set 15 điểm")+" (không cách 2)";
    }
    const parts=[];
    const size=Number(d.relayTeamSize||0)||Math.round(Number(d.pointsToWin)/Number(d.relaySegmentPoints||1));
    if(Number(d.relaySegmentPoints)>0)parts.push(`Chạy điểm ${size} lượt × ${d.relaySegmentPoints} = ${d.pointsToWin} điểm`,size===3?"Đội 3 người, mỗi đội bốc thăm độc lập AB, BC, CA trước trận":`Đội ${size} người, thứ tự cặp ${relayPairs(size).join(" → ")}`);
    else parts.push(`${Number(d.bestOf)===1?"1 game":`${d.bestOf} game thắng ${Math.ceil(Number(d.bestOf)/2)}`} • ${d.pointsToWin} điểm`);
    parts.push(d.scoringMode==="rally"?"Rally (pha nào cũng tính điểm)":"Chỉ bên giao được điểm");
    if(!Number(d.relaySegmentPoints))parts.push(d.winByTwo?"Thắng cách 2":"Không cần cách 2");
    if(d.finalPointOnServe)parts.push(`Điểm ${d.pointsToWin} phải ghi khi cầm giao`);
    if(d.thirdPlaceMatch)parts.push("Có tranh hạng ba");
    if(d.seriesBEnabled)parts.push(`Serie A: Top ${Number(d.advanceCount)||2} mỗi bảng`,`Serie B: hạng 3 mỗi bảng${d.seriesBThirdPlaceMatch?", có tranh hạng ba":""}`);
    return parts.join(" • ");
  }
  // Mirrors shared/scoring-rules.js validateSet: a game ends exactly at the
  // target, or two clear out of a win-by-two deuce.
  function gameWon(a,b,target,winByTwo){
    a=Number(a)||0;b=Number(b)||0;target=Number(target)||11;
    const hi=Math.max(a,b),lo=Math.min(a,b);
    if(a===b||hi<target)return false;
    if(!winByTwo)return hi===target;
    return hi===target?hi-lo>=2:hi-lo===2;
  }
  // Mirrors shared/scoring-rules.js timeoutsPerGame.
  const timeoutLimit=d=>Number(d?.pointsToWin)>=15?3:2;
  // Structured rules for the public "Thể lệ" sheet: a relay timeline (if any)
  // plus short facts, each a big value with a one-line note.
  function ruleSheet(d){
    if(!d)return {kicker:"",facts:[],relay:null};
    const seg=Number(d.relaySegmentPoints||0),target=Number(d.pointsToWin||0);
    const size=Number(d.relayTeamSize||0)||(seg?Math.round(target/seg):0);
    const relay=seg&&TEAM_SIZES.includes(size)?relayPairs(size).map((pair,i)=>({pair:size===3?"Lượt "+(i+1):pair,from:i*seg,to:Math.min(target,(i+1)*seg)})):null;
    const bestOf=Number(d.bestOf||1),facts=[];
    if(d.stageRulesEnabled){
      facts.push({label:"Vòng bảng → bán kết",value:"1 set · 11 điểm",note:"chạm 11 thắng, không cần cách 2"});
      facts.push({label:"Chung kết",value:d.finalFormat==="best3_11"?"Best of 3 · 11 điểm":"1 set · 15 điểm",note:"không cần cách 2"});
      facts.push({label:"Timeout",value:"Theo điểm thắng",note:"2 lần/set 11 điểm; 3 lần/set 15 điểm"});
      return {kicker:`${eventLabel(d.eventType)} · ${formatLabel(d.format)}`,facts,relay:null};
    }
    if(relay&&size===3)facts.push({label:"Cặp thi đấu",value:"AB / BC / CA",note:"Mỗi đội bốc thăm độc lập thứ tự trước trận"});
    if(relay)facts.push({label:"Điểm thắng",value:`${target} điểm`,note:`1 game chạy điểm, ${size} lượt × ${seg}`});
    else{
      facts.push({label:"Mỗi trận",value:bestOf===1?"1 game":`${bestOf} game`,note:bestOf===1?"thắng game là thắng trận":`thắng ${Math.ceil(bestOf/2)} game trước`});
      facts.push({label:"Điểm mỗi game",value:`${target} điểm`,note:d.winByTwo?"phải thắng cách 2":"không cần cách 2"});
    }
    facts.push(d.scoringMode==="rally"
      ?{label:"Cách tính",value:"Rally",note:"pha nào cũng tính điểm"}
      :{label:"Cách tính",value:"Giao bóng",note:"chỉ bên giao được điểm"});
    if(d.finalPointOnServe)facts.push({label:"Điểm quyết định",value:`Điểm ${target}`,note:"phải ghi khi đang cầm giao"});
    if(d.format==="pool_to_knockout")facts.push({label:"Vào loại trực tiếp",value:`Top ${Math.max(1,Number(d.advanceCount||2))}`,note:"mỗi bảng"});
    if(d.seriesBEnabled)facts.push({label:"Serie B",value:"Hạng 3",note:`mỗi bảng xuống nhánh B${d.seriesBThirdPlaceMatch?" • có tranh hạng ba":""}`});
    else if(d.format==="round_robin")facts.push({label:"Xếp hạng",value:"Vòng tròn",note:"không có loại trực tiếp"});
    if(d.format!=="round_robin")facts.push(d.thirdPlaceMatch
      ?{label:"Hạng ba",value:"Có trận",note:"2 đội thua bán kết đá tranh"}
      :{label:"Hạng ba",value:"Đồng hạng",note:"không đá tranh hạng ba"});
    facts.push({label:"Timeout",value:`${timeoutLimit(d)} lần`,note:"mỗi đội, mỗi game"});
    return {kicker:`${eventLabel(d.eventType)} · ${formatLabel(d.format)}`,facts,relay};
  }
  // "Thể thức & cách chơi": numbered steps built ONLY from fields the division/tournament really has.
  // A step whose source field is missing is skipped; callers hide the block when fewer than 2 steps.
  function howToSteps(d,t={}){
    if(!d)return [];
    const steps=[],target=Number(d.pointsToWin||0),seg=Number(d.relaySegmentPoints||0),bestOf=Number(d.bestOf||0);
    const size=Number(d.relayTeamSize||0)||(seg&&target?Math.round(target/seg):0);
    if(d.format&&FORMATS[d.format])steps.push({title:formatLabel(d.format),text:`${eventLabel(d.eventType)} — ${d.format==="pool_to_knockout"?"chia bảng đánh vòng tròn, sau đó loại trực tiếp.":d.format==="round_robin"?"các đội gặp nhau hết một lượt, xếp hạng theo kết quả.":"thua là bị loại."}`});
    if(seg&&TEAM_SIZES.includes(size))steps.push({title:`Đội ${size} người, đổi cặp`,text:size===3?"Mỗi trận đánh lần lượt các cặp AB, BC, CA; thứ tự do mỗi đội bốc thăm.":`Mỗi trận đánh lần lượt các cặp ${relayPairs(size).join(", ")}.`});
    if(target)steps.push({title:seg&&size?`Chạm ${target} là thắng`:`Chạm ${target} điểm`,text:seg&&size?`Điểm cộng dồn, cứ ${seg} điểm thì đổi cặp.`:`${bestOf>1?`Thắng ${Math.ceil(bestOf/2)} trong ${bestOf} game. `:bestOf===1?"Một game quyết định trận. ":""}${d.winByTwo?"Phải hơn đối thủ 2 điểm.":"Không cần cách biệt 2 điểm."}`,marks:seg&&size?Array.from({length:size},(_,i)=>Math.min(target,(i+1)*seg)):null});
    if(d.format==="pool_to_knockout"&&Number(d.advanceCount)>0)steps.push({title:"Vào vòng trong",text:`Top ${Number(d.advanceCount)} mỗi bảng vào loại trực tiếp.`});
    else if(d.format&&d.format!=="round_robin"&&FORMATS[d.format])steps.push({title:"Hạng ba",text:d.thirdPlaceMatch?"Hai đội thua bán kết đá tranh hạng ba.":"Không đá tranh hạng ba."});
    const note=String(t.description||t.rules||"").trim();
    if(note)steps.push({title:"Lưu ý từ BTC",text:note.slice(0,220)});
    return steps;
  }
  // One block per distinct rule set. Divisions nobody plays in (the empty default one) are left out;
  // divisions sharing the same rules are listed together. `names` is empty when no label is needed.
  function howToGroups(divs=[],t={},activeIds=new Set()){
    const active=divs.filter(d=>activeIds.has(d.id)),used=active.length?active:divs;
    const groups=new Map();
    for(const d of used){
      const steps=howToSteps(d,{});
      if(!steps.length)continue;
      const key=JSON.stringify(steps);
      if(!groups.has(key))groups.set(key,{names:[],steps});
      groups.get(key).names.push(String(d.name||eventLabel(d.eventType)));
    }
    const out=[...groups.values()];
    if(out.length===1&&used.length===divs.length)out[0].names=[];
    const note=howToSteps(used[0],t).find(s=>s.title==="Lưu ý từ BTC");
    if(note&&out.length===1)out[0].steps=[...out[0].steps,note];
    else if(note&&out.length)out.push({names:["Chung cho cả giải"],steps:[note]});
    return out;
  }
  const formatLabel=f=>FORMATS[f]||"Thể thức đang cập nhật";
  const eventLabel=e=>EVENTS[e]||"Nội dung";
  window.PickleMatchFormat={esc,gameWon,timeoutLimit,ruleSheet,howToSteps,howToGroups,MLP_RELAY,relayPairs,pointOptions,relayOptions,teamSizeOptions,extraFieldsHtml,readExtra,relayLeg,legName,legText,teamGameLabels,rulesSummary,formatLabel,eventLabel};
})();
