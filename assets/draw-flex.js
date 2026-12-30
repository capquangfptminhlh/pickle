(function drawFlexExtension(){
  const esc=v=>String(v??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[ch]));

  function labels(count){
    return Array.from({length:Math.max(1,Math.min(26,Number(count||1)))},(_,i)=>String.fromCharCode(65+i));
  }

  // Vài cách chia để bấm chọn (mỗi bảng 3–8), luôn gồm cách đang được chọn sẵn.
  function groupChoices(n,suggested){
    const all=[];
    for(let g=1;g<=Math.min(26,Math.floor(n/3));g++)if(Math.ceil(n/g)<=8)all.push(g);
    if(!all.includes(suggested))all.push(suggested);
    return all.sort((a,b)=>Math.abs(a-suggested)-Math.abs(b-suggested)||a-b).slice(0,4).sort((a,b)=>a-b);
  }
  function poolMatches(n,g){
    return Array.from({length:g},(_,i)=>Math.floor(n/g)+(i<n%g?1:0)).reduce((sum,size)=>sum+size*(size-1)/2,0);
  }

  // admin-app.js định nghĩa canSetup (chủ giải hoặc trọng tài chính). Nếu trang chưa có thì dùng quyền chủ giải.
  const maySetup=()=>typeof canSetup==="function"?canSetup():canManage();

  function selectedCourtIds(modal){
    return [...modal.querySelectorAll("[data-flex-court]:checked")].map(x=>x.value);
  }

  async function openDrawReset(divisionId,knockout=false){
    // Đặt lại vòng bảng: chủ giải hoặc trọng tài chính. Đặt lại vòng loại trực tiếp: chỉ chủ giải.
    if(!(knockout?canManage():maySetup()))return toast("Chỉ BTC được đặt lại bảng đấu.");
    const division=state.divisions.find(d=>d.id===divisionId);
    if(!division)return toast("Không tìm thấy nội dung thi đấu.");
    const modal=document.createElement("dialog");
    modal.className="draw-setup-overlay draw-reset-dialog";
    modal.setAttribute("aria-label","Xác nhận đặt lại bảng đấu");
    modal.innerHTML=`<div class="draw-setup-card"><div class="draw-setup-head"><div><span>BỐC THĂM LẠI</span><h2>Đặt lại bảng đấu</h2></div><button type="button" class="icon-btn" data-reset-close aria-label="Đóng">✕</button></div><div data-reset-body aria-live="polite"></div></div>`;
    document.body.appendChild(modal);
    let busy=false,closed=false;
    const close=()=>{if(busy)return;closed=true;modal.close();modal.remove()};
    modal.querySelector("[data-reset-close]").onclick=close;
    modal.onclick=e=>{if(e.target===modal)close()};
    modal.addEventListener("cancel",e=>{e.preventDefault();close()});
    const host=modal.querySelector("[data-reset-body]");
    const errorMessage=e=>({
      BRACKET_ALREADY_STARTED:"Vòng loại trực tiếp đã bắt đầu, không thể đặt lại.",
      DRAW_RESET_CONFLICT:"Lịch hoặc điểm đã thay đổi sau khi mở xác nhận. Tải lại thông tin và kiểm tra trước khi đặt lại.",
      DRAW_ALREADY_EMPTY:"Bảng đấu đã được đặt lại. Tải lại thông tin để kiểm tra.",
      FORBIDDEN:"Chỉ BTC được đặt lại bảng đấu.",
      TOURNAMENT_SCOPE_FORBIDDEN:"Bạn không có quyền quản lý giải này."
    }[e.message]||"Không thể đặt lại bảng. Kiểm tra kết nối và thử lại.");
    async function load(){
      host.innerHTML='<p>Đang kiểm tra lịch và kết quả…</p>';
      try{
        const preview=await (knockout?API.knockoutResetPreview(divisionId):API.drawResetPreview(divisionId)),s=preview.summary;
        if(closed)return;
        const empty=!s.matchCount&&!s.groupCount;
        host.innerHTML=`<p><b>${esc(preview.divisionName)}</b></p>
          <div class="draw-reset-warning"><b>${empty?"Chưa có bảng hoặc lịch để đặt lại.":"Lịch và kết quả của nội dung này sẽ bị xóa."}</b><p>${s.groupCount} bảng • ${s.poolMatchCount} trận vòng bảng • ${s.knockoutMatchCount} trận loại trực tiếp<br>${s.liveMatchCount} trận đang live • ${s.completedMatchCount} trận đã kết thúc • ${s.setCount} set đã lưu</p></div>
          <p>Giữ ${s.teamCount} đội, VĐV, đăng ký, sân, tài khoản trọng tài và luật thi đấu. Lịch, điểm, kết quả và phân công trọng tài của các trận sẽ được xóa; dữ liệu cũ được lưu trong nhật ký BTC.</p>
          ${empty?"":`<label class="field">Nhập <b>QUAY LAI</b> để xác nhận<input type="text" data-reset-confirmation autocomplete="off" spellcheck="false" autocapitalize="characters" aria-describedby="drawResetHint"></label><p id="drawResetHint">Sau khi đặt lại, bạn có thể thiết lập và quay chia bảng mới.</p>`}
          <p data-reset-error role="alert" hidden></p>
          <div class="draw-setup-actions"><button type="button" class="btn secondary" data-reset-cancel>Hủy</button><button type="button" class="btn secondary" data-reset-reload hidden>Tải lại thông tin</button>${empty?"":'<button type="button" class="btn danger" data-reset-submit disabled>Đặt lại bảng & quay lại</button>'}</div>`;
        if(knockout){
          modal.querySelector('h2').textContent='Đặt lại vòng loại trực tiếp';
          host.innerHTML=`<p><b>${esc(preview.divisionName)}</b></p><p>Chỉ xóa ${s.matchCount} trận và sơ đồ vòng loại trực tiếp Serie A/B. Giữ nguyên bảng đấu, điểm số và kết quả vòng bảng.</p>${s.blocked?'<p role="alert">Vòng loại trực tiếp đã có trận bắt đầu hoặc lịch sử chấm điểm nên không thể đặt lại.</p>':empty?'':`<label>Nhập <b>DAT LAI</b> để xác nhận<input data-reset-confirmation autocomplete="off"></label>`}<p data-reset-error role="alert" hidden></p><div class="draw-setup-actions"><button class="btn secondary" data-reset-cancel>Hủy</button><button class="btn secondary" data-reset-reload hidden>Tải lại thông tin</button>${!s.blocked&&!empty?'<button class="btn danger" data-reset-submit disabled>Đặt lại vòng loại trực tiếp</button>':''}</div>`;
        }
        host.querySelector("[data-reset-cancel]").onclick=close;
        host.querySelector("[data-reset-reload]").onclick=load;
        const input=host.querySelector("[data-reset-confirmation]"),submit=host.querySelector("[data-reset-submit]");
        let stale=false;
        if(input){
          input.oninput=()=>{submit.disabled=busy||stale||input.value.trim()!==(knockout?"DAT LAI":"QUAY LAI")};
          submit.onclick=async()=>{
            if(busy||stale||input.value.trim()!==(knockout?"DAT LAI":"QUAY LAI"))return;
            busy=true;submit.disabled=true;submit.textContent="Đang đặt lại…";
            const error=host.querySelector("[data-reset-error]");error.hidden=true;
            try{
              await (knockout?API.resetKnockout(divisionId,{confirmation:"DAT LAI",expectedToken:preview.token}):API.resetDraw(divisionId,{confirmation:"QUAY LAI",expectedToken:preview.token}));
              if(knockout)document.dispatchEvent(new CustomEvent("pickle:knockout-reset",{detail:{divisionId}}));
            }catch(e){
              stale=["DRAW_RESET_CONFLICT","DRAW_ALREADY_EMPTY"].includes(e.message);
              error.textContent=errorMessage(e);error.hidden=false;
              host.querySelector("[data-reset-reload]").hidden=!stale;
              busy=false;submit.textContent=knockout?"Đặt lại vòng loại trực tiếp":"Đặt lại bảng & quay lại";input.oninput();return;
            }
            busy=false;close();
            document.querySelectorAll(".draw-setup-overlay").forEach(d=>{d.close();d.remove()});
            try{
              await refresh();document.querySelector("#genericDialog")?.close();
              if(knockout){switchAdminPage("bracket");toast("Đã đặt lại vòng loại trực tiếp. Kết quả vòng bảng được giữ nguyên.");return}
              await openTournamentDetail(division.tournamentId);
              if(state.teams.filter(t=>t.divisionId===divisionId&&t.status!=="withdrawn").length>=4)await openFlexibleDraw({dataset:{autoDraw:divisionId}});
              toast("Đã đặt lại bảng. Đội/VĐV được giữ nguyên; bạn có thể bốc thăm lại.");
            }catch{toast("Đã đặt lại bảng. Tải lại trang để tiếp tục bốc thăm.")}
          };
          input.focus();
        }
      }catch(e){
        if(closed)return;
        host.innerHTML=`<p role="alert">${esc(errorMessage(e))}</p><button type="button" class="btn secondary" data-reset-reload>Tải lại thông tin</button>`;
        host.querySelector("[data-reset-reload]").onclick=load;
      }finally{busy=false}
    }
    modal.showModal();await load();
  }

  function openTournamentDraw(tournamentId){
    const available=state.divisions.filter(d=>d.tournamentId===tournamentId&&d.active!==false)
      .map(d=>({division:d,count:state.teams.filter(t=>t.divisionId===d.id&&t.status!=="withdrawn").length}))
      .filter(x=>x.count>=4);
    if(!available.length)return toast("Cần ít nhất 4 cặp/đội trong một nội dung để chia bảng.");
    if(available.length===1)return openFlexibleDraw({dataset:{autoDraw:available[0].division.id}});
    const dialog=document.querySelector("#genericDialog");
    document.querySelector("#genericTitle").textContent="Chọn nội dung chia bảng";
    document.querySelector("#genericBody").innerHTML=`<div class="form-grid"><label class="field full">Nội dung thi đấu<select id="drawDivisionChoice">${available.map(x=>`<option value="${esc(x.division.id)}">${esc(x.division.name)} • ${x.count} cặp/đội</option>`).join("")}</select></label><div class="field full"><button type="button" class="btn primary" id="openDivisionDraw">Tiếp tục</button></div></div>`;
    document.querySelector("#openDivisionDraw").onclick=()=>openFlexibleDraw({dataset:{autoDraw:document.querySelector("#drawDivisionChoice").value}});
    if(!dialog.open)dialog.showModal();
  }
  window.PickleTournamentDraw=openTournamentDraw;

  async function openFlexibleDraw(btn){
    const divisionId=btn.dataset.autoDraw;
    const division=state.divisions.find(x=>x.id===divisionId);
    if(!division)return toast("Không tìm thấy nội dung thi đấu.");
    const tournamentId=division.tournamentId;
    const teams=state.teams.filter(x=>x.divisionId===divisionId&&x.status!=="withdrawn");
    const n=teams.length;
    if(n<4)return toast("Cần ít nhất 4 cặp/đội để chia bảng.");

    const courts=state.courts
      .filter(x=>x.tournamentId===tournamentId&&x.active!==false)
      .sort((a,b)=>(a.sortOrder||0)-(b.sortOrder||0)||String(a.name).localeCompare(String(b.name),"vi"));
    if(!courts.length)return openCourtCountModal(tournamentId,{onSaved:async tid=>{
      await openTournamentDetail(tid);
      // Continue only for the same tournament; changing the court form's scope must not draw elsewhere.
      if(tid===tournamentId)await openFlexibleDraw(btn);
    }});

    const saved=await API.drawConfig(divisionId).catch(()=>({}));
    const defaultPer=Math.max(2,Number(saved.teamsPerGroup||4));
    const defaultGroups=Math.max(1,Math.min(26,Math.floor(n/2),Number(saved.groupCount||Math.ceil(n/defaultPer))));
    const unit=division.eventType==="team"?"đội":division.eventType==="singles"?"người":"cặp";
    const savedMode=["random","seeded","manual"].includes(saved.mode)?saved.mode:"random";
    const choices=groupChoices(n,defaultGroups).map(g=>{
      const low=Math.floor(n/g),high=Math.ceil(n/g);
      return `<button type="button" class="draw-choice" data-flex-choice="${g}" aria-pressed="false"><b>${g} bảng</b><span>mỗi bảng ${low===high?low:`${low}–${high}`} ${unit}</span><small>${poolMatches(n,g)} trận</small>${g===defaultGroups?"<em>Nên chọn</em>":""}</button>`;
    }).join("");

    const modal=document.createElement("dialog");
    modal.className="draw-setup-overlay";
    modal.setAttribute("aria-label",`Thiết lập chia bảng: ${division.name||"Nội dung thi đấu"}`);
    modal.innerHTML=`<div class="draw-setup-card">
      <div class="draw-setup-head">
        <div><span>BỐC THĂM CHIA BẢNG</span><h2>${esc(division.name||"Nội dung thi đấu")}</h2><p>${n} ${unit} đã sẵn sàng</p></div>
        <button type="button" class="icon-btn" data-flex-close aria-label="Đóng">✕</button>
      </div>
      <p class="draw-question" id="drawQuestion">Chia thành mấy bảng?</p>
      <div class="draw-choices" role="group" aria-labelledby="drawQuestion" data-flex-choices>${choices}</div>
      <p class="draw-setup-summary" data-flex-summary></p>
      <button type="button" class="btn primary draw-run" data-flex-run></button>
      <p class="draw-run-note" data-flex-note></p>
      ${maySetup()&&(state.matches.some(m=>m.divisionId===divisionId)||state.teams.some(t=>t.divisionId===divisionId&&t.group))?`<div class="draw-reset-entry"><div><b>Muốn chia bảng lại từ đầu?</b><p>Đặt lại lịch/kết quả của nội dung này, giữ đội và VĐV.</p></div><button type="button" class="btn danger" data-flex-reset>Đặt lại bảng & quay lại</button></div>`:""}
      <details class="draw-custom" data-flex-custom ${savedMode==="random"?"":"open"}>
      <summary>Tùy chỉnh thêm (không bắt buộc)</summary>
      <div class="draw-config-grid">
        <label class="field">Cách chia
          <select data-flex-mode>
            <option value="random">🎡 Quay ngẫu nhiên</option>
            <option value="seeded">⚖️ Cân bằng hạt giống</option>
            <option value="manual">✍️ Xếp thủ công</option>
          </select>
        </label>
        <label class="field">Số bảng<input type="number" min="1" max="26" value="${defaultGroups}" data-flex-groups></label>
        <label class="field">Tối đa đội / bảng<input type="number" min="2" max="32" value="${Math.max(2,Math.ceil(n/defaultGroups))}" data-flex-per-group></label>
        <label class="field">Serie A: lấy Top / bảng<input type="number" min="1" max="16" value="${Math.max(1,Number(saved.advanceCount||division.advanceCount||2))}" data-flex-advance></label>
        <label class="field"><span><input type="checkbox" data-flex-series-b ${(saved.seriesBEnabled??division.seriesBEnabled)?"checked":""}> Bật Serie B: hạng 3 mỗi bảng</span></label>
        <label class="field"><span><input type="checkbox" data-flex-series-b-third ${(saved.seriesBThirdPlaceMatch??division.seriesBThirdPlaceMatch)?"checked":""}> Tranh hạng ba Serie B</span><small class="field-hint">4 bảng → 2 bán kết, chung kết và tranh hạng ba nếu bật.</small></label>
      </div>
      <div class="draw-setup-section">
        <div class="draw-section-title"><b>🏟 Sân được phép dùng</b><small>Chọn một hoặc nhiều sân</small></div>
        <div class="draw-court-chips" data-flex-courts></div>
      </div>
      <div class="draw-setup-section">
        <div class="draw-section-title"><b>📋 Bảng & sân ưu tiên</b><small>Mỗi bảng có thể khóa 1 sân hoặc luân phiên</small></div>
        <div data-flex-group-courts></div>
      </div>
      <div class="draw-setup-section" data-flex-manual-section hidden>
        <div class="draw-section-title"><b>✍️ Xếp đội thủ công</b><small>Chọn bảng cho từng cặp/đội</small></div>
        <div class="draw-manual-list" data-flex-manual></div>
      </div>
      <div class="draw-setup-actions">
        <button type="button" class="btn secondary" data-flex-save>💾 Lưu thiết lập</button>
      </div>
      </details>
    </div>`;
    document.body.appendChild(modal);

    const modeEl=modal.querySelector("[data-flex-mode]");
    const groupsEl=modal.querySelector("[data-flex-groups]");
    const perEl=modal.querySelector("[data-flex-per-group]");
    const advanceEl=modal.querySelector("[data-flex-advance]");
    const courtsHost=modal.querySelector("[data-flex-courts]");
    modeEl.value=savedMode;

    courtsHost.innerHTML=courts.map(court=>{
      const checked=!saved.courtIds?.length||saved.courtIds.includes(court.id);
      return `<label><input type="checkbox" value="${esc(court.id)}" data-flex-court ${checked?"checked":""}><span>${esc(court.name)}</span></label>`;
    }).join("");

    function rebuild(){
      const gs=labels(groupsEl.value);
      const chosen=selectedCourtIds(modal);
      const groupHost=modal.querySelector("[data-flex-group-courts]");
      groupHost.innerHTML=gs.map(g=>{
        const previous=saved.groupCourts?.[g]?.[0]||"";
        const options=courts
          .filter(c=>chosen.includes(c.id))
          .map(c=>`<option value="${esc(c.id)}" ${previous===c.id?"selected":""}>${esc(c.name)}</option>`)
          .join("");
        return `<div class="draw-group-row"><b>Bảng ${g}</b><select data-flex-group-court="${g}"><option value="">Luân phiên sân đã chọn</option>${options}</select></div>`;
      }).join("");

      const manualHost=modal.querySelector("[data-flex-manual]");
      manualHost.innerHTML=teams.map((team,i)=>{
        const current=saved.manualAssignments?.[team.id]||team.group||gs[i%gs.length];
        const options=gs.map(g=>`<option value="${g}" ${current===g?"selected":""}>Bảng ${g}</option>`).join("");
        return `<label><span><b>${esc(team.name)}</b><small>${esc(team.club||"Tự do")}</small></span><select data-flex-team="${esc(team.id)}">${options}</select></label>`;
      }).join("");

      modal.querySelector("[data-flex-manual-section]").hidden=modeEl.value!=="manual";
      // Số đội vào vòng trong không được lớn hơn bảng ít đội nhất.
      const smallest=Math.max(1,Math.floor(n/gs.length));
      advanceEl.max=smallest;
      if(Number(advanceEl.value)>smallest)advanceEl.value=Math.min(2,smallest);
      modal.querySelectorAll("[data-flex-choice]").forEach(x=>x.setAttribute("aria-pressed",String(Number(x.dataset.flexChoice)===gs.length)));
      const lead={random:"",seeded:"Chia đều theo hạt giống. ",manual:"Xếp theo bảng bạn chọn trong Tùy chỉnh. "}[modeEl.value];
      const next=division.format==="round_robin"?"":`, ${advanceEl.value} ${unit} đứng đầu${gs.length>1?" mỗi bảng":""} vào vòng trong`;
      const seriesB=modal.querySelector("[data-flex-series-b]")?.checked?" Hạng 3 mỗi bảng đá Serie B.":"";
      modal.querySelector("[data-flex-summary]").textContent=`${lead}${gs.length>1?"Mỗi bảng":"Tất cả"} đá vòng tròn${next}.${seriesB}`;
      modal.querySelector("[data-flex-run]").textContent={random:"🎡 Quay chia bảng",seeded:"⚖️ Chia bảng theo hạt giống",manual:"✍️ Chia bảng như đã xếp"}[modeEl.value];
      modal.querySelector("[data-flex-note]").textContent=chosen.length?`Dùng ${chosen.length} sân. Bấm là người đang xem thấy kết quả ngay.`:"Chưa chọn sân nào — mở Tùy chỉnh để chọn sân.";
    }

    function makePayload(){
      const courtIds=selectedCourtIds(modal);
      if(!courtIds.length)throw new Error("Hãy chọn ít nhất 1 sân.");
      const groupCourts={};
      for(const g of labels(groupsEl.value)){
        const courtId=modal.querySelector(`[data-flex-group-court="${g}"]`)?.value;
        groupCourts[g]=courtId?[courtId]:courtIds;
      }
      const manualAssignments={};
      modal.querySelectorAll("[data-flex-team]").forEach(x=>manualAssignments[x.dataset.flexTeam]=x.value);
      return {
        mode:modeEl.value,
        groupCount:Number(groupsEl.value),
        teamsPerGroup:Number(perEl.value),
        advanceCount:Number(advanceEl.value),
        seriesBEnabled:Boolean(modal.querySelector("[data-flex-series-b]")?.checked),
        seriesBThirdPlaceMatch:Boolean(modal.querySelector("[data-flex-series-b-third]")?.checked),
        courtIds,
        groupCourts,
        manualAssignments
      };
    }

    modeEl.onchange=rebuild;
    modal.querySelector("[data-flex-series-b]").onchange=rebuild;
    modal.querySelectorAll("[data-flex-choice]").forEach(x=>x.onclick=()=>{
      groupsEl.value=x.dataset.flexChoice;
      perEl.value=Math.max(2,Math.ceil(n/Number(groupsEl.value)));
      rebuild();
    });
    groupsEl.oninput=()=>{
      groupsEl.value=Math.max(1,Math.min(26,Number(groupsEl.value||1)));
      perEl.value=Math.max(2,Math.ceil(n/Number(groupsEl.value)));
      rebuild();
    };
    perEl.oninput=()=>{
      perEl.value=Math.max(2,Math.min(32,Number(perEl.value||4)));
      groupsEl.value=Math.max(1,Math.ceil(n/Number(perEl.value)));
      rebuild();
    };
    advanceEl.oninput=rebuild;
    modal.querySelectorAll("[data-flex-court]").forEach(x=>x.onchange=rebuild);

    const revealAbort=new AbortController();
    function closeModal(){
      revealAbort.abort();
      if(modal.open)modal.close();
      modal.remove();
    }
    modal.querySelector("[data-flex-close]").onclick=closeModal;
    modal.querySelector("[data-flex-reset]")?.addEventListener("click",()=>openDrawReset(divisionId));
    modal.onclick=e=>{if(e.target===modal)closeModal()};
    modal.addEventListener("cancel",e=>{
      e.preventDefault();
      closeModal();
    });

    modal.querySelector("[data-flex-save]").onclick=async()=>{
      try{
        await API.saveDrawConfig(divisionId,makePayload());
        toast("Đã lưu thiết lập chia bảng.");
      }catch(e){toast("Không thể lưu: "+(e.message==="INVALID_DRAW_OPTIONS"?"Số bảng, số đội/bảng và số đội đi tiếp phải là số nguyên.":e.message))}
    };

    modal.querySelector("[data-flex-run]").onclick=async()=>{
      let payload;
      try{payload=makePayload()}catch(e){return toast(e.message)}
      const oldMatches=state.matches.filter(m=>m.divisionId===divisionId&&!m.bracketSlot&&((m.stage||"").startsWith("Bảng ")||m.stage==="Vòng bảng"));
      if(oldMatches.some(m=>m.status==="live"||m.status==="done"||m.status==="completed"||m.status==="walkover"||(m.sets||[]).length)){
        return toast("Vòng bảng đã bắt đầu. Dùng ‘Đặt lại bảng & quay lại’ nếu muốn bốc thăm lại từ đầu.");
      }
      // Chia lần đầu: bấm là chạy. Chỉ hỏi lại khi sắp thay lịch đã có.
      if(oldMatches.length&&!confirm(`Bảng đã chia rồi. Quay lại ${n} ${unit} thành ${payload.groupCount} bảng sẽ thay lịch vòng bảng cũ. Tiếp tục?`))return;

      const card=modal.querySelector(".draw-setup-card");
      card.innerHTML=`<div class="draw-live-stage"><div class="draw-wheel"><div class="draw-wheel-ring"></div><strong>🎡</strong></div><h2>Đang quay bốc thăm...</h2><p>Mọi người đang online cũng đang thấy phiên quay này.</p></div>`;
      try{
        const result=await API.runDraw(divisionId,payload);
        if(!modal.isConnected||revealAbort.signal.aborted)return;
        if(window.PickleDrawReveal&&Array.isArray(result.assignments)&&result.assignments.length){
          const reveal=await window.PickleDrawReveal.play(card,result,{signal:revealAbort.signal});
          if(reveal?.cancelled||revealAbort.signal.aborted)return;
          await new Promise(resolve=>setTimeout(resolve,reveal?.skipped?450:1850));
        }else{
          // If the backend lacks assignments, show only real summary counts.
          await new Promise(resolve=>setTimeout(resolve,900));
          card.innerHTML=`<div class="draw-live-stage is-done"><div class="draw-result-icon">✓</div><h2>Đã chia bảng</h2><p>${result.groupCount} bảng • ${result.created} trận vòng bảng • Top ${result.advanceCount} đi tiếp</p><div class="draw-result-groups">${(result.groups||[]).map(g=>`<span><b>Bảng ${esc(g.group)}</b><small>${g.count} đội</small></span>`).join("")}</div></div>`;
          await new Promise(resolve=>setTimeout(resolve,900));
        }
        if(!modal.isConnected||revealAbort.signal.aborted)return;
        closeModal();
        await refresh();
        document.querySelector("#genericDialog")?.close();
        await openTournamentDetail(tournamentId);
        toast(`Đã bốc thăm ${result.groupCount} bảng, tạo ${result.created} trận. Người xem đã thấy kết quả.`);
      }catch(e){
        closeModal();
        const msg={
          INVALID_DRAW_OPTIONS:"Số bảng, số đội/bảng và số đội đi tiếp phải là số nguyên.",
          GROUP_STAGE_ALREADY_STARTED:"Vòng bảng đã bắt đầu. Dùng ‘Đặt lại bảng & quay lại’ để bắt đầu lại.",
          DRAW_VERSION_CONFLICT:"Bảng đấu vừa thay đổi. Mở lại thiết lập và kiểm tra.",
          GROUP_TOO_SMALL:"Mỗi bảng phải có ít nhất 2 đội.",
          GROUP_CAPACITY_EXCEEDED:"Số đội/bảng vượt cấu hình.",
          ADVANCE_COUNT_TOO_HIGH:"Số đội lấy vào vòng trong lớn hơn số đội của bảng.",
          NOT_ENOUGH_SERIES_B_QUALIFIERS:"Serie B cần ít nhất 2 bảng, mỗi bảng ít nhất 3 đội. Chọn lại số bảng hoặc tắt Serie B trong Tùy chỉnh.",
          SERIES_B_ADVANCE_COUNT_OVERLAP:"Serie A chỉ lấy Top 1 hoặc Top 2 khi bật Serie B.",
          MANUAL_GROUP_ASSIGNMENT_REQUIRED:"Chưa xếp đủ đội vào bảng.",
          NO_COURTS:"Chưa có sân hoạt động."
        }[e.message]||e.message;
        toast("Không thể bốc thăm: "+msg);
      }
    };

    rebuild();
    modal.showModal();
  }

  async function createFlexibleBracket(btn){
    const divisionId=btn.dataset.top2Bracket;
    const division=state.divisions.find(x=>x.id===divisionId);
    const advance=Math.max(1,Number(division?.advanceCount||2));
    if(!confirm(`Tạo Serie A từ Top ${advance} mỗi bảng${division?.seriesBEnabled?" và Serie B từ hạng 3 mỗi bảng":""}?`))return;
    try{
      const result=await API.generateBracket(divisionId);
      // Xếp sân luôn cho các trận vừa tạo; không xếp được thì BTC vẫn xếp tay sau.
      try{await API.autoScheduleCourts(divisionId)}catch{}
      await refresh();
      const tournamentId=division?.tournamentId;
      if(tournamentId&&btn.closest("#genericDialog")){
        document.querySelector("#genericDialog")?.close();
        await openTournamentDetail(tournamentId);
      }
      toast(`Đã tạo ${result.created||0} trận${result.seriesBEnabled?" cho Serie A và Serie B":" loại trực tiếp"}.`);
    }catch(e){
      const msg={
        GROUP_STAGE_NOT_COMPLETE:"Vòng bảng chưa thi đấu xong.",
        SERIES_B_REQUIRES_POOL_FORMAT:"Serie B cần thể thức vòng bảng + loại trực tiếp.",
        SERIES_B_ADVANCE_COUNT_OVERLAP:"Serie A chỉ lấy Top 1 hoặc Top 2 khi bật Serie B.",
        NOT_ENOUGH_SERIES_B_QUALIFIERS:"Serie B cần ít nhất 2 bảng và mỗi bảng có ít nhất 3 đội.",
        BRACKET_SETTINGS_LOCKED:"Đã tạo nhánh đấu. Đặt lại bảng trước khi đổi cấu hình Serie.",
        BRACKET_ALREADY_EXISTS:"Nhánh đấu đã được tạo.",
        BRACKET_ALREADY_STARTED:"Nhánh đã có trận bắt đầu/kết quả nên không thể bốc lại.",
        BRACKET_STATE_CHANGED:"Bảng hoặc kết quả vừa thay đổi. Tải lại và kiểm tra trước khi tạo nhánh.",
        NOT_ENOUGH_QUALIFIERS:"Chưa đủ đội đi tiếp.",
        ROUND_ROBIN_HAS_NO_KNOCKOUT:"Nội dung này chỉ thi đấu vòng tròn."
      }[e.message]||e.message;
      toast("Không thể tạo nhánh: "+msg);
    }
  }

  function polishButtons(){
    document.querySelectorAll("[data-auto-draw]").forEach(btn=>{
      const label="🎡 Bốc thăm chia bảng";
      const title="Chọn số bảng rồi bấm quay";
      if(btn.textContent!==label)btn.textContent=label;
      if(btn.title!==title)btn.title=title;
    });
    document.querySelectorAll("[data-top2-bracket]").forEach(btn=>{
      const d=state.divisions.find(x=>x.id===btn.dataset.top2Bracket);
      const advance=Math.max(1,Number(d?.advanceCount||2));
      if(btn.hasAttribute?.("data-keep-label"))return;
      const label=d?.seriesBEnabled?"🏆 Tạo Serie A + B":`🏆 Tạo nhánh Top ${advance}`;
      if(btn.textContent!==label)btn.textContent=label;
    });
    document.querySelectorAll("[data-center-draw]").forEach(btn=>{
      const label="🎡 Bốc thăm chia bảng";
      if(btn.textContent!==label)btn.textContent=label;
    });
  }

  document.addEventListener("click",e=>{
    const ko=e.target.closest?.("[data-reset-knockout]");if(ko){e.preventDefault();e.stopImmediatePropagation();openDrawReset(ko.dataset.resetKnockout,true);return}
    const reset=e.target.closest?.("[data-reset-draw]");
    if(reset){
      e.preventDefault();e.stopImmediatePropagation();openDrawReset(reset.dataset.resetDraw);return;
    }
    const draw=e.target.closest?.("[data-auto-draw]");
    if(draw){
      e.preventDefault();e.stopImmediatePropagation();
      openFlexibleDraw(draw);
      return;
    }
    const center=e.target.closest?.("[data-center-draw]");
    if(center){
      const drawBtn=document.querySelector("[data-auto-draw]");
      const tournamentId=center.dataset.centerDraw||state.divisions.find(d=>d.id===drawBtn?.dataset.autoDraw)?.tournamentId;
      e.preventDefault();e.stopImmediatePropagation();
      if(tournamentId)openTournamentDraw(tournamentId);
      else toast("Giải chưa có nội dung thi đấu. Hãy thêm nội dung trước.");
      return;
    }
    const bracket=e.target.closest?.("[data-top2-bracket]");
    if(bracket){
      e.preventDefault();e.stopImmediatePropagation();
      createFlexibleBracket(bracket);
    }
  },true);

  const observer=new MutationObserver(()=>polishButtons());
  observer.observe(document.documentElement,{subtree:true,childList:true});
  addEventListener("DOMContentLoaded",polishButtons);
  polishButtons();
})();
