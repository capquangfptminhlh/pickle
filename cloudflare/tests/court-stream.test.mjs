// Court camera links: permissions, validation, public exposure and page CSP.
import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import {CAMERA_PAGE_CSP} from "../src/camera-csp.js";
import {accountFixture} from "./helpers/accounts-fixture.mjs";

const YT="dQw4w9WgXcQ";
async function fixture(){
  const f=await accountFixture();
  f.env.ROOMS={idFromName:x=>x,get:()=>({fetch:async()=>new Response(null,{status:204})})};
  f.db.exec(`UPDATE tournaments SET public_visible=1,status='live' WHERE id='own';
    UPDATE tournaments SET public_visible=0,status='live' WHERE id='other';
    INSERT INTO courts(id,tournament_id,name,sort_order) VALUES('c1','own','Sân 1',1),('c2','own','Sân 2',2),('oc','other','Sân riêng tư',1);`);
  return f;
}
const court=(f,id)=>f.db.prepare("SELECT stream_url FROM courts WHERE id=?").get(id).stream_url;
const publicState=async f=>(await worker.fetch(new Request("https://test.invalid/api/public/state"),f.env)).json();

test("organizer saves a normalized camera link on an own court, audited, and can clear it",async()=>{
  const f=await fixture();try{
    let r=await f.api("/api/courts/c1",{streamUrl:"  https://youtu.be/"+YT+"?t=10  "},"PATCH","organizer");
    assert.equal(r.status,200,JSON.stringify(r.data));
    assert.equal(r.data.stream_url,"https://www.youtube.com/watch?v="+YT);
    assert.equal(court(f,"c1"),"https://www.youtube.com/watch?v="+YT);
    r=await f.api("/api/courts/c1",{name:"Sân 1 – Trung tâm"},"PATCH","organizer");
    assert.equal(court(f,"c1"),"https://www.youtube.com/watch?v="+YT,"other edits keep the camera");
    const audit=f.db.prepare("SELECT action,before_data,after_data FROM audit_logs WHERE entity_id='c1'").all();
    assert.deepEqual(audit.map(a=>a.action),["UPDATE_COURT_STREAM"]);
    assert.equal(JSON.parse(audit[0].after_data).streamUrl,"https://www.youtube.com/watch?v="+YT);
    r=await f.api("/api/courts/c1",{streamUrl:""},"PATCH","organizer");
    assert.equal(r.status,200);assert.equal(court(f,"c1"),null);
    r=await f.api("/api/tournaments/own/courts",{name:"Sân 7",streamUrl:"https://cdn.pickleup.vn/live/san-7/index.m3u8"},"POST","organizer");
    assert.equal(r.status,201);assert.equal(r.data.stream_url,"https://cdn.pickleup.vn/live/san-7/index.m3u8");
  }finally{f.db.close()}
});

test("bad camera links are refused server-side with a Vietnamese reason and nothing is stored",async()=>{
  const f=await fixture();try{
    await f.api("/api/courts/c2",{streamUrl:"https://www.facebook.com/pickleup.vn/videos/1234567890123456/"},"PATCH");
    for(const [input,reason] of [
      ["javascript:alert(document.cookie)","STREAM_URL_NOT_HTTPS"],["http://www.youtube.com/watch?v="+YT,"STREAM_URL_NOT_HTTPS"],
      ["rtsp://192.168.1.10:554/stream1","STREAM_URL_NOT_HTTPS"],["https://youtube.com.evil.example/watch?v="+YT,"STREAM_URL_UNSUPPORTED"],
      ["https://www.youtube.com@evil.example/watch?v="+YT,"STREAM_URL_CREDENTIALS"],["https://www.youtube.com/watch?v="+YT+"\"><img src=x onerror=alert(1)>","STREAM_URL_INVALID"],
      ["https://www.facebook.com/pickleup.vn","STREAM_URL_FACEBOOK_VIDEO"],[{url:"x"},"STREAM_URL_INVALID"]
    ]){
      const r=await f.api("/api/courts/c2",{streamUrl:input},"PATCH");
      assert.equal(r.status,400,JSON.stringify(input));
      assert.equal(r.data.error,"INVALID_STREAM_URL");
      assert.equal(r.data.detail.reason,reason,JSON.stringify(input));
      assert.match(r.data.detail.message,/[ạảãáàâăêôơưđ]/i);
      assert.equal(court(f,"c2"),"https://www.facebook.com/pickleup.vn/videos/1234567890123456/");
    }
    const created=await f.api("/api/tournaments/own/courts",{name:"Sân xấu",streamUrl:"data:text/html;base64,PHNjcmlwdD4="},"POST");
    assert.equal(created.status,400);
    assert.equal(f.db.prepare("SELECT COUNT(*) n FROM courts WHERE name='Sân xấu'").get().n,0);
  }finally{f.db.close()}
});

test("camera links follow court edit permissions",async()=>{
  const f=await fixture();try{
    const body={streamUrl:"https://youtu.be/"+YT};
    assert.equal((await f.api("/api/courts/c1",body,"PATCH","local")).status,403,"referee");
    assert.equal((await f.api("/api/courts/oc",body,"PATCH","organizer")).status,403,"organizer of another tournament");
    const anon=await worker.fetch(new Request("https://test.invalid/api/courts/c1",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}),f.env);
    assert.equal(anon.status,401);
    assert.equal(court(f,"c1"),null);assert.equal(court(f,"oc"),null);
    assert.equal((await f.api("/api/courts/oc",body,"PATCH","admin")).status,200,"super admin");
  }finally{f.db.close()}
});

test("public state only publishes valid links of public tournaments",async()=>{
  const f=await fixture();try{
    await f.api("/api/courts/c1",{streamUrl:"https://www.youtube.com/live/"+YT},"PATCH");
    await f.api("/api/courts/oc",{streamUrl:"https://youtu.be/"+YT},"PATCH");
    // A value written behind the API's back (old data, manual SQL) is never published.
    f.db.exec("UPDATE courts SET stream_url='javascript:alert(1)' WHERE id='c2'");
    const state=await publicState(f);
    const byId=Object.fromEntries(state.courts.map(c=>[c.id,c]));
    assert.equal(byId.c1.streamUrl,"https://www.youtube.com/watch?v="+YT);assert.equal(byId.c1.streamKind,"youtube");
    assert.equal(byId.c2.streamUrl,null);assert.equal(byId.c2.streamKind,null);
    assert.equal(byId.oc,undefined,"private tournament courts are not public");
    assert.ok(!JSON.stringify(state).includes("javascript:"));
    f.db.exec("UPDATE tournaments SET public_visible=0 WHERE id='own'");
    assert.equal((await publicState(f)).courts.length,0);
  }finally{f.db.close()}
});

test("camera pages get a narrow CSP; other pages and the API are unchanged",async()=>{
  const env={ASSETS:{fetch:async req=>new Response("<!doctype html><title>x</title>",{headers:{"Content-Type":"text/html; charset=utf-8"}})}};
  for(const path of ["/match.html","/match","/court-board.html","/court-board","/tournament.html?id=x","/tournament"]){
    const res=await worker.fetch(new Request("https://pickleup.vn"+path),env);
    assert.equal(res.headers.get("Content-Security-Policy"),CAMERA_PAGE_CSP,path);
  }
  const csp=Object.fromEntries(CAMERA_PAGE_CSP.split("; ").map(d=>{const [k,...v]=d.split(" ");return [k,v]}));
  assert.deepEqual(csp["script-src"],["'self'","https://static.cloudflareinsights.com"],"only the Cloudflare Web Analytics beacon is external (hls.js is vendored)");
  assert.ok(!csp["script-src"].some(v=>/unsafe-inline|unsafe-eval|\*|^https:$/.test(v)),"no inline, eval or wildcard script sources");
  assert.ok(csp["connect-src"].includes("https:"),"the beacon reports to cloudflareinsights.com over https");
  assert.deepEqual(csp["frame-src"],["https://www.youtube-nocookie.com","https://www.facebook.com"]);
  assert.deepEqual(csp["object-src"],["'none'"]);
  assert.ok(csp["media-src"].includes("blob:")&&csp["media-src"].includes("https:"));
  assert.ok(!CAMERA_PAGE_CSP.includes("unsafe-eval"));
  for(const path of ["/index.html","/admin.html","/referee.html"]){
    const res=await worker.fetch(new Request("https://pickleup.vn"+path),env);
    assert.equal(res.headers.get("Content-Security-Policy"),null,path);
  }
});
