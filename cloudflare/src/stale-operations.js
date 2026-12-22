// Recovery tools for tournaments left open after tournament day:
//   GET  /api/admin/stale-matches            live matches with no score event for 6 hours
//   POST /api/matches/:id/stale-resolution   {action:"result",sets,reason} | {action:"cancel",reason}
//   POST /api/tournaments/:id/finish         {reason?} mark the tournament completed
// Every write is audited with the operator's reason. Nothing runs automatically:
// an organizer must confirm the real result from the court before resolving.
import {authenticate,canManageTournament} from "./auth.js";
import {bodyJson,ok,fail,nowIso} from "./util.js";
import {broadcast} from "./realtime.js";
import {handleScoring} from "./scoring.js";
const one=(env,sql,...args)=>env.DB.prepare(sql).bind(...args).first();
const rows=async(env,sql,...args)=>(await env.DB.prepare(sql).bind(...args).all()).results||[];
import {STALE_LIVE_HOURS,isStaleLive,lastActivityMs} from "./stale.js";

export async function liveActivity(env,tournamentId=null){
  return rows(env,`SELECT m.id,m.status,m.started_at,m.warmup_at,m.created_at,d.tournament_id,
      (SELECT MAX(e.created_at) FROM score_events e WHERE e.match_id=m.id) AS last_event_at
    FROM matches m JOIN divisions d ON d.id=m.division_id
    WHERE m.status='live' ${tournamentId?"AND d.tournament_id=?":""}`,...(tournamentId?[tournamentId]:[]));
}

async function notify(env,tournamentId,matchId=null){
  if(!env?.ROOMS)return;
  try{
    for(const room of ["public",tournamentId]){
      await broadcast(env,"public:state",{tournamentId},room);
      if(matchId)await broadcast(env,"match:update",{id:matchId,tournamentId},room);
    }
  }catch(e){console.error("stale_broadcast_failed",String(e?.message||e))}
}
const cleanReason=v=>String(v??"").trim().replace(/\s+/g," ").slice(0,500);

export async function handleStaleOperations(request,env,ctx){
  const url=new URL(request.url),path=url.pathname,method=request.method.toUpperCase();
  const listRoute=path==="/api/admin/stale-matches"&&method==="GET";
  const resolveRoute=method==="POST"&&/^\/api\/matches\/([^/]+)\/stale-resolution\/?$/.exec(path);
  const finishRoute=method==="POST"&&/^\/api\/tournaments\/([^/]+)\/finish\/?$/.exec(path);
  if(!listRoute&&!resolveRoute&&!finishRoute)return null;
  const user=await authenticate(request,env);
  if(!user)return fail("AUTH_REQUIRED",request,env,401);
  if(!["super_admin","organizer"].includes(user.role))return fail("FORBIDDEN",request,env,403);

  if(listRoute){
    const tid=url.searchParams.get("tournamentId")||null;
    if(tid&&!(await canManageTournament(env,user,tid)))return fail("FORBIDDEN",request,env,403);
    const now=Date.now(),candidates=(await liveActivity(env,tid)).filter(m=>isStaleLive(m,now));
    const out=[];
    for(const c of candidates){
      if(!(await canManageTournament(env,user,c.tournament_id)))continue;
      const m=await one(env,`SELECT m.id,m.stage,m.version,m.current_score_a,m.current_score_b,m.court_id,c.name AS court_name,
          d.id AS division_id,d.name AS division_name,d.best_of,d.points_to_win,d.win_by_two,t.id AS tournament_id,t.name AS tournament_name,
          ta.name AS team_a,tb.name AS team_b,m.team_a_id,m.team_b_id
        FROM matches m JOIN divisions d ON d.id=m.division_id JOIN tournaments t ON t.id=d.tournament_id
        LEFT JOIN courts c ON c.id=m.court_id LEFT JOIN teams ta ON ta.id=m.team_a_id LEFT JOIN teams tb ON tb.id=m.team_b_id
        WHERE m.id=?`,c.id);
      const sets=await rows(env,"SELECT set_no,score_a,score_b FROM match_sets WHERE match_id=? ORDER BY set_no",c.id);
      const last=lastActivityMs(c);
      out.push({id:m.id,tournamentId:m.tournament_id,tournamentName:m.tournament_name,divisionId:m.division_id,divisionName:m.division_name,
        stage:m.stage,courtName:m.court_name||null,teamA:m.team_a||"",teamB:m.team_b||"",teamAId:m.team_a_id,teamBId:m.team_b_id,
        score:[Number(m.current_score_a||0),Number(m.current_score_b||0)],sets:sets.map(s=>[s.score_a,s.score_b]),
        rules:{bestOf:Number(m.best_of),pointsToWin:Number(m.points_to_win),winByTwo:Boolean(Number(m.win_by_two))},
        version:Number(m.version),lastActivityAt:new Date(last).toISOString(),idleHours:Math.floor((now-last)/3600000)});
    }
    out.sort((a,b)=>a.lastActivityAt.localeCompare(b.lastActivityAt));
    return ok({thresholdHours:STALE_LIVE_HOURS,matches:out},request,env);
  }

  if(resolveRoute){
    const id=decodeURIComponent(resolveRoute[1]);
    const b=await bodyJson(request),action=String(b.action||""),reason=cleanReason(b.reason);
    if(!["result","cancel"].includes(action))return fail("INVALID_STALE_ACTION",request,env,400);
    if(reason.length<3)return fail("STALE_REASON_REQUIRED",request,env,400);
    const m=await one(env,`SELECT m.*,d.tournament_id,(SELECT MAX(e.created_at) FROM score_events e WHERE e.match_id=m.id) AS last_event_at
      FROM matches m JOIN divisions d ON d.id=m.division_id WHERE m.id=?`,id);
    if(!m)return fail("NOT_FOUND",request,env,404);
    if(!(await canManageTournament(env,user,m.tournament_id)))return fail("FORBIDDEN",request,env,403);
    if(b.expectedVersion!==undefined&&Number(b.expectedVersion)!==Number(m.version))return fail("VERSION_CONFLICT",request,env,409);
    if(!isStaleLive(m))return fail("MATCH_NOT_STALE",request,env,409);
    if(action==="result"){
      // Reuse the audited scoring engine so sets, winner and bracket advancement
      // follow exactly the same rules as a referee's quick score.
      const scoreRequest=new Request(new URL("/api/matches/"+encodeURIComponent(id)+"/quick-score",url).toString(),{
        method:"POST",headers:{"Content-Type":"application/json",Authorization:request.headers.get("Authorization")||"",Cookie:request.headers.get("Cookie")||""},
        body:JSON.stringify({sets:b.sets,expectedVersion:Number(m.version)})
      });
      const scored=await handleScoring(scoreRequest,env,ctx);
      if(!scored.ok)return scored;
      const view=await scored.json();
      await env.DB.prepare("INSERT INTO audit_logs(actor_user_id,entity_type,entity_id,action,before_data,after_data,reason) VALUES(?,'match',?,'STALE_RESULT',?,?,?)")
        .bind(user.id,id,JSON.stringify({status:m.status,version:Number(m.version),score:[m.current_score_a,m.current_score_b],lastEventAt:m.last_event_at}),JSON.stringify({sets:b.sets,winner:view.winner||null}),"Nhập kết quả trận treo: "+reason).run();
      return ok({ok:true,mode:"result",match:view},request,env);
    }
    const at=nowIso(),after={...m,status:"cancelled",court_state:"done",version:Number(m.version)+1};
    delete after.last_event_at;delete after.tournament_id;
    try{
      // Audit first: the CANCEL_MATCH version guard aborts the whole batch if the
      // match changed after this request read it.
      await env.DB.batch([
        env.DB.prepare("INSERT INTO audit_logs(actor_user_id,entity_type,entity_id,action,before_data,after_data,reason) VALUES(?,'match',?,'CANCEL_MATCH',?,?,?)")
          .bind(user.id,id,JSON.stringify({...m,tournament_id:undefined}),JSON.stringify(after),"Huỷ trận treo: "+reason),
        env.DB.prepare("UPDATE matches SET status='cancelled',court_state='done',result_note=?,version=version+1 WHERE id=? AND version=? AND status='live'")
          .bind("Huỷ trận treo: "+reason,id,m.version)
      ]);
    }catch(e){
      if(String(e?.message||"").includes("VERSION_CONFLICT")||String(e?.cause?.message||"").includes("VERSION_CONFLICT"))return fail("VERSION_CONFLICT",request,env,409);
      throw e;
    }
    await notify(env,m.tournament_id,id);
    return ok({ok:true,mode:"cancel",cancelledAt:at},request,env);
  }

  // Finish tournament.
  const tid=decodeURIComponent(finishRoute[1]);
  const t=await one(env,"SELECT * FROM tournaments WHERE id=?",tid);
  if(!t)return fail("NOT_FOUND",request,env,404);
  if(!(await canManageTournament(env,user,tid)))return fail("FORBIDDEN",request,env,403);
  if(t.status==="completed")return fail("TOURNAMENT_ALREADY_COMPLETED",request,env,409);
  if(t.status==="cancelled")return fail("TOURNAMENT_CANCELLED",request,env,409);
  const b=await bodyJson(request),reason=cleanReason(b.reason);
  const counts=await one(env,`SELECT
      SUM(CASE WHEN m.status='live' THEN 1 ELSE 0 END) AS live,
      SUM(CASE WHEN m.status IN ('scheduled','ready') THEN 1 ELSE 0 END) AS unplayed,
      SUM(CASE WHEN m.status IN ('completed','walkover') THEN 1 ELSE 0 END) AS completed
    FROM matches m JOIN divisions d ON d.id=m.division_id WHERE d.tournament_id=?`,tid);
  const live=Number(counts?.live||0);
  // A match still marked live must be resolved first (enter result or cancel),
  // so finishing a tournament never hides an unrecorded score.
  if(live)return fail("TOURNAMENT_HAS_LIVE_MATCHES",request,env,409,{live});
  const summary={completed:Number(counts?.completed||0),unplayed:Number(counts?.unplayed||0)};
  const at=nowIso();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO audit_logs(actor_user_id,entity_type,entity_id,action,before_data,after_data,reason) VALUES(?,'tournament',?,'FINISH_TOURNAMENT',?,?,?)")
      .bind(user.id,tid,JSON.stringify({status:t.status,end_at:t.end_at}),JSON.stringify({status:"completed",...summary}),reason||"Kết thúc giải"),
    env.DB.prepare("UPDATE tournaments SET status='completed',updated_at=? WHERE id=? AND status=?").bind(at,tid,t.status)
  ]);
  await notify(env,tid);
  return ok({ok:true,status:"completed",...summary},request,env);
}
