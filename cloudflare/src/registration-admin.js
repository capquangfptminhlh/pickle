// Organizer side of player self-registration: open/close per division, review
// requests, and turn an approved one into players + team + registration in one
// atomic batch. Phone numbers are returned only to super_admin and to the
// organizer of that tournament; they are never logged or audited.
import {ok,fail,bodyJson,uid,slugify,nowIso,safeJsonParse} from "./util.js";
import {authenticate} from "./auth.js";

const httpError=(code,status=400)=>Object.assign(new Error(code),{status});
const rows=async(env,sql,...args)=>(await env.DB.prepare(sql).bind(...args).all()).results||[];
const one=(env,sql,...args)=>env.DB.prepare(sql).bind(...args).first();
const changes=result=>Number(result?.meta?.changes??result?.changes??0);
const WAITING=["pending","waitlist"];
const DRAWN="EXISTS(SELECT 1 FROM matches m WHERE m.division_id=d.id AND m.status<>'cancelled') OR EXISTS(SELECT 1 FROM teams g WHERE g.division_id=d.id AND g.status='active' AND g.group_code IS NOT NULL AND g.group_code<>'')";

function auditStatement(env,user,type,id,action,after,reason=null){
  return env.DB.prepare("INSERT INTO audit_logs(actor_user_id,entity_type,entity_id,action,after_data,reason) VALUES(?,?,?,?,?,?)")
    .bind(user.id,type,id,action,JSON.stringify(after),reason);
}

// Deadlines typed in a zone-less datetime-local field are Vietnam time.
function parseDeadline(value){
  if(value===null||value==="")return null;
  const s=String(value).trim();
  const local=s.match(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(:\d{2}(?:\.\d{1,3})?)?$/);
  const t=Date.parse(local?local[1]+(local[2]||":00")+"+07:00":s);
  if(!/^\d{4}-\d{2}-\d{2}T/.test(s)||!Number.isFinite(t))throw httpError("INVALID_DEADLINE");
  return new Date(t).toISOString();
}

async function settings(env,tournamentId){
  const t=await one(env,"SELECT id,name,public_visible,status,registration_note,entry_fee FROM tournaments WHERE id=?",tournamentId);
  if(!t)throw httpError("NOT_FOUND",404);
  const divisions=await rows(env,"SELECT id,name,event_type,active,registration_open,registration_deadline,registration_max_teams,(SELECT COUNT(*) FROM registrations r WHERE r.division_id=divisions.id AND r.status='approved') AS approved FROM divisions WHERE tournament_id=? ORDER BY rowid",t.id);
  return {
    tournamentId:t.id,name:t.name,publicVisible:Boolean(t.public_visible),status:t.status,registrationNote:t.registration_note||"",entryFee:t.entry_fee||"",
    divisions:divisions.map(d=>({id:d.id,name:d.name,eventType:d.event_type,active:Boolean(d.active),open:Boolean(d.registration_open),
      deadline:d.registration_deadline||null,maxTeams:d.registration_max_teams??null,approved:Number(d.approved)}))
  };
}

// Same names, then names sharing the given name; accents and case are ignored.
export function similarity(a,b){
  const x=slugify(a),y=slugify(b);
  if(String(a).normalize("NFC").toLocaleLowerCase("vi")===String(b).normalize("NFC").toLocaleLowerCase("vi"))return 100;
  if(x===y)return 90;
  const p=x.split("-"),q=y.split("-"),shared=p.filter(word=>q.includes(word)).length;
  const sameGivenName=p.at(-1)===q.at(-1);
  if(!sameGivenName&&shared<2)return 0;
  return Math.round(60*shared/Math.max(p.length,q.length))+(sameGivenName?20:0);
}

async function listRequests(env,user){
  const scoped=user.role==="organizer";
  const data=await rows(env,
    "SELECT q.id,q.division_id,q.members,q.contact_name,q.contact_phone,q.club_name,q.note,q.status,q.reject_reason,q.created_at,q.reviewed_at,q.registration_id,"+
    "r.status AS registration_status,r.payment_status,d.name AS division_name,d.event_type,d.registration_max_teams,"+
    "(SELECT COUNT(*) FROM registrations x WHERE x.division_id=d.id AND x.status='approved') AS approved_count,("+DRAWN+") AS drawn,"+
    "t.id AS tournament_id,t.name AS tournament_name,u.display_name AS reviewer "+
    "FROM registration_requests q JOIN divisions d ON d.id=q.division_id JOIN tournaments t ON t.id=d.tournament_id "+
    "LEFT JOIN registrations r ON r.id=q.registration_id LEFT JOIN app_users u ON u.id=q.reviewed_by "+
    (scoped?"WHERE (t.owner_user_id=? OR t.id=?) ":"")+
    "ORDER BY CASE q.status WHEN 'pending' THEN 0 WHEN 'waitlist' THEN 1 ELSE 2 END,q.created_at DESC LIMIT 2000",
    ...(scoped?[user.id,user.tournamentScope||null]:[]));
  return data.map(q=>({
    id:q.id,tournamentId:q.tournament_id,tournamentName:q.tournament_name,divisionId:q.division_id,divisionName:q.division_name,eventType:q.event_type,
    members:safeJsonParse(q.members,[]),contactName:q.contact_name,contactPhone:q.contact_phone,clubName:q.club_name||"",note:q.note||"",
    status:q.status,rejectReason:q.reject_reason||"",createdAt:q.created_at,reviewedAt:q.reviewed_at||null,reviewer:q.reviewer||null,
    registrationId:q.registration_id||null,registrationStatus:q.registration_status||null,paymentStatus:q.payment_status||null,
    divisionDrawn:Boolean(q.drawn),
    divisionFull:q.registration_max_teams!==null&&Number(q.approved_count)>=Number(q.registration_max_teams)
  }));
}

async function candidates(env,request){
  const members=safeJsonParse(request.members,[]);
  const players=await rows(env,
    "SELECT p.id,p.full_name,p.gender,p.rating,p.skill_level,p.birth_year,c.name AS club_name,"+
    "EXISTS(SELECT 1 FROM team_players tp JOIN teams t ON t.id=tp.team_id WHERE tp.player_id=p.id AND t.division_id=? AND t.status<>'withdrawn') AS taken "+
    "FROM players p LEFT JOIN clubs c ON c.id=p.club_id WHERE p.active=1",request.division_id);
  return members.map(member=>players.map(p=>({p,score:similarity(member.fullName,p.full_name)})).filter(x=>x.score>=20)
    .sort((a,b)=>b.score-a.score).slice(0,8)
    .map(({p,score})=>({id:p.id,fullName:p.full_name,gender:p.gender||"other",rating:Number(p.rating||0),skillLevel:p.skill_level||"B",
      birthYear:p.birth_year||null,clubName:p.club_name||"",alreadyInDivision:Boolean(p.taken),exact:score>=90})));
}

async function approve(env,user,request,body,deps){
  if(!WAITING.includes(request.status))throw httpError("REQUEST_NOT_PENDING",409);
  const members=safeJsonParse(request.members,[]);
  const choices=Array.isArray(body.members)?body.members:[];
  // Every member needs an explicit decision: link a profile or create one.
  if(choices.length!==members.length||choices.some(c=>!c||(!c.playerId&&c.create!==true)))throw httpError("MEMBER_CHOICE_REQUIRED");
  const paymentStatus=String(body.paymentStatus||"unpaid");
  if(!["unpaid","pending","paid"].includes(paymentStatus))throw httpError("INVALID_PAYMENT_STATUS");
  const newPlayers=new Map();
  const playerIds=choices.map((choice,index)=>{
    if(choice.playerId)return String(choice.playerId);
    const id=uid();
    newPlayers.set(id,{...members[index],id,active:1,full_name:members[index].fullName});
    return id;
  });
  const roster=await deps.validateDivisionRoster(env,request.division_id,playerIds,{newPlayers});
  const at=nowIso(),teamId=uid(),registrationId=uid(),statements=[
    // Guard first: a request that is no longer waiting (approved twice, or
    // cancelled meanwhile) violates the status CHECK and aborts the batch.
    env.DB.prepare("UPDATE registration_requests SET status=CASE WHEN status IN ('pending','waitlist') THEN 'approved' ELSE 'conflict' END,reviewed_at=?,reviewed_by=?,updated_at=? WHERE id=?").bind(at,user.id,at,request.id)
  ];
  const clubId=await deps.teamClub(env,{club:request.club_name},statements);
  for(const player of newPlayers.values()){
    statements.push(env.DB.prepare("INSERT INTO players(id,club_id,created_by_user_id,full_name,nickname,gender,rating,skill_level,phone,birth_year,active,created_at,updated_at) VALUES(?,?,?,?,'',?,?,'B','',?,1,?,?)")
      .bind(player.id,clubId,user.id,player.full_name,player.gender,player.rating??3,player.birthYear??null,at,at));
  }
  const teamName=String(body.teamName||"").normalize("NFC").replace(/\s+/g," ").trim().slice(0,400)||roster.players.map(p=>p.full_name).join(" / ");
  statements.push(env.DB.prepare("INSERT INTO teams(id,division_id,name,club_id,seed,group_code,status,updated_at) VALUES(?,?,?,?,NULL,NULL,'active',?)").bind(teamId,request.division_id,teamName,clubId,at));
  roster.ids.forEach((playerId,index)=>statements.push(env.DB.prepare("INSERT INTO team_players(team_id,player_id,slot_no) VALUES(?,?,?)").bind(teamId,playerId,index+1)));
  statements.push(
    // Reading the division through the request aborts if it was deleted meanwhile.
    env.DB.prepare("INSERT INTO registrations(id,division_id,team_id,status,payment_status,amount,checkin_token,created_at) VALUES(?,(SELECT division_id FROM registration_requests WHERE id=?),?,'approved',?,0,?,?)")
      .bind(registrationId,request.id,teamId,paymentStatus,uid(),at),
    env.DB.prepare("UPDATE registration_requests SET registration_id=? WHERE id=?").bind(registrationId,request.id),
    auditStatement(env,user,"registration_request",request.id,"APPROVE_REGISTRATION_REQUEST",{registrationId,teamId,playerIds:roster.ids,createdPlayerIds:[...newPlayers.keys()]})
  );
  const before=await one(env,"SELECT d.registration_max_teams AS max,(SELECT COUNT(*) FROM registrations x WHERE x.division_id=d.id AND x.status='approved') AS approved,("+DRAWN+") AS drawn FROM divisions d WHERE d.id=?",request.division_id);
  try{await env.DB.batch(statements)}
  catch(error){
    const message=String(error?.message||"")+" "+String(error?.cause?.message||"");
    if(message.includes("CHECK constraint failed")||message.includes("NOT NULL constraint failed: registrations.division_id"))throw httpError("REQUEST_NOT_PENDING",409);
    throw error;
  }
  const warnings=[];
  if(before?.drawn)warnings.push("DIVISION_ALREADY_DRAWN");
  if(before&&before.max!==null&&Number(before.approved)>=Number(before.max))warnings.push("OVER_CAPACITY");
  return {ok:true,teamId,registrationId,playerIds:roster.ids,warnings};
}

// deps: the roster rules and club helper already used by the team endpoints.
export async function handleRegistrationAdmin(request,env,deps){
  const path=new URL(request.url).pathname,method=request.method.toUpperCase();
  const tournamentMatch=path.match(/^\/api\/tournaments\/([A-Za-z0-9_-]{1,100})\/registration-settings$/);
  const divisionMatch=path.match(/^\/api\/divisions\/([A-Za-z0-9_-]{1,100})\/registration-settings$/);
  const requestMatch=path.match(/^\/api\/registration-requests(?:\/([A-Za-z0-9_-]{1,100})(?:\/(candidates|approve|reject|status))?)?$/);
  if(!tournamentMatch&&!divisionMatch&&!requestMatch)return null;
  const user=await authenticate(request,env);
  if(!user)throw httpError("AUTH_REQUIRED",401);
  if(!["super_admin","organizer"].includes(user.role))throw httpError("FORBIDDEN",403);

  if(tournamentMatch){
    const id=tournamentMatch[1];
    await deps.assertTournament(env,user,id);
    if(method==="GET")return ok(await settings(env,id),request,env);
    if(method!=="PATCH")return null;
    const body=await bodyJson(request),note=String(body.registrationNote??"").normalize("NFC").replace(/\r\n?/g,"\n").trim();
    const fee=body.entryFee===undefined?undefined:String(body.entryFee??"").normalize("NFC").replace(/\s+/g," ").trim();
    if([...note].length>1000||[...(fee||"")].length>120)throw httpError("TEXT_TOO_LONG");
    // A caller that sends only one of the two leaves the other as it is.
    const changed={...(body.registrationNote!==undefined||fee===undefined?{registrationNote:note}:{}),...(fee===undefined?{}:{entryFee:fee})};
    const columns={registrationNote:"registration_note",entryFee:"entry_fee"},keys=Object.keys(changed);
    const saved=await env.DB.prepare("UPDATE tournaments SET "+keys.map(k=>columns[k]+"=?").join(",")+",updated_at=? WHERE id=?").bind(...keys.map(k=>changed[k]||null),nowIso(),id).run();
    if(!changes(saved))throw httpError("NOT_FOUND",404);
    await auditStatement(env,user,"tournament",id,"UPDATE_REGISTRATION_NOTE",changed).run();
    return ok(await settings(env,id),request,env);
  }

  if(divisionMatch){
    if(method!=="PATCH")return null;
    const id=divisionMatch[1],tournamentId=await deps.assertDivision(env,user,id),body=await bodyJson(request);
    const before=await one(env,"SELECT registration_open,registration_deadline,registration_max_teams FROM divisions WHERE id=?",id);
    let max=before.registration_max_teams;
    if(body.maxTeams!==undefined){
      max=body.maxTeams===null||body.maxTeams===""?null:Number(body.maxTeams);
      if(max!==null&&(!Number.isInteger(max)||max<1||max>1024))throw httpError("INVALID_MAX_TEAMS");
    }
    const after={
      open:body.open===undefined?Number(before.registration_open):(body.open===true||body.open===1?1:0),
      deadline:body.deadline===undefined?before.registration_deadline:parseDeadline(body.deadline),
      maxTeams:max
    };
    await env.DB.batch([
      env.DB.prepare("UPDATE divisions SET registration_open=?,registration_deadline=?,registration_max_teams=?,updated_at=? WHERE id=?").bind(after.open,after.deadline,after.maxTeams,nowIso(),id),
      auditStatement(env,user,"division",id,after.open?"OPEN_REGISTRATION":"CLOSE_REGISTRATION",after)
    ]);
    await deps.emitUpdate(env,tournamentId);
    return ok(await settings(env,tournamentId),request,env);
  }

  const [,id,action]=requestMatch;
  if(!id){
    if(method!=="GET")return null;
    const requests=await listRequests(env,user),counts={pending:0,waitlist:0,approved:0,rejected:0,cancelled:0};
    for(const item of requests)counts[item.status]++;
    return ok({requests,counts},request,env);
  }
  const record=await one(env,"SELECT * FROM registration_requests WHERE id=?",id);
  if(!record)return fail("NOT_FOUND",request,env,404);
  const tournamentId=await deps.assertDivision(env,user,record.division_id);
  if(action==="candidates"&&method==="GET")return ok({members:await candidates(env,record)},request,env);
  if(action==="approve"&&method==="POST"){
    const result=await approve(env,user,record,await bodyJson(request),deps);
    await deps.emitUpdate(env,tournamentId);
    return ok(result,request,env,201);
  }
  if(action==="reject"&&method==="POST"){
    const reason=String((await bodyJson(request)).reason||"").normalize("NFC").replace(/\s+/g," ").trim();
    if(!reason)throw httpError("REASON_REQUIRED");
    if([...reason].length>300)throw httpError("TEXT_TOO_LONG");
    const at=nowIso();
    const saved=await env.DB.prepare("UPDATE registration_requests SET status='rejected',reject_reason=?,reviewed_at=?,reviewed_by=?,updated_at=? WHERE id=? AND status IN ('pending','waitlist')").bind(reason,at,user.id,at,id).run();
    if(!changes(saved))throw httpError("REQUEST_NOT_PENDING",409);
    await auditStatement(env,user,"registration_request",id,"REJECT_REGISTRATION_REQUEST",{status:"rejected"},reason).run();
    return ok({ok:true},request,env);
  }
  if(action==="status"&&method==="PATCH"){
    const status=String((await bodyJson(request)).status||"");
    if(!WAITING.includes(status))throw httpError("INVALID_REGISTRATION_STATUS");
    const saved=await env.DB.prepare("UPDATE registration_requests SET status=?,updated_at=? WHERE id=? AND status IN ('pending','waitlist')").bind(status,nowIso(),id).run();
    if(!changes(saved))throw httpError("REQUEST_NOT_PENDING",409);
    await auditStatement(env,user,"registration_request",id,"MOVE_REGISTRATION_REQUEST",{status}).run();
    return ok({ok:true,status},request,env);
  }
  // Removes the personal data of a request that never became a registration.
  if(!action&&method==="DELETE"){
    const saved=await env.DB.prepare("DELETE FROM registration_requests WHERE id=? AND (status<>'approved' OR NOT EXISTS (SELECT 1 FROM registrations r WHERE r.id=registration_requests.registration_id AND r.status<>'cancelled'))").bind(id).run();
    if(!changes(saved))throw httpError("REQUEST_IN_USE",409);
    await auditStatement(env,user,"registration_request",id,"DELETE_REGISTRATION_REQUEST",{status:record.status}).run();
    return ok({ok:true},request,env);
  }
  return null;
}
