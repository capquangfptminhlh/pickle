// Một nguồn duy nhất cho điều hướng công khai: thanh trên (màn hình rộng), thanh dưới (điện thoại)
// và khối "Dành cho ban tổ chức" ở chân trang. Mọi trang công khai nạp đúng file này.
(()=>{
"use strict";
if(window.PickleSiteNav)return;

const svg=paths=>'<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+paths+'</svg>';
const ITEMS=[
  {key:"home",label:"Trang chủ",href:"/",icon:svg('<path d="m3 10 9-7 9 7v11H3z"/><path d="M9 21v-7h6v7"/>')},
  {key:"events",label:"Giải đấu",href:"/#tournaments",icon:svg('<path d="M8 21h8M12 17v4M7 3h10v6a5 5 0 0 1-10 0z"/><path d="M7 5H3v3a4 4 0 0 0 4 4M17 5h4v3a4 4 0 0 1-4 4"/>')},
  {key:"ranking",label:"Xếp hạng",href:"/ranking.html",icon:svg('<path d="M3 21h18M5 18v-6h4v6M10 18V8h4v10M15 18V4h4v14"/>')},
  {key:"account",label:"Tài khoản",href:"/login",icon:svg('<circle cx="12" cy="8" r="4"/><path d="M4 21v-3a8 8 0 0 1 16 0v3"/>')}
];
// Chỉ thêm vào khi API công khai báo có buổi đang mở/sắp diễn ra.
const OPEN_PLAY={key:"openplay",label:"Open Play",href:"/open-play-discover.html",icon:svg('<circle cx="12" cy="12" r="8"/><path d="M8 8c3 1 5 4 8 8M16 8c-3 1-5 4-8 8"/>')};
const SECTION={tournament:"events",match:"events","court-board":"events","court-timeline":"events",register:"events",
  registration:"events","submit-tournament":"events",ranking:"ranking",player:"ranking",login:"account",checkin:"account",
  "open-play":"openplay","open-play-discover":"openplay","open-play-admin":"openplay","open-play-referee":"openplay"};
const ORGANIZER_LINKS=[
  ["/submit-tournament.html","Đăng giải"],["/login","Đăng nhập quản trị"],["/referee.html","Chấm điểm giải"],
  ["/open-play-admin.html","Điều hành Open Play"],["/open-play-referee.html","Chấm điểm Open Play"]
];

const page=()=>location.pathname.split("/").pop().replace(/\.html$/,"");
let openPlay=false;

function currentKey(){
  const name=page();
  if(!name||name==="index")return location.hash==="#tournaments"?"events":"home";
  const key=SECTION[name]||"home";
  // Không có mục Open Play thì trang Open Play mở bằng link được tính thuộc Trang chủ.
  return key==="openplay"&&!openPlay?"home":key;
}
const items=()=>openPlay?[ITEMS[0],ITEMS[1],OPEN_PLAY,ITEMS[2],ITEMS[3]]:ITEMS;

function fill(nav,withIcons){
  const current=currentKey();
  // Chỉ thay các link: ui-motion.js gắn vạch chạy dưới mục đang chọn vào cùng nav này.
  nav.querySelectorAll(":scope > a").forEach(a=>a.remove());
  nav.insertAdjacentHTML("afterbegin",items().map(item=>'<a href="'+item.href+'" data-nav="'+item.key+'"'+
    (item.key===current?' aria-current="page"':"")+'>'+(withIcons?item.icon+'<span>'+item.label+'</span>':item.label)+'</a>').join(""));
}

function topNav(){
  const header=document.querySelector(".public-header .public-nav");
  let nav=header&&header.querySelector(":scope > nav");
  if(!nav){
    nav=document.createElement("nav");
    if(header){
      const brand=header.querySelector(".public-brand");
      brand?brand.after(nav):header.prepend(nav);
    }else if(document.querySelector("header.topbar .top-actions")){
      // Trang timeline sân: đặt trong header sẵn có để không đẩy các cột sân xuống.
      document.querySelector("header.topbar .top-actions").before(nav);
    }else{
      const bar=document.createElement("div");bar.className="site-nav-bar";bar.appendChild(nav);
      const skip=document.querySelector(".site-skip-link,.skip");
      skip?skip.after(bar):document.body.prepend(bar);
    }
  }
  nav.className="site-nav site-nav--top";
  nav.setAttribute("aria-label","Điều hướng chính");
  nav.dataset.siteNav="top";
  return nav;
}

function dockNav(){
  const nav=document.createElement("nav");
  nav.className="site-nav site-nav--dock arena-public-dock";
  nav.setAttribute("aria-label","Điều hướng nhanh");
  nav.dataset.siteNav="dock";
  document.body.appendChild(nav);
  return nav;
}

function organizerBlock(){
  // Chỉ chân trang công khai; bảng sân và timeline là màn hình điều phối, không chèn thêm.
  const footer=document.querySelector("footer.public-footer,footer.op-footer");
  if(!footer||footer.querySelector(".site-organizer"))return;
  const host=footer.querySelector(".public-container")||footer;
  const about=document.createElement("a");
  about.className="site-about";about.href="/about.html";about.textContent="Giới thiệu";
  const block=document.createElement("div");
  block.className="site-organizer";
  block.innerHTML="<strong>Dành cho ban tổ chức</strong>"+ORGANIZER_LINKS.map(([href,label])=>'<a href="'+href+'">'+label+'</a>').join("");
  host.append(about,block);
}

const top=topNav(),dock=dockNav();
const render=()=>{fill(top,false);fill(dock,true)};
render();
organizerBlock();
document.body.classList.add("has-site-nav");
addEventListener("hashchange",render);
addEventListener("pageshow",render);

async function detectOpenPlay(){
  const base=String(window.PICKLE_API_BASE||localStorage.getItem("pickle-api-base")||"").replace(/\/+$/,"");
  const res=await fetch(base+"/api/open-play/public/sessions",{credentials:base?"omit":"same-origin",headers:{Accept:"application/json"}});
  if(!res.ok)return false;
  const data=await res.json();
  return Array.isArray(data)&&data.length>0;
}
const ready=detectOpenPlay().catch(()=>false).then(found=>{
  openPlay=found;
  if(found){
    render();
    document.documentElement.dataset.openPlay="1";
    dispatchEvent(new CustomEvent("pickle:open-play"));
  }
  return found;
});

window.PickleSiteNav={ready,hasOpenPlay:()=>openPlay};
})();
