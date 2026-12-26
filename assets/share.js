// "Chia sẻ" button shared by the public pages. Uses the phone's share sheet when
// there is one, otherwise a small dialog (copy link, Facebook). No SDK, no
// outside request.
(()=>{
  // Query parameter that identifies the record on each page; all others are dropped.
  const KEYS={"/tournament":"id","/match":"id","/player":"id","/ranking":null};

  function shareUrl(){
    const path=location.pathname.replace(/\.html$/,"");
    const key=KEYS[path],value=key?new URLSearchParams(location.search).get(key):null;
    const url=new URL(path+".html",location.origin);
    if(value)url.searchParams.set(key,value);
    // Prefer the canonical address written by the server when it is this same record.
    const canonical=document.querySelector('link[rel="canonical"]')?.href;
    if(canonical){
      const c=new URL(canonical);
      if(c.pathname===url.pathname&&c.search===url.search)return c.href;
    }
    return url.href;
  }
  function shareData(){
    const title=document.title.replace(/\s*\|\s*Pickleup\.vn\s*$/,"")||"Pickleup.vn";
    return {title,text:title+" — Pickleup.vn",url:shareUrl()};
  }

  let dialog=null,opener=null;
  function build(){
    dialog=document.createElement("dialog");
    dialog.className="ds-dialog share-dialog";
    dialog.setAttribute("aria-labelledby","shareDialogTitle");
    dialog.innerHTML='<h2 id="shareDialogTitle" class="ds-h3">Chia sẻ</h2>'+
      '<input class="ds-input share-url" type="text" readonly aria-label="Link chia sẻ">'+
      '<div class="share-actions">'+
      '<button type="button" class="ds-btn ds-btn--primary" data-share-copy>Sao chép link</button>'+
      '<a class="ds-btn ds-btn--ghost" data-share-facebook target="_blank" rel="noopener">Chia sẻ lên Facebook</a>'+
      '<button type="button" class="ds-btn" data-share-close>Đóng</button></div>'+
      '<p class="share-status" role="status" aria-live="polite"></p>';
    document.body.appendChild(dialog);
    dialog.querySelector("[data-share-copy]").addEventListener("click",copy);
    dialog.querySelector("[data-share-close]").addEventListener("click",()=>dialog.close());
    // A click on the backdrop targets the dialog itself.
    dialog.addEventListener("click",e=>{if(e.target===dialog)dialog.close()});
    dialog.addEventListener("close",()=>{if(opener?.isConnected)opener.focus()});
  }
  async function copy(){
    const input=dialog.querySelector(".share-url"),status=dialog.querySelector(".share-status");
    let copied=false;
    try{await navigator.clipboard.writeText(input.value);copied=true}
    catch{input.focus();input.select();try{copied=document.execCommand("copy")}catch{}}
    status.textContent=copied?"Đã sao chép":"Chưa sao chép được. Hãy giữ vào link ở trên để chép.";
  }
  function openDialog(data){
    if(!dialog)build();
    dialog.querySelector(".share-url").value=data.url;
    dialog.querySelector("[data-share-facebook]").href="https://www.facebook.com/sharer/sharer.php?u="+encodeURIComponent(data.url);
    dialog.querySelector(".share-status").textContent="";
    if(!dialog.open)dialog.showModal();
    dialog.querySelector("[data-share-copy]").focus();
  }
  async function share(button){
    const data=shareData();
    opener=button;
    if(typeof navigator.share==="function"){
      try{await navigator.share(data);return}
      catch(e){if(e?.name==="AbortError")return} // the user closed the sheet
    }
    openDialog(data);
  }
  document.addEventListener("click",e=>{
    const button=e.target.closest?.("[data-share]");
    if(button)share(button);
  });
})();
