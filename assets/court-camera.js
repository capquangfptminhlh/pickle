// Court camera player (YouTube / Facebook video plugin / HTTPS HLS via hls.js).
// Loaded as an ES module next to the classic page scripts. Page scripts never
// build player markup themselves: they only set data attributes and this
// module owns the <iframe>/<video>, so score re-renders never restart video.
//
//   <section data-camera-src="https://…" data-camera-title="Sân 1">   auto-mounted player
//   <button data-camera-open data-camera-url="…" data-camera-title="…">  opens a dialog
//   <button data-camera-toggle="<courtId>" data-camera-url="…" …>        toggles a docked player
import {normalizeStreamUrl} from "../shared/stream-url.js";

const HLS_SRC="assets/vendor/hls-1.7.5.light.min.js";
let hlsPromise=null;
function loadHls(){
  if(window.Hls)return Promise.resolve(window.Hls);
  hlsPromise??=new Promise((resolve,reject)=>{
    const s=document.createElement("script");
    s.src=new URL(HLS_SRC,document.baseURI).href;s.async=true;
    s.onload=()=>window.Hls?resolve(window.Hls):reject(new Error("HLS_LIBRARY_MISSING"));
    s.onerror=()=>{hlsPromise=null;reject(new Error("HLS_LIBRARY_FAILED"))};
    document.head.appendChild(s);
  });
  return hlsPromise;
}

function el(tag,attrs={},text){
  const node=document.createElement(tag);
  for(const [k,v] of Object.entries(attrs))if(v!==undefined&&v!==null&&v!==false)node.setAttribute(k,v===true?"":String(v));
  if(text!==undefined)node.textContent=text;
  return node;
}

// Mount a player into `host` (emptied first). Returns {destroy, kind}.
export function mountPlayer(host,rawUrl,{title="Camera sân"}={}){
  host.replaceChildren();
  const stream=normalizeStreamUrl(rawUrl);
  const frame=el("div",{class:"camera-frame","data-camera-kind":stream.ok?stream.kind||"none":"invalid"});
  const status=el("p",{class:"camera-status",role:"status"});
  host.append(frame,status);
  if(!stream.ok||!stream.kind){status.textContent=stream.ok?"Sân này chưa gắn camera.":stream.message;frame.hidden=true;return {kind:null,destroy(){host.replaceChildren()}}}
  if(stream.kind==="youtube"||stream.kind==="facebook"){
    const iframe=el("iframe",{
      src:stream.embedUrl,title:title+" – phát trực tiếp",loading:"lazy",allowfullscreen:true,
      allow:"autoplay; encrypted-media; picture-in-picture; fullscreen",referrerpolicy:"strict-origin-when-cross-origin",
      sandbox:"allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox"
    });
    frame.append(iframe);
    status.textContent=stream.kind==="youtube"?"Đang phát từ YouTube":"Đang phát từ Facebook";
    return {kind:stream.kind,iframe,destroy(){iframe.src="about:blank";host.replaceChildren()}};
  }
  const video=el("video",{muted:true,autoplay:true,playsinline:true,controls:true,preload:"auto","aria-label":title+" – phát trực tiếp"});
  video.muted=true;frame.append(video);
  status.textContent="Đang kết nối camera…";
  let hls=null,destroyed=false;
  const fail=msg=>{if(!destroyed)status.textContent=msg};
  video.addEventListener("playing",()=>{if(!destroyed)status.textContent="Đang phát trực tiếp"});
  video.addEventListener("waiting",()=>{if(!destroyed)status.textContent="Đang tải hình…"});
  if(video.canPlayType("application/vnd.apple.mpegurl")){
    // Safari / iOS: native HLS.
    video.src=stream.url;
    video.addEventListener("error",()=>fail("Không phát được luồng camera. Kiểm tra lại link hoặc máy phát."));
    video.play().catch(()=>{});
  }else{
    loadHls().then(Hls=>{
      if(destroyed)return;
      if(!Hls.isSupported())return fail("Trình duyệt này không phát được luồng HLS.");
      // No web worker: keeps the page CSP free of blob: workers.
      hls=new Hls({enableWorker:false,lowLatencyMode:true,backBufferLength:30});
      hls.on(Hls.Events.ERROR,(_,data)=>{
        if(!data?.fatal)return;
        if(data.type===Hls.ErrorTypes.NETWORK_ERROR){fail("Mất kết nối tới camera, đang thử lại…");setTimeout(()=>hls&&!destroyed&&hls.startLoad(),3000)}
        else if(data.type===Hls.ErrorTypes.MEDIA_ERROR){hls.recoverMediaError()}
        else fail("Không phát được luồng camera.");
      });
      hls.loadSource(stream.url);hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED,()=>video.play().catch(()=>{}));
    }).catch(()=>fail("Không tải được trình phát video."));
  }
  return {kind:"hls",video,destroy(){destroyed=true;try{hls?.destroy()}catch{}hls=null;video.removeAttribute("src");video.load();host.replaceChildren()}};
}

// ---------------------------------------------------------------- auto slots
const slots=new WeakMap();
function syncSlot(host){
  const url=host.getAttribute("data-camera-src")||"";
  const current=slots.get(host);
  if(current&&current.url===url)return;
  current?.player.destroy();
  if(!url){slots.delete(host);host.hidden=true;host.replaceChildren();return}
  host.hidden=false;
  slots.set(host,{url,player:mountPlayer(host,url,{title:host.getAttribute("data-camera-title")||"Camera sân"})});
}

// ---------------------------------------------------------------- dialog
let dialog=null,dialogPlayer=null;
export function openCameraDialog(url,title="Camera sân"){
  if(!dialog){
    dialog=el("dialog",{class:"camera-dialog","aria-labelledby":"cameraDialogTitle"});
    const head=el("div",{class:"camera-dialog-head"});
    head.append(el("h2",{id:"cameraDialogTitle"}),el("button",{type:"button",class:"camera-close","data-camera-close":true,"aria-label":"Đóng camera"},"✕"));
    dialog.append(head,el("div",{class:"camera-dialog-body"}));
    dialog.addEventListener("close",()=>{dialogPlayer?.destroy();dialogPlayer=null});
    dialog.addEventListener("click",e=>{if(e.target===dialog||e.target.closest("[data-camera-close]"))dialog.close()});
    document.body.append(dialog);
  }
  dialog.querySelector("#cameraDialogTitle").textContent=title;
  dialogPlayer?.destroy();
  dialogPlayer=mountPlayer(dialog.querySelector(".camera-dialog-body"),url,{title});
  if(!dialog.open)dialog.showModal();
  return dialog;
}

// ---------------------------------------------------------------- dock (TV board)
const docked=new Map();
function dock(){
  let d=document.getElementById("cameraDock");
  if(!d){d=el("aside",{id:"cameraDock",class:"camera-dock","aria-label":"Camera sân đang mở"});document.body.append(d)}
  return d;
}
function syncToggles(){
  document.querySelectorAll("[data-camera-toggle]").forEach(b=>{
    const on=docked.has(b.getAttribute("data-camera-toggle"));
    if(b.getAttribute("aria-pressed")!==String(on))b.setAttribute("aria-pressed",String(on));
  });
}
export function toggleCourtCamera(courtId,url,title){
  if(docked.has(courtId)){
    const item=docked.get(courtId);item.player.destroy();item.node.remove();docked.delete(courtId);
  }else{
    const node=el("section",{class:"camera-dock-item","data-camera-court":courtId});
    const head=el("div",{class:"camera-dock-head"});
    const close=el("button",{type:"button",class:"camera-close","aria-label":"Tắt camera "+title},"✕");
    close.addEventListener("click",()=>toggleCourtCamera(courtId));
    head.append(el("b",{},title),close);
    const body=el("div",{class:"camera-dock-body"});
    node.append(head,body);dock().append(node);
    docked.set(courtId,{node,player:mountPlayer(body,url,{title})});
  }
  dock().hidden=docked.size===0;
  syncToggles();
}

document.addEventListener("click",e=>{
  const open=e.target.closest?.("[data-camera-open]");
  if(open){e.preventDefault();openCameraDialog(open.getAttribute("data-camera-url"),open.getAttribute("data-camera-title")||"Camera sân");return}
  const toggle=e.target.closest?.("[data-camera-toggle]");
  if(toggle){e.preventDefault();e.stopPropagation();toggleCourtCamera(toggle.getAttribute("data-camera-toggle"),toggle.getAttribute("data-camera-url"),toggle.getAttribute("data-camera-title")||"Camera sân")}
},true);

function scan(root=document){
  root.querySelectorAll?.("[data-camera-src]").forEach(syncSlot);
  if(docked.size)syncToggles();
}
new MutationObserver(records=>{
  for(const r of records){
    if(r.type==="attributes")syncSlot(r.target);
    else if(r.type==="childList")for(const n of r.addedNodes)if(n.nodeType===1){if(n.hasAttribute("data-camera-src"))syncSlot(n);scan(n)}
  }
}).observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:["data-camera-src"]});
scan();

window.PickleCamera={normalize:normalizeStreamUrl,mountPlayer,openCameraDialog,toggleCourtCamera,loadHls};
window.dispatchEvent(new Event("pickle-camera-ready"));
