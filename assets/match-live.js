(()=>{
  const API=window.PickleAPI,$=s=>document.querySelector(s);
  const id=new URLSearchParams(location.search).get("id")||"";
  let state=null,refreshTimer=null,refreshVersion=0,socketConnected=false;
  // Keep spectator scores fresh when WebSockets are blocked or the phone resumes.
  const POLL_INTERVAL_MS=15000;
  function connectionStatus(ok){
    const el=$("#matchConnection");
    el.className=ok?"live-pill":"live-pill offline";
    el.textContent=!ok?"● Không kết nối được":socketConnected?"● Trực tiếp":"● Tự cập nhật 15 giây";
  }
  const renderedMatches=new Map();
  const team=x=>state?.teams?.find(t=>t.id===x)?.name||(x==="TBD"||!x?"Chưa xác định":x);
  const qMeta=s=>({live:["ĐANG ĐẤU","live"],warming_up:["KHỞI ĐỘNG","warming_up"],on_deck:["ON DECK","on_deck"],called:["ĐANG GỌI","called"],scheduled:["CHỜ","scheduled"],done:["HOÀN TẤT","done"],paused:["TẠM DỪNG","paused"]}[s]||["CHỜ","scheduled"]);

  function render(){
    const m=state?.matches?.find(x=>x.id===id);
    $("#matchLoading").hidden=true;
    if(!m){$("#matchNotFound").hidden=false;$("#matchCard").hidden=true;{const cam=$("#matchCamera");if(cam?.dataset)delete cam.dataset.cameraSrc}return}
    $("#matchNotFound").hidden=true;$("#matchCard").hidden=false;
    const d=state.divisions.find(x=>x.id===m.divisionId),t=state.tournaments.find(x=>x.id===d?.tournamentId),c=state.courts.find(x=>x.id===m.courtId);
    const q=m.status==="done"?"done":m.status==="paused"||m.courtState==="paused"?"paused":m.status==="live"?"live":m.courtState||"scheduled",meta=qMeta(q);
    $("#matchTournament").textContent=t?.name||"Giải đấu";
    const series=m.bracketSeries==="B"||String(m.bracketSlot||"").startsWith("B-SE-")?"B":"A";
    $("#matchStage").textContent=(m.bracketSlot?"Serie "+series+" · ":"")+(m.stage||d?.name||"Trận đấu");
    $("#matchState").textContent=meta[0];$("#matchState").className="state-pill "+meta[1];
    $("#matchCourt").textContent=c?.name||(m.court&&m.court!=="—"?"Sân "+m.court:"Chưa gán sân");
    $("#matchTime").textContent=m.time||"Chưa chốt giờ";
    const locked=Boolean(m.winner)||["done","completed","walkover","cancelled"].includes(m.status);
    const camera=$("#matchCamera"),cameraUrl=locked?"":(c?.streamUrl||"");
    if(camera?.dataset&&(camera.dataset.cameraSrc||"")!==cameraUrl){
      if(cameraUrl){camera.dataset.cameraTitle=c?.name||"Camera sân";camera.dataset.cameraSrc=cameraUrl}
      else{delete camera.dataset.cameraSrc;camera.hidden=true;camera.replaceChildren?.()}
    }
    // Score overlay: attribute only, court-camera.js updates its own DOM (never recreates the player).
    if(camera?.dataset){
      if(c&&!locked&&!cameraUrl)camera.dataset.cameraEmpty="1";else delete camera.dataset.cameraEmpty;
      if(cameraUrl){
        const overlay=JSON.stringify({id:m.id,live:m.status==="live"&&m.courtState!=="paused"&&q==="live",court:c?.name||"",a:team(m.a),b:team(m.b),pa:Number(m.current?.[0]||0),pb:Number(m.current?.[1]||0),sets:m.sets||[]});
        if(camera.dataset.cameraOverlay!==overlay)camera.dataset.cameraOverlay=overlay;
      }else delete camera.dataset.cameraOverlay;
    }
    const lineupA=window.PickleTeamLineup?.match(m.a,d,m.current?.[0],m.current?.[1],state,m),lineupB=window.PickleTeamLineup?.match(m.b,d,m.current?.[0],m.current?.[1],state,m);
    $("#matchTeamA").textContent=locked?team(m.a):(lineupA?.label||team(m.a));$("#matchTeamB").textContent=locked?team(m.b):(lineupB?.label||team(m.b));
    const specialResult=Boolean(m.winner&&m.resultReason),finalScore=m.winner&&!specialResult&&m.sets?.length?m.sets[m.sets.length-1]:null;
    const scoreA=String(specialResult?"—":finalScore?finalScore[0]:Number(m.current?.[0]||0)),scoreB=String(specialResult?"—":finalScore?finalScore[1]:Number(m.current?.[1]||0));
    const scoreAEl=$("#matchScoreA"),scoreBEl=$("#matchScoreB");
    scoreAEl.textContent=scoreA;scoreBEl.textContent=scoreB;
    scoreAEl.parentElement?.classList.toggle("is-lead",Number(scoreA)>Number(scoreB));scoreBEl.parentElement?.classList.toggle("is-lead",Number(scoreB)>Number(scoreA));
    for(const [element,side] of [[scoreAEl,"A"],[scoreBEl,"B"]])element.dataset.scoreKey="match:"+m.id+":"+(m.sets||[]).length+":"+side;
    scoreAEl.dataset.motionKey="match:"+m.id+":score:A";scoreBEl.dataset.motionKey="match:"+m.id+":score:B";
    const signature=JSON.stringify([m.version??null,scoreA,scoreB,m.sets||[],m.winner||null,m.status||""]),previous=renderedMatches.get(m.id);
    if(previous&&previous.signature!==signature){
      for(const [element,oldScore,nextScore] of [[scoreAEl,previous.scoreA,scoreA],[scoreBEl,previous.scoreB,scoreB]])if(oldScore!==nextScore&&Number.isFinite(Number(oldScore))&&Number.isFinite(Number(nextScore))){
        element.dataset.motionState="score";
        window.PickleMotion?.scoreChange?.(element,Number(nextScore)-Number(oldScore));
        setTimeout(()=>{if(element.dataset.motionState==="score")delete element.dataset.motionState},420);
      }
    }
    renderedMatches.set(m.id,{signature,scoreA,scoreB});
    window.PickleScoreMotion?.sync($("#matchCard"));
    $("#setList").innerHTML=(m.sets||[]).length?(m.sets||[]).map((s,i)=>'<span>Set '+(i+1)+': '+s[0]+'–'+s[1]+'</span>').join(""):'<span>Chưa có set hoàn tất</span>';
    const serve=$("#serveInfo");
    if(m.winner){serve.hidden=false;serve.textContent=team(m.winner)+" · thắng trận"}
    else if(m.status==="live"&&m.servingSide){
      serve.hidden=false;serve.textContent="🏓 Đang giao: "+(m.servingSide==="A"?(lineupA?.label||team(m.a)):(lineupB?.label||team(m.b)))+(d?.scoringMode==="side_out"?" · Server "+Number(m.serverNumber||2):"");
    }else serve.hidden=true;
    $("#matchUpdated").textContent="Cập nhật "+new Date().toLocaleTimeString("vi-VN",{hour:"2-digit",minute:"2-digit",second:"2-digit"});
    $("#tournamentLink").href=t?"tournament.html?id="+encodeURIComponent(t.id):"/";
    document.title=(team(m.a)+" vs "+team(m.b))+" | Pickleup.vn";
    window.PickleResultCard?.syncMatch(state,m.id);
  }
  async function refresh(){
    const version=++refreshVersion;
    try{const next=await API.publicState();if(version!==refreshVersion)return;state=next;render();connectionStatus(true)}
    catch{if(version===refreshVersion)connectionStatus(false)}
  }
  function schedule(){clearTimeout(refreshTimer);refreshTimer=setTimeout(refresh,180)}
  // A link without ?id is a broken QR/link, not a private match.
  if(!id){
    $("#matchLoading").hidden=true;$("#matchNotFound").hidden=false;
    $("#matchNotFound strong").textContent="Thiếu mã trận";
    $("#matchNotFound span").textContent="Hãy quét lại mã QR trên bảng gọi sân hoặc mở trận từ trang giải.";
    $("#matchConnection").hidden=true;
  }else{
    refresh().then(()=>{
      const socket=window.io?.();
      socket?.on("connect",()=>{socketConnected=true;connectionStatus(true);schedule()});
      socket?.on("disconnect",()=>{socketConnected=false;connectionStatus(Boolean(state))});
      socket?.on("public:state",schedule);
      socket?.on("match:update",e=>{if(!e?.id||e.id===id)schedule()});
    });
    // Do not consume bandwidth on hidden tabs. Recheck immediately on resume.
    if(typeof setInterval==="function")setInterval(()=>{
      if(document.visibilityState==="visible")refresh();
    },POLL_INTERVAL_MS);
    document.addEventListener?.("visibilitychange",()=>{
      if(document.visibilityState==="visible")refresh();
    });
  }
})();
