// Stale tournaments: "Kết thúc giải", "Trận treo" (enter result / cancel with
// reason, audited) and the public "Đã diễn ra" / LIVE filtering.
import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import {accountFixture} from "./helpers/accounts-fixture.mjs";
import {isStaleLive,parseDbTime} from "../src/stale.js";
import {isPastEvent} from "../src/state.js";

const recent=()=>new Date(Date.now()-10*60000).toISOString();
async function fixture(){
  const f=await accountFixture();
  f.env.ROOMS={idFromName:x=>x,get:()=>({fetch:async()=>new Response(null,{status:204})})};
  // Mirrors production on 2026-12: a tournament of 11/10 left "open" with a
  // pool match frozen at 2-2 since tournament day.
  f.db.exec(`UPDATE tournaments SET status='registration',public_visible=1,start_at='2026-10-11T01:00:00.000Z' WHERE id='own';
    UPDATE tournaments SET status='live',public_visible=1,start_at='2026-10-15T01:00:00.000Z' WHERE id='other';
    INSERT INTO divisions(id,tournament_id,name,best_of,points_to_win,win_by_two) VALUES('d','own','Đôi nam',1,11,1),('od','other','Đôi khác',1,11,1);
    INSERT INTO teams(id,division_id,name,status) VALUES('a','d','Đội A','active'),('b','d','Đội B','active'),('c','d','Đội C','active'),('e','d','Đội E','active'),('oa','od','Khác A','active'),('ob','od','Khác B','active');
    INSERT INTO players(id,full_name,phone,rating) VALUES('pa','VĐV A',null,3),('pc','VĐV C',null,3);
    INSERT INTO team_players(team_id,player_id) VALUES('a','pa'),('c','pc');
    INSERT INTO courts(id,tournament_id,name) VALUES('c1','own','Sân 1'),('c2','own','Sân 2'),('oc','other','Sân khác');
    INSERT INTO matches(id,division_id,team_a_id,team_b_id,court_id,stage,status,court_state,current_score_a,current_score_b,started_at,created_at,version)
      VALUES('stale','d','a','b','c1','Bảng A','live','live',2,2,'2026-10-11T02:00:00.000Z','2026-10-10 10:00:00',5),
            ('fresh','d','c','e','c2','Bảng A','live','live',1,0,'${recent()}','2026-10-10 10:00:00',2),
            ('waiting','d','a','c',NULL,'Bảng A','scheduled','scheduled',0,0,NULL,'2026-10-10 10:00:00',1),
            ('other-stale','od','oa','ob','oc','Bảng A','live','live',3,1,'2026-10-15T02:00:00.000Z','2026-10-14 10:00:00',3);
    INSERT INTO score_events(match_id,actor_user_id,event_type,payload,match_version,created_at)
      VALUES('stale','admin','POINT','{}',5,'2026-10-11 02:40:00'),('fresh','admin','POINT','{}',2,datetime('now','-5 minutes')),('other-stale','admin','POINT','{}',3,'2026-10-15 02:10:00');`);
  return f;
}
const auditRows=(f,id)=>f.db.prepare("SELECT action,reason FROM audit_logs WHERE entity_id=? ORDER BY id").all(id);

test("stale rule: live with no score event for 6 hours; D1 timestamps parse as UTC",()=>{
  assert.equal(parseDbTime("2026-10-11 02:40:00"),Date.parse("2026-10-11T02:40:00Z"));
  const now=Date.parse("2026-10-11T08:40:00Z");
  assert.equal(isStaleLive({status:"live",last_event_at:"2026-10-11 02:40:00"},now),true,"exactly 6h");
  assert.equal(isStaleLive({status:"live",last_event_at:"2026-10-11 02:41:00"},now),false,"5h59");
  assert.equal(isStaleLive({status:"live",last_event_at:"2026-10-11 02:00:00",started_at:"2026-10-11T08:00:00Z"},now),false,"latest activity wins");
  assert.equal(isStaleLive({status:"scheduled",last_event_at:"2026-10-01 00:00:00"},now),false,"only live matches");
  assert.equal(isStaleLive({status:"live"},now),false,"unknown activity is never stale");
});

test("tournament past its date and not finished is a past event in Vietnam time",()=>{
  const now=Date.parse("2026-10-11T18:00:00Z");// 01:00 on 12/10 in Vietnam
  assert.equal(isPastEvent({status:"registration",start_at:"2026-10-11T01:00:00Z"},now),true);
  assert.equal(isPastEvent({status:"live",start_at:"2026-10-11T16:30:00Z"},now),true,"23:30 on 11/10 VN is yesterday at 01:00 on 12/10");
  assert.equal(isPastEvent({status:"live",start_at:"2026-10-11T17:30:00Z"},now),false,"00:30 on 12/10 VN is today");
  assert.equal(isPastEvent({status:"live",start_at:"2026-10-11T01:00:00Z",end_at:"2026-10-12T10:00:00Z"},now),false,"multi-day event still running");
  assert.equal(isPastEvent({status:"completed",start_at:"2026-10-01T01:00:00Z"},now),false);
  assert.equal(isPastEvent({status:"draft",start_at:null},now),false);
});

test("admin and owning organizer see stale matches; referees and other organizers do not",async()=>{
  const f=await fixture();try{
    const admin=await f.api("/api/admin/stale-matches",undefined,"GET");
    assert.equal(admin.status,200);
    assert.equal(admin.data.thresholdHours,6);
    assert.deepEqual(admin.data.matches.map(m=>m.id),["stale","other-stale"]);
    const stale=admin.data.matches[0];
    assert.equal(stale.teamA,"Đội A");assert.deepEqual(stale.score,[2,2]);assert.equal(stale.courtName,"Sân 1");
    assert.equal(stale.lastActivityAt,"2026-10-11T02:40:00.000Z");assert.ok(stale.idleHours>=6);
    const org=await f.api("/api/admin/stale-matches",undefined,"GET","organizer");
    assert.deepEqual(org.data.matches.map(m=>m.id),["stale"],"organizer only sees own tournament");
    assert.equal((await f.api("/api/admin/stale-matches?tournamentId=other",undefined,"GET","organizer")).status,403);
    assert.equal((await f.api("/api/admin/stale-matches",undefined,"GET","local")).status,403);
    const anon=await worker.fetch(new Request("https://test.invalid/api/admin/stale-matches"),f.env);
    assert.equal(anon.status,401);
  }finally{f.db.close()}
});

test("public state flags stale live matches and past tournaments, without admin fields",async()=>{
  const f=await fixture();try{
    const r=await worker.fetch(new Request("https://test.invalid/api/public/state"),f.env);
    const state=await r.json();
    const byId=Object.fromEntries(state.matches.map(m=>[m.id,m]));
    assert.equal(byId.stale.status,"live");assert.equal(byId.stale.stale,true);
    assert.equal(byId.fresh.stale,false);assert.equal(byId.waiting.stale,false);
    assert.equal(state.tournaments.find(t=>t.id==="own").pastEvent,true);
    f.db.exec("UPDATE tournaments SET status='completed' WHERE id='own'");
    const after=await (await worker.fetch(new Request("https://test.invalid/api/public/state"),f.env)).json();
    assert.equal(after.tournaments.find(t=>t.id==="own").pastEvent,false);
  }finally{f.db.close()}
});

test("cancelling a stale match needs a reason, is audited, frees the court and refuses fresh matches",async()=>{
  const f=await fixture();try{
    let r=await f.api("/api/matches/stale/stale-resolution",{action:"cancel"},"POST");
    assert.equal(r.status,400);assert.equal(r.data.error,"STALE_REASON_REQUIRED");
    r=await f.api("/api/matches/stale/stale-resolution",{action:"delete",reason:"abc"},"POST");
    assert.equal(r.data.error,"INVALID_STALE_ACTION");
    r=await f.api("/api/matches/fresh/stale-resolution",{action:"cancel",reason:"Nhầm"},"POST");
    assert.equal(r.status,409);assert.equal(r.data.error,"MATCH_NOT_STALE");
    r=await f.api("/api/matches/stale/stale-resolution",{action:"cancel",reason:"Đội B bỏ về",expectedVersion:4},"POST");
    assert.equal(r.status,409);assert.equal(r.data.error,"VERSION_CONFLICT");
    r=await f.api("/api/matches/stale/stale-resolution",{action:"cancel",reason:"Đội B bỏ về"},"POST","local");
    assert.equal(r.status,403,"referee cannot resolve");
    r=await f.api("/api/matches/other-stale/stale-resolution",{action:"cancel",reason:"Không phải giải của tôi"},"POST","organizer");
    assert.equal(r.status,403,"organizer scope");
    assert.equal(f.db.prepare("SELECT status FROM matches WHERE id='other-stale'").get().status,"live");
    r=await f.api("/api/matches/stale/stale-resolution",{action:"cancel",reason:"  Đội B bỏ về   sau set 1 ",expectedVersion:5},"POST","organizer");
    assert.equal(r.status,200,JSON.stringify(r.data));
    const row=f.db.prepare("SELECT status,court_state,version,current_score_a,current_score_b FROM matches WHERE id='stale'").get();
    assert.deepEqual({...row},{status:"cancelled",court_state:"done",version:6,current_score_a:2,current_score_b:2},"score history kept");
    assert.deepEqual(auditRows(f,"stale").map(x=>[x.action,x.reason]),[["CANCEL_MATCH","Huỷ trận treo: Đội B bỏ về sau set 1"]]);
    r=await f.api("/api/matches/stale/stale-resolution",{action:"cancel",reason:"lần hai"},"POST");
    assert.equal(r.data.error,"MATCH_NOT_STALE","second cancel is refused");
  }finally{f.db.close()}
});

test("entering a stale match result uses the scoring engine and is audited with the reason",async()=>{
  const f=await fixture();try{
    let r=await f.api("/api/matches/stale/stale-resolution",{action:"result",sets:[[11,12]],reason:"BTC xác nhận"},"POST");
    assert.equal(r.status,400,"invalid set rejected by the same rules as referees");
    assert.equal(f.db.prepare("SELECT status FROM matches WHERE id='stale'").get().status,"live");
    r=await f.api("/api/matches/stale/stale-resolution",{action:"result",sets:[[11,7]],reason:"Trọng tài báo kết quả 11-7"},"POST");
    assert.equal(r.status,200,JSON.stringify(r.data));
    assert.equal(r.data.match.winner,"a");
    const row=f.db.prepare("SELECT status,winner_team_id FROM matches WHERE id='stale'").get();
    assert.deepEqual({...row},{status:"completed",winner_team_id:"a"});
    assert.deepEqual(f.db.prepare("SELECT score_a,score_b FROM match_sets WHERE match_id='stale'").all().map(s=>[s.score_a,s.score_b]),[[11,7]]);
    const actions=auditRows(f,"stale");
    assert.deepEqual(actions.map(x=>x.action),["QUICK_SCORE","STALE_RESULT"]);
    assert.equal(actions[1].reason,"Nhập kết quả trận treo: Trọng tài báo kết quả 11-7");
  }finally{f.db.close()}
});

test("finish tournament: confirm live matches first, audited, idempotent and scoped",async()=>{
  const f=await fixture();try{
    let r=await f.api("/api/tournaments/own/finish",{},"POST");
    assert.equal(r.status,409);assert.equal(r.data.error,"TOURNAMENT_HAS_LIVE_MATCHES");assert.equal(r.data.detail.live,2);
    assert.equal((await f.api("/api/tournaments/own/finish",{},"POST","local")).status,403);
    assert.equal((await f.api("/api/tournaments/other/finish",{},"POST","organizer")).status,403);
    f.db.exec("UPDATE matches SET status='completed',winner_team_id='c' WHERE id='fresh'");
    r=await f.api("/api/matches/stale/stale-resolution",{action:"cancel",reason:"Không xác minh được"},"POST");
    assert.equal(r.status,200);
    r=await f.api("/api/tournaments/own/finish",{reason:"Chủ giải xác nhận đã xong"},"POST","organizer");
    assert.equal(r.status,200,JSON.stringify(r.data));
    assert.deepEqual(r.data,{ok:true,status:"completed",completed:1,unplayed:1});
    const t=f.db.prepare("SELECT status,start_at FROM tournaments WHERE id='own'").get();
    assert.deepEqual({...t},{status:"completed",start_at:"2026-10-11T01:00:00.000Z"});
    const log=auditRows(f,"own");
    assert.deepEqual(log.map(x=>[x.action,x.reason]),[["FINISH_TOURNAMENT","Chủ giải xác nhận đã xong"]]);
    assert.equal(f.db.prepare("SELECT status FROM matches WHERE id='waiting'").get().status,"scheduled","unplayed matches are left untouched");
    r=await f.api("/api/tournaments/own/finish",{},"POST");
    assert.equal(r.status,409);assert.equal(r.data.error,"TOURNAMENT_ALREADY_COMPLETED");
  }finally{f.db.close()}
});

test("public player profile marks a stale live match as stale and a fresh one as live",async()=>{
  const f=await fixture();try{
    const get=async id=>(await worker.fetch(new Request("https://test.invalid/api/public/players/"+id),f.env)).json();
    const a=Object.fromEntries((await get("pa")).matches.map(m=>[m.id,m]));
    assert.equal(a.stale.status,"live");assert.equal(a.stale.stale,true,"frozen since tournament day");
    assert.equal(a.waiting.stale,false);
    const c=Object.fromEntries((await get("pc")).matches.map(m=>[m.id,m]));
    assert.equal(c.fresh.status,"live");assert.equal(c.fresh.stale,false,"scored five minutes ago");
    assert.ok(!("last_event_at" in a.stale)&&!("lastEventAt" in a.stale),"no internal timing fields");
  }finally{f.db.close()}
});
