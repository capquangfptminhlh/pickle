(() => {
  const TOKEN_KEY="pickle-api-token-v1";
  let API_BASE=String(window.PICKLE_API_BASE||localStorage.getItem("pickle-api-base")||"").replace(/\/+$/,"");
  const apiUrl=url=>/^https?:\/\//i.test(url)?url:(API_BASE?API_BASE+url:url);
  const token=()=>localStorage.getItem(TOKEN_KEY)||"";
  const authHeaders=extra=>{const t=token();return {...(t?{Authorization:"Bearer "+t}:{}),...(extra||{})}};
  // Trạng thái lưu trong giải chỉ đổi khi BTC tự bấm, nên khách xem vẫn thấy "Sắp diễn ra"
  // dù đã có nhà vô địch. Suy ra từ chính các trận đã đấu.
  function playProgress(state,tournamentId){
    const played=m=>["done","completed","walkover"].includes(m.status);
    const known=id=>Boolean(id)&&id!=="TBD";
    const isB=m=>m.bracketSeries==="B"||String(m.bracketSlot).startsWith("B-");
    const matchesOf=d=>(state.matches||[]).filter(m=>m.divisionId===d.id&&m.status!=="cancelled");
    const divisions=(state.divisions||[]).filter(d=>d.tournamentId===tournamentId&&d.active!==false&&
      (state.teams||[]).some(x=>x.divisionId===d.id&&x.status!=="withdrawn"));
    const over=divisions.length>0&&divisions.every(d=>{
      const own=matchesOf(d);
      if(!own.length||!own.every(played))return false;
      if(d.format==="round_robin")return true;
      const finals=own.filter(m=>m.bracketSlot&&/^Chung kết( tổng)?$/i.test(m.stage||"")&&m.winner);
      return finals.some(m=>!isB(m))&&(!d.seriesBEnabled||finals.some(isB));
    });
    if(over)return "over";
    return divisions.some(d=>matchesOf(d).some(m=>m.status==="live"||(played(m)&&known(m.a)&&known(m.b))))?"started":"";
  }
  function spectatorView(state){
    for(const m of state?.matches||[])if(m&&m.stale&&m.status==="live"){m.status="paused";m.courtState="paused"}
    for(const t of state?.tournaments||[])if(t&&!["completed","cancelled"].includes(t.status)){
      const progress=playProgress(state,t.id);
      if(progress==="over")t.status="completed";
      else if(t.pastEvent)t.status="past";
      else if(progress==="started")t.status="live";
    }
    return state;
  }
  async function request(url, options={}){
    const headers=authHeaders({"Content-Type":"application/json",...(options.headers||{})});
    const res=await fetch(apiUrl(url),{credentials:API_BASE?"omit":"include",...options,headers});
    const data=await res.json().catch(error=>{
      // Navigation can abort a successful response while its body is being read.
      // Propagate cancellation instead of replacing a complete admin state with {}.
      if(error?.name==="AbortError")throw error;
      return {};
    });
    if(res.status===401){
      localStorage.removeItem(TOKEN_KEY);
      if(location.pathname!="/login"&&!location.pathname.endsWith("login.html")){
        const current=(location.pathname.split("/").pop()||"admin.html")+location.search;
        location.href="login.html?next="+encodeURIComponent(current); throw new Error("AUTH_REQUIRED");
      }
    }
    if(!res.ok){
      const err=new Error(data.error||"REQUEST_FAILED");
      err.status=res.status;err.data=data;throw err;
    }
    return data;
  }
  async function galleryRequest(url,options={}){
    const res=await fetch(apiUrl(url),{credentials:API_BASE?"omit":"include",...options,headers:authHeaders(options.body instanceof FormData?{}:{"Content-Type":"application/json"})});
    const data=await res.json().catch(()=>({}));
    if(!res.ok)throw Object.assign(new Error(data.error||"REQUEST_FAILED"),{status:res.status,data});
    return data;
  }
  async function login(email,password){
    const data=await request("/api/auth/login",{method:"POST",body:JSON.stringify({email,password})});
    if(data?.token)localStorage.setItem(TOKEN_KEY,data.token);
    return data;
  }
  async function logout(){
    try{return await request("/api/auth/logout",{method:"POST"})}
    finally{localStorage.removeItem(TOKEN_KEY)}
  }
  window.PickleAPI={
    request,
    tournamentPhotos:id=>galleryRequest(`/api/tournaments/${encodeURIComponent(id)}/photos`),
    uploadTournamentPhoto:async(id,file,caption="")=>{
      if(!/^image\/(jpeg|png|webp)$/.test(file.type))throw new Error("INVALID_FILE_TYPE");
      const image=await window.PickleAPI.shrinkImage(file,{max:1600,quality:.85});
      if(image.size>6*1024*1024)throw new Error("FILE_TOO_LARGE");
      const form=new FormData();form.append("image",image);form.append("caption",caption);
      return galleryRequest(`/api/tournaments/${encodeURIComponent(id)}/photos`,{method:"POST",body:form});
    },
    updateTournamentPhoto:(id,pid,payload)=>galleryRequest(`/api/tournaments/${encodeURIComponent(id)}/photos/${encodeURIComponent(pid)}`,{method:"PATCH",body:JSON.stringify(payload)}),
    deleteTournamentPhoto:(id,pid,expectedVersion)=>galleryRequest(`/api/tournaments/${encodeURIComponent(id)}/photos/${encodeURIComponent(pid)}`,{method:"DELETE",body:JSON.stringify({expectedVersion})}),
    galleryImageUrl:async(url,authenticated=false)=>{
      const resolved=apiUrl(url);
      if(!authenticated)return resolved;
      const target=new URL(resolved,location.href),base=new URL(API_BASE||location.origin);
      if(target.origin!==base.origin)throw new Error("INVALID_IMAGE_URL");
      const res=await fetch(target.href,{headers:authHeaders(),credentials:API_BASE?"omit":"include"});
      if(!res.ok)throw new Error("IMAGE_FAILED");
      return URL.createObjectURL(await res.blob());
    },
    apiBase:()=>API_BASE,
    setApiBase:value=>{API_BASE=String(value||"").replace(/\/+$/,"");API_BASE?localStorage.setItem("pickle-api-base",API_BASE):localStorage.removeItem("pickle-api-base")},
    login,
    logout,
    changePassword:(currentPassword,newPassword)=>request("/api/auth/change-password",{method:"POST",body:JSON.stringify({currentPassword,newPassword})}),
    me:()=>request("/api/auth/me"),
    session:()=>request("/api/auth/session"),
    // Spectator view: a "live" match untouched for 6+ hours (server flag
    // m.stale) is shown as paused, never as LIVE, and a tournament whose day has
    // passed without being closed (t.pastEvent) is shown as "Đã diễn ra".
    spectatorView,
    publicState:async()=>spectatorView(await request("/api/public/state")),
    optionalAdminState:async()=>{
      const opts={headers:authHeaders({"Content-Type":"application/json"}),credentials:API_BASE?"omit":"include",cache:"no-store"};
      const sessionRes=await fetch(apiUrl("/api/auth/session"),opts);
      const session=await sessionRes.json().catch(()=>({}));
      if(!sessionRes.ok||!session?.user)return null;
      const res=await fetch(apiUrl("/api/admin/state"),opts);
      if(res.status===401||res.status===403)return null;
      const data=await res.json().catch(()=>({}));
      if(!res.ok)throw Object.assign(new Error(data.error||"REQUEST_FAILED"),{status:res.status,data});
      return data;
    },
    publicMatchQr:id=>request(`/api/public/matches/${encodeURIComponent(id)}/qr`),
    publicPlayers:async()=>{
      try{
        const data=await request("/api/public/players");
        if(Array.isArray(data)&&data.length)return data;
      }catch(e){}
      const localState=JSON.parse(localStorage.getItem("pickle-local-state-v1")||"null");
      if(localState?.players?.length)return localState.players;
      return [];
    },
    publicPlayer:async(id)=>{
      try{
        const data=await request(`/api/public/players/${encodeURIComponent(id)}`);
        if(data&&data.profile)return data;
      }catch(e){}
      const all=await window.PickleAPI.publicPlayers();
      const cleanId=String(id||"").replace(/^zl-/,"");
      const p=all.find(x=>x.id===id||x.id===("zl-"+id)||("zl-"+x.id)===id||String(x.zaloId||"")===cleanId||x.full_name===id);
      if(p)return {profile:{id:p.id,fullName:p.full_name,nickname:p.nickname||"",gender:p.gender||"male",rating:p.rating,avatarUrl:p.avatar_url,clubName:p.club_name,clubCity:p.club_city||"TP.HCM"},stats:{wins:0,losses:0,matches:0,winRate:0,pointsFor:0,pointsAgainst:0,diff:0},teams:[],partners:[],matches:[],ratingHistory:[]};
      throw Object.assign(new Error("NOT_FOUND"),{status:404});
    },
    publicClubs:async()=>{
      try{
        const data=await request("/api/public/clubs");
        if(Array.isArray(data)&&data.length)return data;
      }catch(e){}
      return [{id:"club-binh-loi",name:"CLB Pickleball Bình Lợi",city:"TP.HCM",active:true}];
    },
    publicPosts:()=>request("/api/public/posts"),
    publicSponsors:()=>request("/api/public/sponsors"),
    publicBranding:()=>request("/api/public/branding"),
    publicCheckin:token=>request(`/api/checkin/${encodeURIComponent(token)}`),
    confirmCheckin:token=>request(`/api/checkin/${encodeURIComponent(token)}/confirm`,{method:"POST",body:"{}"}),
    submitTournament:async(payload,bannerFile=null)=>{
      if(!bannerFile)return request("/api/public/tournaments/submit",{method:"POST",body:JSON.stringify(payload)});
      const form=new FormData();
      Object.entries(payload||{}).forEach(([key,value])=>{if(value!==null&&value!==undefined)form.append(key,String(value))});
      form.append("banner",bannerFile);
      const res=await fetch(apiUrl("/api/public/tournaments/submit"),{method:"POST",body:form,headers:authHeaders(),credentials:API_BASE?"omit":"include"});
      const data=await res.json().catch(()=>({}));
      if(!res.ok)throw Object.assign(new Error(data.error||"SUBMIT_TOURNAMENT_FAILED"),{status:res.status,data});
      return data;
    },
    adminState:()=>request("/api/admin/state"),
    players:()=>request("/api/players"),
    importPlayers:rows=>request("/api/import/players",{method:"POST",body:JSON.stringify({rows})}),
    importTeams:(divisionId,rows)=>request(`/api/divisions/${divisionId}/import-teams`,{method:"POST",body:JSON.stringify({rows})}),
    clubs:()=>request("/api/clubs"),
    createPlayer:payload=>request("/api/players",{method:"POST",body:JSON.stringify(payload)}),
    receiptPreview:async value=>{
      const base=new URL(API_BASE||location.origin),url=new URL(value,base);
      const path=decodeURIComponent(url.pathname);
      if(url.origin!==base.origin||(!path.startsWith("/api/media/receipts/")&&!path.startsWith("/uploads/receipts/")))throw new Error("INVALID_RECEIPT_URL");
      const res=await fetch(url.href,{headers:authHeaders(),credentials:API_BASE?"omit":"include",cache:"no-store"});
      if(!res.ok)throw Object.assign(new Error(res.status===401?"AUTH_REQUIRED":res.status===403?"FORBIDDEN":"RECEIPT_NOT_FOUND"),{status:res.status});
      const blob=await res.blob();
      if(!["application/pdf","image/jpeg","image/png","image/webp"].includes(blob.type))throw new Error("INVALID_FILE_TYPE");
      return URL.createObjectURL(blob);
    },
    // Phone photos are 1-4MB but avatars render at 40-120px: downscale before
    // upload. Falls back to the original file if the browser cannot decode it
    // or the re-encode is not smaller.
    // Repo posters (assets/tournaments/<name>-original.jpg) ship 640/1024px
    // WebP variants built by cloudflare/scripts/poster-variants.mjs; any other
    // poster URL (e.g. R2 uploads) is used as is.
    posterSources:url=>{
      const m=/^(.*\/assets\/tournaments\/[\w-]+)-original\.jpg(?:\?.*)?$/.exec(String(url||""));
      if(!m)return {src:url||"",srcset:""};
      return {src:m[1]+"-640.webp",srcset:m[1]+"-640.webp 640w, "+m[1]+"-1024.webp 1024w"};
    },
    shrinkImage:async(file,{max=384,quality=.82}={})=>{
      try{
        if(!file||!/^image\/(jpeg|png|webp)$/.test(file.type)||typeof createImageBitmap!=="function")return file;
        const bitmap=await createImageBitmap(file);
        const scale=Math.min(1,max/Math.max(bitmap.width,bitmap.height));
        const w=Math.max(1,Math.round(bitmap.width*scale)),h=Math.max(1,Math.round(bitmap.height*scale));
        const canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;
        const ctx=canvas.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,w,h);ctx.drawImage(bitmap,0,0,w,h);bitmap.close?.();
        const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg",quality));
        if(!blob||blob.size>=file.size)return file;
        return new File([blob],String(file.name||"image").replace(/\.[a-z0-9]+$/i,"")+".jpg",{type:"image/jpeg"});
      }catch{return file}
    },
    uploadReceipt:async(file)=>{
      const form=new FormData();form.append("receipt",file);
      const res=await fetch(apiUrl("/api/uploads/receipt"),{method:"POST",body:form,headers:authHeaders(),credentials:API_BASE?"omit":"include"});
      const data=await res.json().catch(()=>({}));
      if(!res.ok)throw Object.assign(new Error(data.error||"UPLOAD_FAILED"),{status:res.status,data});
      return data;
    },
    uploadImage:async(file)=>{
      const form=new FormData();form.append("image",await window.PickleAPI.shrinkImage(file,{max:1600,quality:.85}));
      const res=await fetch(apiUrl("/api/uploads/image"),{method:"POST",body:form,headers:authHeaders(),credentials:API_BASE?"omit":"include"});
      const data=await res.json().catch(()=>({}));
      if(!res.ok)throw Object.assign(new Error(data.error||"UPLOAD_FAILED"),{status:res.status,data});
      return data;
    },
    uploadPlayerAvatar:async(playerId,file)=>{
      const form=new FormData();form.append("avatar",await window.PickleAPI.shrinkImage(file,{max:384,quality:.82}));
      const res=await fetch(apiUrl(`/api/players/${encodeURIComponent(playerId)}/avatar`),{method:"POST",body:form,headers:authHeaders(),credentials:API_BASE?"omit":"include"});
      const data=await res.json().catch(()=>({}));
      if(!res.ok)throw Object.assign(new Error(data.error||"UPLOAD_FAILED"),{status:res.status,data});
      return data;
    },
    adjustRating:(playerId,payload)=>request(`/api/players/${playerId}/rating-adjust`,{method:"POST",body:JSON.stringify(payload)}),
    createClub:payload=>request("/api/clubs",{method:"POST",body:JSON.stringify(payload)}),
    sponsors:()=>request("/api/sponsors"),
    createSponsor:payload=>request("/api/sponsors",{method:"POST",body:JSON.stringify(payload)}),
    updateSponsor:(id,payload)=>request(`/api/sponsors/${id}`,{method:"PATCH",body:JSON.stringify(payload)}),
    deleteSponsor:id=>request(`/api/sponsors/${id}`,{method:"DELETE"}),
    posts:()=>request("/api/posts"),
    createPost:payload=>request("/api/posts",{method:"POST",body:JSON.stringify(payload)}),
    updatePost:(id,payload)=>request(`/api/posts/${id}`,{method:"PATCH",body:JSON.stringify(payload)}),
    deletePost:id=>request(`/api/posts/${id}`,{method:"DELETE"}),
    branding:()=>request("/api/settings/branding"),
    saveBranding:payload=>request("/api/settings/branding",{method:"PUT",body:JSON.stringify(payload)}),
    clubEvents:(clubId="")=>request("/api/club-events"+(clubId?`?clubId=${encodeURIComponent(clubId)}`:"")),
    createClubEvent:payload=>request("/api/club-events",{method:"POST",body:JSON.stringify(payload)}),
    updateClubEvent:(id,payload)=>request(`/api/club-events/${id}`,{method:"PATCH",body:JSON.stringify(payload)}),
    deleteClubEvent:id=>request(`/api/club-events/${id}`,{method:"DELETE"}),
    clubAttendance:eventId=>request(`/api/club-events/${eventId}/attendance`),
    addClubAttendance:(eventId,playerId)=>request(`/api/club-events/${eventId}/attendance`,{method:"POST",body:JSON.stringify({playerId})}),
    updateClubAttendance:(eventId,playerId,status)=>request(`/api/club-events/${eventId}/attendance/${playerId}`,{method:"PATCH",body:JSON.stringify({status})}),
    clubTransactions:(clubId="")=>request("/api/club-transactions"+(clubId?`?clubId=${encodeURIComponent(clubId)}`:"")),
    createClubTransaction:payload=>request("/api/club-transactions",{method:"POST",body:JSON.stringify(payload)}),
    bookings:()=>request("/api/bookings"),
    createBooking:payload=>request("/api/bookings",{method:"POST",body:JSON.stringify(payload)}),
    updateBooking:(id,payload)=>request(`/api/bookings/${id}`,{method:"PATCH",body:JSON.stringify(payload)}),
    reportOverview:(tournamentId="")=>request("/api/reports/overview"+(tournamentId?`?tournamentId=${encodeURIComponent(tournamentId)}`:"")),
    checkin:id=>request(`/api/registrations/${id}/checkin`,{method:"POST",body:"{}"}),
    undoCheckin:id=>request(`/api/registrations/${id}/undo-checkin`,{method:"POST",body:"{}"}),
    checkinQr:id=>request(`/api/registrations/${id}/checkin-qr`),
    addTeamPlayer:(teamId,playerId)=>request(`/api/teams/${teamId}/players`,{method:"POST",body:JSON.stringify({playerId})}),
    createTournament:payload=>request("/api/tournaments",{method:"POST",body:JSON.stringify(payload)}),
    updateTournament:(id,payload)=>request(`/api/tournaments/${id}`,{method:"PATCH",body:JSON.stringify(payload)}),
    deleteTournament:id=>request(`/api/tournaments/${id}`,{method:"DELETE"}),
    finishTournament:(id,payload={})=>request(`/api/tournaments/${encodeURIComponent(id)}/finish`,{method:"POST",body:JSON.stringify(payload)}),
    staleMatches:(tournamentId="")=>request("/api/admin/stale-matches"+(tournamentId?`?tournamentId=${encodeURIComponent(tournamentId)}`:"")),
    resolveStaleMatch:(id,payload)=>request(`/api/matches/${encodeURIComponent(id)}/stale-resolution`,{method:"POST",body:JSON.stringify(payload)}),
    updateDivisionFull:(id,payload)=>request(`/api/divisions/${id}/full`,{method:"PATCH",body:JSON.stringify(payload)}),
    deleteDivision:id=>request(`/api/divisions/${id}`,{method:"DELETE"}),
    deleteCourt:id=>request(`/api/courts/${id}`,{method:"DELETE"}),
    updatePlayer:(id,payload)=>request(`/api/players/${id}`,{method:"PATCH",body:JSON.stringify(payload)}),
    deactivatePlayer:id=>request(`/api/players/${id}`,{method:"DELETE"}),
    updateClub:(id,payload)=>request(`/api/clubs/${id}`,{method:"PATCH",body:JSON.stringify(payload)}),
    deleteClub:id=>request(`/api/clubs/${id}`,{method:"DELETE"}),
    updateTeam:(id,payload)=>request(`/api/teams/${id}`,{method:"PATCH",body:JSON.stringify(payload)}),
    deleteTeam:id=>request(`/api/teams/${id}`,{method:"DELETE"}),
    updateMatch:(id,payload)=>request(`/api/matches/${id}`,{method:"PATCH",body:JSON.stringify(payload)}),
    deleteMatch:id=>request(`/api/matches/${id}`,{method:"DELETE"}),
    registrationRequests:()=>request("/api/registration-requests"),
    registrationCandidates:id=>request(`/api/registration-requests/${encodeURIComponent(id)}/candidates`),
    registrationApprove:(id,payload)=>request(`/api/registration-requests/${encodeURIComponent(id)}/approve`,{method:"POST",body:JSON.stringify(payload)}),
    registrationReject:(id,reason)=>request(`/api/registration-requests/${encodeURIComponent(id)}/reject`,{method:"POST",body:JSON.stringify({reason})}),
    registrationMove:(id,status)=>request(`/api/registration-requests/${encodeURIComponent(id)}/status`,{method:"PATCH",body:JSON.stringify({status})}),
    registrationDelete:id=>request(`/api/registration-requests/${encodeURIComponent(id)}`,{method:"DELETE"}),
    registrationSettings:id=>request(`/api/tournaments/${encodeURIComponent(id)}/registration-settings`),
    saveRegistrationNote:(id,registrationNote,entryFee)=>request(`/api/tournaments/${encodeURIComponent(id)}/registration-settings`,{method:"PATCH",body:JSON.stringify({registrationNote,entryFee})}),
    saveDivisionRegistration:(id,payload)=>request(`/api/divisions/${encodeURIComponent(id)}/registration-settings`,{method:"PATCH",body:JSON.stringify(payload)}),
    publicRegistration:id=>request(`/api/public/tournaments/${encodeURIComponent(id)}/registration`),
    submitRegistration:(divisionId,payload)=>request(`/api/public/divisions/${encodeURIComponent(divisionId)}/register`,{method:"POST",body:JSON.stringify(payload)}),
    registrationStatus:token=>request("/api/public/registrations/status",{method:"POST",body:JSON.stringify({token})}),
    registrationCancel:token=>request("/api/public/registrations/cancel",{method:"POST",body:JSON.stringify({token})}),
    updateRegistration:(id,payload)=>request(`/api/registrations/${id}`,{method:"PATCH",body:JSON.stringify(payload)}),
    deleteRegistration:id=>request(`/api/registrations/${id}`,{method:"DELETE"}),
    deleteBooking:id=>request(`/api/bookings/${id}`,{method:"DELETE"}),
    createDivision:(tournamentId,payload)=>request(`/api/tournaments/${tournamentId}/divisions`,{method:"POST",body:JSON.stringify(payload)}),
    createCourt:(tournamentId,payload)=>request(`/api/tournaments/${tournamentId}/courts`,{method:"POST",body:JSON.stringify(payload)}),
    updateCourt:(courtId,payload)=>request(`/api/courts/${courtId}`,{method:"PATCH",body:JSON.stringify(payload)}),
    createTeam:(divisionId,payload)=>request(`/api/divisions/${divisionId}/teams`,{method:"POST",body:JSON.stringify(payload)}),
    drawBalancedTeams:(divisionId,payload)=>request(`/api/divisions/${divisionId}/draw-balanced-teams`,{method:"POST",body:JSON.stringify(payload)}),
    updateDivision:(divisionId,payload)=>request(`/api/divisions/${divisionId}`,{method:"PATCH",body:JSON.stringify(payload)}),
    createMatch:(divisionId,payload)=>request(`/api/divisions/${divisionId}/matches`,{method:"POST",body:JSON.stringify(payload)}),
    generateRoundRobin:(divisionId)=>request(`/api/divisions/${divisionId}/generate-round-robin`,{method:"POST",body:"{}"}),
    autoScheduleCourts:(divisionId)=>request(`/api/divisions/${divisionId}/auto-schedule-courts`,{method:"POST",body:"{}"}),
    autoSeedGroups:(divisionId,groupCount)=>request(`/api/divisions/${divisionId}/auto-seed-groups`,{method:"POST",body:JSON.stringify({groupCount})}),
    stageRulesPreview:(divisionId,finalFormat)=>request(`/api/divisions/${divisionId}/stage-rules?finalFormat=${encodeURIComponent(finalFormat)}`),
    applyStageRules:(divisionId,payload)=>request(`/api/divisions/${divisionId}/stage-rules`,{method:"PUT",body:JSON.stringify(payload)}),
    drawConfig:divisionId=>request(`/api/divisions/${divisionId}/draw-config`),
    saveDrawConfig:(divisionId,payload)=>request(`/api/divisions/${divisionId}/draw-config`,{method:"PUT",body:JSON.stringify(payload)}),
    runDraw:(divisionId,payload)=>request(`/api/divisions/${divisionId}/run-draw`,{method:"POST",body:JSON.stringify(payload)}),
    drawResetPreview:divisionId=>request(`/api/divisions/${encodeURIComponent(divisionId)}/reset-draw`),
    resetDraw:(divisionId,payload)=>request(`/api/divisions/${encodeURIComponent(divisionId)}/reset-draw`,{method:"POST",body:JSON.stringify(payload)}),
    knockoutResetPreview:id=>request(`/api/divisions/${encodeURIComponent(id)}/reset-knockout`),
    resetKnockout:(id,payload)=>request(`/api/divisions/${encodeURIComponent(id)}/reset-knockout`,{method:"POST",body:JSON.stringify(payload)}),
    generateBracket:(divisionId)=>request(`/api/divisions/${divisionId}/generate-bracket`,{method:"POST",body:"{}"}),
    assignMatch:(id,payload)=>request(`/api/matches/${id}/assignment`,{method:"PATCH",body:JSON.stringify(payload)}),
    setCourtState:(id,payload)=>request(`/api/matches/${id}/court-state`,{method:"PATCH",body:JSON.stringify(payload)}),
    relayDraw:(id,payload)=>request(`/api/matches/${id}/relay-draw`,{method:"POST",body:JSON.stringify(payload)}),
    point:(id,payload)=>request(`/api/matches/${id}/point`,{method:"POST",body:JSON.stringify(payload)}),
    rally:(id,payload)=>request(`/api/matches/${id}/rally`,{method:"POST",body:JSON.stringify(payload)}),
    service:(id,payload)=>request(`/api/matches/${id}/service`,{method:"POST",body:JSON.stringify(payload)}),
    timeout:(id,payload)=>request(`/api/matches/${id}/timeout`,{method:"POST",body:JSON.stringify(payload)}),
    finishSet:(id,payload)=>request(`/api/matches/${id}/finish-set`,{method:"POST",body:JSON.stringify(payload)}),
    finishMatch:(id,payload)=>request(`/api/matches/${id}/finish`,{method:"POST",body:JSON.stringify(payload)}),
    quickScore:(id,payload)=>request(`/api/matches/${id}/quick-score`,{method:"POST",body:JSON.stringify(payload)}),
    specialResult:(id,payload)=>request(`/api/matches/${id}/special-result`,{method:"POST",body:JSON.stringify(payload)}),
    undo:(id,payload={})=>request(`/api/matches/${id}/undo`,{method:"POST",body:JSON.stringify(payload)}),
    resetMatch:(id,payload={})=>request(`/api/matches/${id}/reset`,{method:"POST",body:JSON.stringify(payload)}),
    users:()=>request("/api/users"),
    createUser:payload=>request("/api/users",{method:"POST",body:JSON.stringify(payload)}),
    updateUser:(id,payload)=>request(`/api/users/${id}`,{method:"PATCH",body:JSON.stringify(payload)}),
    referees:()=>request("/api/users/referees"),
    createReferee:payload=>request("/api/users/referees",{method:"POST",body:JSON.stringify(payload)}),
    updateReferee:(id,payload)=>request(`/api/users/referees/${id}`,{method:"PATCH",body:JSON.stringify(payload)}),
    registrations:()=>request("/api/registrations"),
    createRegistration:(divisionId,payload)=>request(`/api/divisions/${divisionId}/registrations`,{method:"POST",body:JSON.stringify(payload)}),
    addPayment:(registrationId,payload)=>request(`/api/registrations/${registrationId}/payment`,{method:"POST",body:JSON.stringify(payload)}),
    reviewPayment:(paymentId,status)=>request(`/api/payment-records/${paymentId}`,{method:"PATCH",body:JSON.stringify({status})})
  };
  if(!window.io){
    window.io=()=>{
      const listeners=new Map();
      let ws=null,closed=false,retry=null;
      const emitLocal=(event,payload)=>{for(const cb of listeners.get(event)||[]){try{cb(payload)}catch(e){console.error(e)}}};
      const connect=()=>{
        if(closed)return;
        try{
          const base=(API_BASE||location.origin).replace(/^http/i,"ws");
          ws=new WebSocket(base+"/api/realtime?room=public");
          ws.onopen=()=>{emitLocal("connect");emitLocal("public:state",{refresh:true})};
          ws.onclose=()=>{emitLocal("disconnect");if(!closed)retry=setTimeout(connect,1500)};
          ws.onerror=()=>{};
          ws.onmessage=e=>{try{const m=JSON.parse(e.data);if(m?.event)emitLocal(m.event,m.payload)}catch{}};
        }catch{retry=setTimeout(connect,2000)}
      };
      const adapter={
        on:(event,cb)=>{if(!listeners.has(event))listeners.set(event,[]);listeners.get(event).push(cb);return adapter},
        disconnect:()=>{closed=true;if(retry)clearTimeout(retry);try{ws?.close()}catch{}}
      };
      connect();
      return adapter;
    };
  }
})();
