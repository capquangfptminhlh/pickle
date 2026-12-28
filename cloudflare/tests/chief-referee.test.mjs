// Trọng tài chính: tài khoản con gắn với một giải, chỉ được nhập danh sách VĐV, chia cặp và quay chia bảng của giải đó.
import test from "node:test";
import assert from "node:assert/strict";
import {accountFixture} from "./helpers/accounts-fixture.mjs";
import {signSession} from "../src/auth.js";

async function fixture(){
  const f=await accountFixture();
  f.db.exec(`
    INSERT INTO app_users(id,email,display_name,role,password_hash,tournament_id_scope,chief_referee) VALUES
      ('chief','chief@test.vn','Trọng tài chính','referee','unused','own',1),
      ('chief-other','chief2@test.vn','Chính giải khác','referee','unused','other',1);
    INSERT INTO divisions(id,tournament_id,name,event_type,format) VALUES
      ('d-own','own','Đôi nam','doubles','pool_to_knockout'),('d-other','other','Đôi khác','doubles','pool_to_knockout');
    INSERT INTO courts(id,tournament_id,name) VALUES('court-own','own','Sân 1'),('court-other','other','Sân 9');
    INSERT INTO players(id,full_name,gender,rating,skill_level,phone,active) VALUES
      ('p1','Nguyễn Một','male',4.5,'A',' 0901',1),('p2','Trần Hai','male',4.0,'B+','0902',1),
      ('p3','Lê Ba','male',3.5,'B','0903',1),('p4','Phạm Bốn','male',3.0,'C+','0904',1),
      ('px','Người Ngoài','male',3.0,'B','0999',1);
    INSERT INTO teams(id,division_id,name) VALUES('t-other','d-other','Đội giải khác');
    INSERT INTO team_players(team_id,player_id,slot_no) VALUES('t-other','px',1);
  `);
  for(const id of ["chief","chief-other"])f.tokens[id]=await signSession(f.env,f.db.prepare("SELECT * FROM app_users WHERE id=?").get(id));
  return f;
}
const count=(f,sql)=>f.db.prepare(sql).get().n;

test("phiên đăng nhập cho biết tài khoản là trọng tài chính",async()=>{
  const f=await fixture();try{
    const chief=await f.api("/api/auth/me",undefined,"GET","chief");assert.equal(chief.status,200);
    assert.equal(chief.data.user.chief,true);assert.equal(chief.data.user.role,"referee");assert.equal(chief.data.user.tournamentScope,"own");
    const plain=await f.api("/api/auth/me",undefined,"GET","local");assert.equal(plain.data.user.chief,false);
    const admin=await f.api("/api/auth/me",undefined,"GET","admin");assert.equal(admin.data.user.chief,false);
  }finally{f.db.close()}
});

test("trọng tài chính nhập VĐV và lập đội trong giải được giao",async()=>{
  const f=await fixture();try{
    const player=await f.api("/api/players",{fullName:"VĐV Mới",gender:"male",skillLevel:"B",phone:"0911"},"POST","chief");
    assert.equal(player.status,201,JSON.stringify(player.data));
    assert.equal(f.db.prepare("SELECT created_by_user_id FROM players WHERE id=?").get(player.data.id).created_by_user_id,"chief");
    const team=await f.api("/api/divisions/d-own/teams",{playerIds:["p1","p2"]},"POST","chief");
    assert.equal(team.status,201,JSON.stringify(team.data));
    const rename=await f.api("/api/teams/"+team.data.id,{name:"Đội đổi tên"},"PATCH","chief");assert.equal(rename.status,200,JSON.stringify(rename.data));
    const edit=await f.api("/api/players/"+player.data.id,{fullName:"VĐV Mới Sửa",phone:"0912",skillLevel:"A"},"PATCH","chief");
    assert.equal(edit.status,200,JSON.stringify(edit.data));assert.equal(edit.data.phone,"0912");assert.equal(edit.data.skill_level,"A");
  }finally{f.db.close()}
});

test("trọng tài chính không khoá được hồ sơ VĐV và không sửa được rating",async()=>{
  const f=await fixture();try{
    const player=await f.api("/api/players",{fullName:"VĐV Giữ Nguyên",gender:"male",skillLevel:"B"},"POST","chief");
    assert.equal(player.status,201,JSON.stringify(player.data));
    const before=f.db.prepare("SELECT rating,active FROM players WHERE id=?").get(player.data.id);
    const edit=await f.api("/api/players/"+player.data.id,{fullName:"VĐV Giữ Nguyên",active:false,rating:before.rating+1},"PATCH","chief");
    assert.ok([200,403].includes(edit.status),JSON.stringify(edit.data));
    const after=f.db.prepare("SELECT rating,active FROM players WHERE id=?").get(player.data.id);
    assert.equal(after.active,1,"trọng tài chính không được khoá hồ sơ");
    assert.equal(after.rating,before.rating,"trọng tài chính không được sửa rating");
  }finally{f.db.close()}
});

test("trọng tài chính chia cặp cân trình và quay chia bảng",async()=>{
  const f=await fixture();try{
    const pairs=await f.api("/api/divisions/d-own/draw-balanced-teams",{playerIds:["p1","p2","p3","p4"]},"POST","chief");
    assert.equal(pairs.status,201,JSON.stringify(pairs.data));assert.equal(pairs.data.created,2);
    f.db.exec("INSERT INTO teams(id,division_id,name) VALUES('e1','d-own','E1'),('e2','d-own','E2')");
    const options={mode:"random",groupCount:2,teamsPerGroup:2,advanceCount:1,courtIds:["court-own"]};
    const config=await f.api("/api/divisions/d-own/draw-config",options,"PUT","chief");assert.equal(config.status,200,JSON.stringify(config.data));
    const read=await f.api("/api/divisions/d-own/draw-config",undefined,"GET","chief");assert.equal(read.status,200);
    const draw=await f.api("/api/divisions/d-own/run-draw",options,"POST","chief");
    assert.ok([200,201].includes(draw.status),JSON.stringify(draw.data));
    assert.ok(count(f,"SELECT count(*) n FROM matches WHERE division_id='d-own'")>0);
    const preview=await f.api("/api/divisions/d-own/reset-draw",undefined,"GET","chief");assert.equal(preview.status,200,JSON.stringify(preview.data));
  }finally{f.db.close()}
});

test("trọng tài chính không chạm được giải khác",async()=>{
  const f=await fixture();try{
    const before=count(f,"SELECT count(*) n FROM teams WHERE division_id='d-other'");
    const calls=[
      ["/api/divisions/d-other/teams",{name:"Lạc giải"},"POST"],
      ["/api/divisions/d-other/draw-balanced-teams",{playerIds:["p1","p2"]},"POST"],
      ["/api/divisions/d-other/draw-config",{mode:"random",groupCount:2},"PUT"],
      ["/api/divisions/d-other/draw-config",undefined,"GET"],
      ["/api/divisions/d-other/run-draw",{mode:"random",groupCount:2},"POST"],
      ["/api/divisions/d-other/reset-draw",undefined,"GET"],
      ["/api/divisions/d-other/auto-seed-groups",{groupCount:2},"POST"],
      ["/api/divisions/d-other/import-teams",{rows:[{name:"X"}]},"POST"],
      ["/api/divisions/d-other/registrations",{teamId:"t-other"},"POST"],
      ["/api/teams/t-other",{name:"Đổi"},"PATCH"],
      ["/api/teams/t-other",undefined,"DELETE"],
      ["/api/teams/t-other/players",{playerId:"p1"},"POST"]
    ];
    for(const [path,body,method] of calls){
      const r=await f.api(path,body,method,"chief");
      assert.equal(r.status,403,method+" "+path+" → "+r.status+" "+JSON.stringify(r.data));
    }
    assert.equal(count(f,"SELECT count(*) n FROM teams WHERE division_id='d-other'"),before);
    assert.equal(f.db.prepare("SELECT name FROM teams WHERE id='t-other'").get().name,"Đội giải khác");
    const foreignPlayer=await f.api("/api/players/px",{fullName:"Bị sửa"},"PATCH","chief");assert.equal(foreignPlayer.status,403);
  }finally{f.db.close()}
});

test("trọng tài chính không có quyền quản lý giải, sân, tài khoản",async()=>{
  const f=await fixture();try{
    f.db.exec("INSERT INTO teams(id,division_id,name) VALUES('a1','d-own','A1'),('a2','d-own','A2')");
    const calls=[
      ["/api/tournaments",{name:"Giải tự tạo"},"POST"],
      ["/api/tournaments/own",{name:"Đổi tên giải"},"PATCH"],
      ["/api/tournaments/own",undefined,"DELETE"],
      ["/api/tournaments/own/divisions",{name:"Nội dung mới"},"POST"],
      ["/api/divisions/d-own",{name:"Đổi nội dung"},"PATCH"],
      ["/api/divisions/d-own",undefined,"DELETE"],
      ["/api/tournaments/own/courts",{name:"Sân lậu"},"POST"],
      ["/api/courts/court-own",{name:"Đổi sân"},"PATCH"],
      ["/api/courts/court-own",undefined,"DELETE"],
      ["/api/divisions/d-own/matches",{teamAId:"a1",teamBId:"a2"},"POST"],
      ["/api/divisions/d-own/reset-knockout",undefined,"GET"],
      ["/api/divisions/d-own/generate-round-robin",{},"POST"],
      ["/api/divisions/d-own/auto-schedule-courts",{},"POST"],
      ["/api/users",undefined,"GET"],
      ["/api/users/referees",undefined,"GET"],
      ["/api/users/referees",{name:"Tự cấp",username:"tucap",password:"mat-khau-dai-123",tournamentId:"own",chief:true},"POST"],
      ["/api/users/chief",{chief:true,tournamentId:"other"},"PATCH"],
      ["/api/registrations",undefined,"GET"],
      ["/api/players/p1",undefined,"DELETE"]
    ];
    for(const [path,body,method] of calls){
      const r=await f.api(path,body,method,"chief");
      assert.equal(r.status,403,method+" "+path+" → "+r.status+" "+JSON.stringify(r.data));
    }
    assert.equal(f.db.prepare("SELECT name FROM tournaments WHERE id='own'").get().name,"Giải của tôi");
    assert.equal(count(f,"SELECT count(*) n FROM matches"),0);
    assert.equal(f.db.prepare("SELECT tournament_id_scope FROM app_users WHERE id='chief'").get().tournament_id_scope,"own");
  }finally{f.db.close()}
});

test("trọng tài thường vẫn không được nhập danh sách hay quay chia bảng",async()=>{
  const f=await fixture();try{
    const calls=[
      ["/api/players",{fullName:"Lậu"},"POST"],
      ["/api/import/players",{rows:[{fullName:"Lậu"}]},"POST"],
      ["/api/divisions/d-own/teams",{name:"Lậu"},"POST"],
      ["/api/divisions/d-own/import-teams",{rows:[{name:"Lậu"}]},"POST"],
      ["/api/divisions/d-own/draw-balanced-teams",{playerIds:["p1","p2"]},"POST"],
      ["/api/divisions/d-own/draw-config",{mode:"random",groupCount:2},"PUT"],
      ["/api/divisions/d-own/run-draw",{mode:"random",groupCount:2},"POST"],
      ["/api/divisions/d-own/reset-draw",undefined,"GET"],
      ["/api/divisions/d-own/auto-seed-groups",{groupCount:2},"POST"]
    ];
    for(const [path,body,method] of calls){
      const r=await f.api(path,body,method,"local");
      assert.equal(r.status,403,method+" "+path+" → "+r.status+" "+JSON.stringify(r.data));
    }
    assert.equal(count(f,"SELECT count(*) n FROM players WHERE full_name='Lậu'"),0);
  }finally{f.db.close()}
});

test("trọng tài chính thấy cả giải được giao, không thấy giải khác, không thấy số điện thoại người ngoài",async()=>{
  const f=await fixture();try{
    f.db.exec("INSERT INTO teams(id,division_id,name) VALUES('own-team','d-own','Đội nhà');INSERT INTO team_players(team_id,player_id,slot_no) VALUES('own-team','p1',1)");
    const state=await f.api("/api/admin/state",undefined,"GET","chief");assert.equal(state.status,200);
    assert.deepEqual(state.data.tournaments.map(t=>t.id),["own"]);
    assert.deepEqual(state.data.teams.map(t=>t.id),["own-team"]);
    const players=await f.api("/api/players",undefined,"GET","chief");assert.equal(players.status,200);
    const byId=Object.fromEntries(players.data.map(p=>[p.id,p]));
    assert.ok(byId.px,"thấy tên VĐV ngoài giải để xếp vào đội");
    assert.equal(byId.px.phone,"");assert.equal(byId.p2.phone,"");
    assert.notEqual(byId.p1.phone,"");
  }finally{f.db.close()}
});

test("trọng tài chính nhập file không ghi đè hồ sơ VĐV đã có",async()=>{
  const f=await fixture();try{
    const r=await f.api("/api/import/players",{rows:[{fullName:"Nguyễn Một",rating:1,phone:"0000"},{fullName:"Tân Binh",skillLevel:"C",phone:"0977"}]},"POST","chief");
    assert.equal(r.status,201,JSON.stringify(r.data));assert.equal(r.data.created,1);assert.equal(r.data.updated,0);assert.equal(r.data.kept,1);
    const old=f.db.prepare("SELECT rating,phone FROM players WHERE id='p1'").get();assert.equal(old.rating,4.5);assert.equal(old.phone," 0901");
    assert.equal(f.db.prepare("SELECT created_by_user_id FROM players WHERE full_name='Tân Binh'").get().created_by_user_id,"chief");
  }finally{f.db.close()}
});

test("trọng tài chính không xoá được đội đã có trận",async()=>{
  const f=await fixture();try{
    f.db.exec("INSERT INTO teams(id,division_id,name) VALUES('m1','d-own','M1'),('m2','d-own','M2'),('free','d-own','Chưa có trận');INSERT INTO matches(id,division_id,team_a_id,team_b_id,status) VALUES('mm','d-own','m1','m2','scheduled')");
    const blocked=await f.api("/api/teams/m1",undefined,"DELETE","chief");assert.equal(blocked.status,409);assert.equal(blocked.data.error,"TEAM_HAS_MATCHES");
    const allowed=await f.api("/api/teams/free",undefined,"DELETE","chief");assert.equal(allowed.status,200,JSON.stringify(allowed.data));
    assert.equal(count(f,"SELECT count(*) n FROM teams WHERE id='m1'"),1);assert.equal(count(f,"SELECT count(*) n FROM teams WHERE id='free'"),0);
  }finally{f.db.close()}
});

test("quản trị cấp và thu quyền trọng tài chính; thu xong là mất quyền ngay",async()=>{
  const f=await fixture();try{
    const noScope=await f.api("/api/users/referees",{name:"Thiếu giải",username:"thieugiai",password:"mat-khau-dai-123",chief:true},"POST","admin");
    assert.equal(noScope.status,400);assert.equal(noScope.data.error,"CHIEF_TOURNAMENT_REQUIRED");
    const made=await f.api("/api/users/referees",{name:"Chính mới",username:"chinhmoi",password:"mat-khau-dai-123",tournamentId:"own",chief:true},"POST","admin");
    assert.equal(made.status,201,JSON.stringify(made.data));assert.equal(made.data.chief,true);assert.equal(made.data.role,"referee");
    const byOrganizer=await f.api("/api/users/referees",{name:"Chính của chủ giải",username:"chinhcg",password:"mat-khau-dai-123",tournamentId:"own",chief:true},"POST","organizer");
    assert.equal(byOrganizer.status,201,JSON.stringify(byOrganizer.data));assert.equal(byOrganizer.data.chief,true);
    const foreign=await f.api("/api/users/referees",{name:"Lấn giải",username:"langiai",password:"mat-khau-dai-123",tournamentId:"other",chief:true},"POST","organizer");
    assert.equal(foreign.status,403);
    const listed=await f.api("/api/users/referees",undefined,"GET","admin");
    assert.equal(listed.data.find(x=>x.id==="chief").chief,true);assert.equal(listed.data.find(x=>x.id==="local").chief,false);
    const promote=await f.api("/api/users/referees/local",{chief:true},"PATCH","admin");assert.equal(promote.status,200);assert.equal(promote.data.chief,true);
    const clearScope=await f.api("/api/users/referees/local",{tournamentId:null},"PATCH","admin");
    assert.equal(clearScope.status,400);assert.equal(clearScope.data.error,"CHIEF_TOURNAMENT_REQUIRED");
    const demote=await f.api("/api/users/referees/chief",{chief:false},"PATCH","admin");assert.equal(demote.status,200);assert.equal(demote.data.chief,false);
    const after=await f.api("/api/divisions/d-own/teams",{name:"Sau khi bị thu quyền"},"POST","chief");assert.equal(after.status,403);
    const log=f.db.prepare("SELECT after_data FROM audit_logs WHERE entity_id='chief' ORDER BY rowid DESC LIMIT 1").get();
    assert.equal(JSON.parse(log.after_data).chief,false);
  }finally{f.db.close()}
});

test("đổi vai trò sang loại khác thì cờ trọng tài chính bị xoá",async()=>{
  const f=await fixture();try{
    const r=await f.api("/api/users/chief",{role:"organizer"},"PATCH","admin");assert.equal(r.status,200,JSON.stringify(r.data));
    assert.equal(f.db.prepare("SELECT chief_referee FROM app_users WHERE id='chief'").get().chief_referee,0);
  }finally{f.db.close()}
});
