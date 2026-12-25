import test from "node:test";
import assert from "node:assert/strict";
import {normalizeStreamUrl,STREAM_URL_MESSAGES} from "../shared/stream-url.js";

const ok=(input,kind,url,embedUrl)=>{
  const r=normalizeStreamUrl(input);
  assert.equal(r.ok,true,input+" -> "+JSON.stringify(r));
  assert.equal(r.kind,kind,input);
  assert.equal(r.url,url,input);
  if(embedUrl)assert.equal(r.embedUrl,embedUrl,input);
  return r;
};
const bad=(input,code)=>{
  const r=normalizeStreamUrl(input);
  assert.equal(r.ok,false,String(input)+" must be refused");
  if(code)assert.equal(r.code,code,String(input));
  assert.ok(r.message&&/[ạảãáàâăêôơưđ]/i.test(r.message),"Vietnamese message for "+input);
  return r;
};
const YT="dQw4w9WgXcQ",YT_EMBED="https://www.youtube-nocookie.com/embed/"+YT+"?autoplay=1&mute=1&playsinline=1&rel=0&modestbranding=1";

test("empty values clear the camera",()=>{
  for(const v of [null,undefined,"","   "])assert.deepEqual(normalizeStreamUrl(v),{ok:true,kind:null,url:null,embedUrl:null});
});

test("YouTube watch, live, youtu.be, embed, shorts and mobile links embed through youtube-nocookie",()=>{
  for(const input of [
    "https://www.youtube.com/watch?v="+YT,"https://youtube.com/watch?v="+YT+"&t=42s&feature=share","https://m.youtube.com/watch?v="+YT,
    "https://www.youtube.com/live/"+YT,"https://www.youtube.com/live/"+YT+"?si=abc","https://youtu.be/"+YT,"https://youtu.be/"+YT+"?t=5",
    "https://www.youtube.com/embed/"+YT,"https://www.youtube-nocookie.com/embed/"+YT,"https://www.youtube.com/shorts/"+YT,
    "  https://www.youtube.com/watch?v="+YT+"#comments  ","HTTPS://WWW.YOUTUBE.COM/watch?v="+YT
  ])ok(input,"youtube","https://www.youtube.com/watch?v="+YT,YT_EMBED);
});

test("YouTube links without a valid 11-character id are refused",()=>{
  for(const input of ["https://www.youtube.com/","https://www.youtube.com/watch?v=short","https://www.youtube.com/@pickleup/live",
    "https://www.youtube.com/channel/UC123","https://youtu.be/","https://www.youtube.com/watch?v="+YT+"x"])
    bad(input,"STREAM_URL_YOUTUBE_ID");
});

test("Facebook videos and lives embed through the official video plugin",()=>{
  const cases=[
    ["https://www.facebook.com/pickleup.vn/videos/1234567890123456/","https://www.facebook.com/pickleup.vn/videos/1234567890123456/"],
    ["https://facebook.com/pickleup.vn/videos/giai-binh-loi/1234567890123456?mibextid=abc","https://www.facebook.com/pickleup.vn/videos/1234567890123456/"],
    ["https://m.facebook.com/watch/?v=1234567890123456","https://www.facebook.com/watch/?v=1234567890123456"],
    ["https://www.facebook.com/watch/live/?v=1234567890123456&ref=watch_permalink","https://www.facebook.com/watch/?v=1234567890123456"],
    ["https://web.facebook.com/video.php?v=1234567890123456","https://www.facebook.com/watch/?v=1234567890123456"],
    ["https://www.facebook.com/reel/1234567890123456","https://www.facebook.com/reel/1234567890123456/"],
    ["https://fb.watch/abcDEF123_/","https://fb.watch/abcDEF123_/"]
  ];
  for(const [input,url] of cases){
    const r=ok(input,"facebook",url);
    assert.equal(r.embedUrl,"https://www.facebook.com/plugins/video.php?href="+encodeURIComponent(url)+"&show_text=false&autoplay=true&mute=true&width=1280");
  }
});

test("Facebook pages, posts and profiles are not videos",()=>{
  for(const input of ["https://www.facebook.com/pickleup.vn","https://www.facebook.com/pickleup.vn/posts/123456789","https://www.facebook.com/watch/?v=abc",
    "https://www.facebook.com/groups/123/videos/","https://www.facebook.com/profile.php?id=1000123","https://fb.watch/"])
    bad(input,"STREAM_URL_FACEBOOK_VIDEO");
});

test("HLS .m3u8 over https from a public host",()=>{
  ok("https://cdn.pickleup.vn/live/san-1/index.m3u8","hls","https://cdn.pickleup.vn/live/san-1/index.m3u8");
  ok("https://stream.example.com:443/hls/court1.M3U8?token=a%20b#x","hls","https://stream.example.com/hls/court1.M3U8?token=a%20b");
  bad("https://192.168.1.20/live/index.m3u8","STREAM_URL_UNSUPPORTED");
  bad("https://camera/live/index.m3u8","STREAM_URL_UNSUPPORTED");
  bad("https://cdn.example.com:8888/live/index.m3u8","STREAM_URL_UNSUPPORTED");
});

test("dangerous or unsupported links are refused with a clear Vietnamese reason",()=>{
  for(const input of ["javascript:alert(1)","JaVaScRiPt:alert(document.cookie)","data:text/html;base64,PHNjcmlwdD4=","vbscript:msgbox(1)",
    "http://www.youtube.com/watch?v="+YT,"http://cdn.example.com/live.m3u8","rtsp://192.168.1.10:554/stream1","rtmp://a.rtmp.youtube.com/live2/key",
    "ftp://example.com/a.m3u8","file:///C:/video.m3u8","blob:https://pickleup.vn/123"])
    bad(input,"STREAM_URL_NOT_HTTPS");
  bad("https://user:pass@www.youtube.com/watch?v="+YT,"STREAM_URL_CREDENTIALS");
  bad("https://www.youtube.com@evil.example/watch?v="+YT,"STREAM_URL_CREDENTIALS");
  for(const input of ["https://youtube.com.evil.example/watch?v="+YT,"https://evil.example/www.youtube.com/watch?v="+YT,"https://www.youtube.co/watch?v="+YT,
    "https://facebook.com.evil.example/watch/?v=1234567890123456","https://wwwyoutube.com/watch?v="+YT,"https://vimeo.com/123456","https://pickleup.vn/","https://example.com/video.mp4"])
    bad(input,"STREAM_URL_UNSUPPORTED");
  for(const input of ["https://www.youtube.com/watch?v="+YT+"\"><script>alert(1)</script>","https://www.youtube.com/watch?v="+YT+"' onerror='x","www.youtube.com/watch?v="+YT,"not a url","https://exa mple.com/a.m3u8","https://www.youtube.com/live/<script>","data:text/html,<script>alert(1)</script>"])
    bad(input,"STREAM_URL_INVALID");
  // An https link with an unparseable host is not an "https only" problem (QA vòng 1 #2).
  for(const input of ["https://exa%mple.com/a.m3u8","HTTPS://[::1/a.m3u8"])
    bad(input,"STREAM_URL_INVALID");
  // Whether an invalid punycode label parses depends on the runtime's URL parser (Node 22 accepts it and the
  // host allowlist refuses it; Node 24 rejects it outright). Either way it is refused, never as "not https".
  {const r=normalizeStreamUrl("https://xn--youtube-.com/watch?v="+YT);assert.equal(r.ok,false);
   assert.ok(["STREAM_URL_INVALID","STREAM_URL_UNSUPPORTED"].includes(r.code),r.code)}
  bad("https://cdn.example.com/"+"a".repeat(2100)+".m3u8","STREAM_URL_TOO_LONG");
  assert.ok(Object.values(STREAM_URL_MESSAGES).every(m=>m.length>10));
});

test("embed URLs never contain characters from the raw input outside validated parts",()=>{
  const r=normalizeStreamUrl("https://www.facebook.com/a.b-c_d/videos/1234567890123456/?x=%3Cb%3E%22");
  assert.equal(r.ok,true);
  assert.ok(!/[<>"' ]/.test(r.embedUrl));
});

// assets/court-camera.js imports ../shared/stream-url.js in the browser, so every server that serves the
// camera pages must publish that module. The Node server missed it once (ui-smoke: 404 on four pages).
test("both servers publish the shared camera link module the browser imports",async()=>{
  const {readFile}=await import("node:fs/promises");
  const read=p=>readFile(new URL(p,import.meta.url),"utf8");
  assert.match(await read("../assets/court-camera.js"),/from "\.\.\/shared\/stream-url\.js"/);
  assert.match(await read("../server/index.js"),/app\.get\("\/shared\/stream-url\.js"/);
  assert.match(await read("../cloudflare/scripts/build-assets.mjs"),/"shared","stream-url\.js"\),join\(outputDir,"shared","stream-url\.js"\)/);
});
