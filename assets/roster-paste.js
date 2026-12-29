// "Dán danh sách VĐV": chép danh sách từ Zalo, dán vào một ô, mỗi dòng một cặp (đơn: một người).
// parse/plan là hàm thuần để kiểm thử; open() dựng hộp thoại và lưu qua API sẵn có.
(function(root){
  const key=name=>String(name??"").normalize("NFC").trim().replace(/\s+/g," ").toLocaleLowerCase("vi");

  function parseLine(raw,size){
    const text=String(raw??"").normalize("NFC")
      .replace(/[\p{Extended_Pictographic}\uFE0F\u200D\u200B]/gu," ")
      .replace(/\([^)]*\)/g," ")                                  // ghi chú trong ngoặc
      .replace(/(?:\+?84|\b0)(?:[ .]?\d){8,10}\b/g," ")           // số điện thoại
      .replace(/^\s*\d{1,3}\s*[.):\]\/-]\s*/,"")                  // "1." "2)" "3/"
      .replace(/^\s*\d{1,3}\s+(?=\p{L})/u,"")                     // "4 Nam"
      .replace(/^\s*[-•*+>–—]+\s*/,"")
      .trim();
    // Dòng tiêu đề của tin nhắn không phải VĐV.
    if(!text||/:\s*$/.test(text)||/^(danh sách|ds |nội dung|giải )/i.test(text))return [];
    const parts=size>1?text.split(/\s*(?:[\/+&|,;\t]|[-–—]|\s(?:và|Và)\s)\s*/u):[text];
    return parts
      .map(part=>part.replace(/\s+/g," ").replace(/^[\s.:*_"'\/+&,;|–—-]+|[\s.:*_"'\/+&,;|–—-]+$/g,""))
      .filter(part=>/\p{L}/u.test(part));
  }

  const parse=(text,size)=>String(text??"").split(/\r?\n/).map((raw,index)=>({line:index+1,names:parseLine(raw,size)})).filter(row=>row.names.length);

  // roster: hồ sơ VĐV đã có; busyIds: người đã có cặp trong nội dung này.
  function plan({text,size=2,roster=[],busyIds=new Set()}){
    const known=new Map();
    for(const player of [...roster].sort((a,b)=>String(a.created_at||"").localeCompare(String(b.created_at||"")))){
      if(player.active===false||player.active===0)continue;
      const list=known.get(key(player.full_name))||[];list.push(player);known.set(key(player.full_name),list);
    }
    const used=new Set();
    return parse(text,size).map(({line,names})=>{
      const people=names.map(name=>{const found=known.get(key(name))||[];return {name:found[0]?.full_name||name,id:found[0]?.id||null,twins:found.length>1}});
      const row={line,people,ok:false,note:""};
      const keys=people.map(person=>key(person.name)),earlier=people.find((person,index)=>used.has(keys[index]));
      if(people.length!==size)row.note=people.length<size?"Thiếu người trong cặp":"Nhiều hơn "+size+" người";
      else if(people.some(person=>person.id&&busyIds.has(person.id)))row.note="Đã có trong giải, bỏ qua";
      else if(new Set(keys).size!==keys.length)row.note="Một người ghi hai lần";
      else if(earlier)row.note=earlier.name+" đã có ở dòng trên. Nếu là người khác, ghi thêm chữ để phân biệt";
      else{
        row.ok=true;keys.forEach(k=>used.add(k));
        if(people.some(person=>person.twins))row.note="Có hồ sơ trùng tên, dùng hồ sơ cũ nhất";
      }
      return row;
    });
  }

  const sizeOf=division=>division?.eventType==="singles"?1:(["doubles","mixed_doubles"].includes(division?.eventType)?2:0);

  // ctx: {API, state, tournamentId, divisionId, escHtml, toast, done}
  async function open(ctx){
    const {API,state,escHtml,toast}=ctx;
    const divisions=state.divisions.filter(d=>d.tournamentId===ctx.tournamentId&&d.active!==false&&sizeOf(d));
    if(!divisions.length)return false;
    let roster=await API.players().catch(()=>null);
    if(!roster){toast("Không tải được danh sách VĐV. Thử lại.");return true}
    const dialog=document.querySelector("#genericDialog"),first=divisions.find(d=>d.id===ctx.divisionId)||divisions[0];
    document.querySelector("#genericTitle").textContent="Dán danh sách VĐV";
    document.querySelector("#genericBody").innerHTML=`<div class="form-grid paste-roster">
      <label class="field full" ${divisions.length>1?"":"hidden"}>Nội dung<select id="pasteDivision">${divisions.map(d=>`<option value="${escHtml(d.id)}" ${d.id===first.id?"selected":""}>${escHtml(d.name)}</option>`).join("")}</select></label>
      <label class="field full"><span id="pasteHint"></span><textarea id="pasteText" rows="8" autocomplete="off" spellcheck="false"></textarea></label>
      <div class="field full" id="pastePreview" aria-live="polite"></div>
      <div class="field full"><button type="button" class="btn primary" id="pasteSave" disabled>Thêm vào giải</button></div>
    </div>`;
    if(!dialog.open)dialog.showModal();
    const select=document.querySelector("#pasteDivision"),area=document.querySelector("#pasteText"),preview=document.querySelector("#pastePreview"),button=document.querySelector("#pasteSave");
    const current=()=>divisions.find(d=>d.id===select.value);
    const busy=divisionId=>new Set(state.teams.filter(t=>t.divisionId===divisionId&&t.status!=="withdrawn").flatMap(t=>state.teamPlayers?.[t.id]||[]));
    let rows=[],saving=false;
    const render=()=>{
      const division=current(),size=sizeOf(division),unit=size>1?"cặp":"VĐV";
      document.querySelector("#pasteHint").textContent=size>1?"Chép danh sách từ Zalo rồi dán vào đây. Mỗi dòng một cặp.":"Chép danh sách từ Zalo rồi dán vào đây. Mỗi dòng một người.";
      area.placeholder=size>1?"1. Nam - Hùng\n2. Lan / Mai\n3. Tuấn + Bình":"1. Nam\n2. Lan\n3. Tuấn";
      rows=plan({text:area.value,size,roster,busyIds:busy(division.id)});
      const ready=rows.filter(r=>r.ok),skipped=rows.length-ready.length;
      preview.innerHTML=!rows.length?"":`<p class="paste-summary"><b>${ready.length} ${unit} sẽ thêm</b>${skipped?` · <span class="paste-bad">${skipped} dòng chưa được</span>`:""}</p>
        <ol class="paste-list">${[...rows].sort((a,b)=>Number(a.ok)-Number(b.ok)||a.line-b.line).map(r=>`<li class="${r.ok?"is-ok":"is-bad"}"><span>${r.people.map(p=>escHtml(p.name)+(p.id?"":' <em>mới</em>')).join(" – ")}</span>${r.note?`<small>${escHtml(r.note)}</small>`:""}</li>`).join("")}</ol>`;
      button.disabled=saving||!ready.length;
      button.textContent=ready.length?`Thêm ${ready.length} ${unit} vào giải`:"Thêm vào giải";
    };
    area.oninput=render;select.onchange=render;
    button.onclick=async()=>{
      if(saving)return;
      const division=current(),ready=rows.filter(r=>r.ok);if(!ready.length)return;
      saving=true;button.disabled=true;area.readOnly=true;select.disabled=true;
      let added=0,failed=null;
      try{
        const fresh=ready.flatMap(r=>r.people).filter(p=>!p.id);
        if(fresh.length){
          button.textContent="Đang lưu VĐV mới…";
          const {ids}=await API.importPlayers(fresh.map(p=>({fullName:p.name})));
          fresh.forEach((p,index)=>p.id=ids[index]);
        }
        for(const row of ready){
          failed=row;button.textContent=`Đang thêm ${added+1}/${ready.length}…`;
          const team=await API.createTeam(division.id,{name:row.people.map(p=>p.name).join(" / "),playerIds:row.people.map(p=>p.id)});
          await API.createRegistration(division.id,{teamId:team.id,amount:0});
          added++;
        }
        failed=null;
      }catch(e){
        const reason={PLAYER_ALREADY_IN_DIVISION:"VĐV đã thuộc cặp khác",PLAYER_INACTIVE:"hồ sơ VĐV đang bị khóa"}[e.message]||e.message;
        toast(`Đã thêm ${added}/${ready.length}. ${failed?failed.people.map(p=>p.name).join(" – ")+": ":""}${reason}. Bấm thêm lại để làm tiếp.`);
        // Đọc lại để những cặp đã lưu không bị thêm lần nữa.
        roster=await API.players().catch(()=>roster);
        await ctx.done({added,finished:false});
        saving=false;area.readOnly=false;select.disabled=false;render();
        return;
      }
      dialog.close();
      await ctx.done({added,finished:true,divisionId:division.id,unit:sizeOf(division)>1?"cặp":"VĐV"});
    };
    render();
    return true;
  }

  root.PickleRosterPaste={parse,plan,open};
})(typeof window!=="undefined"?window:globalThis);
