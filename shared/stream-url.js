// Court camera / livestream link validation, shared by the Worker (stored
// value) and the browser (live validation, embedding). Only three kinds of
// https links are accepted; everything else is refused with a Vietnamese
// message. The embed URL is always rebuilt from validated parts, never copied
// from the input, so a stored link can never inject markup or script.
export const STREAM_URL_MAX_LENGTH=2048;

const YOUTUBE_HOSTS=new Set(["youtube.com","www.youtube.com","m.youtube.com","music.youtube.com","youtu.be","www.youtu.be","youtube-nocookie.com","www.youtube-nocookie.com"]);
const FACEBOOK_HOSTS=new Set(["facebook.com","www.facebook.com","m.facebook.com","web.facebook.com","mbasic.facebook.com","fb.watch","www.fb.watch"]);
const YT_ID=/^[A-Za-z0-9_-]{11}$/;
const FB_NUMERIC=/^\d{5,25}$/;

export const STREAM_URL_MESSAGES={
  STREAM_URL_TOO_LONG:"Link quá dài (tối đa 2048 ký tự).",
  STREAM_URL_INVALID:"Link không hợp lệ. Hãy dán đầy đủ địa chỉ bắt đầu bằng https://",
  STREAM_URL_NOT_HTTPS:"Chỉ nhận link https:// (link http, rtsp, rtmp… trình duyệt không phát được an toàn).",
  STREAM_URL_CREDENTIALS:"Link không được chứa tên đăng nhập hoặc mật khẩu.",
  STREAM_URL_YOUTUBE_ID:"Link YouTube chưa có mã video. Dùng dạng youtube.com/watch?v=…, youtube.com/live/…, youtu.be/… hoặc youtube.com/embed/…",
  STREAM_URL_FACEBOOK_VIDEO:"Link Facebook phải là video hoặc buổi phát trực tiếp (…/videos/…, facebook.com/watch/?v=…, fb.watch/…).",
  STREAM_URL_UNSUPPORTED:"Chỉ hỗ trợ link YouTube, video hoặc phát trực tiếp Facebook hoặc luồng HLS (.m3u8). Link RTSP của camera IP cần chuyển qua YouTube Live hoặc MediaMTX trước."
};
const refuse=code=>({ok:false,code,message:STREAM_URL_MESSAGES[code]});

function youtubeId(u){
  const host=u.hostname,parts=u.pathname.split("/").filter(Boolean);
  if(host==="youtu.be"||host==="www.youtu.be")return parts[0];
  if(u.pathname==="/watch"||u.pathname==="/watch/")return u.searchParams.get("v");
  if(["live","embed","shorts","v"].includes(parts[0]))return parts[1];
  return null;
}
function facebookCanonical(u){
  const host=u.hostname,parts=u.pathname.split("/").filter(Boolean);
  if(host==="fb.watch"||host==="www.fb.watch")return /^[A-Za-z0-9_-]{3,40}$/.test(parts[0]||"")&&parts.length===1?"https://fb.watch/"+parts[0]+"/":null;
  const base="https://www.facebook.com";
  // /watch/?v=ID, /watch/live/?v=ID, /video.php?v=ID
  if((parts[0]==="watch"&&(parts.length===1||parts[1]==="live"&&parts.length===2))||(parts[0]==="video.php"&&parts.length===1)){
    const v=u.searchParams.get("v");return FB_NUMERIC.test(v||"")?base+"/watch/?v="+v:null;
  }
  // /<page>/videos/<id>, /<page>/videos/<slug>/<id>, /<page>/live/<id>? -> keep path
  const videosAt=parts.indexOf("videos");
  if(videosAt>=1&&videosAt===parts.length-2&&FB_NUMERIC.test(parts.at(-1))&&/^[A-Za-z0-9._-]{1,100}$/.test(parts[0]))return base+"/"+parts[0]+"/videos/"+parts.at(-1)+"/";
  if(videosAt>=1&&videosAt===parts.length-3&&FB_NUMERIC.test(parts.at(-1))&&/^[A-Za-z0-9._-]{1,100}$/.test(parts[0]))return base+"/"+parts[0]+"/videos/"+parts.at(-1)+"/";
  if(parts[0]==="reel"&&parts.length===2&&FB_NUMERIC.test(parts[1]))return base+"/reel/"+parts[1]+"/";
  return null;
}

// -> {ok:true,kind,url,embedUrl,id?} | {ok:true,kind:null,url:null} (cleared) | {ok:false,code,message}
export function normalizeStreamUrl(input){
  if(input===null||input===undefined)return {ok:true,kind:null,url:null,embedUrl:null};
  const raw=String(input).trim();
  if(!raw)return {ok:true,kind:null,url:null,embedUrl:null};
  if(raw.length>STREAM_URL_MAX_LENGTH)return refuse("STREAM_URL_TOO_LONG");
  if(/[\u0000-\u001f\u007f\s<>"'`\\]/.test(raw))return refuse("STREAM_URL_INVALID");
  let u;
  try{u=new URL(raw)}catch{return refuse(/^[a-z][a-z0-9+.-]*:/i.test(raw)&&!/^https:/i.test(raw)?"STREAM_URL_NOT_HTTPS":"STREAM_URL_INVALID")}
  if(u.protocol!=="https:")return refuse("STREAM_URL_NOT_HTTPS");
  if(u.username||u.password)return refuse("STREAM_URL_CREDENTIALS");
  if(u.port&&u.port!=="443")return refuse("STREAM_URL_UNSUPPORTED");
  const host=u.hostname.toLowerCase();
  if(YOUTUBE_HOSTS.has(host)){
    const id=youtubeId(u);
    if(!YT_ID.test(id||""))return refuse("STREAM_URL_YOUTUBE_ID");
    return {ok:true,kind:"youtube",id,url:"https://www.youtube.com/watch?v="+id,
      embedUrl:"https://www.youtube-nocookie.com/embed/"+id+"?autoplay=1&mute=1&playsinline=1&rel=0&modestbranding=1"};
  }
  if(FACEBOOK_HOSTS.has(host)){
    const canonical=facebookCanonical(u);
    if(!canonical)return refuse("STREAM_URL_FACEBOOK_VIDEO");
    return {ok:true,kind:"facebook",url:canonical,
      embedUrl:"https://www.facebook.com/plugins/video.php?href="+encodeURIComponent(canonical)+"&show_text=false&autoplay=true&mute=true&width=1280"};
  }
  if(/\.m3u8$/i.test(u.pathname)){
    // Any https HLS origin (YouTube/Facebook hosts handled above). IP-literal
    // and single-label hosts are refused: they cannot carry a public TLS cert.
    if(!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(host)||/^\d+(\.\d+){3}$/.test(host))return refuse("STREAM_URL_UNSUPPORTED");
    u.hash="";
    return {ok:true,kind:"hls",url:u.href,embedUrl:u.href};
  }
  return refuse("STREAM_URL_UNSUPPORTED");
}
