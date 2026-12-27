(()=>{
  if(!("serviceWorker" in navigator))return;

  const state={deferred:null};
  const toast=(text,action)=>{
    const old=document.querySelector(".pwa-toast");if(old)old.remove();
    const el=document.createElement("div");el.className="pwa-toast";
    el.innerHTML=`<span>${text}</span>${action?`<button type="button">${action.label}</button>`:""}`;
    document.body.appendChild(el);
    if(action)el.querySelector("button").onclick=action.onClick;
    // Keep actionable update notices visible until the user acts.
    if(!action)setTimeout(()=>{if(el.isConnected)el.remove()},9000);
  };

  const installButton=()=>{
    let b=document.querySelector("[data-pwa-install]");
    if(b)return b;
    b=document.createElement("button");
    b.type="button";b.className="mini pwa-install";b.dataset.pwaInstall="1";b.textContent="Cài ứng dụng";
    const target=document.querySelector(".top-actions")||document.querySelector(".public-nav");
    if(target)target.appendChild(b); else return null;
    b.hidden=!state.deferred;
    b.onclick=async()=>{
      if(!state.deferred)return;
      state.deferred.prompt();
      await state.deferred.userChoice.catch(()=>{});
      state.deferred=null;b.hidden=true;
    };
    return b;
  };

  window.addEventListener("beforeinstallprompt",e=>{
    e.preventDefault();state.deferred=e;const b=installButton();if(b)b.hidden=false;
  });
  window.addEventListener("appinstalled",()=>{state.deferred=null;toast("Đã cài Pickleup.vn trên thiết bị.")});

  const showNetwork=()=>{
    document.documentElement.dataset.network=navigator.onLine?"online":"offline";
    if(!navigator.onLine)toast("Bạn đang offline. Tỉ số trực tiếp sẽ đồng bộ khi có mạng.");
  };
  addEventListener("online",showNetwork);addEventListener("offline",showNetwork);showNetwork();

  // Public browsing may refresh automatically. Never auto-reload an editor,
  // live referee panel or an in-progress form while someone is entering data.
  const sensitivePage=/\/(?:admin|referee|open-play-admin|open-play-referee|checkin|submit-tournament)\.html$/.test(location.pathname);
  const editing=()=>!!document.querySelector("dialog[open], form:focus-within, [contenteditable]:focus");
  navigator.serviceWorker.register("/service-worker.js",{scope:"/",updateViaCache:"none"}).then(reg=>{
    if(!reg)return;
    const activate=worker=>{
      if(!worker||!navigator.serviceWorker.controller)return;
      if(!sensitivePage&&!editing()){
        worker.postMessage({type:"SKIP_WAITING"});
      }else{
        toast("PickleUp có phiên bản mới. Lưu công việc trước khi cập nhật.",{
          label:"Cập nhật ngay",
          onClick:()=>worker.postMessage({type:"SKIP_WAITING"})
        });
      }
    };
    reg.update().catch(()=>{});
    if(reg.waiting)activate(reg.waiting);
    reg.addEventListener("updatefound",()=>{
      const worker=reg.installing;
      worker?.addEventListener("statechange",()=>{
        if(worker.state==="installed")activate(worker);
      });
    });
    document.addEventListener("visibilitychange",()=>{
      if(document.visibilityState==="visible")reg.update().catch(()=>{});
    });
  }).catch(console.error);

  // The very first install also fires controllerchange (clients.claim). Only an
  // update of an already-controlled page reloads.
  let refreshing=false,controlled=!!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener("controllerchange",()=>{
    if(!controlled){controlled=true;return}
    if(refreshing)return;refreshing=true;location.reload();
  });

  installButton();
})();
