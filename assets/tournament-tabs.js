// Tab thật cho trang giải: mỗi lúc một phần; giữ nguyên các địa chỉ cũ (#overview, #schedule, …, #dang-ky);
// đổi tab chỉ replaceState nên nút Back rời trang ngay.
(()=>{
"use strict";
const nav=document.querySelector('.tournament-tabs[role="tablist"]');
if(!nav)return;
const tabs=[...nav.querySelectorAll('[role="tab"]')];
const keys=tabs.map(a=>a.getAttribute("aria-controls"));
const ALIAS={"dang-ky":"overview"};
const keyOf=hash=>{const raw=String(hash||"").slice(1),key=ALIAS[raw]||raw;return keys.includes(key)?key:""};
let current="overview",available={},chosen=false,landed=false;
const listeners=[];
const tabOf=key=>tabs[keys.indexOf(key)];

function paint(){
  for(const key of keys){
    const tab=tabOf(key),on=key===current;
    // Tab đang được mở (vd. link #memories) luôn hiện, kể cả khi chưa có dữ liệu.
    tab.hidden=!on&&!available[key]&&key!=="overview";
    tab.setAttribute("aria-selected",String(on));
    if(on)tab.removeAttribute("tabindex");else tab.tabIndex=-1;
    document.getElementById(key).hidden=!on;
  }
  // Chỉ có một mục thì thanh tab là thừa.
  nav.hidden=tabs.filter(t=>!t.hidden).length<2;
}
// Cuộn ngang thanh tab (không đụng cuộn dọc của trang).
function reveal(){
  const tab=tabOf(current),a=tab.getBoundingClientRect(),n=nav.getBoundingClientRect();
  if(a.left<n.left+8)nav.scrollLeft-=n.left+8-a.left;
  else if(a.right>n.right-8)nav.scrollLeft+=a.right-n.right+8;
}
const stickyTop=()=>parseFloat(getComputedStyle(nav).top)||0;
function show(key,{hash,focus,scroll}={}){
  const changed=key!==current;
  current=key;chosen=true;paint();reveal();
  if(hash!==undefined&&location.hash!==hash)history.replaceState(history.state,"",hash);
  if(focus)tabOf(key).focus({preventScroll:true});
  // Đang cuộn sâu trong tab cũ thì đưa đầu tab mới lên ngay dưới thanh tab.
  if(changed&&scroll!==false){
    const top=document.getElementById("tourPanels").getBoundingClientRect().top-stickyTop()-nav.offsetHeight;
    if(top<0)scrollBy({top,behavior:"instant"});
  }
  if(changed)listeners.forEach(fn=>fn(key));
}
function scrollToTarget(hash){
  const target=document.getElementById(String(hash).slice(1));
  if(!target||target.hidden)return;
  target.scrollIntoView({block:"start"});
}

document.addEventListener("click",e=>{
  if(e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
  const link=e.target.closest('a[href^="#"]');
  if(!link)return;
  const hash=link.getAttribute("href"),key=keyOf(hash);
  if(!key)return;
  e.preventDefault();
  const isTab=link.getAttribute("role")==="tab";
  show(key,{hash,scroll:isTab});
  if(!isTab)scrollToTarget(hash);
},true);
nav.addEventListener("keydown",e=>{
  const visible=tabs.filter(t=>!t.hidden),at=visible.indexOf(e.target.closest('[role="tab"]'));
  if(at<0)return;
  let next;
  if(e.key==="ArrowRight")next=visible[(at+1)%visible.length];
  else if(e.key==="ArrowLeft")next=visible[(at-1+visible.length)%visible.length];
  else if(e.key==="Home")next=visible[0];
  else if(e.key==="End")next=visible[visible.length-1];
  else if(e.key===" ")next=visible[at];
  else return;
  e.preventDefault();
  const key=next.getAttribute("aria-controls");
  show(key,{hash:"#"+key,focus:true});
});
addEventListener("hashchange",()=>{const key=keyOf(location.hash);if(key){show(key,{scroll:false});scrollToTarget(location.hash)}});

const initial=keyOf(location.hash);
if(initial)show(initial,{scroll:false});

window.PickleTournamentTabs={
  // Gọi sau mỗi lần trang vẽ dữ liệu: tab nào có nội dung, tab nào mở mặc định (chỉ chọn một lần).
  update(has,fallback){
    available={...available,...has};
    const before=current;
    if(!chosen&&fallback){chosen=true;current=available[fallback]?fallback:"overview"}
    paint();reveal();
    if(!landed&&fallback){
      landed=true;
      if(initial)requestAnimationFrame(()=>scrollToTarget(location.hash));
    }
    if(before!==current)listeners.forEach(fn=>fn(current));
  },
  current:()=>current,
  onShow:fn=>listeners.push(fn)
};
})();
