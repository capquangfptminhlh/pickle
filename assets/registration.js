// Private status page (registration.html#<code>). The code stays in the fragment
// and is sent only in a POST body.
(()=>{
  const C=window.PickleSignupCommon,API=window.PickleAPI;
  const root=document.querySelector("#signupRoot");
  const esc=C.esc;
  const PAYMENT={paid:"Đã nộp phí",pending:"Đang chờ BTC đối soát",unpaid:"Chưa ghi nhận",refunded:"Đã hoàn phí"};
  let run=0;
  const token=()=>location.hash.slice(1);

  function view(data){
    const t=data.tournament,status=data.status,waiting=status==="pending"||status==="waitlist";
    root.innerHTML='<p class="signup-context">'+esc(t.name)+"</p><h1>"+esc(data.divisionName)+"</h1>"+
      '<p id="signupStatus">'+C.chip(status)+"</p>"+
      "<p>"+esc({pending:"BTC đang xem đơn của bạn.",waitlist:"Nội dung đã đủ đội, BTC sẽ báo khi có chỗ.",approved:"Đội của bạn đã có trong danh sách thi đấu.",rejected:"BTC không nhận đơn này.",cancelled:"Đơn đã được huỷ."}[status]||"")+"</p>"+
      (data.rejectReason?'<p class="signup-notice"><b>Lý do:</b> '+esc(data.rejectReason)+"</p>":"")+
      '<ul class="signup-people">'+data.members.map(name=>"<li>"+esc(name)+"</li>").join("")+"</ul>"+
      '<dl class="signup-summary"><dt>Số điện thoại</dt><dd>'+esc(data.contactPhone)+"</dd>"+
      (t.entryFee?"<dt>Lệ phí</dt><dd>"+esc(t.entryFee)+"</dd>":"")+
      "<dt>Tình trạng lệ phí</dt><dd>"+esc(PAYMENT[data.paymentStatus]||data.paymentStatus)+"</dd>"+
      "<dt>Gửi lúc</dt><dd>"+esc(C.vnTime(data.createdAt))+"</dd></dl>"+
      (data.registrationNote&&(waiting||status==="approved")?'<div class="signup-note"><b>Hướng dẫn của BTC</b><p>'+esc(data.registrationNote)+"</p></div>":"")+
      (status==="approved"&&t.contactName?"<p>Muốn huỷ? Hãy liên hệ BTC: <b>"+esc(t.contactName)+"</b>.</p>":"")+
      '<div class="signup-actions">'+(data.canCancel?'<button type="button" class="btn danger" id="signupCancel">Huỷ đăng ký</button>':"")+
      '<div id="signupConfirm" class="signup-notice" hidden><p id="signupConfirmText">Huỷ đơn đăng ký này? Không khôi phục được.</p><button type="button" class="btn danger" id="signupCancelYes" aria-describedby="signupConfirmText">Xác nhận huỷ</button> <button type="button" class="btn secondary" id="signupCancelNo">Giữ đơn</button></div>'+
      '<p class="signup-alert" id="signupAlert" role="alert"></p>'+
      (t.public?'<a class="btn secondary" href="tournament.html?id='+encodeURIComponent(t.id)+'">Về trang giải</a>':"")+"</div>";
    const cancel=document.querySelector("#signupCancel");
    if(!cancel)return;
    const confirmBox=document.querySelector("#signupConfirm"),yes=document.querySelector("#signupCancelYes");
    const ask=on=>{confirmBox.hidden=!on;cancel.hidden=on;(on?document.querySelector("#signupCancelNo"):cancel).focus()};
    cancel.onclick=()=>ask(true);
    document.querySelector("#signupCancelNo").onclick=()=>ask(false);
    yes.onclick=async()=>{
      yes.disabled=true;
      const code=token();
      try{await API.registrationCancel(code);await load()}
      catch(e){
        if(e.status===409){await load();document.querySelector("#signupAlert").textContent=e.data?.message||""}
        else{yes.disabled=false;document.querySelector("#signupAlert").textContent="Không huỷ được, hãy kiểm tra mạng rồi thử lại."}
      }
    };
  }

  function problem(title,message,retry){
    root.innerHTML="<h1>"+esc(title)+'</h1><p role="status">'+esc(message)+"</p>"+(retry?'<button type="button" class="btn primary" id="signupRetry">Thử lại</button> ':"")+'<a class="btn secondary" href="/">Về trang chủ</a>';
    if(retry)document.querySelector("#signupRetry").onclick=load;
  }

  async function load(){
    const current=++run,code=token();
    if(!code)return problem("Thiếu mã đăng ký","Hãy mở đúng link bạn đã lưu sau khi gửi đơn.");
    try{const data=await API.registrationStatus(code);if(current===run)view(data)}
    catch(e){
      if(current!==run)return;
      if(e.status===404)problem("Không tìm thấy đơn","Hãy kiểm tra lại link đã lưu hoặc liên hệ BTC.");
      else problem("Chưa tải được","Hãy kiểm tra mạng rồi thử lại.",true);
    }
  }
  addEventListener("hashchange",load);
  load();
})();
