import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync,readdirSync} from "node:fs";
import {accountFixture} from "./helpers/accounts-fixture.mjs";
import worker from "../src/index.js";
import {normalizeVnPhone,maskPhone,PENDING_LIMIT,RATE_LIMIT} from "../src/public-registration.js";

const MIGRATION="0028_public_registration.sql";
let keySeq=0;
const submissionKey=()=>"test-submission-key-"+String(++keySeq).padStart(6,"0");

async function fixture(){
  const f=await accountFixture();
  f.db.exec(`UPDATE tournaments SET public_visible=1,contact_name='BTC Thử',entry_fee='200.000đ',registration_note='Chuyển khoản <b>thử</b>' WHERE id='own';
    INSERT INTO divisions(id,tournament_id,name,event_type,registration_open) VALUES
      ('singles','own','Đơn','singles',1),('doubles','own','Đôi','doubles',1),('mixed','own','Đôi nam nữ','mixed_doubles',1),
      ('team','own','Đồng đội','team',1),('closed','own','Chưa mở','doubles',0),('secret','other','Ẩn','singles',1);
    UPDATE divisions SET relay_team_size=3 WHERE id='team';`);
  f.call=async(path,body,{ip="203.0.113.1",method=body===undefined?"GET":"POST",raw}={})=>{
    const response=await worker.fetch(new Request("https://test.invalid"+path,{method,headers:{"Content-Type":"application/json","CF-Connecting-IP":ip},
      ...(body===undefined?{}:{body:raw??JSON.stringify(body)})}),f.env);
    const text=await response.text();
    return {status:response.status,headers:response.headers,text,data:JSON.parse(text)};
  };
  f.register=(division,body,options)=>f.call("/api/public/divisions/"+division+"/register",body,options);
  f.count=table=>Number(f.db.prepare("SELECT COUNT(*) AS n FROM "+table).get().n);
  return f;
}
const member=(fullName,gender="male",extra={})=>({fullName,gender,...extra});
const form=(members,phone="0900000001",extra={})=>({members,contactName:"Người Liên Hệ",contactPhone:phone,consent:true,...extra});
const solo=(phone,name="Vận Động Viên A",extra)=>form([member(name)],phone,extra);

test("migration is additive and keeps old divisions closed with data intact",()=>{
  const db=new DatabaseSync(":memory:"),dir=new URL("../migrations/",import.meta.url);
  const files=readdirSync(dir).filter(f=>f.endsWith(".sql")).sort();
  const at=files.indexOf(MIGRATION);assert.notEqual(at,-1);
  for(const file of files.slice(0,at))db.exec(readFileSync(new URL(file,dir),"utf8"));
  db.exec("INSERT INTO tournaments(id,name,slug) VALUES('t','Cũ','cu');INSERT INTO divisions(id,tournament_id,name) VALUES('d','t','Đôi')");
  const before=db.prepare("SELECT * FROM divisions").get();
  db.exec(readFileSync(new URL(MIGRATION,dir),"utf8"));
  const after=db.prepare("SELECT * FROM divisions").get();
  assert.deepEqual({...after},{...before,registration_open:0,registration_deadline:null,registration_max_teams:null});
  assert.equal(db.prepare("SELECT registration_note AS n FROM tournaments").get().n,null);
  const sql=readFileSync(new URL(MIGRATION,dir),"utf8").replace(/--.*$/gm,"");
  assert.doesNotMatch(sql,/\b(DROP|DELETE\s+FROM|UPDATE\s+\w+\s+SET|RENAME)\b/i);
});

test("phone numbers normalize to one form and bad ones are rejected",()=>{
  for(const input of ["0912 345 678","+84912345678","84-912-345-678","0912.345.678"," (+84) 912 345 678 "])assert.equal(normalizeVnPhone(input),"0912345678",input);
  for(const input of ["","123","0112345678","09123456789","abcdefghij","+1 415 555 0100",912345678,null])assert.equal(normalizeVnPhone(input),null,String(input));
  assert.equal(maskPhone("0912345123"),"09xx xxx 123");
});

test("registration info lists divisions with reasons and no personal data",async()=>{
  const f=await fixture();
  assert.equal((await f.register("singles",solo("0900000009"))).status,201);
  f.db.exec("UPDATE divisions SET registration_deadline='2000-01-01T00:00:00.000Z' WHERE id='mixed';UPDATE divisions SET registration_max_teams=4 WHERE id='doubles'");
  const r=await f.call("/api/public/tournaments/own/registration");
  assert.equal(r.status,200);
  const byId=Object.fromEntries(r.data.divisions.map(d=>[d.id,d]));
  assert.equal(byId.singles.open,true);assert.equal(byId.singles.remaining,null);
  assert.equal(byId.closed.closedReason,"not_open");assert.equal(byId.mixed.closedReason,"deadline");
  assert.equal(byId.doubles.remaining,4);assert.equal(byId.team.minMembers,3);assert.equal(byId.team.maxMembers,3);
  assert.equal(r.data.tournament.entryFee,"200.000đ");
  assert.doesNotMatch(r.text,/0900000009|Người Liên Hệ|Vận Động Viên A/);
  f.db.exec("UPDATE tournaments SET status='completed' WHERE id='own'");
  assert.ok((await f.call("/api/public/tournaments/own/registration")).data.divisions.every(d=>d.closedReason==="finished"));
  for(const id of ["other","nope"])assert.equal((await f.call("/api/public/tournaments/"+id+"/registration")).status,404);
});

test("closed, expired, hidden, finished and unknown divisions reject without writing",async()=>{
  const f=await fixture();
  const expect=async(division,status,code)=>{
    const r=await f.register(division,solo("0900000002"));
    assert.equal(r.status,status,code);assert.equal(r.data.error,code);assert.ok(r.data.message);
  };
  await expect("closed",409,"REGISTRATION_NOT_OPEN");
  await expect("secret",404,"DIVISION_NOT_FOUND");
  await expect("nope",404,"DIVISION_NOT_FOUND");
  f.db.prepare("UPDATE divisions SET registration_deadline=? WHERE id='singles'").run(new Date(Date.now()-1).toISOString());
  await expect("singles",409,"REGISTRATION_DEADLINE_PASSED");
  f.db.exec("UPDATE divisions SET registration_deadline=NULL;UPDATE divisions SET active=0 WHERE id='singles'");
  await expect("singles",404,"DIVISION_NOT_FOUND");
  f.db.exec("UPDATE divisions SET active=1");
  for(const status of ["completed","cancelled"]){
    f.db.prepare("UPDATE tournaments SET status=? WHERE id='own'").run(status);
    await expect("singles",409,"TOURNAMENT_CLOSED");
  }
  assert.equal(f.count("registration_requests"),0);
});

test("valid requests create one pending row and nothing public",async()=>{
  const f=await fixture();
  const state=async()=>(await f.call("/api/public/state")).text;
  const before=await state(),playersBefore=(await f.call("/api/public/players")).text;
  const cases=[
    ["singles",[member("Trần Thử Một")]],
    ["doubles",[member("Lê Thử Hai"),member("Lê Thử Ba","other",{rating:"3.5",birthYear:1990})]],
    ["mixed",[member("Phạm Nam"),member("Phạm Nữ","female")]],
    ["team",[member("Đội Một"),member("Đội Hai"),member("Đội Ba")]]
  ];
  const tokens=new Set();
  for(const [index,[division,members]] of cases.entries()){
    const r=await f.register(division,form(members,"090000001"+index));
    assert.equal(r.status,201,r.text);assert.equal(r.data.status,"pending");
    assert.match(r.data.statusToken,/^[0-9a-f]{48,64}$/);tokens.add(r.data.statusToken);
  }
  assert.equal(tokens.size,4);
  assert.equal(f.count("registration_requests"),4);
  for(const table of ["players","teams","team_players","registrations"])assert.equal(f.count(table),0,table);
  assert.equal(await state(),before);
  assert.equal((await f.call("/api/public/players")).text,playersBefore);
  const stored=JSON.stringify(f.db.prepare("SELECT * FROM registration_requests").all());
  assert.doesNotMatch(stored,/203\.0\.113\.1/);
  for(const token of tokens)assert.ok(!stored.includes(token));
});

test("server validates members, names, contact, consent and body size",async()=>{
  const f=await fixture();
  const bad=async(division,body,code,field)=>{
    const r=await f.register(division,body);
    assert.equal(r.status,400,r.text);
    const found=r.data.errors.find(e=>e.code===code);
    assert.ok(found,code+" in "+r.text);if(field)assert.equal(found.field,field);
  };
  const two=[member("Một Người"),member("Hai Người")];
  await bad("doubles",form([member("Một Người")]),"INVALID_MEMBER_COUNT");
  await bad("singles",form(two),"INVALID_MEMBER_COUNT");
  await bad("team",form(two),"INVALID_MEMBER_COUNT");
  await bad("mixed",form(two),"MIXED_GENDER_REQUIRED");
  await bad("mixed",form([member("Một Người","female"),member("Hai Người","female")]),"MIXED_GENDER_REQUIRED");
  await bad("doubles",form([member("Trùng Tên"),member("trùng  tên")]),"DUPLICATE_MEMBER");
  await bad("singles",form([member("A")]),"INVALID_MEMBER_NAME","members.0.fullName");
  await bad("singles",form([member("x".repeat(81))]),"INVALID_MEMBER_NAME");
  await bad("singles",form([member("Tên\u0000Lạ")]),"INVALID_MEMBER_NAME");
  await bad("singles",form([member("Tên\u202eLạ")]),"INVALID_MEMBER_NAME");
  await bad("singles",form([member("Một Người","robot")]),"INVALID_GENDER");
  await bad("singles",form([member("Một Người","male",{rating:9})]),"INVALID_RATING");
  await bad("singles",form([member("Một Người","male",{birthYear:1800})]),"INVALID_BIRTH_YEAR");
  await bad("singles",solo("12345"),"INVALID_PHONE","contactPhone");
  await bad("singles",solo("0900000003","Một Người",{contactName:""}),"INVALID_CONTACT_NAME");
  await bad("singles",solo("0900000003","Một Người",{note:"n".repeat(501)}),"TEXT_TOO_LONG","note");
  await bad("singles",solo("0900000003","Một Người",{clubName:"c".repeat(81)}),"TEXT_TOO_LONG","clubName");
  await bad("singles",solo("0900000003","Một Người",{consent:"yes"}),"CONSENT_REQUIRED","consent");
  assert.equal((await f.register("singles",{},{raw:"{"})).data.error,"INVALID_JSON");
  const huge=await f.register("singles",{},{raw:JSON.stringify({note:"a".repeat(20000)})});
  assert.equal(huge.status,413);assert.equal(huge.data.error,"BODY_TOO_LARGE");
  assert.equal(f.count("registration_requests"),0);
  // NFD input with 80 characters is stored composed; markup stays plain text.
  const long=("Nguyễn Thị Ánh ".repeat(6)).slice(0,80).trim();
  assert.equal((await f.register("singles",solo("0900000004",long.normalize("NFD")))).status,201);
  assert.equal(JSON.parse(f.db.prepare("SELECT members FROM registration_requests").get().members)[0].fullName,long);
  assert.equal((await f.register("singles",solo("0900000005",'"><script>alert(1)</script>',{note:"dòng 1\ndòng 2"}))).status,201);
});

test("one live request per phone and line-up; a retry gets the same code",async()=>{
  const f=await fixture();
  const body=solo("0912 345 678","Vận Động Viên A",{submissionKey:submissionKey()});
  const [a,b]=await Promise.all([f.register("singles",body),f.register("singles",body)]);
  assert.deepEqual([a.status,b.status].sort(),[200,201]);
  assert.equal(a.data.statusToken,b.data.statusToken);
  assert.equal((await f.register("singles",body)).data.statusToken,a.data.statusToken);
  // The same person again, however the phone or the name is typed.
  for(const [phone,name] of [["+84912345678","Vận Động Viên A"],["84-912-345-678","van dong vien a"],["0912345678","VẬN  ĐỘNG VIÊN A"]]){
    const r=await f.register("singles",solo(phone,name,{submissionKey:submissionKey()}));
    assert.equal(r.status,409,name);assert.equal(r.data.error,"DUPLICATE_REGISTRATION");assert.ok(!r.data.statusToken);
  }
  // Knowing another person's key and changing only the note is not a retry.
  assert.equal((await f.register("singles",{...body,note:"khác"})).status,409);
  assert.equal(f.count("registration_requests"),1);
  // A club contact may send other players with the same phone; each gets its own code.
  const other=await f.register("singles",{...body,members:[member("Người Khác")]});
  assert.equal(other.status,201);assert.notEqual(other.data.statusToken,a.data.statusToken);
  const pair=[member("Một Người"),member("Hai Người")];
  assert.equal((await f.register("doubles",form(pair,"0912345678"))).status,201);
  assert.equal((await f.register("doubles",form([member("Ba Người"),member("Một Người")],"0912345678"))).status,201);
  // The same pair in another order is still the same team.
  assert.equal((await f.register("doubles",form([member("hai người"),member("Một Người")],"0912345678"))).status,409);
  assert.equal(f.count("registration_requests"),4);
  f.db.exec("UPDATE registration_requests SET status='rejected' WHERE division_id='singles'");
  assert.equal((await f.register("singles",solo("0912345678"))).status,201);
});

test("a full division queues new requests and reports remaining places",async()=>{
  const f=await fixture();
  f.db.exec("UPDATE divisions SET registration_max_teams=1 WHERE id='singles'");
  const info=async()=>(await f.call("/api/public/tournaments/own/registration")).data.divisions.find(d=>d.id==="singles");
  assert.equal((await info()).remaining,1);
  assert.equal((await f.register("singles",solo("0900000021"))).data.status,"pending");
  f.db.exec("INSERT INTO registrations(id,division_id,status) VALUES('r1','singles','approved')");
  assert.equal((await f.register("singles",solo("0900000022"))).data.status,"waitlist");
  assert.equal((await info()).remaining,0);
  assert.equal((await info()).open,true);
});

test("rate limits answer 429 with Retry-After and the honeypot writes nothing",async()=>{
  const f=await fixture();
  const trap=await f.register("singles",solo("0900000030","Bot",{website:"http://spam.invalid"}));
  assert.equal(trap.status,201);assert.match(trap.data.statusToken,/^[0-9a-f]{48}$/);
  assert.equal(f.count("registration_requests"),0);
  for(let i=0;i<RATE_LIMIT;i++)assert.equal((await f.register("singles",solo("09000003"+String(i).padStart(2,"0")))).status,201);
  const limited=await f.register("singles",solo("0900000039"));
  assert.equal(limited.status,429);assert.equal(limited.data.error,"RATE_LIMITED");
  const wait=Number(limited.headers.get("Retry-After"));assert.ok(wait>0&&wait<=600);
  assert.equal((await f.register("singles",solo("0900000039"),{ip:"203.0.113.2"})).status,201);
  f.db.prepare("UPDATE registration_requests SET created_at=?").run(new Date(Date.now()-11*60000).toISOString());
  assert.equal((await f.register("singles",solo("0900000040"))).status,201);
  const insert=f.db.prepare("INSERT INTO registration_requests(id,division_id,members,contact_name,contact_phone,status_token_hash,created_at,updated_at) VALUES(?,'mixed','[]','x',?,?,'2000-01-01','2000-01-01')");
  for(let i=0;i<PENDING_LIMIT;i++)insert.run("q"+i,"p"+i,"h"+i);
  const full=await f.register("mixed",form([member("Một Nam"),member("Một Nữ","female")],"0900000041"),{ip:"203.0.113.3"});
  assert.equal(full.status,429);assert.equal(full.data.error,"DIVISION_QUEUE_FULL");assert.ok(full.headers.get("Retry-After"));
});

test("the secret code shows a masked status; wrong codes look alike",async()=>{
  const f=await fixture();
  const {data:{statusToken}}=await f.register("singles",solo("0900000123","Vận Động Viên A",{note:"ghi chú riêng"}));
  const view=await f.call("/api/public/registrations/status",{token:statusToken});
  assert.equal(view.status,200);
  assert.equal(view.data.status,"pending");assert.equal(view.data.contactPhone,"09xx xxx 123");
  assert.deepEqual(view.data.members,["Vận Động Viên A"]);
  assert.equal(view.data.tournament.name,"Giải của tôi");assert.equal(view.data.divisionName,"Đơn");
  assert.equal(view.data.registrationNote,"Chuyển khoản <b>thử</b>");assert.equal(view.data.paymentStatus,"unpaid");
  assert.doesNotMatch(view.text,/0900000123|Người Liên Hệ|ghi chú riêng/);
  const wrong=["0".repeat(48),"abc",undefined,123,statusToken.toUpperCase()];
  const answers=new Set();
  for(const token of wrong)for(const action of ["status","cancel"]){
    const r=await f.call("/api/public/registrations/"+action,{token});
    assert.equal(r.status,404);answers.add(r.text);
  }
  assert.equal(answers.size,1);
  // The code is only accepted in a POST body.
  assert.equal((await f.call("/api/public/registrations/status?token="+statusToken)).status,404);
});

test("a player can cancel while waiting, but not after approval",async()=>{
  const f=await fixture();
  const first=(await f.register("singles",solo("0900000051"))).data.statusToken;
  const cancelled=await f.call("/api/public/registrations/cancel",{token:first});
  assert.equal(cancelled.status,200);assert.equal(cancelled.data.status,"cancelled");
  assert.equal((await f.call("/api/public/registrations/cancel",{token:first})).data.error,"CANNOT_CANCEL");
  const second=(await f.register("singles",solo("0900000051"))).data.statusToken;
  f.db.exec("INSERT INTO registrations(id,division_id,status,payment_status) VALUES('r1','singles','approved','paid');UPDATE registration_requests SET status='approved',registration_id='r1' WHERE status='pending'");
  const refused=await f.call("/api/public/registrations/cancel",{token:second});
  assert.equal(refused.status,409);assert.equal(refused.data.error,"CONTACT_ORGANIZER");assert.equal(refused.data.contactName,"BTC Thử");
  const view=(await f.call("/api/public/registrations/status",{token:second})).data;
  assert.equal(view.status,"approved");assert.equal(view.paymentStatus,"paid");assert.equal(view.canCancel,false);
  // Once the organizer removes the registration the phone may apply again.
  f.db.exec("DELETE FROM registrations WHERE id='r1'");
  assert.equal((await f.call("/api/public/registrations/status",{token:second})).data.status,"cancelled");
  assert.equal((await f.register("singles",solo("0900000051"))).status,201);
});
