// Sign-up form (register.html). The server validates everything again; this
// only shows problems next to the field and keeps what was typed.
(()=>{
  const C=window.PickleSignupCommon,API=window.PickleAPI;
  const params=new URLSearchParams(location.search),divisionId=params.get("division")||"",tournamentId=params.get("tournament")||"";
  const root=document.querySelector("#signupRoot");
  const esc=C.esc;
  let division=null,tournament=null,sending=false;

  const randomKey=()=>[...crypto.getRandomValues(new Uint8Array(24))].map(b=>b.toString(16).padStart(2,"0")).join("");
  const submissionKey=randomKey();
  const fieldId=name=>"f-"+name.replace(/\./g,"-");

  function input(name,label,attributes="",hint=""){
    const id=fieldId(name);
    return '<div class="signup-field"><label for="'+id+'">'+label+"</label>"+(hint?'<small id="'+id+'-hint">'+hint+"</small>":"")+
      '<input id="'+id+'" name="'+name+'" '+(hint?'aria-describedby="'+id+'-hint" ':"")+attributes+'><p class="signup-error" id="'+id+'-error" hidden></p></div>';
  }
  function select(name,label,options){
    const id=fieldId(name);
    return '<div class="signup-field"><label for="'+id+'">'+label+'</label><select id="'+id+'" name="'+name+'">'+options+'</select><p class="signup-error" id="'+id+'-error" hidden></p></div>';
  }

  const mixed=()=>division.eventType==="mixed_doubles";
  function memberHtml(i){
    const optional=i>=division.minMembers,title=division.maxMembers===1?"Vận động viên":"Thành viên "+(i+1)+(mixed()?(i===0?" (nam)":" (nữ)"):"")+(optional?" (không bắt buộc)":"");
    const p="members."+i+".";
    return '<fieldset class="signup-member" data-member="'+i+'"><legend>'+title+"</legend>"+
      input(p+"fullName","Họ và tên",'type="text" maxlength="80" autocomplete="'+(i===0?"name":"off")+'"'+(optional?"":" required"))+
      '<details class="signup-more"><summary>Thêm thông tin (không bắt buộc)</summary>'+
      '<div class="signup-row">'+
      (mixed()?"":select(p+"gender","Giới tính",'<option value="">Không chọn</option><option value="male">Nam</option><option value="female">Nữ</option>'))+
      input(p+"rating","Trình độ (1–8)",'type="text" inputmode="decimal" maxlength="4" placeholder="Ví dụ 3.5"')+
      input(p+"birthYear","Năm sinh",'type="text" inputmode="numeric" maxlength="4"')+
      "</div></details></fieldset>";
  }

  function formHtml(){
    const full=division.remaining===0;
    return '<p class="signup-context">'+esc(tournament.name)+"</p><h1>Đăng ký "+esc(division.name)+"</h1>"+
      '<p class="signup-facts">'+esc([C.EVENT[division.eventType],tournament.entryFee?"Lệ phí: "+tournament.entryFee:"",division.deadline?"Hạn: "+C.vnTime(division.deadline):""].filter(Boolean).join(" · "))+"</p>"+
      (full?'<p class="signup-notice">Đã đủ đội — đơn của bạn sẽ vào danh sách chờ.</p>':"")+
      '<form id="signupForm" novalidate>'+
      Array.from({length:division.maxMembers},(_,i)=>memberHtml(i)).join("")+
      '<p class="signup-error" id="f-members-error" tabindex="-1" hidden></p>'+
      '<fieldset class="signup-member"><legend>Liên hệ</legend>'+
      input("contactName","Tên người liên hệ",'type="text" maxlength="80" autocomplete="name" required')+
      input("contactPhone","Số điện thoại",'type="tel" inputmode="tel" maxlength="20" autocomplete="tel" required',"Chỉ BTC của giải xem được.")+
      '<details class="signup-more"><summary>CLB, ghi chú cho BTC (không bắt buộc)</summary>'+
      input("clubName","CLB",'type="text" maxlength="80" autocomplete="organization"')+
      '<div class="signup-field"><label for="f-note">Ghi chú cho BTC</label><textarea id="f-note" name="note" rows="2" maxlength="500"></textarea><p class="signup-error" id="f-note-error" hidden></p></div>'+
      "</details></fieldset>"+
      '<div class="signup-trap" aria-hidden="true"><label>Website<input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>'+
      '<div class="signup-field"><label class="signup-consent"><input type="checkbox" id="f-consent" name="consent" required><span>Tôi đồng ý cho BTC dùng thông tin này để liên hệ về giải</span></label><p class="signup-error" id="f-consent-error" hidden></p></div>'+
      '<p class="signup-alert" id="signupAlert" role="alert"></p>'+
      '<button type="submit" class="btn primary signup-submit">Gửi đăng ký</button></form>';
  }

  function setError(name,message){
    const id=fieldId(name),box=document.getElementById(id+"-error"),control=document.getElementById(id);
    if(!box)return false;
    box.textContent=message;box.hidden=!message;
    if(control){
      const described=(control.getAttribute("aria-describedby")||"").split(" ").filter(x=>x&&x!==id+"-error");
      if(message){control.setAttribute("aria-invalid","true");described.push(id+"-error")}else control.removeAttribute("aria-invalid");
      if(described.length)control.setAttribute("aria-describedby",described.join(" "));else control.removeAttribute("aria-describedby");
    }
    return true;
  }

  // Returns the request body and, for each sent member, the form block it came from.
  function read(form){
    const value=name=>(form.elements[name]?.value||"").trim();
    const members=[],slots=[];
    for(let i=0;i<division.maxMembers;i++){
      const p="members."+i+".";
      const member={fullName:value(p+"fullName"),gender:mixed()?(i===0?"male":"female"):value(p+"gender"),rating:value(p+"rating").replace(",","."),birthYear:value(p+"birthYear")};
      if(i>=division.minMembers&&!member.fullName&&!member.rating&&!member.birthYear)continue;
      members.push(member);slots.push(i);
    }
    return {slots,body:{members,contactName:value("contactName"),contactPhone:value("contactPhone"),clubName:value("clubName"),note:value("note"),
      consent:form.elements.consent.checked,website:value("website"),submissionKey}};
  }

  function localErrors({body,slots}){
    const errors=[];
    body.members.forEach((m,i)=>{if([...m.fullName].length<2)errors.push(["members."+slots[i]+".fullName","Hãy nhập họ tên (ít nhất 2 ký tự)."])});
    if([...body.contactName].length<2)errors.push(["contactName","Hãy nhập tên người liên hệ."]);
    const phone=body.contactPhone.replace(/[\s.\-()]/g,"").replace(/^\+?84/,"0");
    if(!/^(0[35789]\d{8}|02\d{9})$/.test(phone))errors.push(["contactPhone",body.contactPhone?"Số điện thoại Việt Nam không hợp lệ.":"Hãy nhập số điện thoại."]);
    if(!body.consent)errors.push(["consent","Bạn cần đồng ý cho BTC dùng thông tin để liên hệ."]);
    return errors;
  }

  function showErrors(errors){
    const alert=document.querySelector("#signupAlert");
    const shown=errors.filter(([name,message])=>setError(name,message));
    alert.textContent=shown.length?"Còn "+shown.length+" chỗ cần sửa.":(errors[0]?.[1]||"");
    // A problem inside a folded part must not stay out of sight.
    document.querySelectorAll('[aria-invalid="true"]').forEach(control=>{const fold=control.closest("details");if(fold)fold.open=true});
    const first=document.querySelector('[aria-invalid="true"]')||(shown.length?document.getElementById(fieldId(shown[0][0])+"-error"):null);
    first?.focus();
  }

  async function submit(event){
    event.preventDefault();
    if(sending)return;
    const form=event.currentTarget,button=form.querySelector(".signup-submit"),alert=document.querySelector("#signupAlert");
    form.querySelectorAll(".signup-error:not([hidden])").forEach(box=>setError(box.id.replace(/^f-|-error$/g,"").replace(/-/g,"."),""));
    alert.textContent="";
    const data=read(form),errors=localErrors(data);
    if(errors.length)return showErrors(errors);
    sending=true;button.disabled=true;button.textContent="Đang gửi…";
    try{
      const result=await API.submitRegistration(divisionId,data.body);
      C.remember({token:result.statusToken,tournamentId,divisionId});
      done(result);
    }catch(error){
      const info=error.data||{};
      if(info.errors){
        showErrors(info.errors.map(e=>[e.field.replace(/^members\.(\d+)\./,(_,i)=>"members."+(data.slots[i]??i)+"."),e.message]));
      }else alert.textContent=info.message||"Không gửi được, có thể do mất mạng. Thông tin bạn gõ vẫn còn, hãy bấm Gửi đăng ký lại.";
      button.disabled=false;button.textContent="Gửi đăng ký";
    }finally{sending=false}
  }

  function done(result){
    const link=C.statusUrl(result.statusToken),waiting=result.status==="waitlist";
    root.innerHTML='<h1 id="signupDone" tabindex="-1">Đã nhận đăng ký</h1><p>'+C.chip(result.status)+"</p>"+
      "<p>"+(waiting?"Nội dung đã đủ đội, đơn của bạn đang trong danh sách chờ.":"BTC sẽ xem và duyệt đơn của bạn. Đội chỉ xuất hiện trên trang giải sau khi được duyệt.")+"</p>"+
      (tournament.entryFee?"<p><b>Lệ phí:</b> "+esc(tournament.entryFee)+"</p>":"")+
      (tournament.registrationNote?'<div class="signup-note"><b>Hướng dẫn của BTC</b><p>'+esc(tournament.registrationNote)+"</p></div>":"")+
      '<div class="signup-link"><label for="signupLink">Link trạng thái riêng của bạn</label><input id="signupLink" readonly value="'+esc(link)+'">'+
      '<button type="button" class="btn primary" id="signupCopy">Sao chép link</button><p><b>Lưu link này để xem kết quả duyệt.</b> Ai có link đều xem được đơn, đừng đăng vào nhóm chung.</p>'+
      '<p id="signupCopied" role="status"></p></div>'+
      '<p class="signup-actions"><a class="btn secondary" href="'+esc(link)+'">Xem trạng thái</a> <a class="btn secondary" href="tournament.html?id='+encodeURIComponent(tournamentId)+'">Về trang giải</a></p>';
    document.querySelector("#signupCopy").onclick=()=>copy(link);
    document.querySelector("#signupDone").focus();
    scrollTo(0,0);
  }

  async function copy(link){
    const field=document.querySelector("#signupLink"),note=document.querySelector("#signupCopied");
    try{await navigator.clipboard.writeText(link);note.textContent="Đã sao chép."}
    catch{
      field.focus();field.select();
      let ok=false;try{ok=document.execCommand("copy")}catch{}
      note.textContent=ok?"Đã sao chép.":"Hãy giữ vào ô link rồi chọn Sao chép.";
    }
  }

  function unavailable(message,retry){
    root.innerHTML="<h1>Chưa đăng ký được</h1><p role=\"status\">"+esc(message)+"</p>"+
      (retry?'<button type="button" class="btn primary" id="signupRetry">Thử lại</button> ':"")+
      '<a class="btn secondary" href="'+(tournamentId?"tournament.html?id="+encodeURIComponent(tournamentId):"/")+'">Về trang giải</a>';
    if(retry)document.querySelector("#signupRetry").onclick=start;
  }

  async function start(){
    let data;
    try{data=await API.publicRegistration(tournamentId)}
    catch(e){return unavailable(e.status===404?"Không tìm thấy giải đấu.":"Không tải được, hãy kiểm tra mạng.",e.status!==404)}
    tournament=data.tournament;division=data.divisions.find(d=>d.id===divisionId);
    if(!division)return unavailable("Không tìm thấy nội dung thi đấu.");
    if(!division.open)return unavailable({not_open:"Nội dung này chưa mở đăng ký.",deadline:"Đã hết hạn đăng ký.",finished:"Giải đã kết thúc hoặc đã huỷ."}[division.closedReason]||"Nội dung đang đóng đăng ký.");
    root.innerHTML=formHtml();
    const form=document.querySelector("#signupForm");
    form.addEventListener("submit",submit);
    // The first player is usually the contact: fill the name, ready to be typed over.
    const contact=form.elements.contactName;
    let copied="";
    form.addEventListener("change",event=>{
      if(event.target.name!=="members.0.fullName"||(contact.value&&contact.value!==copied))return;
      copied=contact.value=event.target.value.trim();
      contact.dispatchEvent(new Event("input",{bubbles:true}));
    });
    contact.addEventListener("focus",()=>{if(copied&&contact.value===copied)contact.select()});
    // A corrected field loses its error at once, and the summary follows.
    form.addEventListener("input",event=>{
      const control=event.target;
      if(!control.name||control.getAttribute("aria-invalid")!=="true")return;
      setError(control.name,"");
      const left=form.querySelectorAll('[aria-invalid="true"]').length;
      document.querySelector("#signupAlert").textContent=left?"Còn "+left+" chỗ cần sửa.":"";
    });
  }
  start();
})();
