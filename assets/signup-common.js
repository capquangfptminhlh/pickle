// Shared by the tournament page block, the sign-up form and the status page.
(()=>{
  const KEY="pickleup-signups-v1";
  const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  // Status is shown as a symbol and words, never colour alone.
  const STATUS={
    pending:{label:"Chờ duyệt",mark:"…",tone:"warning"},waitlist:{label:"Chờ chỗ",mark:"≡",tone:"warning"},
    approved:{label:"Đã duyệt",mark:"✓",tone:"success"},rejected:{label:"Bị từ chối",mark:"✕",tone:"neutral"},
    cancelled:{label:"Đã huỷ",mark:"–",tone:"neutral"}
  };
  const chip=status=>{const s=STATUS[status]||{label:status,mark:"",tone:"neutral"};return '<span class="status-chip '+s.tone+'"><span aria-hidden="true">'+s.mark+"</span> "+esc(s.label)+"</span>"};
  const EVENT={singles:"Đơn",doubles:"Đôi",mixed_doubles:"Đôi nam nữ",team:"Đồng đội"};
  const vnTime=iso=>iso?new Date(iso).toLocaleString("vi-VN",{timeZone:"Asia/Ho_Chi_Minh",hour:"2-digit",minute:"2-digit",day:"2-digit",month:"2-digit",year:"numeric"}):"";
  // localStorage can be blocked in in-app browsers: the link on screen still works.
  function saved(){try{const list=JSON.parse(localStorage.getItem(KEY));return Array.isArray(list)?list.filter(x=>x&&typeof x.token==="string"):[]}catch{return []}}
  function store(list){try{localStorage.setItem(KEY,JSON.stringify(list.slice(-20)))}catch{}}
  const remember=entry=>store([...saved().filter(x=>x.token!==entry.token),entry]);
  const forget=token=>store(saved().filter(x=>x.token!==token));
  const statusUrl=token=>new URL("registration.html#"+token,location.href).href;
  window.PickleSignupCommon={esc,chip,EVENT,vnTime,saved,remember,forget,statusUrl};
})();
