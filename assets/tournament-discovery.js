/* Progressive, client-only discovery for tournament cards. Existing API renders results. */
(()=>{
  "use strict";
  const root=document.getElementById("publicTours");
  const input=document.getElementById("eventSearch");
  const bar=document.getElementById("eventFilters");
  const count=document.getElementById("eventResultCount");
  const empty=document.getElementById("eventFilterEmpty");
  const mobileToggle=document.getElementById("eventMobileFilter");
  const discovery=document.getElementById("eventDiscovery");
  if(!root||!input||!bar||!count||!empty)return;
  let status="all";
  const normalize=value=>String(value??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/đ/g,"d").toLocaleLowerCase("vi").trim();
  const statusMatches=(value,filter)=>{
    if(filter==="all")return true;
    if(filter==="open")return ["open","registration","upcoming"].includes(value);
    if(filter==="live")return ["live","ongoing"].includes(value);
    if(filter==="done")return ["done","completed","past"].includes(value);
    return false;
  };
  const apply=()=>{
    const cards=[...root.querySelectorAll(".tour-card")],query=normalize(input.value);
    let visible=0;
    for(const card of cards){
      const show=statusMatches(card.dataset.tourStatus||"",status)&&normalize(card.textContent).includes(query);
      card.hidden=!show;
      if(show)visible++;
    }
    // Đang tìm/lọc thì tìm cả giải cũ đang gấp lại; bỏ lọc thì gấp như trước.
    const filtering=Boolean(query)||status!=="all";
    root.classList.toggle("show-all",filtering||root.dataset.expanded==="1");
    // Mỗi tiêu đề nhóm chỉ hiện khi nhóm của nó còn giải.
    for(const group of root.querySelectorAll(".tour-group")){
      let next=group.nextElementSibling,any=false;
      for(;next&&!next.classList.contains("tour-group");next=next.nextElementSibling)if(!next.hidden)any=true;
      group.hidden=!any;
    }
    // Đang tìm/lọc thì tiêu đề mục không còn nói "sắp diễn ra" phía trên kết quả giải đã qua.
    const title=document.getElementById("homeUpcomingTitle");
    root.dataset.filtering=filtering?"1":"";
    if(title)title.textContent=filtering?"Giải đấu":title.dataset.base||title.textContent;
    const more=document.getElementById("pastMore");
    if(more)more.hidden=filtering||root.dataset.expanded==="1"||!root.querySelector(".tour-older");
    count.textContent=visible+"/"+cards.length+" giải phù hợp";
    empty.hidden=visible!==0||cards.length===0;
  };
  if(mobileToggle&&discovery){
    const setOpen=open=>{
      discovery.dataset.open=open?"true":"false";
      mobileToggle.setAttribute("aria-expanded",String(open));
      if(open)input.focus();else mobileToggle.focus();
    };
    mobileToggle.addEventListener("click",()=>setOpen(discovery.dataset.open!=="true"));
    document.addEventListener("keydown",event=>{
      if(event.key==="Escape"&&discovery.dataset.open==="true"){event.preventDefault();setOpen(false)}
    });
    document.addEventListener("pointerdown",event=>{
      if(discovery.dataset.open==="true"&&!discovery.contains(event.target)&&!mobileToggle.contains(event.target)){
        discovery.dataset.open="false";
        mobileToggle.setAttribute("aria-expanded","false");
      }
    });
  }
  input.addEventListener("input",apply);
  bar.addEventListener("click",event=>{
    const button=event.target.closest("button[data-filter]");
    if(!button||!bar.contains(button))return;
    status=button.dataset.filter;
    for(const item of bar.querySelectorAll("button[data-filter]")){
      const selected=item===button;
      item.setAttribute("aria-pressed",String(selected));
      item.classList.toggle("is-selected",selected);
    }
    apply();
  });
  // The public application replaces cards asynchronously after API refresh.
  new MutationObserver(apply).observe(root,{childList:true});
  apply();
})();
