// Sign-up block on the public tournament page. Nothing is added to the page
// unless a division is open or this browser already sent a request.
(()=>{
  const C=window.PickleSignupCommon,API=window.PickleAPI;
  const REFRESH_MS=30000;
  let currentId="",info=null,mine=[],loadedAt=0,loading=false,painted="";
  const CLOSED={not_open:"Chưa mở đăng ký",deadline:"Đã hết hạn đăng ký",finished:"Giải đã kết thúc"};

  async function load(){
    if(loading)return;
    loading=true;
    const id=currentId;
    const data=await API.publicRegistration(id).catch(()=>null);
    const results=await Promise.all(C.saved().filter(x=>x.tournamentId===id).slice(-5).map(async entry=>{
      try{return {...entry,view:await API.registrationStatus(entry.token)}}
      catch(e){if(e.status===404)C.forget(entry.token);return null}
    }));
    loading=false;loadedAt=Date.now();
    if(id!==currentId)return;
    info=data;mine=results.filter(Boolean);
    paint();
  }

  const openDivisions=()=>(info?.divisions||[]).filter(d=>d.open);

  const signupUrl=d=>"register.html?tournament="+encodeURIComponent(currentId)+"&division="+encodeURIComponent(d.id);

  function divisionHtml(d){
    const facts=[C.EVENT[d.eventType]||"",info.tournament.entryFee?"Lệ phí: "+info.tournament.entryFee:"",d.deadline?"Hạn: "+C.vnTime(d.deadline):"",
      d.open&&d.remaining>0?"Còn "+d.remaining+" chỗ":""].filter(Boolean);
    const full=d.open&&d.remaining===0;
    const url=signupUrl(d);
    return '<li class="signup-division"><div><b>'+C.esc(d.name)+"</b><small>"+C.esc(facts.join(" · "))+"</small>"+
      (full?'<small class="signup-full">Đã đủ đội — vẫn nhận danh sách chờ</small>':"")+
      (d.open?"":"<small>"+C.esc(CLOSED[d.closedReason]||"Đang đóng")+"</small>")+"</div>"+
      (d.open?'<a class="btn" href="'+C.esc(url)+'" aria-label="Đăng ký '+C.esc(d.name)+'">'+(full?"Vào danh sách chờ":"Đăng ký")+"</a>":"")+"</li>";
  }

  function cta(){
    const link=document.querySelector("#tourRegisterLink");
    if(!link||!openDivisions().length)return;
    link.hidden=false;link.style.removeProperty("display");
    // Chỉ một nội dung đang mở và chưa có đơn: vào thẳng tờ đăng ký, khỏi bấm lần nữa.
    const open=openDivisions();
    link.setAttribute("href",open.length===1&&!mine.length?signupUrl(open[0]):"#dang-ky");link.removeAttribute("target");link.removeAttribute("rel");
    link.textContent="Đăng ký";
    const other=document.querySelector("#tourMainLink");if(other)other.hidden=true;
  }

  function paint(){
    const open=openDivisions().length>0;
    let section=document.querySelector("#dang-ky");
    if(!open&&!mine.length){section?.remove();painted="";return}
    const html='<div class="public-container">'+
      (mine.length?'<div class="signup-mine"><h2>Đơn của bạn</h2><ul>'+mine.map(x=>'<li><a href="registration.html#'+C.esc(x.token)+'"><span>'+C.esc(x.view.divisionName)+" · "+C.esc(x.view.members.join(" / "))+"</span>"+C.chip(x.view.status)+"</a></li>").join("")+"</ul></div>":"")+
      (open?'<div class="app-section-head"><div><span>THAM GIA</span><h2>Đăng ký</h2></div></div><ul class="signup-divisions">'+info.divisions.map(divisionHtml).join("")+"</ul>":"")+
      "</div>";
    if(!section){
      section=document.createElement("section");section.id="dang-ky";section.className="public-section community-section signup-section";
      const slot=document.querySelector("#tourSignupSlot");
      if(!slot)return;
      slot.appendChild(section);painted="";
      if(location.hash==="#dang-ky")requestAnimationFrame(()=>section.scrollIntoView());
    }
    if(html!==painted){section.innerHTML=html;painted=html}
    cta();
  }

  // Called after every render of the tournament page.
  function render(id){
    if(id!==currentId){currentId=id;info=null;mine=[];loadedAt=0;document.querySelector("#dang-ky")?.remove();painted=""}
    cta();
    if(Date.now()-loadedAt>REFRESH_MS)load();
  }
  window.PickleSignup={render};
})();
