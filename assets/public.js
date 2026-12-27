let state={tournaments:[],divisions:[],teams:[],matches:[],audit:[]};
let players=[],posts=[],sponsors=[],branding={};
const enteredPublicCards=new Set();
const $=s=>document.querySelector(s);
const isPreview=location.pathname.includes("/preview/");
const href=p=>p.replace(/^\//,"");
const esc=s=>String(s??"").replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[m]));
const initials=name=>(name||"P").trim().split(/\s+/).slice(-2).map(x=>x[0]).join("").toUpperCase();
const team=id=>state.teams.find(t=>t.id===id)?.name||(id==="TBD"||!id?"Chưa xác định":id);
const score=(m,side)=>m.current?.[side==="a"?0:1]??0;
const badge=s=>s==="live"?'<span class="badge live">TRỰC TIẾP</span>':s==="done"?'<span class="badge done">KẾT THÚC</span>':s==="open"?'<span class="badge blue">ĐANG MỞ</span>':s==="past"?'<span class="badge done">ĐÃ DIỄN RA</span>':s==="paused"?'<span class="badge pause">TẠM DỪNG</span>':'<span class="badge wait">SẮP ĐẤU</span>';
const avatar=(p,cls="top-player-avatar")=>p.avatar_url?'<img class="'+cls+'" src="'+esc(p.avatar_url)+'" alt="'+esc(p.full_name)+' loading="lazy" decoding="async">':'<span class="'+cls+' avatar-fallback">'+esc(initials(p.full_name))+'</span>';
const fmtRating=v=>{const n=Number(v||0),r=Math.round(n*100)/100;return r%1===0?r.toFixed(1):r.toString()};
// Hide a whole homepage section while it has nothing to show; inline !important
// beats the layered public stylesheets that force display on sections.
const showSection=(sel,on)=>{const el=$(sel);if(!el)return;el.hidden=!on;if(on)el.style.removeProperty("display");else el.style.setProperty("display","none","important")};
function animateNewCards(root=document){const fresh=[];for(const el of root.querySelectorAll("[data-motion-key]")){const key=el.dataset.motionKey;el.dataset.motionReady="1";el.dataset.motionEntered="1";if(!key||enteredPublicCards.has(key))continue;enteredPublicCards.add(key);fresh.push(el)}if(fresh.length)window.PickleMotion?.entrance?.(fresh,{key:"public-cards-"+fresh.map(el=>el.dataset.motionKey).join("|")})}
const VN_TZ="Asia/Ho_Chi_Minh";
const dayKey=d=>d.toLocaleDateString("en-CA",{timeZone:VN_TZ});
// Giải chưa qua ngày và chưa được BTC đóng; "past" do PickleAPI.spectatorView gắn.
const isOver=t=>["done","completed","past","cancelled"].includes(t.status);
const startMs=t=>Date.parse(t.startAt||"")||0;
const upcomingTours=()=>state.tournaments.filter(t=>!isOver(t)).sort((a,b)=>(startMs(a)||Infinity)-(startMs(b)||Infinity));
const pastTours=()=>state.tournaments.filter(t=>isOver(t)&&t.status!=="cancelled").sort((a,b)=>startMs(b)-startMs(a));
const cancelledTours=()=>state.tournaments.filter(t=>t.status==="cancelled").sort((a,b)=>startMs(b)-startMs(a));
const tourUrl=t=>href('/tournament.html?id='+encodeURIComponent(t.id));
const PAST_SHOWN=5;
// Giải nào còn nội dung nhận đăng ký: hỏi đúng API công khai mà trang giải đang dùng.
const signup=new Map();
const isOpen=t=>signup.get(t.id)?.open===true;
function checkSignup(){
 if(!window.PickleAPI?.publicRegistration)return;
 for(const t of upcomingTours().slice(0,8)){
  const known=signup.get(t.id);
  if(known&&Date.now()-known.at<60000)continue;
  signup.set(t.id,{at:Date.now(),open:known?.open===true});
  PickleAPI.publicRegistration(t.id).then(info=>{
   const open=Boolean(info?.divisions?.some(d=>d.open));
   const changed=open!==isOpen(t);
   signup.set(t.id,{at:Date.now(),open});
   if(changed)renderCore();
  }).catch(()=>{});
 }
}
function championsOf(t){
 const divisions=state.divisions.filter(d=>d.tournamentId===t.id);
 return divisions.map(d=>{
  const own=state.matches.filter(m=>m.divisionId===d.id),final=window.PickleBracket?.finalMatch?.(own);
  let id="";
  if(final){if(final.status==="done"&&(final.winner===final.a||final.winner===final.b))id=final.winner}
  else if(d.format==="round_robin"&&own.length&&own.every(m=>m.status==="done")){
   const ranked=state.teams.filter(x=>x.divisionId===d.id&&Number(x.standingRank)>0);
   if(new Set(ranked.map(x=>x.group||"")).size===1)id=ranked.find(x=>Number(x.standingRank)===1)?.id||"";
  }
  return id?(divisions.length>1?d.name+": ":"")+team(id):"";
 }).filter(Boolean);
}
function tourBadge(t){
 if(t.status==="cancelled")return '<span class="badge pause">ĐÃ HỦY</span>';
 if(t.status==="live"||t.status==="ongoing")return '<span class="badge live">ĐANG DIỄN RA</span>';
 if(isOver(t))return badge(t.status==="past"?"past":"done");
 return isOpen(t)?badge("open"):'<span class="badge wait">SẮP DIỄN RA</span>';
}
function tourMedia(t,eager){
 const ps=window.PickleAPI?.posterSources?.(t.posterUrl)||{src:t.posterUrl,srcset:""};
 const poster=t.posterUrl?'<img class="tour-poster-image" src="'+esc(ps.src)+'"'+(ps.srcset?' srcset="'+esc(ps.srcset)+'" sizes="(max-width:760px) 128px, 240px"':'')+' alt="Poster '+esc(t.name)+'"'+(eager?"":' loading="lazy"')+' decoding="async">':"";
 // Ô tên giải luôn nằm dưới ảnh: chưa tải xong hoặc lỗi thì vẫn thấy tên, không còn ô đen.
 return '<div class="tour-media'+(poster?"":" no-poster")+'"><span class="tour-poster-fallback" aria-hidden="true">'+esc(t.name)+'</span>'+poster+'</div>';
}
function cardOpen(t,cls){return '<a data-motion-key="tournament:'+esc(t.id)+'" class="tour-card '+cls+'" data-tour-status="'+esc(t.status||"")+'" href="'+tourUrl(t)}
function upcomingCard(t,i){
 const start=startMs(t)?new Date(t.startAt):null;
 const when=start?start.toLocaleDateString("vi-VN",{weekday:"short",day:"2-digit",month:"2-digit",year:"numeric",timeZone:VN_TZ})+" • "+start.toLocaleTimeString("vi-VN",{hour:"2-digit",minute:"2-digit",timeZone:VN_TZ}):"Chưa chốt ngày";
 const open=isOpen(t);
 const feature=t.isFeatured?'<span class="tour-card-feature">'+(t.sponsorPackage==='top_sponsor'?'ĐỈNH BẢNG':'NỔI BẬT')+'</span>':"";
 return cardOpen(t,t.isFeatured?"is-featured":"")+(open?"#dang-ky":"")+'">'+tourMedia(t,i===0)+'<div class="tour-body"><div class="tour-card-labels">'+feature+tourBadge(t)+'</div><h3>'+esc(t.name)+'</h3><p class="tour-line">'+esc(when)+'</p><p class="tour-line">'+esc(t.venue||"Chưa chốt địa điểm")+'</p>'+(t.entryFee?'<p class="tour-line">Lệ phí: <b>'+esc(t.entryFee)+'</b></p>':"")+'<span class="btn mini tour-cta">'+(open?"Đăng ký":"Xem giải")+'</span></div></a>';
}
function pastRow(t,i){
 const champions=championsOf(t);
 return cardOpen(t,"tour-row"+(i>=PAST_SHOWN?" tour-older":""))+'">'+tourMedia(t,false)+'<div class="tour-body"><h3>'+esc(t.name)+'</h3><p class="tour-line">'+esc(t.date||"")+' '+tourBadge(t)+'</p>'+(champions.length?'<p class="tour-line tour-champion">Vô địch: <b>'+esc(champions.join(" · "))+'</b></p>':"")+'</div></a>';
}
let paintedTours=null;
function renderTours(){
 const root=$("#publicTours");if(!root)return;
 const next=upcomingTours(),past=pastTours(),off=cancelledTours();
 const html=next.map(upcomingCard).join("")+(past.length?'<h2 class="tour-group">Giải đã diễn ra</h2>'+past.map(pastRow).join(""):"")+(off.length?'<h2 class="tour-group">Giải đã huỷ</h2>'+off.map(t=>pastRow(t,0)).join(""):"");
 if(html!==paintedTours){paintedTours=html;root.innerHTML=html}
 const none=$("#homeNoUpcoming");if(none)none.hidden=next.length>0;
 const title=$("#homeUpcomingTitle");if(title){title.dataset.base=next.some(t=>t.status==="live")?"Giải đang và sắp diễn ra":"Giải sắp tới";title.textContent=root.dataset.filtering?"Giải đấu":title.dataset.base}
 const more=$("#pastMore");if(more){more.hidden=past.length<=PAST_SHOWN||root.classList.contains("show-all");more.textContent="Xem thêm "+Math.max(0,past.length-PAST_SHOWN)+" giải đã diễn ra"}
}
// Một nút chính duy nhất, theo đúng thứ tự ưu tiên: đang đấu → mở đăng ký → sắp diễn ra → danh sách.
function renderPrimary(live){
 const button=$("#homePrimary");if(!button)return;
 const next=upcomingTours(),open=next.filter(isOpen),soon=next.find(t=>!["live","ongoing"].includes(t.status)&&startMs(t)&&dayKey(new Date(t.startAt))>=dayKey(new Date()));
 const [label,url]=live.length?["Xem trực tiếp","#live"]
   :open.length?["Đăng ký giải",open.length===1?tourUrl(open[0])+"#dang-ky":"#tournaments"]
   :soon?["Xem giải sắp tới",tourUrl(soon)]
   :["Xem các giải","#tournaments"];
 button.textContent=label;button.setAttribute("href",url);
}
function matchRow(m,side){const lead=score(m,side)>score(m,side==="a"?"b":"a");return '<span class="public-team-row'+(lead?" is-lead":"")+'" data-score-side><b>'+esc(team(m[side]))+'</b><b data-score-key="'+esc("home:"+m.id+":"+(m.sets||[]).length+":"+side)+'">'+score(m,side)+'</b></span>'}
function liveCard(m){
 const division=state.divisions.find(d=>d.id===m.divisionId),tour=state.tournaments.find(t=>t.id===division?.tournamentId);
 return '<a data-motion-key="match:'+esc(m.id)+'" class="public-match" href="'+href('/match.html?id='+encodeURIComponent(m.id))+'"><span class="public-match-top"><span>'+esc(window.PickleBracket?.stageLabel(m)||m.stage||"Trận đấu")+' • Sân '+esc(m.court)+'</span>'+badge("live")+'</span>'+matchRow(m,"a")+matchRow(m,"b")+(tour?'<span class="public-match-tour">'+esc(tour.name)+'</span>':"")+'</a>';
}
function showOpenPlay(){const button=$("#homeOpenPlay");if(button&&window.PickleSiteNav?.hasOpenPlay?.())button.hidden=false}
function renderCore(){
 const live=state.matches.filter(m=>m.status==="live");
 showSection("#live",live.length>0);
 if($("#publicMatches"))$("#publicMatches").innerHTML=live.slice(0,3).map(liveCard).join("");
 renderTours();
 renderPrimary(live);
 showOpenPlay();
 checkSignup();
 animateNewCards($("#publicTours")||document);animateNewCards($("#publicMatches")||document);
}
window.addEventListener?.("pickle:open-play",showOpenPlay);
$("#pastMore")?.addEventListener("click",()=>{$("#publicTours").classList.add("show-all");$("#publicTours").dataset.expanded="1";$("#pastMore").hidden=true});
// Sự kiện load/error của ảnh không nổi bọt nên phải nghe ở pha capture.
$("#publicTours")?.addEventListener?.("load",e=>e.target.closest?.(".tour-media")?.classList.add("has-image"),true);
$("#publicTours")?.addEventListener?.("error",e=>{if(!e.target.matches?.(".tour-poster-image"))return;e.target.closest(".tour-media")?.classList.add("no-poster");e.target.remove()},true);
function renderPlayers(){const el=$("#publicTopPlayers");if(!el)return;const all=[...players].filter(p=>p.active!==false).sort((a,b)=>Number(b.rating||0)-Number(a.rating||0)),top=all.slice(0,5);const rank=p=>1+all.filter(x=>Number(x.rating||0)>Number(p.rating||0)).length;el.innerHTML=top.map(p=>'<a data-motion-key="player:'+esc(p.id)+'" class="top-player-card" href="'+href('/player.html?id='+encodeURIComponent(p.id))+'"><div class="top-player-rank">'+String(rank(p)).padStart(2,"0")+'</div>'+avatar(p)+'<div class="top-player-copy"><b>'+esc(p.full_name)+'</b><span>'+esc(p.club_name||"Tự do")+(p.skillLevel?' • Trình '+esc(p.skillLevel):'')+'</span></div><strong>'+fmtRating(p.rating)+'</strong></a>').join("")||'<div class="empty">Chưa có dữ liệu rating.</div>';showSection("#top-players",all.length>0);animateNewCards(el)}
function renderPosts(){const el=$("#publicNews");if(!el)return;showSection("#news",posts.length>0);el.innerHTML=posts.slice(0,6).map(p=>'<article class="news-card"><div class="news-card-body"><span class="eyebrow">TIN MỚI</span><h3>'+esc(p.title)+'</h3><p>'+esc(p.excerpt||"")+'</p><small>'+(p.published_at?new Date(p.published_at).toLocaleDateString("vi-VN"):"")+'</small></div></article>').join("")||'<div class="empty">BTC chưa đăng tin. Thông báo giải sẽ xuất hiện tại đây.</div>'}
function renderSponsors(){const el=$("#publicSponsors");if(!el)return;showSection("#sponsors",sponsors.length>0);el.innerHTML=sponsors.map(s=>'<a class="public-sponsor" href="'+esc(s.website_url||"#")+'" '+(s.website_url?'target="_blank" rel="noopener noreferrer"':"")+'>'+(s.logo_url?'<img src="'+esc(s.logo_url)+'" alt="'+esc(s.name)+'">':'<b>'+esc(s.name)+'</b>')+'<span>'+esc(s.tier||"Partner")+'</span></a>').join("")||'<span class="sponsor-empty">Chưa có sponsor công khai.</span>'}
function applyBranding(){if(branding.primaryColor)document.documentElement.style.setProperty("--brand",branding.primaryColor);if(branding.accentColor)document.documentElement.style.setProperty("--acid",branding.accentColor);const brandName=(!branding.name||branding.name==="Pickle Tour")?"Pickleup.vn":branding.name;document.querySelectorAll(".public-brand b").forEach(el=>{el.textContent=brandName})}
function showRealtimeDraw(payload,done=false){
  
  let el=document.querySelector(".realtime-draw-overlay");
  if(!el){el=document.createElement("div");el.className="realtime-draw-overlay";document.body.appendChild(el)}
  window.__publicGroupDrawAbort?.abort();
  clearTimeout(window.__drawNoticeTimer);
  el.classList.remove("has-reveal");
  const groups=Array.isArray(payload?.groups)?payload.groups:[];
  if(done&&Array.isArray(payload?.assignments)&&payload.assignments.length&&window.PickleDrawReveal){
    const controller=new AbortController();
    window.__publicGroupDrawAbort=controller;
    el.classList.add("has-reveal","show");
    el.innerHTML='<div class="realtime-draw-card draw-reveal-spectator"><div data-reveal-host></div></div>';
    window.PickleDrawReveal.play(el.querySelector("[data-reveal-host]"),payload,{compact:true,signal:controller.signal})
      .then(result=>{
        if(result?.cancelled||controller.signal.aborted)return;
        window.__drawNoticeTimer=setTimeout(()=>{el.classList.remove("show");setTimeout(()=>{if(!controller.signal.aborted)el.remove()},280)},3800);
      }).catch(console.error);
    return;
  }
  el.innerHTML=`<div class="realtime-draw-card ${done?"is-done":""}"><div class="realtime-draw-icon">${done?"✓":"🎡"}</div><span>${done?"KẾT QUẢ BỐC THĂM":"ĐANG BỐC THĂM REALTIME"}</span><h3>${esc(payload?.tournamentName||"Giải đấu")}</h3><p>${done?`${payload.groupCount||groups.length} bảng • Top ${payload.advanceCount||2} đi tiếp`:`${payload.teamCount||0} cặp/đội • ${payload.groupCount||0} bảng`}</p>${done&&groups.length?`<div class="realtime-draw-groups">${groups.map(g=>`<b>Bảng ${esc(g.group)} <small>${g.count} đội</small></b>`).join("")}</div>`:""}</div>`;
  el.classList.add("show");
  if(done)window.__drawNoticeTimer=setTimeout(()=>{el.classList.remove("show");setTimeout(()=>el.remove(),280)},3800);
}
async function load(){try{const [,p,news,partners,brand]=await Promise.all([refreshCore(),PickleAPI.publicPlayers().catch(()=>[]),PickleAPI.publicPosts().catch(()=>[]),PickleAPI.publicSponsors().catch(()=>[]),PickleAPI.publicBranding().catch(()=>({}))]);players=p;posts=news;sponsors=partners;branding=brand;applyBranding();renderCore();renderPlayers();renderPosts();renderSponsors()}catch(e){console.error(e)}}
let coreRefresh=null,coreDirty=false;
function refreshCore(){
  coreDirty=true;
  if(!coreRefresh)coreRefresh=(async()=>{do{coreDirty=false;state=await PickleAPI.publicState();renderCore()}while(coreDirty)})().catch(console.error).finally(()=>{coreRefresh=null});
  return coreRefresh;
}
load();if(window.io){const socket=io();socket.on("public:state",s=>{
  if(Array.isArray(s?.matches)&&Array.isArray(s?.teams)&&Array.isArray(s?.tournaments)){state=s;renderCore();if(coreRefresh)coreDirty=true}
  else refreshCore();
});socket.on("draw:start",p=>showRealtimeDraw(p,false));socket.on("draw:complete",p=>{showRealtimeDraw(p,true);refreshCore()})}
