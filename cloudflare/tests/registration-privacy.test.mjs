// After requests exist, no public response, raw page, sitemap or log line may
// carry a player's phone number, contact name, note or status code.
import test from "node:test";
import assert from "node:assert/strict";
import {workerRuntime} from "./helpers/worker-runtime.mjs";
import {accountFixture} from "./helpers/accounts-fixture.mjs";
import worker from "../src/index.js";
import {signSession} from "../src/auth.js";

const SECRET="privacy-regression-local-only-secret-123456789";
const PRIVATE=/0900000601|0900000602|900000601|900000602|Liên Hệ Bí Mật|Ghi chú bí mật/;
const body=(phone,name)=>({members:[{fullName:name}],contactName:"Liên Hệ Bí Mật",contactPhone:phone,note:"Ghi chú bí mật",consent:true});

test("public APIs, pages and sitemap never carry request contact data",async()=>{
  const rt=await workerRuntime({bindings:{SESSION_SECRET:SECRET}});
  try{
    await rt.sql("INSERT INTO app_users(id,email,display_name,role,password_hash) VALUES('admin','a@test.invalid','Admin','super_admin','x')");
    await rt.sql("INSERT INTO tournaments(id,name,slug,public_visible,status) VALUES('tour','Giải riêng tư','t',1,'registration')");
    await rt.sql("INSERT INTO divisions(id,tournament_id,name,event_type,registration_open) VALUES('div','tour','Đơn','singles',1)");
    const post=(path,data,headers={})=>rt.get(path,{method:"POST",headers:{"Content-Type":"application/json",...headers},body:JSON.stringify(data)});
    const tokens=[];
    for(const [phone,name] of [["0900000601","Được Duyệt Công Khai"],["0900000602","Còn Đang Chờ"]]){
      const response=await post("/api/public/divisions/div/register",body(phone,name));
      assert.equal(response.status,201);tokens.push((await response.json()).statusToken);
    }
    const token=await signSession({SESSION_SECRET:SECRET},{id:"admin",email:"a@test.invalid",role:"super_admin",auth_version:0});
    const auth={Authorization:"Bearer "+token};
    const list=await (await rt.get("/api/registration-requests",{headers:auth})).json();
    const approved=list.requests.find(r=>r.contactPhone==="0900000601");
    const approval=await post("/api/registration-requests/"+approved.id+"/approve",{members:[{create:true}]},auth);
    assert.equal(approval.status,201);
    const {playerIds}=await approval.json();

    const paths=["/api/public/state","/api/public/players","/api/public/players/"+playerIds[0],"/api/public/clubs","/api/public/posts","/api/public/sponsors",
      "/api/public/branding","/api/public/tournaments/tour/registration","/sitemap.xml","/robots.txt","/","/index.html","/tournament.html?id=tour",
      "/player.html?id="+playerIds[0],"/ranking.html","/register.html?tournament=tour&division=div","/registration.html"];
    for(const path of paths){
      const response=await rt.get(path),text=await response.text();
      assert.equal(response.status,200,path);
      assert.doesNotMatch(text,PRIVATE,path);
      for(const secret of tokens)assert.ok(!text.includes(secret),path+" leaks a status code");
    }
    const state=await (await rt.get("/api/public/state")).text();
    assert.match(state,/Được Duyệt Công Khai/);
    assert.doesNotMatch(state,/Còn Đang Chờ/);
    for(const secret of tokens){
      const status=await (await post("/api/public/registrations/status",{token:secret})).text();
      assert.doesNotMatch(status,PRIVATE);
    }
    // Without a session the organizer list gives nothing away.
    const anonymous=await rt.get("/api/registration-requests");
    assert.equal(anonymous.status,401);assert.doesNotMatch(await anonymous.text(),PRIVATE);
  }finally{await rt.close()}
});

test("nothing private reaches the logs or error bodies, even when the database fails",async t=>{
  const f=await accountFixture();
  f.db.exec("UPDATE tournaments SET public_visible=1;INSERT INTO divisions(id,tournament_id,name,event_type,registration_open) VALUES('div','own','Đơn','singles',1)");
  const logged=[];
  for(const method of ["log","info","warn","error","debug"])t.mock.method(console,method,(...args)=>logged.push(args.map(a=>a instanceof Error?a.stack+" "+a.message:JSON.stringify(a)).join(" ")));
  const call=async(path,data)=>{
    const response=await worker.fetch(new Request("https://test.invalid"+path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)}),f.env);
    return {status:response.status,text:await response.text()};
  };
  const created=await call("/api/public/divisions/div/register",body("0900000601","Người Thử"));
  const code=JSON.parse(created.text).statusToken;
  const answers=[await call("/api/public/divisions/div/register",body("0900000601","Người Thử")),await call("/api/public/registrations/status",{token:code})];
  f.db.exec("ALTER TABLE registration_requests RENAME TO gone");
  for(const [path,data] of [["/api/public/divisions/div/register",body("0900000602","Người Thử")],["/api/public/registrations/status",{token:code}],["/api/public/registrations/cancel",{token:code}]]){
    const failed=await call(path,data);
    assert.equal(failed.status,500);assert.deepEqual(JSON.parse(failed.text),{error:"INTERNAL_ERROR"});
    answers.push(failed);
  }
  for(const text of [...logged,...answers.map(a=>a.text)]){
    assert.doesNotMatch(text,PRIVATE);assert.ok(!text.includes(code));
  }
});
