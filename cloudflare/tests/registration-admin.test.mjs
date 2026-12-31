import test from "node:test";
import assert from "node:assert/strict";
import {accountFixture} from "./helpers/accounts-fixture.mjs";
import worker from "../src/index.js";
import {signSession} from "../src/auth.js";

async function fixture(){
  const f=await accountFixture();
  f.db.exec(`UPDATE tournaments SET public_visible=1 WHERE id IN ('own','other');
    INSERT INTO app_users(id,email,display_name,role,password_hash) VALUES('org2','org2@test.vn','Org 2','organizer','x'),('finance','fin@test.vn','Fin','finance','x'),('club','club@test.vn','Club','club_manager','x');
    INSERT INTO divisions(id,tournament_id,name,event_type) VALUES('doubles','own','Đôi','doubles'),('foreign-div','other','Khác','singles');
    INSERT INTO players(id,full_name,gender,rating,phone) VALUES('old','Nguyễn Văn Cũ','male',4.2,'0900000999'),('near','Nguyen Van Cu','male',3.1,''),('far','Trần Thị Xa','female',3,'');`);
  for(const id of ["org2","finance","club"])f.tokens[id]=await signSession(f.env,f.db.prepare("SELECT * FROM app_users WHERE id=?").get(id));
  f.call=async(path,body,method="GET",actor="organizer")=>{
    const response=await worker.fetch(new Request("https://test.invalid"+path,{method,headers:{"Content-Type":"application/json","CF-Connecting-IP":"203.0.113.9",...(actor?{Authorization:"Bearer "+f.tokens[actor]}:{})},
      ...(body===undefined?{}:{body:JSON.stringify(body)})}),f.env);
    const text=await response.text();
    return {status:response.status,text,data:JSON.parse(text)};
  };
  f.open=()=>f.call("/api/divisions/doubles/registration-settings",{open:true},"PATCH");
  f.apply=async(names,phone="0900000101",extra={})=>{
    const r=await f.call("/api/public/divisions/doubles/register",{members:names.map(fullName=>({fullName,gender:"male"})),contactName:"Liên Hệ Thử",contactPhone:phone,consent:true,...extra},"POST",null);
    assert.equal(r.status,201,r.text);
    return {token:r.data.statusToken,id:f.db.prepare("SELECT id FROM registration_requests WHERE contact_phone=? ORDER BY rowid DESC").get(phone).id};
  };
  f.counts=()=>Object.fromEntries(["players","teams","team_players","registrations","clubs"].map(t=>[t,Number(f.db.prepare("SELECT COUNT(*) AS n FROM "+t).get().n)]));
  f.approve=(id,members,actor="organizer",extra={})=>f.call("/api/registration-requests/"+id+"/approve",{members,...extra},"POST",actor);
  f.status=async token=>(await f.call("/api/public/registrations/status",{token},"POST",null)).data;
  return f;
}
const create={create:true};

test("organizer opens registration with deadline in Vietnam time and a note",async()=>{
  const f=await fixture();
  const r=await f.call("/api/divisions/doubles/registration-settings",{open:true,deadline:"2099-05-01T18:00",maxTeams:8},"PATCH");
  assert.equal(r.status,200,r.text);
  const d=r.data.divisions.find(x=>x.id==="doubles");
  assert.deepEqual([d.open,d.deadline,d.maxTeams],[true,"2099-05-01T11:00:00.000Z",8]);
  const note=await f.call("/api/tournaments/own/registration-settings",{registrationNote:"Nộp phí cho BTC"},"PATCH");
  assert.equal(note.data.registrationNote,"Nộp phí cho BTC");
  const fee=await f.call("/api/tournaments/own/registration-settings",{entryFee:"  200.000đ /  đội "},"PATCH");
  assert.equal(fee.data.entryFee,"200.000đ / đội");
  assert.equal(fee.data.registrationNote,"Nộp phí cho BTC","saving the fee keeps the note");
  assert.equal((await f.call("/api/tournaments/own/registration-settings",{entryFee:"x".repeat(121)},"PATCH")).data.error,"TEXT_TOO_LONG");
  assert.equal((await f.call("/api/divisions/doubles/registration-settings",{maxTeams:0},"PATCH")).data.error,"INVALID_MAX_TEAMS");
  assert.equal((await f.call("/api/divisions/doubles/registration-settings",{deadline:"mai"},"PATCH")).data.error,"INVALID_DEADLINE");
  const cleared=await f.call("/api/divisions/doubles/registration-settings",{open:false,deadline:null,maxTeams:null},"PATCH");
  assert.equal(cleared.data.divisions[0].open,false);
  assert.ok(f.db.prepare("SELECT 1 FROM audit_logs WHERE action='OPEN_REGISTRATION'").get());
  assert.ok(f.db.prepare("SELECT 1 FROM audit_logs WHERE action='CLOSE_REGISTRATION'").get());
});

test("only super_admin and the tournament's organizer see requests or act on them",async()=>{
  const f=await fixture();await f.open();
  const {id}=await f.apply(["Người Một","Người Hai"]);
  for(const actor of [null,"org2","finance","club","local"]){
    const list=await f.call("/api/registration-requests",undefined,"GET",actor);
    assert.doesNotMatch(list.text,/0900000101|Liên Hệ Thử/,String(actor));
    if(actor!=="org2")assert.ok([401,403].includes(list.status),actor+" "+list.status);
    for(const [path,method,body] of [["/candidates","GET"],["/approve","POST",{members:[create,create]}],["/reject","POST",{reason:"x"}],["/status","PATCH",{status:"waitlist"}],["","DELETE"]]){
      const r=await f.call("/api/registration-requests/"+id+path,body,method,actor);
      assert.ok([401,403].includes(r.status),actor+" "+method+path+" "+r.status);
    }
    assert.ok([401,403].includes((await f.call("/api/divisions/doubles/registration-settings",{open:false},"PATCH",actor)).status));
    assert.ok([401,403].includes((await f.call("/api/tournaments/own/registration-settings",undefined,"GET",actor)).status));
  }
  assert.equal(f.db.prepare("SELECT status FROM registration_requests").get().status,"pending");
  for(const actor of ["organizer","admin"]){
    const list=await f.call("/api/registration-requests",undefined,"GET",actor);
    assert.equal(list.data.counts.pending,1);assert.equal(list.data.requests[0].contactPhone,"0900000101");
  }
});

test("approval links old profiles, creates new ones and publishes the team",async()=>{
  const f=await fixture();await f.open();
  const {id,token}=await f.apply(["Nguyễn Văn Cũ","Người Mới Tinh"],"0900000101",{clubName:"CLB Thử"});
  const suggestions=(await f.call("/api/registration-requests/"+id+"/candidates")).data.members;
  assert.deepEqual(suggestions[0].map(p=>p.id),["old","near"]);
  assert.equal(suggestions[0][0].rating,4.2);assert.deepEqual(suggestions[1],[]);
  assert.doesNotMatch(JSON.stringify(suggestions),/0900000999/);
  assert.equal((await f.approve(id,[{playerId:"old"}])).data.error,"MEMBER_CHOICE_REQUIRED");
  assert.equal((await f.approve(id,[{playerId:"old"},{}])).data.error,"MEMBER_CHOICE_REQUIRED");
  const r=await f.approve(id,[{playerId:"old"},create]);
  assert.equal(r.status,201,r.text);assert.deepEqual(r.data.warnings,[]);
  const created=f.db.prepare("SELECT * FROM players WHERE id=?").get(r.data.playerIds[1]);
  assert.equal(created.full_name,"Người Mới Tinh");assert.equal(created.phone,"");assert.equal(created.created_by_user_id,"organizer");
  assert.equal(f.db.prepare("SELECT phone FROM players WHERE id='old'").get().phone,"0900000999");
  assert.equal(f.db.prepare("SELECT name FROM teams WHERE id=?").get(r.data.teamId).name,"Nguyễn Văn Cũ / Người Mới Tinh");
  assert.equal(f.db.prepare("SELECT status FROM registrations WHERE id=?").get(r.data.registrationId).status,"approved");
  const state=await f.call("/api/public/state",undefined,"GET",null);
  assert.ok(state.data.teams.some(t=>t.id===r.data.teamId));
  assert.doesNotMatch(state.text,/0900000101|Liên Hệ Thử/);
  assert.equal((await f.status(token)).status,"approved");
  assert.doesNotMatch(JSON.stringify(f.db.prepare("SELECT * FROM audit_logs").all()),/0900000101|Liên Hệ Thử/);
  assert.equal((await f.approve(id,[create,create])).data.error,"REQUEST_NOT_PENDING");
  assert.equal((await f.call("/api/registration-requests/"+id,undefined,"DELETE")).data.error,"REQUEST_IN_USE");
});

test("roster violations write nothing",async()=>{
  const f=await fixture();await f.open();
  const first=await f.apply(["Nguyễn Văn Cũ","Bạn Đôi"]);
  assert.equal((await f.approve(first.id,[{playerId:"old"},create])).status,201);
  const second=await f.apply(["Nguyễn Văn Cũ","Bạn Khác"],"0900000102",{clubName:"CLB Chưa Có"});
  const before=f.counts();
  for(const [members,code] of [
    [[{playerId:"old"},create],"PLAYER_ALREADY_IN_DIVISION"],
    [[{playerId:"ghost"},create],"PLAYER_NOT_FOUND"],
    [[{playerId:"far"},{playerId:"far"}],"DUPLICATE_PLAYER_SELECTION"]
  ]){
    const r=await f.approve(second.id,members);
    assert.equal(r.data.error,code,r.text);
  }
  assert.deepEqual(f.counts(),before);
  assert.equal(f.db.prepare("SELECT status FROM registration_requests WHERE id=?").get(second.id).status,"pending");
  // A failure in the middle of the batch (after players were inserted) rolls everything back.
  const batch=f.env.DB.batch.bind(f.env.DB);
  f.env.DB.batch=statements=>batch([...statements.slice(0,-1),f.env.DB.prepare("INSERT INTO teams(id) VALUES('boom')")]);
  assert.equal((await f.approve(second.id,[create,create])).status,500);
  f.env.DB.batch=batch;
  assert.deepEqual(f.counts(),before);
  assert.equal(f.db.prepare("SELECT status FROM registration_requests WHERE id=?").get(second.id).status,"pending");
});

test("two approvals at once succeed only once; a cancelled request cannot be approved",async()=>{
  const f=await fixture();await f.open();
  const {id}=await f.apply(["Một Người","Hai Người"]);
  const [a,b]=await Promise.all([f.approve(id,[create,create]),f.approve(id,[create,create],"admin")]);
  assert.deepEqual([a.status,b.status].sort(),[201,409]);
  assert.equal([a,b].find(r=>r.status===409).data.error,"REQUEST_NOT_PENDING");
  const counts=f.counts();
  assert.deepEqual([counts.teams,counts.registrations,counts.team_players],[1,1,2]);
  const later=await f.apply(["Ba Người","Bốn Người"],"0900000103");
  const batch=f.env.DB.batch.bind(f.env.DB);
  f.env.DB.batch=statements=>{f.db.prepare("UPDATE registration_requests SET status='cancelled' WHERE id=?").run(later.id);return batch(statements)};
  assert.equal((await f.approve(later.id,[create,create])).data.error,"REQUEST_NOT_PENDING");
  f.env.DB.batch=batch;
  assert.deepEqual(f.counts(),counts);
});

test("reject with reason, move to waitlist and back, delete, warnings",async()=>{
  const f=await fixture();await f.open();
  const {id,token}=await f.apply(["Một Người","Hai Người"]);
  const move=status=>f.call("/api/registration-requests/"+id+"/status",{status},"PATCH");
  assert.equal((await move("waitlist")).status,200);assert.equal((await f.status(token)).status,"waitlist");
  assert.equal((await move("pending")).status,200);
  assert.equal((await move("approved")).status,400);
  const reject=body=>f.call("/api/registration-requests/"+id+"/reject",body,"POST");
  assert.equal((await reject({})).data.error,"REASON_REQUIRED");
  assert.equal((await reject({reason:"Chưa đúng trình độ"})).status,200);
  const view=await f.status(token);
  assert.equal(view.status,"rejected");assert.equal(view.rejectReason,"Chưa đúng trình độ");
  assert.equal((await move("pending")).data.error,"REQUEST_NOT_PENDING");
  assert.equal((await f.call("/api/registration-requests/"+id,undefined,"DELETE")).status,200);
  assert.equal((await f.call("/api/registration-requests")).data.requests.length,0);
  f.db.exec("INSERT INTO teams(id,division_id,name,group_code) VALUES('seeded','doubles','Sẵn','A');INSERT INTO registrations(id,division_id,team_id,status) VALUES('r0','doubles','seeded','approved');UPDATE divisions SET registration_max_teams=1 WHERE id='doubles'");
  const full=await f.apply(["Ba Người","Bốn Người"],"0900000104");
  const item=(await f.call("/api/registration-requests")).data.requests[0];
  assert.deepEqual([item.status,item.divisionDrawn,item.divisionFull],["waitlist",true,true]);
  const r=await f.approve(full.id,[create,create]);
  assert.deepEqual(r.data.warnings,["DIVISION_ALREADY_DRAWN","OVER_CAPACITY"]);
  assert.equal(f.db.prepare("SELECT group_code FROM teams WHERE id=?").get(r.data.teamId).group_code,null);
});
