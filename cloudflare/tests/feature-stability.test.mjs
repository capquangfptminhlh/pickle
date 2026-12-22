// Step-4 feature review regressions (docs/ON_DINH_TINH_NANG.md). Each test here
// failed on the code before its fix.
import test from "node:test";
import assert from "node:assert/strict";
import {accountFixture} from "./helpers/accounts-fixture.mjs";

async function fixture(){
  const f=await accountFixture();
  f.env.ROOMS={idFromName:x=>x,get:()=>({fetch:async()=>new Response(null,{status:204})})};
  f.db.exec(`INSERT INTO divisions(id,tournament_id,name,best_of,points_to_win,win_by_two) VALUES('d','own','Đôi nam',1,11,1);
    INSERT INTO teams(id,division_id,name,status) VALUES('a','d','A','active'),('b','d','B','active'),('c','d','C','active'),('e','d','E','active');
    INSERT INTO courts(id,tournament_id,name,sort_order) VALUES('c1','own','Sân 1',1),('c2','own','Sân 2',2),('c3','own','Sân 3',3);`);
  return f;
}

test("a court with a live or called match cannot be deleted (admin 'số sân' shrink must not orphan a match)",async()=>{
  const f=await fixture();try{
    f.db.exec(`INSERT INTO matches(id,division_id,team_a_id,team_b_id,court_id,stage,status,current_score_a,current_score_b) VALUES('m1','d','a','b','c1','Bảng A','live',5,3);
      INSERT INTO matches(id,division_id,team_a_id,team_b_id,court_id,stage,status,court_state) VALUES('m2','d','c','e','c2','Bảng A','scheduled','called');`);
    let r=await f.api("/api/courts/c1",undefined,"DELETE","organizer");
    assert.equal(r.status,409,JSON.stringify(r.data));assert.equal(r.data.error,"COURT_IN_USE");
    assert.equal(f.db.prepare("SELECT court_id FROM matches WHERE id='m1'").get().court_id,"c1","live match keeps its court");
    r=await f.api("/api/courts/c2",undefined,"DELETE","organizer");
    assert.equal(r.status,409,JSON.stringify(r.data));
    assert.ok(f.db.prepare("SELECT id FROM courts WHERE id='c2'").get(),"called court kept");
    // A court that only had finished matches, or none, can still be removed.
    f.db.exec("UPDATE matches SET status='completed',court_state='done' WHERE id='m2'");
    r=await f.api("/api/courts/c2",undefined,"DELETE","organizer");assert.equal(r.status,200);
    r=await f.api("/api/courts/c3",undefined,"DELETE","organizer");assert.equal(r.status,200);
  }finally{f.db.close()}
});

test("uploads with a non-multipart body and malformed media keys are client errors, not 500",async()=>{
  const f=await accountFixture();try{
    const objects=new Map();
    f.env.MEDIA={get:async k=>objects.get(k)||null,put:async(k,v)=>objects.set(k,v)};
    for(const path of ["/api/uploads/image","/api/uploads/receipt"])for(const body of [undefined,{},"[]"]){
      const r=await f.api(path,body,"POST");
      assert.equal(r.status,400,path+" "+JSON.stringify(body)+" "+JSON.stringify(r.data));assert.ok(["FILE_REQUIRED","INVALID_JSON"].includes(r.data.error),r.data.error);
    }
    for(const path of ["/api/media/","/api/media/%E0%A4%A"]){
      const r=await f.api(path,undefined,"GET");assert.equal(r.status,404,path+" "+JSON.stringify(r.data));
    }
  }finally{f.db.close()}
});

test("money and time fields are validated: registration fee, club events, court bookings",async()=>{
  const f=await fixture();try{
    f.db.exec(`INSERT INTO clubs(id,name,slug) VALUES('club','CLB','clb');
      INSERT INTO registrations(id,division_id,team_id,amount) VALUES('r1','d','a',300000);`);
    for(const amount of [-1,"abc",{}]){
      const r=await f.api("/api/registrations/r1",{amount},"PATCH");
      assert.equal(r.status,400,"amount "+JSON.stringify(amount)+" "+JSON.stringify(r.data));assert.equal(r.data.error,"INVALID_AMOUNT");
    }
    assert.equal(f.db.prepare("SELECT amount FROM registrations WHERE id='r1'").get().amount,300000,"fee unchanged");
    assert.equal((await f.api("/api/registrations/r1",{amount:0},"PATCH")).status,200,"free entry allowed");
    assert.equal((await f.api("/api/registrations/r1",{amount:null},"PATCH")).status,200,"fee can be cleared");

    const event={clubId:"club",title:"Giao lưu",startAt:"2026-12-20T08:00:00+07:00"};
    for(const bad of [{eventType:"party"},{fee:-10000},{startAt:"không phải ngày"},{maxParticipants:-3},{status:"weird"}]){
      const r=await f.api("/api/club-events",{...event,...bad},"POST");
      assert.equal(r.status,400,JSON.stringify(bad)+" "+JSON.stringify(r.data));
    }
    const created=await f.api("/api/club-events",event,"POST");assert.equal(created.status,201);
    for(const bad of [{eventType:"party"},{fee:-1},{startAt:"x"},{status:"weird"}]){
      const r=await f.api("/api/club-events/"+created.data.id,bad,"PATCH");
      assert.equal(r.status,400,"patch "+JSON.stringify(bad)+" "+JSON.stringify(r.data));
    }

    const booking={courtId:"c1",title:"Thuê sân",startAt:"2026-12-20T08:00:00+07:00",endAt:"2026-12-20T10:00:00+07:00"};
    for(const bad of [{startAt:"garbage"},{endAt:"garbage"},{courtId:"missing-court"}]){
      const r=await f.api("/api/bookings",{...booking,...bad},"POST");
      assert.ok(r.status===400||r.status===404,JSON.stringify(bad)+" "+r.status+" "+JSON.stringify(r.data));
    }
    assert.equal(f.db.prepare("SELECT COUNT(*) n FROM court_bookings").get().n,0,"nothing stored");
    const ok=await f.api("/api/bookings",booking,"POST");assert.equal(ok.status,201,JSON.stringify(ok.data));
    const r=await f.api("/api/bookings/"+ok.data.id,{endAt:"nope"},"PATCH");assert.equal(r.status,400,JSON.stringify(r.data));
  }finally{f.db.close()}
});

test("the Worker entry module exports only handlers (workerd refuses other values at startup)",async()=>{
  const mod=await import("../src/index.js");
  assert.equal(typeof mod.default?.fetch,"function");
  for(const [name,value] of Object.entries(mod)){
    if(name==="default")continue;
    // Named exports become entrypoints: only Durable Object / WorkerEntrypoint classes belong here.
    assert.ok(typeof value==="function"&&/^class\b/.test(Function.prototype.toString.call(value)),`export ${name} is not a class entrypoint`);
  }
});
