// Player sign-ups in the admin app: open/close registration per division, review
// requests, approve them into teams. Every value typed by a player is escaped.
(()=>{
  const API=window.PickleAPI;
  const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const STATUS={pending:"Chờ duyệt",waitlist:"Chờ chỗ",approved:"Đã duyệt",rejected:"Từ chối",cancelled:"Đã huỷ"};
  const GENDER={male:"Nam",female:"Nữ",other:""};
  const PAYMENT={paid:"Đã nộp phí",pending:"Phí chờ đối soát",unpaid:"Chưa nộp phí",refunded:"Đã hoàn phí"};
  const ERRORS={
    REQUEST_NOT_PENDING:"Đơn này đã được xử lý. Danh sách vừa được tải lại.",
    PLAYER_ALREADY_IN_DIVISION:"Một VĐV đã ở đội khác trong nội dung này.",
    PLAYER_INACTIVE:"Hồ sơ VĐV đã bị ngừng hoạt động.",
    PLAYER_NOT_FOUND:"Không tìm thấy hồ sơ VĐV.",
    DUPLICATE_PLAYER_SELECTION:"Hai thành viên đang ghép vào cùng một hồ sơ.",
    INVALID_PLAYER_COUNT:"Số thành viên không còn đúng với nội dung.",
    MEMBER_CHOICE_REQUIRED:"Hãy chọn hồ sơ cho từng thành viên.",
    REQUEST_IN_USE:"Đơn đang gắn với một đăng ký, hãy huỷ đăng ký trước.",
    INVALID_MAX_TEAMS:"Số đội tối đa phải từ 1 đến 1024.",
    INVALID_DEADLINE:"Hạn đăng ký không hợp lệ.",
    REASON_REQUIRED:"Hãy nhập lý do để người chơi biết.",
    TEXT_TOO_LONG:"Nội dung quá dài."
  };
  const message=error=>ERRORS[error?.message]||"Không thực hiện được: "+(error?.message||"lỗi mạng");
  const vnTime=iso=>iso?new Date(iso).toLocaleString("vi-VN",{timeZone:"Asia/Ho_Chi_Minh",dateStyle:"short",timeStyle:"short"}):"";
  const vnInput=iso=>iso?new Date(Date.parse(iso)+7*3600000).toISOString().slice(0,16):"";
  const fold=v=>String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/đ/gi,"d").toLowerCase();
  const view={status:"pending",search:"",tournamentId:""};

  const reviewer=user=>["super_admin","organizer"].includes(user?.role);
  const available=(state,user)=>Boolean(state?.features?.registration&&reviewer(user));
  // After approval the registration row decides what the organizer sees.
  const statusOf=r=>r.status!=="approved"?r.status:(r.registrationStatus||"cancelled");

  let badgeRun=0;
  async function badge(state,user){
    if(!available(state,user))return;
    const run=++badgeRun;
    const data=await API.registrationRequests().catch(()=>null);
    if(data&&run===badgeRun)paintBadge(data.counts.pending);
  }
  function paintBadge(count){
    const button=document.querySelector('#nav [data-page="payments"]');
    if(!button)return;
    button.querySelector(".nav-count")?.remove();
    if(count)button.insertAdjacentHTML("beforeend",'<b class="nav-count" aria-label="'+count+' đơn chờ duyệt">'+count+'</b>');
  }

  function memberLine(m){
    const extra=[GENDER[m.gender],m.rating?"trình "+m.rating:"",m.birthYear?"sinh "+m.birthYear:""].filter(Boolean).join(" · ");
    return "<li><b>"+esc(m.fullName)+"</b>"+(extra?" <span>"+esc(extra)+"</span>":"")+"</li>";
  }
  function actions(r){
    const status=statusOf(r),button=(act,label,cls="")=>'<button type="button" class="mini '+cls+'" data-reg-act="'+act+'" data-id="'+esc(r.id)+'">'+label+"</button>";
    let out="";
    if(r.status==="pending"||r.status==="waitlist"){
      out=button("approve","Duyệt","primary-mini")+button("reject","Từ chối","danger-mini")+
        button("move",r.status==="pending"?"Chuyển chờ chỗ":"Chuyển chờ duyệt");
    }else if(r.status==="approved"&&status!=="cancelled"){
      out=button("paid",r.paymentStatus==="paid"?"Bỏ đánh dấu nộp phí":"Đánh dấu đã nộp phí");
    }
    if(r.status!=="approved"||status==="cancelled")out+=button("delete","Xoá đơn");
    return out;
  }
  function card(r){
    const status=statusOf(r);
    return '<li class="reg-card"><div class="reg-card-head"><span class="status-chip '+(status==="approved"?"success":status==="pending"||status==="waitlist"?"warning":"neutral")+'">'+esc(STATUS[status]||status)+"</span>"+
      (status==="approved"?'<span class="status-chip">'+esc(PAYMENT[r.paymentStatus]||"")+"</span>":"")+
      "<b>"+esc(r.divisionName)+"</b><small>"+esc(r.tournamentName)+"</small></div>"+
      '<ul class="reg-members">'+r.members.map(memberLine).join("")+"</ul>"+
      '<p class="reg-contact">Liên hệ: <b>'+esc(r.contactName)+'</b> · <a href="tel:'+esc(r.contactPhone)+'">'+esc(r.contactPhone)+"</a></p>"+
      (r.clubName?"<p>CLB: "+esc(r.clubName)+"</p>":"")+(r.note?'<p class="reg-note">'+esc(r.note)+"</p>":"")+
      (r.rejectReason&&r.status==="rejected"?"<p>Lý do từ chối: "+esc(r.rejectReason)+"</p>":"")+
      "<p><small>Gửi lúc "+esc(vnTime(r.createdAt))+(r.reviewer?" · "+esc(r.reviewer)+" xử lý "+esc(vnTime(r.reviewedAt)):"")+"</small></p>"+
      '<div class="actions">'+actions(r)+"</div></li>";
  }
  function listHtml(requests){
    // "84…" is either the middle of a number or the country code typed for a leading 0.
    const needle=fold(view.search).trim(),digits=needle.replace(/[\s.\-+()]/g,"");
    const phoneMatch=phone=>/^\d+$/.test(digits)&&(phone.includes(digits)||(digits.startsWith("84")&&phone.startsWith("0"+digits.slice(2))));
    const found=requests.filter(r=>statusOf(r)===view.status&&(!needle||
      fold([r.contactName,...r.members.map(m=>m.fullName)].join("\n")).includes(needle)||
      phoneMatch(r.contactPhone)));
    return found.length?'<ul class="reg-list">'+found.map(card).join("")+"</ul>":'<div class="empty">Không có đơn nào.</div>';
  }

  // The admin page is redrawn on every live update (a score entered elsewhere), so
  // the settings panel is carried across redraws: unsaved typing stays in place.
  let keptPanel=null;
  function hold(){
    keptPanel=document.querySelector("#regSettings");
    const active=document.activeElement;
    if(!active?.closest?.(".reg-panel"))return ()=>{keptPanel=null};
    const id=active.id,start=active.selectionStart,end=active.selectionEnd;
    return ()=>{
      keptPanel=null;
      const target=active.isConnected?active:id&&document.getElementById(id);
      if(!target)return;
      target.focus({preventScroll:true});
      if(typeof start==="number"&&target!==active)try{target.setSelectionRange(start,end)}catch{}
    };
  }
  const shape=data=>JSON.stringify([data.tournamentId,data.publicVisible,data.divisions.filter(d=>d.active).map(d=>[d.id,d.name])]);
  // Bring the form up to date with the server, leaving edited fields alone.
  function fill(body,data){
    if(body.dataset.shape!==shape(data)){body.innerHTML=settingsHtml(data);body.dataset.shape=shape(data);body.dataset.tournament=data.tournamentId;return}
    const set=(el,value)=>{if(!el||el.dataset.dirty)return;if(el.type==="checkbox")el.checked=value;else if(el.value!==value)el.value=value};
    for(const d of data.divisions.filter(x=>x.active)){
      const box=[...body.querySelectorAll("[data-reg-division]")].find(el=>el.dataset.regDivision===d.id);
      set(box.querySelector('[data-field="open"]'),Boolean(d.open));
      set(box.querySelector('[data-field="deadline"]'),vnInput(d.deadline));
      set(box.querySelector('[data-field="maxTeams"]'),String(d.maxTeams??""));
      box.querySelector("small").textContent="Đã duyệt: "+d.approved;
    }
    set(body.querySelector("#regNote"),String(data.registrationNote??""));
    set(body.querySelector("#regFee"),String(data.entryFee??""));
  }

  function settingsHtml(data){
    const link=location.origin+"/tournament.html?id="+encodeURIComponent(data.tournamentId)+"#dang-ky";
    return (data.publicVisible?"":'<p class="reg-warning" role="status">Giải đang ẩn nên người chơi chưa đăng ký được. Bật hiển thị công khai trước.</p>')+
      '<div class="reg-link"><input id="regLink" readonly aria-label="Link đăng ký" value="'+esc(link)+'"><button type="button" class="btn secondary" data-reg-copy>Sao chép link đăng ký</button></div>'+
      data.divisions.filter(d=>d.active).map(d=>'<fieldset class="reg-division" data-reg-division="'+esc(d.id)+'"><legend>'+esc(d.name)+"</legend>"+
        '<label class="reg-check"><input type="checkbox" data-field="open"'+(d.open?" checked":"")+'> Mở đăng ký</label>'+
        '<label class="field">Hạn đăng ký (giờ Việt Nam)<input type="datetime-local" data-field="deadline" value="'+esc(vnInput(d.deadline))+'"></label>'+
        '<label class="field">Số đội tối đa<input type="number" min="1" max="1024" inputmode="numeric" data-field="maxTeams" placeholder="Không giới hạn" value="'+esc(d.maxTeams??"")+'"></label>'+
        "<small>Đã duyệt: "+esc(d.approved)+'</small><button type="button" class="btn primary" data-reg-save>Lưu nội dung</button></fieldset>').join("")+
      '<label class="field full">Lệ phí (người chơi nhìn thấy)<input id="regFee" maxlength="120" placeholder="Ví dụ: 200.000đ / đội" value="'+esc(data.entryFee??"")+'"></label>'+
      '<label class="field full">Ghi chú đăng ký (cách nộp lệ phí, người nhận, nội dung chuyển khoản)<textarea id="regNote" rows="4" maxlength="1000">'+esc(data.registrationNote)+"</textarea></label>"+
      '<button type="button" class="btn secondary" data-reg-note>Lưu lệ phí & ghi chú</button>';
  }

  async function section(ctx){
    if(!available(ctx.state,ctx.user))return {html:"",bind(){}};
    let data,error=null;
    try{data=await API.registrationRequests()}catch(e){error=e;data={requests:[],counts:{}}}
    const counts={pending:0,waitlist:0,approved:0,rejected:0,cancelled:0};
    for(const r of data.requests)counts[statusOf(r)]++;
    const tournaments=ctx.state.tournaments;
    if(!tournaments.some(t=>t.id===view.tournamentId))view.tournamentId=tournaments.find(t=>!["completed","cancelled"].includes(t.status))?.id||tournaments[0]?.id||"";
    const html='<div class="panel reg-panel" id="regRequests"><div class="panel-head"><div><h2>Đơn từ người chơi</h2><p>'+counts.pending+" đơn chờ duyệt</p></div></div>"+
      (error?'<p class="reg-warning" role="alert">'+esc(message(error))+"</p>":"")+
      '<div class="reg-filters"><label class="field">Trạng thái<select id="regStatus">'+Object.entries(STATUS).map(([v,l])=>'<option value="'+v+'"'+(v===view.status?" selected":"")+">"+l+" ("+counts[v]+")</option>").join("")+"</select></label>"+
      '<label class="field">Tìm theo tên hoặc số điện thoại<input type="search" id="regSearch" value="'+esc(view.search)+'"></label></div>'+
      '<div id="regList">'+listHtml(data.requests)+"</div></div>"+
      (tournaments.length?'<div class="panel reg-panel" id="regSettings"><div class="panel-head"><div><h2>Mở đăng ký</h2><p>Người chơi tự đăng ký trên trang giải</p></div></div>'+
        '<label class="field">Giải đấu<select id="regTournament">'+tournaments.map(t=>'<option value="'+esc(t.id)+'"'+(t.id===view.tournamentId?" selected":"")+">"+esc(t.name)+"</option>").join("")+"</select></label>"+
        '<div id="regSettingsBody"></div></div>':"");

    function bind(){
      paintBadge(counts.pending);
      const list=document.querySelector("#regList");
      if(!list)return;
      const redraw=()=>{list.innerHTML=listHtml(data.requests)};
      // The organizer may have kept typing while this redraw was loading.
      const search=document.querySelector("#regSearch");
      if(search.value!==view.search){search.value=view.search;redraw()}
      document.querySelector("#regStatus").onchange=e=>{view.status=e.target.value;redraw()};
      document.querySelector("#regSearch").oninput=e=>{view.search=e.target.value;redraw()};
      list.onclick=async event=>{
        const button=event.target.closest("[data-reg-act]");
        if(!button||button.disabled)return;
        const request=data.requests.find(r=>r.id===button.dataset.id),act=button.dataset.regAct;
        if(!request)return;
        if(act==="approve")return approveDialog(ctx,request);
        if(act==="reject")return rejectDialog(ctx,request);
        if(act==="delete"&&!confirm("Xoá đơn này cùng số điện thoại đã lưu? Không khôi phục được."))return;
        button.disabled=true;
        try{
          if(act==="move")await API.registrationMove(request.id,request.status==="pending"?"waitlist":"pending");
          if(act==="paid")await API.updateRegistration(request.registrationId,{paymentStatus:request.paymentStatus==="paid"?"unpaid":"paid"});
          if(act==="delete")await API.registrationDelete(request.id);
          ctx.toast("Đã cập nhật đơn.");
        }catch(e){ctx.toast(message(e))}
        await ctx.refresh();
      };
      bindSettings(ctx);
    }
    return {html,bind};
  }

  function bindSettings(ctx){
    let panel=document.querySelector("#regSettings");
    if(!panel)return;
    if(keptPanel){
      // Keep the previous nodes; only the tournament list comes from this redraw.
      const options=panel.querySelector("#regTournament").innerHTML;
      panel.replaceWith(keptPanel);panel=keptPanel;keptPanel=null;
      const list=panel.querySelector("#regTournament");
      if(list.innerHTML!==options)list.innerHTML=options;
    }
    const select=panel.querySelector("#regTournament"),body=panel.querySelector("#regSettingsBody");
    select.value=view.tournamentId;
    const load=async()=>{
      const id=select.value;view.tournamentId=id;
      if(body.dataset.tournament!==id){body.innerHTML="";delete body.dataset.shape;delete body.dataset.tournament}
      try{const data=await API.registrationSettings(id);if(select.value===id)fill(body,data)}
      catch(e){
        if(select.value!==id)return;
        if(body.dataset.tournament===id)ctx.toast(message(e));
        else body.innerHTML='<p class="reg-warning" role="alert">'+esc(message(e))+"</p>";
      }
    };
    select.onchange=load;
    const dirty=event=>{if(event.target.matches("[data-field],#regNote,#regFee"))event.target.dataset.dirty="1"};
    body.oninput=dirty;body.onchange=dirty;
    const read=el=>el.type==="checkbox"?el.checked:el.value;
    // Saved fields follow the server again, unless they were edited while saving.
    const settle=sent=>{for(const [el,value] of sent)if(read(el)===value)delete el.dataset.dirty};
    body.onclick=async event=>{
      const button=event.target.closest("button");
      if(!button||button.disabled)return;
      if(button.hasAttribute("data-reg-copy")){
        const input=body.querySelector("#regLink");
        try{await navigator.clipboard.writeText(input.value);ctx.toast("Đã sao chép link đăng ký.")}
        catch{input.select();ctx.toast("Hãy giữ vào ô link để sao chép.")}
        return;
      }
      const id=body.dataset.tournament;
      button.disabled=true;
      try{
        let saved;
        if(button.hasAttribute("data-reg-note")){
          const note=body.querySelector("#regNote"),fee=body.querySelector("#regFee"),sent=[[note,note.value],[fee,fee.value]];
          saved=await API.saveRegistrationNote(id,note.value,fee.value);
          settle(sent);
          ctx.toast("Đã lưu ghi chú đăng ký và lệ phí.");
        }else{
          const box=button.closest("[data-reg-division]"),field=name=>box.querySelector('[data-field="'+name+'"]');
          const sent=[...box.querySelectorAll("[data-field]")].map(el=>[el,read(el)]);
          saved=await API.saveDivisionRegistration(box.dataset.regDivision,{open:field("open").checked,deadline:field("deadline").value||null,maxTeams:field("maxTeams").value||null});
          settle(sent);
          ctx.toast(saved.divisions.find(d=>d.id===box.dataset.regDivision)?.open?"Đã mở đăng ký.":"Đã lưu. Nội dung đang đóng đăng ký.");
        }
        if(select.value===id&&saved?.divisions)fill(body,saved);
      }catch(e){ctx.toast(message(e))}
      button.disabled=false;
    };
    load();
  }

  function dialog(title,html){
    const d=document.querySelector("#genericDialog");
    document.querySelector("#genericTitle").textContent=title;
    document.querySelector("#genericBody").innerHTML=html;
    if(!d.open)d.showModal();
    return d;
  }
  const warnings=r=>(r.divisionDrawn?'<p class="reg-warning" role="alert">Nội dung đã chia bảng — đội mới chưa có trong lịch.</p>':"")+
    (r.divisionFull?'<p class="reg-warning" role="alert">Nội dung đã đủ số đội tối đa.</p>':"");

  async function approveDialog(ctx,request){
    let suggested,players;
    try{[suggested,players]=await Promise.all([API.registrationCandidates(request.id),API.players()])}
    catch(e){ctx.toast(message(e));return}
    const describe=p=>p.fullName+" · rating "+Number(p.rating||0).toFixed(1)+(p.clubName?" · "+p.clubName:"");
    const fields=request.members.map((m,i)=>{
      const near=suggested.members[i]||[],nearIds=new Set(near.map(p=>p.id));
      const others=players.filter(p=>p.active!==false&&p.active!==0&&!nearIds.has(p.id))
        .map(p=>({id:p.id,fullName:p.fullName||p.full_name,rating:p.rating,clubName:p.clubName||p.club_name||""}))
        .sort((a,b)=>a.fullName.localeCompare(b.fullName,"vi"));
      const option=(p,note="")=>'<option value="'+esc(p.id)+'"'+(note?" disabled":"")+">"+esc(describe(p)+note)+"</option>";
      // With a look-alike profile the organizer must decide; otherwise create.
      return '<label class="field full">'+esc(m.fullName)+'<select data-member="'+i+'">'+
        (near.length?'<option value="">— Chọn hồ sơ —</option>':"")+
        '<option value="new">Tạo VĐV mới</option>'+
        (near.length?'<optgroup label="Tên gần giống">'+near.map(p=>option(p,p.alreadyInDivision?" (đã ở nội dung này)":"")).join("")+"</optgroup>":"")+
        (others.length?'<optgroup label="Hồ sơ khác">'+others.map(p=>option(p)).join("")+"</optgroup>":"")+
        "</select></label>";
    }).join("");
    const d=dialog("Duyệt đăng ký",warnings(request)+"<p>"+esc(request.tournamentName)+" · <b>"+esc(request.divisionName)+"</b></p>"+
      '<div class="form-grid">'+fields+
      '<label class="field full">Tên đội (để trống = tên các thành viên)<input id="regTeamName" maxlength="400"></label>'+
      '<label class="reg-check full"><input type="checkbox" id="regPaid"> Đã nộp lệ phí</label>'+
      '<p class="reg-warning full" id="regError" role="alert" hidden></p>'+
      '<div class="field full"><button type="button" class="btn primary" id="regConfirm">Duyệt và tạo đội</button></div></div>');
    const confirmButton=d.querySelector("#regConfirm"),errorBox=d.querySelector("#regError");
    confirmButton.onclick=async()=>{
      const members=[...d.querySelectorAll("[data-member]")].map(s=>s.value==="new"?{create:true}:{playerId:s.value});
      confirmButton.disabled=true;errorBox.hidden=true;
      try{
        const result=await API.registrationApprove(request.id,{members,teamName:d.querySelector("#regTeamName").value,paymentStatus:d.querySelector("#regPaid").checked?"paid":"unpaid"});
        d.close();await ctx.refresh();
        ctx.toast(result.warnings.includes("DIVISION_ALREADY_DRAWN")?"Đã duyệt. Đội mới chưa có trong lịch đấu.":"Đã duyệt đăng ký.");
      }catch(e){
        if(e.message==="REQUEST_NOT_PENDING"){d.close();ctx.toast(message(e));await ctx.refresh();return}
        errorBox.textContent=message(e);errorBox.hidden=false;confirmButton.disabled=false;
      }
    };
  }

  function rejectDialog(ctx,request){
    const d=dialog("Từ chối đăng ký",'<div class="form-grid"><label class="field full">Lý do (người chơi sẽ thấy)<textarea id="regReason" rows="3" maxlength="300"></textarea></label>'+
      '<p class="reg-warning full" id="regError" role="alert" hidden></p><div class="field full"><button type="button" class="btn danger" id="regReject">Từ chối đơn</button></div></div>');
    const button=d.querySelector("#regReject"),errorBox=d.querySelector("#regError");
    button.onclick=async()=>{
      button.disabled=true;errorBox.hidden=true;
      try{await API.registrationReject(request.id,d.querySelector("#regReason").value);d.close();await ctx.refresh();ctx.toast("Đã từ chối đơn.")}
      catch(e){errorBox.textContent=message(e);errorBox.hidden=false;button.disabled=false}
    };
  }

  window.PickleRegistrationAdmin={section,badge,hold};
})();
