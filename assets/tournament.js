function unlockTournamentScroll(){
  document.documentElement.style.height="auto";
  document.documentElement.style.overflowY="auto";
  document.body.classList.remove("app-drawer-open","route-leaving");
  document.body.style.position="static";
  document.body.style.height="auto";
  document.body.style.overflowY="visible";
  document.body.style.overflowX="clip";
  document.body.style.touchAction="auto";
}
unlockTournamentScroll();
addEventListener("pageshow",unlockTournamentScroll);
addEventListener("visibilitychange",()=>{if(!document.hidden)unlockTournamentScroll()});
let state=null,sponsors=[],realtimeConnected=false,realtimeRefreshPromise=null;const enteredTournamentCards=new Set();const $=s=>document.querySelector(s);const id=new URLSearchParams(location.search).get("id");
const esc=s=>String(s??"").replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[m]));
const team=x=>state?.teams.find(t=>t.id===x)?.name||"Chưa xác định";
const teamPlayers=id=>(state?.teamPlayers?.[id]||[]).map(pid=>state?.players?.find(p=>p.id===pid)).filter(Boolean);
const teamAvatar=id=>teamPlayers(id)[0]?.avatar_url||"";
const initials=n=>(n||"VĐV").trim().split(/\s+/).slice(-2).map(x=>x[0]||"").join("").toUpperCase();
const fmtRating=v=>{const n=Number(v);return Number.isFinite(n)?(Math.round(n*100)/100).toFixed((Math.round(n*100)%100)===0?1:2):"—"};
const athleteChip=p=>{const av=p?.avatar_url?`<img src="${esc(p.avatar_url)}" alt="${esc(p.full_name||"VĐV")}" loading="lazy" class="tour-athlete-avatar">`:`<span class="tour-athlete-avatar tour-athlete-fallback">${esc(initials(p?.full_name))}</span>`;return `<span class="tour-athlete-chip">${av}<span class="tour-athlete-copy"><b>${esc(p?.full_name||"VĐV")}</b><small><strong>${fmtRating(p?.rating)}</strong> điểm</small></span></span>`}
const badge=s=>s==="live"?'<span class="badge live">TRỰC TIẾP</span>':s==="done"?'<span class="badge done">KẾT THÚC</span>':s==="paused"?'<span class="badge wait">TẠM DỪNG</span>':'<span class="badge wait">SẮP ĐẤU</span>';
const statusMeta=s=>({live:["ĐANG DIỄN RA","live"],registration:["ĐANG NHẬN ĐĂNG KÝ","blue"],open:["ĐANG NHẬN ĐĂNG KÝ","blue"],completed:["ĐÃ KẾT THÚC","done"],past:["ĐÃ DIỄN RA","done"],cancelled:["ĐÃ HỦY","done"]}[s]||["SẮP DIỄN RA","wait"]);
const mf=window.PickleMatchFormat||{eventLabel:x=>x||"Nội dung",formatLabel:x=>x||"",rulesSummary:d=>`${d.bestOf} game • ${d.pointsToWin} điểm`};
const safeHttps=s=>{if(!s)return "#";try{const u=new URL(s,location.origin);return u.protocol==="https:"?s:"#"}catch{return "#"}};
const detailIcon=name=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+({
  calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18M8 15h2M14 15h2"/>',
  racket:'<ellipse cx="14" cy="9" rx="6" ry="7" transform="rotate(35 14 9)"/><path d="m10 15-6 7-3-3 6-6M12 4l6 6M10 7l7 6M11 12l6-7"/>',
  card:'<rect x="2" y="4" width="20" height="16" rx="3"/><path d="M2 9h20M6 15h4"/>',
  pin:'<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>'
}[name]||'')+'</svg>';
// Ô "Tìm trận của bạn": giữ nguyên khi trang vẽ lại theo cập nhật trực tiếp.
let matchQuery="",repaintMatches=null;
const fold=s=>String(s??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/đ/gi,"d").toLowerCase();
document.addEventListener("input",e=>{if(e.target.id!=="tourFind")return;matchQuery=e.target.value;repaintMatches?.()});
// <details> người xem đã mở vẫn mở sau khi trang vẽ lại theo cập nhật trực tiếp.
const openDetails=new Set();
const keptOpen=key=>openDetails.has(key)?" open":"";
document.addEventListener("toggle",e=>{const key=e.target.dataset?.keepOpen;if(key)e.target.open?openDetails.add(key):openDetails.delete(key)},true);
const isFinished=m=>["done","completed","walkover","cancelled"].includes(m.status);
function courtHighlights(rows,over){
  const onAir=rows.filter(m=>m.status==="live"||m.status==="paused");
  // Giải đã kết thúc: cho xem kết quả trước, không đưa trận không đánh lên đầu.
  if(over){const played=rows.filter(m=>!onAir.includes(m)&&isFinished(m));return [...onAir,...(played.length?played.slice(-4):rows.filter(m=>!onAir.includes(m)).slice(0,2))]}
  const next=rows.filter(m=>!onAir.includes(m)&&!isFinished(m)).slice(0,2);
  const recent=rows.filter(isFinished).slice(-2);
  return [...onAir,...next,...recent];
}
// Á quân, hạng ba (và vô địch của nội dung vòng tròn); vô địch nhánh đấu đã có thẻ riêng kèm ảnh kết quả.
function renderPodium(t,divs,teams,matches,over){
  const box=$("#tourPodium");if(!box)return;
  const won=m=>Boolean(m)&&["done","completed","walkover"].includes(m.status)&&(m.winner===m.a||m.winner===m.b)&&m.a!==m.b;
  const blocks=divs.map(d=>{
    const own=matches.filter(m=>m.divisionId===d.id),final=window.PickleBracket?.finalMatch?.(own),rows=[];
    if(won(final)){
      rows.push(["Á quân",final.winner===final.a?final.b:final.a]);
      const third=own.find(m=>window.PickleBracket.seriesOf(m)==="A"&&/^(B-)?SE-3RD/.test(m.bracketSlot||""));
      if(won(third))rows.push(["Hạng ba",third.winner]);
    }else if(over&&d.format==="round_robin"&&own.length&&own.every(isFinished)){
      const ranked=teams.filter(x=>x.divisionId===d.id&&Number(x.standingRank)>0);
      if(new Set(ranked.map(x=>x.group||"")).size===1)
        ["Vô địch","Á quân","Hạng ba"].forEach((label,i)=>{const x=ranked.find(r=>Number(r.standingRank)===i+1);if(x)rows.push([label,x.id])});
    }
    return rows.length?'<div class="podium-division">'+(divs.length>1?'<h3>'+esc(d.name)+'</h3>':"")+'<dl>'+rows.map(([label,x])=>'<div><dt>'+label+'</dt><dd>'+esc(team(x))+'</dd></div>').join("")+'</dl></div>':"";
  }).join("");
  box.hidden=!blocks;box.innerHTML=blocks;
}
document.addEventListener("click",e=>{
  const button=e.target.closest("#tourPosterOpen");if(!button)return;
  const dialog=document.createElement("dialog");dialog.className="poster-dialog";dialog.setAttribute("aria-label","Poster giải");
  const close=document.createElement("button");close.type="button";close.className="btn secondary";close.textContent="Đóng";close.onclick=()=>dialog.close();
  const img=document.createElement("img");img.src=button.dataset.poster;img.alt="Poster "+($("#tourName")?.textContent||"");
  dialog.append(close,img);dialog.addEventListener("close",()=>dialog.remove());
  dialog.addEventListener("click",ev=>{if(ev.target===dialog)dialog.close()});
  document.body.appendChild(dialog);dialog.showModal();
});
window.addEventListener("pickle:gallery",e=>{if(e.detail?.id===id)window.PickleTournamentTabs?.update({memories:e.detail.count>0},null)});
window.PickleTournamentTabs?.onShow(key=>{if(key==="knockout")requestAnimationFrame(drawBracketConnectors)});
function empty(icon,title,copy){return '<div class="app-empty-card"><span>'+icon+'</span><b>'+title+'</b><small>'+copy+'</small></div>'}
function animateNewTournamentCards(){const fresh=[];for(const el of document.querySelectorAll("[data-motion-key]")){const key=el.dataset.motionKey;el.dataset.motionReady="1";el.dataset.motionEntered="1";if(!key||enteredTournamentCards.has(key))continue;enteredTournamentCards.add(key);fresh.push(el)}if(fresh.length)window.PickleMotion?.entrance?.(fresh,{key:"tournament-page-cards-"+fresh.map(el=>el.dataset.motionKey).join("|")})}
function render(){
 if(!state)return;const t=state.tournaments.find(x=>x.id===id);
 if(!t){
   if(!$("#tourUnavailable")){
     const unavailable=document.createElement("section");unavailable.id="tourUnavailable";unavailable.className="public-section";unavailable.setAttribute("role","status");
     unavailable.innerHTML='<div class="public-container app-empty-card"><h1>Không tìm thấy giải</h1><p>Giải không tồn tại hoặc chưa được công khai.</p><a class="btn primary" href="/">Về trang chủ</a></div>';
     document.querySelector(".tournament-app-main").prepend(unavailable);
   }
   document.querySelectorAll(".tournament-app-main>section,#tourPanels,.tournament-tabs").forEach(x=>x.hidden=x.id!=="tourUnavailable");
   const champions=$("#tourChampions");if(champions){champions.hidden=true;delete champions.dataset.resultKey;champions.replaceChildren()}
   return;
 }
 $("#tourUnavailable")?.remove();
 document.querySelectorAll(".tournament-app-main>section,#tourPanels,.tournament-tabs").forEach(x=>x.hidden=false);
 window.TournamentGallery?.loadPublic(t.id);
 document.title=t.name+" | Pickleup.vn";
 $("#tourName").textContent=t.name;
 $("#tourMeta").textContent=[t.date,t.venue].filter(Boolean).join(" · ");
 const fallbackName=document.querySelector(".tournament-banner-fallback span");if(fallbackName)fallbackName.textContent=t.name;
 const timelineLink=$("#tourTimelineLink");if(timelineLink)timelineLink.href="court-timeline.html?tournament="+encodeURIComponent(t.id);
 const boardLink=$("#tourBoardLink");if(boardLink)boardLink.href="court-board.html?tournament="+encodeURIComponent(t.id);
 const banner=$("#tourBannerImage"),bannerWrap=document.querySelector(".tournament-event-banner-wrap"),zoom=$("#tourPosterOpen");
 if(banner&&t.posterUrl){
   const ps=window.PickleAPI?.posterSources?.(t.posterUrl)||{src:t.posterUrl,srcset:""};
   if(ps.srcset){banner.sizes="(max-width:760px) 100vw, 620px";banner.srcset=ps.srcset}else banner.removeAttribute("srcset");
   if(banner.getAttribute("src")!==ps.src)banner.src=ps.src;banner.alt="Poster "+t.name;banner.hidden=false;bannerWrap?.classList.add("has-banner");if(zoom){zoom.hidden=false;zoom.dataset.poster=t.posterUrl}
 }else if(banner){
   banner.removeAttribute("src");banner.hidden=true;bannerWrap?.classList.remove("has-banner");if(zoom)zoom.hidden=true;
 }
 const divs=state.divisions.filter(d=>d.tournamentId===t.id),dids=new Set(divs.map(d=>d.id));
 const teams=state.teams.filter(x=>dids.has(x.divisionId)),matches=state.matches.filter(x=>dids.has(x.divisionId));
 const live=matches.filter(m=>m.status==="live"),done=matches.filter(m=>m.status==="done");
 const sm=statusMeta(t.status),status=$("#tourStatus");status.innerHTML='<span class="badge '+sm[1]+'">'+sm[0]+'</span>';
 const fee=t.entryFee||"Liên hệ BTC",phone=String(t.contactPhone||"").trim(),digits=phone.replace(/\D/g,"");
 const done_=["past","completed","cancelled"].includes(t.status),ongoing=!done_&&(t.status==="live"||live.length>0);
 const register=$("#tourRegisterLink"),contact=!done_&&!ongoing&&digits;
 register.hidden=!contact;
 if(contact){register.href="https://zalo.me/"+digits;register.target="_blank";register.rel="noopener noreferrer";register.textContent="Đăng ký"}
 const action=t.status==="cancelled"?null:done_?["Xem kết quả","#overview"]:ongoing?["Xem lịch & tỉ số","#schedule"]:contact?null:matches.length?["Xem lịch & tỉ số","#schedule"]:teams.length?["Xem đội tham dự","#participants"]:null;
 const mainLink=$("#tourMainLink");if(mainLink)mainLink.hidden=!action;if(mainLink&&action){mainLink.textContent=action[0];mainLink.setAttribute("href",action[1])}
 window.PickleSignup?.render(t.id);
 const contactName=$("#tourContactName"),contactPhone=$("#tourContactPhone"),prize=$("#tourPrizePool");
 if(contactName)contactName.textContent=t.contactName||"BTC giải đấu";if(contactPhone)contactPhone.textContent=phone||"Thông tin liên hệ đang cập nhật";if(prize)prize.textContent=t.prizePool||"Cơ cấu giải thưởng đang cập nhật.";
 const facts=$("#tourEventFacts");if(facts)facts.innerHTML=[
   ["calendar","Thời gian",t.date||"Sắp diễn ra"],
   ["racket","Nội dung",t.format||divs[0]?.name||"Open"],
   ["card","Lệ phí",fee],
   ["pin","Địa điểm",t.venue||"Đang cập nhật"]
 ].map(([icon,label,value])=>'<article><span>'+detailIcon(icon)+'</span><div><small>'+esc(label)+'</small><b>'+esc(value)+'</b></div></article>').join("");
 $("#tourLiveCount").textContent=live.length?"● "+live.length+" trận đang đấu":"Chưa có trận đang đấu";$("#tourLiveCount").classList.toggle("is-realtime",realtimeConnected&&live.length>0);$("#tourLiveCount").classList.toggle("is-idle",!live.length);$("#tourTeamCount").textContent=teams.length+" đội";
 $("#tourDivisions").innerHTML=divs.map(d=>{
   const sheet=mf.ruleSheet?mf.ruleSheet(d):{kicker:mf.eventLabel(d.eventType),facts:[],relay:null};
   const relay=sheet.relay?'<div class="rule-relay" role="img" aria-label="'+esc("Các lượt chạy điểm: "+sheet.relay.map(l=>l.pair+" đến "+l.to).join(", "))+'">'+sheet.relay.map(l=>'<div class="rule-relay-leg"><b>'+esc(l.pair)+'</b><span>'+l.from+' → '+l.to+'</span></div>').join("")+'</div>':"";
   return '<details class="rule-sheet" data-keep-open="rule:'+esc(d.id)+'"'+keptOpen("rule:"+d.id)+'><summary class="rule-sheet-head"><span>'+esc(sheet.kicker)+'</span><h3>'+esc(d.name)+'</h3></summary>'+relay+
     '<dl class="rule-facts">'+sheet.facts.map(f=>'<div><dt>'+esc(f.label)+'</dt><dd>'+esc(f.value)+'</dd><small>'+esc(f.note)+'</small></div>').join("")+'</dl></details>';
 }).join("")||empty("🏓","Chưa có nội dung thi đấu","BTC chưa tạo nội dung cho giải này.");
 {const groups=mf.howToGroups?mf.howToGroups(divs,t,new Set([...teams,...matches].map(x=>x.divisionId))):[],steps=groups.flatMap(g=>g.steps),box=$("#tourHowTo");
  const card=(s,i)=>'<article class="ds-step"><span class="ds-step__n">'+String(i+1).padStart(2,"0")+'</span><h3>'+esc(s.title)+'</h3><p>'+esc(s.text)+'</p>'+(s.marks?'<div class="ds-step__pts">'+s.marks.map(v=>'<i>'+v+'</i>').join("")+'</div>':"")+'</article>';
  if(box){box.hidden=steps.length<2;$("#tourHowToSteps").innerHTML=steps.length<2?"":groups.map(g=>(g.names.length?'<h3 class="ds-steps__division">'+esc(g.names.join(" · "))+'</h3>':"")+g.steps.map(card).join("")).join("")}}
 $("#tourTeams").innerHTML=(()=>{
   const sorted=[...teams].sort((a,b)=>String(a.group||"ZZ").localeCompare(String(b.group||"ZZ"),"vi")||Number(a.seed||999)-Number(b.seed||999)||String(a.name).localeCompare(String(b.name),"vi"));
   const existingGroups=[...new Set(sorted.map(x=>x.group).filter(Boolean))].sort();
   const hasGroupMatches=matches.some(m=>m.stage&&(m.stage.startsWith("Bảng")||/bảng/i.test(m.stage)||m.stage==="group"));
   const isDrawn=existingGroups.length>1||(existingGroups.length===1&&hasGroupMatches);
   if(!isDrawn){
     return '<section class="tournament-group-card">'+
       '<div class="tournament-group-head"><div><span>DANH SÁCH ĐỘI / CẶP THAM DỰ</span><small>'+sorted.length+' đội / cặp • Chờ BTC bốc thăm chia bảng</small></div><b>CHỜ BỐC THĂM</b></div>'+
       '<div class="tournament-group-list">'+sorted.map((x,rowIndex)=>{
         const d=divs.find(v=>v.id===x.divisionId),ps=teamPlayers(x.id),avg=ps.length?ps.reduce((s,p)=>s+Number(p.rating||0),0)/ps.length:null;
         const athletes=ps.length?'<div class="tour-athlete-list">'+ps.map(athleteChip).join("")+'</div>':'<small class="tour-no-athlete">Chưa có hồ sơ VĐV/avatar</small>';
         return '<article data-motion-key="team:'+esc(x.id)+'" class="tournament-team-row"><span class="team-seed">'+(x.seed||rowIndex+1)+'</span><div class="tour-team-main"><div class="tour-team-title"><b>'+esc(x.name)+'</b>'+(avg!==null?'<span>TB '+fmtRating(avg)+'</span>':'')+'</div><small class="tour-team-meta">'+esc(x.club||"Tự do")+(divs.length>1&&d?' • '+esc(d.name):'')+'</small>'+athletes+'</div></article>';
       }).join("")+'</div></section>';
   }
   const groupKeys=existingGroups.length?existingGroups:["__ungrouped__"];
   return groupKeys.map((g,gi)=>{
     const rows=g==="__ungrouped__"?sorted.filter(x=>!x.group):sorted.filter(x=>x.group===g);
     const label=g==="__ungrouped__"?"CHƯA CHIA BẢNG":"BẢNG "+esc(g);
     return '<section class="tournament-group-card">'+
       '<div class="tournament-group-head"><div><span>'+label+'</span><small>'+rows.length+' đội / cặp</small></div><b>'+(g==="__ungrouped__"?"—":esc(g))+'</b></div>'+
       '<div class="tournament-group-list">'+rows.map((x,rowIndex)=>{
         const d=divs.find(v=>v.id===x.divisionId),ps=teamPlayers(x.id),avg=ps.length?ps.reduce((s,p)=>s+Number(p.rating||0),0)/ps.length:null;
         const athletes=ps.length?'<div class="tour-athlete-list">'+ps.map(athleteChip).join("")+'</div>':'<small class="tour-no-athlete">Chưa có hồ sơ VĐV/avatar</small>';
         return '<article data-motion-key="team:'+esc(x.id)+'" class="tournament-team-row"><span class="team-seed">'+(x.seed||rowIndex+1)+'</span><div class="tour-team-main"><div class="tour-team-title"><b>'+esc(x.name)+'</b>'+(avg!==null?'<span>TB '+fmtRating(avg)+'</span>':'')+'</div><small class="tour-team-meta">'+esc(x.club||"Tự do")+(divs.length>1&&d?' • '+esc(d.name):'')+'</small>'+athletes+'</div></article>';
       }).join("")+'</div></section>';
   }).join("");
 })()||empty("👥","Chưa có đội / cặp tham dự","Danh sách sẽ xuất hiện khi BTC thêm đội."); const queueRank=m=>m.status==="live"?0:m.courtState==="warming_up"?1:m.courtState==="on_deck"?2:m.courtState==="called"?3:m.status==="wait"?4:5; const ordered=[...matches].sort((a,b)=>queueRank(a)-queueRank(b)||String(a.time).localeCompare(String(b.time)));
 const courtDefs=(state.courts||[]).filter(c=>c.tournamentId===t.id&&c.active!==false).sort((a,b)=>(a.sortOrder||0)-(b.sortOrder||0));
 const courtKeys=[...new Set([
   ...courtDefs.map(c=>String(c.sortOrder||c.name?.replace(/\D+/g,"")||c.name||"—")),
   ...ordered.map(m=>String(m.court??"—"))
 ])].sort((a,b)=>Number(a)-Number(b)||a.localeCompare(b,"vi"));
 // Giải đã kết thúc: sân có kết quả đứng trước sân chỉ còn trận không đánh.
 if(done_){const played=c=>matches.some(m=>String(m.court??"—")===c&&isFinished(m));courtKeys.sort((a,b)=>played(b)-played(a))}
 const isDone=m=>m.status==="done"||m.status==="completed";
 // Trận một game: hiện điểm thật (11–8) chứ không phải "1–0".
 const scoreOf=(m,side)=>m.status==="live"||m.status==="paused"?(m.current?.[side]??0):!isDone(m)?"—":!m.resultReason&&m.sets?.length===1?m.sets[0][side]:(m.sets||[]).filter(s=>side===0?s[0]>s[1]:s[1]>s[0]).length;
 const courtTeamRow=(m,side)=>{
   const tid=side===0?m.a:m.b,av=teamAvatar(tid),name=m.winner||["done","completed","walkover","cancelled"].includes(m.status)?team(tid):(window.PickleTeamLineup?.match(tid,state.divisions.find(d=>d.id===m.divisionId),m.current?.[0],m.current?.[1],state,m)?.label||team(tid)),score=scoreOf(m,side);
   const lost=isDone(m)&&Boolean(m.winner)&&m.winner!==tid;
   return '<div class="court-team-row'+(lost?' is-loser':'')+'" data-score-side>'+(av?'<img src="'+esc(av)+'" alt="" loading="lazy">':'<span class="court-team-avatar">'+esc(initials(name))+'</span>')+'<b>'+esc(name)+'</b><strong data-score-key="'+esc("tour:"+m.id+":"+m.status+":"+(m.sets||[]).length+":"+side)+'">'+esc(score)+'</strong></div>';
 };
 const matchCard=(m,mi,ci,where)=>{
     const statusClass=m.status==="live"?"is-live":(m.status==="done"||m.status==="completed"?"is-done":"is-wait");
     const skipped=done_&&m.status!=="live"&&m.status!=="paused"&&!isFinished(m);
     const queueText=skipped?'Không đấu':m.status==="live"?'<span class="live-dot"></span> Đang diễn ra':m.status==="paused"?'⏸ Tạm dừng · chưa có kết quả':m.status==="done"||m.status==="completed"?'✓ Đã kết thúc':m.courtState==="warming_up"?'🔥 Đang khởi động':m.courtState==="on_deck"?'⏭ On deck':m.courtState==="called"?'📣 Đang gọi VĐV':'◷ Sắp diễn ra';
     return '<article data-motion-key="match:'+esc(m.id)+'" class="court-match-card '+statusClass+'" style="--match-delay:'+((ci*90)+(mi*45))+'ms"><div class="court-match-meta"><span><b>'+esc(m.time||"--:--")+'</b> • '+(where?esc(where)+' • ':'')+esc(window.PickleBracket?.stageLabel(m)||m.stage||"Trận đấu")+'</span>'+(skipped?'<span class="badge wait">KHÔNG ĐẤU</span>':badge(m.status))+'</div>'+courtTeamRow(m,0)+courtTeamRow(m,1)+'<footer>'+queueText+'</footer></article>';
 };
 const paintMatches=()=>{
 const typed=matchQuery.trim(),query=fold(typed),box=$("#tourFindBox"),count=$("#tourFindCount");
 if(box)box.hidden=!matches.length;
 if(query&&box){
   const found=ordered.filter(m=>[m.a,m.b].some(x=>fold([team(x),...teamPlayers(x).map(p=>p.full_name)].join(" | ")).includes(query)));
   if(count)count.textContent=found.length?found.length+" trận của “"+typed+"”":"Không thấy trận nào của “"+typed+"”.";
   $("#tourMatches").innerHTML=found.length?'<div class="court-board-grid"><section class="court-board"><div class="court-match-stack">'+found.map((m,mi)=>matchCard(m,mi,0,m.court?"Sân "+m.court:"")).join("")+'</div></section></div>':"";
   return;
 }
 if(count)count.textContent="";
 $("#tourMatches").innerHTML=courtKeys.length?'<div class="court-board-grid">'+courtKeys.map((court,ci)=>{
   const rows=ordered.filter(m=>String(m.court??"—")===court);
   const liveCount=rows.filter(m=>m.status==="live").length;
   const shown=new Set(courtHighlights(rows,done_));
   const card=(m,mi)=>matchCard(m,mi,ci);
   const rest=rows.filter(m=>!shown.has(m));
   const cards=rows.filter(m=>shown.has(m)).map(card).join("")+(rest.length?'<details class="court-more" data-keep-open="court:'+esc(court)+'"'+keptOpen("court:"+court)+'><summary>Xem thêm '+rest.length+' trận</summary><div class="court-match-stack">'+rest.map(card).join("")+'</div></details>':"");
   const courtDef=courtDefs.find(c=>String(c.sortOrder||c.name?.replace(/\D+/g,"")||c.name||"—")===court)||courtDefs.find(c=>rows.some(m=>m.courtId===c.id));
   const onAir=rows.find(m=>m.status==="live")||rows.find(m=>m.status==="paused");
   const sideName=(m,id)=>window.PickleTeamLineup?.match(id,state.divisions.find(d=>d.id===m.divisionId),m.current?.[0],m.current?.[1],state,m)?.label||team(id);
   const board=onAir?JSON.stringify({id:onAir.id,live:onAir.status==="live"&&onAir.courtState!=="paused",court:courtDef?.name||"Sân "+court,a:sideName(onAir,onAir.a),b:sideName(onAir,onAir.b),pa:Number(onAir.current?.[0]||0),pb:Number(onAir.current?.[1]||0),sets:onAir.sets||[]}):"";
   const watch=courtDef?.streamUrl?'<button type="button" class="court-camera-btn" data-camera-key="'+esc(courtDef.id)+'"'+(board?' data-camera-board="'+esc(board)+'"':'')+' data-camera-open data-camera-url="'+esc(courtDef.streamUrl)+'" data-camera-title="'+esc(courtDef.name||("Sân "+court))+'">📹 Xem trực tiếp</button>':'';
   const empty='<div class="court-empty-slot"><span>🏟</span><b>Sân đang trống</b><small>Chưa có trận được xếp</small></div>';
   return '<section class="court-board court-tone-'+((ci%4)+1)+'" style="--court-delay:'+(ci*70)+'ms"><header class="court-board-head"><div><h3>Sân '+esc(court)+'</h3></div><div class="court-board-actions">'+watch+'<b>'+(liveCount?'● '+liveCount+' trận đang đấu':rows.length+' trận')+'</b></div></header><div class="court-match-stack">'+(cards||empty)+'</div></section>';
 }).join("")+'</div>':empty("🏓","Chưa có lịch đấu","Lịch thi đấu sẽ xuất hiện khi BTC xếp trận.");
 };
 repaintMatches=()=>{paintMatches();animateNewTournamentCards()};
 paintMatches();

  function sortGroupTeams(arr){return [...arr].sort((a,b)=>Number(a.standingRank||999)-Number(b.standingRank||999)||Number(a.seed||999)-Number(b.seed||999));}
  const hasGroupMatches=matches.some(m=>m.stage&&(m.stage.startsWith("Bảng")||/bảng/i.test(m.stage)||m.stage==="group"));
  const existingGroups=[...new Set(teams.map(x=>x.group).filter(Boolean))].sort();
  const isDrawn=existingGroups.length>1||(existingGroups.length===1&&hasGroupMatches);
  const groupEntries=isDrawn?divs.flatMap(d=>[...new Set(teams.filter(x=>x.divisionId===d.id).map(x=>x.group).filter(Boolean))].sort().map(g=>({d,g}))):[];
  $("#tourStandings").innerHTML=groupEntries.map(({d,g})=>{const advance=Math.max(1,Number(d.advanceCount||2)),rows=sortGroupTeams(teams.filter(x=>x.divisionId===d.id&&x.group===g),matches.filter(m=>m.divisionId===d.id));return '<div class="public-standings"><div class="panel-head"><div><span class="eyebrow">'+esc(d.name)+' • BẢNG '+esc(g)+'</span><h2>Xếp hạng Bảng '+esc(g)+'</h2></div><span class="badge blue">TOP '+advance+' ĐI TIẾP</span></div><div class="standing-table-wrap"><div class="standing-row head"><span>#</span><span>Đội / VĐV</span><span>Trận</span><span>Set</span><span>Điểm</span><span>+/-</span><span>Xếp hạng</span></div>'+rows.map((r,i)=>{const qualified=i<advance,rankTag=i===0?'<span class="rank-badge rank-1">🥇 Nhất bảng</span>':i===1?'<span class="rank-badge rank-2">🥈 Nhì bảng</span>':'<span class="rank-badge rank-other">Hạng '+(i+1)+'</span>';const qCls=i===0?'qualify-rank-1':i===1?'qualify-rank-2':'';const diff=r.pf-r.pa;return '<div class="standing-row '+qCls+'"><b>'+(i+1)+'</b><span><b>'+esc(r.name)+'</b><small class="muted-block">'+esc(r.club||"")+'</small></span><span>'+r.w+'-'+r.l+'</span><span>'+(r.sw||0)+'-'+(r.sl||0)+'</span><span>'+r.pf+'-'+r.pa+'</span><b>'+(diff>0?'+':'')+diff+'</b><div>'+rankTag+(qualified?'<small class="qualify-status">Serie A • tạm thời</small>':d.seriesBEnabled&&i===2?'<small class="qualify-status">Serie B • hạng 3 tạm thời</small>':'')+'</div></div>';}).join("")+'</div></div>'}).join("")||empty("📊","Chưa có bảng xếp hạng","Kết quả vòng bảng sẽ tự cập nhật.");
 const hasKnockout=matches.some(m=>m.bracketSlot)||matches.some(m=>/bán kết|chung kết|tứ kết/i.test(m.stage||""));
 const roundRobinOnly=divs.length>0&&divs.every(d=>d.format==="round_robin");
 const knockoutDiv=divs.find(d=>d.format!=="round_robin")||divs[0];
 const advance=Math.max(1,Number(knockoutDiv?.advanceCount||2));
 const help=$("#knockout .tournament-bracket-help");
 if(help)help.textContent=roundRobinOnly
   ?"Thể thức vòng tròn: thứ hạng chung cuộc lấy theo bảng xếp hạng, không có vòng loại trực tiếp."
   :knockoutDiv?.format==="pool_to_knockout"
     ?`Serie A: Top ${advance} mỗi bảng${knockoutDiv?.seriesBEnabled?". Serie B: hạng 3 mỗi bảng":""}${knockoutDiv?.thirdPlaceMatch?", có tranh hạng ba Serie A":""}.`
     :`Loại trực tiếp đến Chung kết${knockoutDiv?.thirdPlaceMatch?", có trận tranh hạng ba":""}.`;
 const bracketHtml=hasKnockout
   ?(window.PickleBracket?.render(matches,team,{admin:false,over:done_,showChampions:true,divisionNames:Object.fromEntries(state.divisions.map(d=>[d.id,d.name]))})||"")
   :roundRobinOnly
     ?empty("📊","Không có vòng loại trực tiếp","Xem thứ hạng ở mục Bảng xếp hạng.")
     :(divs.filter(d=>d.format!=="round_robin").map(d=>`<section class="bracket-division"><h2>${esc(d.name)}</h2>${window.PickleBracket?.renderPlan(teams.filter(t=>t.divisionId===d.id),{advance:Number(d.advanceCount)||2,thirdPlace:Boolean(d.thirdPlaceMatch),seriesBEnabled:Boolean(d.seriesBEnabled),seriesBThirdPlaceMatch:Boolean(d.seriesBThirdPlaceMatch)})||""}</section>`).join("")||empty("🏆","Chưa có sơ đồ","BTC chưa chia bảng."));
 const champ=null;
 $("#tourBracket").innerHTML=bracketHtml+(champ&&champ!=="Chưa xác định"?'<div class="public-champion"><span>VÔ ĐỊCH</span><strong>'+esc(champ)+'</strong></div>':"");
 renderPodium(t,divs,teams,matches,done_);
 requestAnimationFrame(()=>{requestAnimationFrame(drawBracketConnectors)});
 const relevant=sponsors.filter(s=>!s.tournament_id||s.tournament_id===t.id);
 $("#tourSponsors").innerHTML=relevant.map(s=>'<a class="public-sponsor" href="'+esc(safeHttps(s.website_url))+'" '+(safeHttps(s.website_url)!=="#"?'target="_blank" rel="noopener noreferrer"':"")+'>'+(s.logo_url?'<img src="'+esc(s.logo_url)+'" alt="'+esc(s.name)+'">':'<b>'+esc(s.name)+'</b>')+'<span>'+esc(s.tier||"Partner")+'</span></a>').join("");
 $("#tourSponsorsSection").hidden=!relevant.length;
 window.PickleTicker?.render(state,{tournamentId:t.id});
 window.PickleResultCard?.syncChampions(state,t.id);
 animateNewTournamentCards();
 window.PickleTournamentTabs?.update({
   schedule:matches.length>0,knockout:hasKnockout||(isDrawn&&!roundRobinOnly),standings:groupEntries.length>0,participants:teams.length>0
 },ongoing?"schedule":"overview");
}
function drawBracketConnectors(){
  const host=document.querySelector("#tourBracket");
  if(!host)return;
  const tree=host.querySelector(".bracket-tree,.bracket-plan");
  if(!tree)return;
  tree.querySelector(".bracket-connectors")?.remove();
  const rounds=[...tree.querySelectorAll(":scope > .bracket-round-pro")];
  if(rounds.length<2)return;
  const ns="http://www.w3.org/2000/svg";
  const svg=document.createElementNS(ns,"svg");
  svg.setAttribute("class","bracket-connectors");
  svg.setAttribute("aria-hidden","true");
  const width=Math.max(tree.scrollWidth,tree.offsetWidth),height=Math.max(tree.scrollHeight,tree.offsetHeight);
  svg.setAttribute("width",width);svg.setAttribute("height",height);svg.setAttribute("viewBox",`0 0 ${width} ${height}`);
  const base=tree.getBoundingClientRect();
  const point=(el,side)=>{
    const r=el.getBoundingClientRect();
    return {x:(side==="right"?r.right:r.left)-base.left+tree.scrollLeft,y:r.top-base.top+r.height/2};
  };
  const addPath=(d,cls)=>{
    const p=document.createElementNS(ns,"path");p.setAttribute("d",d);p.setAttribute("class",cls);svg.appendChild(p);
  };
  for(let ri=0;ri<rounds.length-1;ri++){
    const source=[...rounds[ri].querySelectorAll(":scope > .bracket-match-wrap")];
    const target=[...rounds[ri+1].querySelectorAll(":scope > .bracket-match-wrap")];
    target.forEach((to,j)=>{
      const dst=point(to,"left");
      [source[j*2],source[j*2+1]].filter(Boolean).forEach(from=>{
        const src=point(from,"right");
        const mid=src.x+Math.max(16,(dst.x-src.x)*.5);
        const d=`M ${src.x} ${src.y} H ${mid} Q ${mid+6} ${src.y} ${mid+6} ${src.y+6} V ${dst.y-6} Q ${mid+6} ${dst.y} ${mid+12} ${dst.y} H ${dst.x}`;
        addPath(d,"bracket-connector-glow");
        addPath(d,"bracket-connector-line");
      });
    });
  }
  tree.prepend(svg);
}
addEventListener("resize",()=>{clearTimeout(window.__pickleBracketResize);window.__pickleBracketResize=setTimeout(drawBracketConnectors,120)});
function showTournamentDraw(payload,done=false){
  if(payload?.tournamentId!==id)return;
  let el=document.querySelector(".realtime-draw-overlay");
  if(!el){el=document.createElement("div");el.className="realtime-draw-overlay";document.body.appendChild(el)}
  window.__tourGroupDrawAbort?.abort();
  clearTimeout(window.__tourDrawTimer);
  el.classList.remove("has-reveal");
  const groups=Array.isArray(payload?.groups)?payload.groups:[];
  if(done&&Array.isArray(payload?.assignments)&&payload.assignments.length&&window.PickleDrawReveal){
    const controller=new AbortController();
    window.__tourGroupDrawAbort=controller;
    el.classList.add("has-reveal","show");
    el.innerHTML='<div class="realtime-draw-card draw-reveal-spectator"><div data-reveal-host></div></div>';
    window.PickleDrawReveal.play(el.querySelector("[data-reveal-host]"),payload,{compact:true,signal:controller.signal})
      .then(result=>{
        if(result?.cancelled||controller.signal.aborted)return;
        window.__tourDrawTimer=setTimeout(()=>{el.classList.remove("show");setTimeout(()=>{if(!controller.signal.aborted)el.remove()},280)},3800);
      }).catch(console.error);
    return;
  }
  el.innerHTML=`<div class="realtime-draw-card ${done?"is-done":""}"><div class="realtime-draw-icon">${done?"✓":"🎡"}</div><span>${done?"KẾT QUẢ BỐC THĂM":"ĐANG BỐC THĂM REALTIME"}</span><h3>${esc(payload?.divisionName||"Giải đấu")}</h3><p>${done?`${payload.groupCount||groups.length} bảng • Top ${payload.advanceCount||2} đi tiếp`:`${payload.teamCount||0} cặp/đội • ${payload.groupCount||0} bảng`}</p>${done&&groups.length?`<div class="realtime-draw-groups">${groups.map(g=>`<b>Bảng ${esc(g.group)} <small>${g.count} đội</small></b>`).join("")}</div>`:""}</div>`;
  el.classList.add("show");
  if(done)window.__tourDrawTimer=setTimeout(()=>{el.classList.remove("show");setTimeout(()=>el.remove(),280)},3800);
}
let realtimeRefreshAgain=false;
function load(){
  // A caller waiting for refreshed public visibility must await the queued rerender,
  // not return before an overlapping refresh finishes.
  if(realtimeRefreshPromise){realtimeRefreshAgain=true;return realtimeRefreshPromise}
  realtimeRefreshPromise=(async()=>{
    do{
      realtimeRefreshAgain=false;
      [state,sponsors]=await Promise.all([PickleAPI.publicState(),PickleAPI.publicSponsors().catch(()=>[])]);
      render();
    }while(realtimeRefreshAgain)
  })().finally(()=>{realtimeRefreshPromise=null});
  return realtimeRefreshPromise;
}
load().catch(console.error);
if(window.io){
  const socket=io();
  socket.on("connect",()=>{realtimeConnected=true;load().catch(console.error)});
  socket.on("disconnect",()=>{realtimeConnected=false;render()});
  socket.on("public:state",s=>{realtimeConnected=true;if(Array.isArray(s?.matches)&&Array.isArray(s?.teams)&&Array.isArray(s?.tournaments)){state=s;render()}else load().catch(console.error)});
  socket.on("match:update",()=>{realtimeConnected=true;load().catch(console.error)});
  socket.on("draw:start",p=>{realtimeConnected=true;showTournamentDraw(p,false)});
  socket.on("draw:complete",p=>{realtimeConnected=true;showTournamentDraw(p,true);load().catch(console.error)});
}
setInterval(()=>{if(!realtimeConnected)load().catch(console.error)},10000);
document.addEventListener("visibilitychange",()=>{if(!document.hidden)load().catch(console.error)});
