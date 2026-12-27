// Player self-registration (no account). A request is only a request: players,
// teams and registrations are created later, when the organizer approves it.
// Privacy: never log request bodies, phone numbers or status codes.
import {json,nowIso,uid,safeJsonParse,slugify} from "./util.js";
import {playerCountRange} from "../../shared/team-player-selection.js";

// Per sender address. Players at one venue often share an address (court wifi,
// mobile carrier), so the limit leaves room for a club signing up together.
export const RATE_LIMIT=20,RATE_WINDOW_MS=10*60*1000,PENDING_LIMIT=200;
const MAX_BODY_BYTES=16*1024;

const MESSAGES={
  NOT_FOUND:"Không tìm thấy đơn đăng ký. Hãy kiểm tra lại link.",
  TOURNAMENT_NOT_FOUND:"Không tìm thấy giải đấu.",
  DIVISION_NOT_FOUND:"Không tìm thấy nội dung thi đấu.",
  REGISTRATION_NOT_OPEN:"Nội dung này chưa mở đăng ký.",
  REGISTRATION_DEADLINE_PASSED:"Đã hết hạn đăng ký.",
  TOURNAMENT_CLOSED:"Giải đã kết thúc hoặc đã huỷ.",
  INVALID_JSON:"Dữ liệu gửi lên không hợp lệ.",
  BODY_TOO_LARGE:"Dữ liệu gửi lên quá lớn.",
  INVALID_MEMBER_COUNT:"Số thành viên không đúng với nội dung này.",
  INVALID_MEMBER_NAME:"Họ tên phải từ 2 đến 80 ký tự.",
  DUPLICATE_MEMBER:"Hai thành viên đang trùng tên.",
  INVALID_GENDER:"Hãy chọn giới tính.",
  MIXED_GENDER_REQUIRED:"Đôi nam nữ cần đúng 1 nam và 1 nữ.",
  INVALID_RATING:"Trình độ phải từ 1.0 đến 8.0.",
  INVALID_BIRTH_YEAR:"Năm sinh không hợp lệ.",
  INVALID_CONTACT_NAME:"Tên người liên hệ phải từ 2 đến 80 ký tự.",
  INVALID_PHONE:"Số điện thoại Việt Nam không hợp lệ.",
  TEXT_TOO_LONG:"Nội dung nhập quá dài.",
  INVALID_TEXT:"Nội dung có ký tự không hợp lệ.",
  CONSENT_REQUIRED:"Bạn cần đồng ý cho BTC dùng thông tin để liên hệ.",
  DUPLICATE_REGISTRATION:"Số điện thoại này đã gửi đơn cho đúng các thành viên này rồi. Hãy mở lại link trạng thái đã lưu hoặc liên hệ BTC.",
  RATE_LIMITED:"Bạn gửi quá nhiều đơn. Vui lòng thử lại sau ít phút.",
  DIVISION_QUEUE_FULL:"Nội dung này đang có quá nhiều đơn chờ duyệt. Vui lòng liên hệ BTC.",
  CONTACT_ORGANIZER:"Đơn đã được duyệt. Vui lòng liên hệ BTC để huỷ.",
  CANNOT_CANCEL:"Đơn này không còn huỷ được.",
  INTERNAL_ERROR:"Máy chủ đang lỗi. Vui lòng thử lại."
};

function reply(request,env,data,status=200,headers={}){return json(data,status,request,env,headers)}
function failure(request,env,code,status,extra={},headers={}){
  return reply(request,env,{error:code,message:MESSAGES[code]||MESSAGES.INTERNAL_ERROR,...extra},status,headers);
}
const changes=result=>Number(result?.meta?.changes??result?.changes??0);
const rows=async(env,sql,...args)=>(await env.DB.prepare(sql).bind(...args).all()).results||[];
const one=(env,sql,...args)=>env.DB.prepare(sql).bind(...args).first();

const encoder=new TextEncoder();
const hex=bytes=>[...new Uint8Array(bytes)].map(b=>b.toString(16).padStart(2,"0")).join("");
export async function sha256(text){return hex(await crypto.subtle.digest("SHA-256",encoder.encode(text)))}
async function hmacHex(env,text){
  const secret=String(env.SESSION_SECRET||"");
  if(secret.length<32)return null;
  const key=await crypto.subtle.importKey("raw",encoder.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  return hex(await crypto.subtle.sign("HMAC",key,encoder.encode(text)));
}
function randomToken(){return hex(crypto.getRandomValues(new Uint8Array(24)))}

export function normalizeVnPhone(value){
  if(typeof value!=="string"||value.length>30)return null;
  let s=value.trim().replace(/[\s.\-()]/g,"");
  if(s.startsWith("+84"))s="0"+s.slice(3);
  else if(/^84\d{9,10}$/.test(s))s="0"+s.slice(2);
  return /^(0[35789]\d{8}|02\d{9})$/.test(s)?s:null;
}
export function maskPhone(phone){
  const s=String(phone||"");
  return s.length<6?"":s.slice(0,2)+"xx xxx "+s.slice(-3);
}

// Single-line text: NFC, collapsed spaces, no control or invisible characters.
function cleanLine(value){
  if(value===undefined||value===null)return "";
  if(typeof value!=="string"||/[\p{Cc}\p{Cf}\p{Co}\p{Cs}]/u.test(value))return null;
  return value.normalize("NFC").replace(/\s+/g," ").trim();
}
const length=s=>[...s].length;
function validName(value){
  const s=cleanLine(value);
  return s&&length(s)>=2&&length(s)<=80&&/\p{L}/u.test(s)?s:null;
}

// Same people, whatever the order, letter case or accents typed.
export function membersKey(members){
  return sha256(members.map(m=>slugify(m.fullName)).sort().join("|"));
}

export function memberRange(division){
  const relay=Number(division.relay_team_size||0);
  if(division.event_type==="team"&&relay>0)return {min:relay,max:relay};
  return playerCountRange(division.event_type);
}

export function closedReason(division,now=Date.now()){
  if(["completed","cancelled"].includes(division.tournament_status))return "finished";
  if(!Number(division.registration_open))return "not_open";
  const deadline=Date.parse(division.registration_deadline||"");
  if(Number.isFinite(deadline)&&now>=deadline)return "deadline";
  return null;
}
const CLOSED_CODES={finished:"TOURNAMENT_CLOSED",not_open:"REGISTRATION_NOT_OPEN",deadline:"REGISTRATION_DEADLINE_PASSED"};
const APPROVED_COUNT="(SELECT COUNT(*) FROM registrations r WHERE r.division_id=d.id AND r.status='approved')";

export function validateRequest(body,division,now=Date.now()){
  const errors=[];
  const bad=(field,code)=>errors.push({field,code,message:MESSAGES[code]});
  const {min,max}=memberRange(division);
  const input=Array.isArray(body.members)?body.members:[];
  if(input.length<min||input.length>max)bad("members","INVALID_MEMBER_COUNT");
  const year=new Date(now+7*3600000).getUTCFullYear();
  const members=input.slice(0,max).map((raw,i)=>{
    const m=raw&&typeof raw==="object"?raw:{},at=field=>"members."+i+"."+field;
    const fullName=validName(m.fullName);
    if(!fullName)bad(at("fullName"),"INVALID_MEMBER_NAME");
    const gender=m.gender===undefined||m.gender===null||m.gender===""?"other":m.gender;
    if(!["male","female","other"].includes(gender))bad(at("gender"),"INVALID_GENDER");
    let rating=null;
    if(m.rating!==undefined&&m.rating!==null&&m.rating!==""){
      rating=["number","string"].includes(typeof m.rating)?Number(m.rating):NaN;
      if(!(rating>=1&&rating<=8))bad(at("rating"),"INVALID_RATING");
    }
    let birthYear=null;
    if(m.birthYear!==undefined&&m.birthYear!==null&&m.birthYear!==""){
      birthYear=["number","string"].includes(typeof m.birthYear)?Number(m.birthYear):NaN;
      if(!Number.isInteger(birthYear)||birthYear<1920||birthYear>year-5)bad(at("birthYear"),"INVALID_BIRTH_YEAR");
    }
    return {fullName,gender,rating,birthYear};
  });
  const names=members.map(m=>m.fullName?.toLocaleLowerCase("vi")).filter(Boolean);
  if(new Set(names).size!==names.length)bad("members","DUPLICATE_MEMBER");
  if(division.event_type==="mixed_doubles"&&members.length===2){
    if(members.map(m=>m.gender).sort().join()!=="female,male")bad("members.1.gender","MIXED_GENDER_REQUIRED");
  }
  const contactName=validName(body.contactName);
  if(!contactName)bad("contactName","INVALID_CONTACT_NAME");
  const contactPhone=normalizeVnPhone(body.contactPhone);
  if(!contactPhone)bad("contactPhone","INVALID_PHONE");
  const clubName=cleanLine(body.clubName);
  if(clubName===null)bad("clubName","INVALID_TEXT");
  else if(length(clubName)>80)bad("clubName","TEXT_TOO_LONG");
  // The note may span lines; validate each line like other single-line text.
  const lines=body.note===undefined||body.note===null?[""]:typeof body.note==="string"?body.note.split(/\r\n|\r|\n/).map(cleanLine):[null];
  const note=lines.includes(null)?null:lines.join("\n").trim();
  if(note===null)bad("note","INVALID_TEXT");
  else if(length(note)>500)bad("note","TEXT_TOO_LONG");
  if(body.consent!==true)bad("consent","CONSENT_REQUIRED");
  return {errors,value:{members,contactName,contactPhone,clubName,note}};
}

// Reads at most MAX_BODY_BYTES; the declared Content-Length is not trusted.
async function readBody(request){
  const tooLarge={error:"BODY_TOO_LARGE",status:413},invalid={error:"INVALID_JSON",status:400};
  if(Number(request.headers.get("Content-Length")||0)>MAX_BODY_BYTES)return tooLarge;
  if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get("Content-Type")||"")||!request.body)return invalid;
  const reader=request.body.getReader(),chunks=[];
  let size=0;
  for(;;){
    const {done,value}=await reader.read();
    if(done)break;
    size+=value.byteLength;
    if(size>MAX_BODY_BYTES){await reader.cancel();return tooLarge}
    chunks.push(value);
  }
  const buffer=new Uint8Array(size);
  let offset=0;
  for(const chunk of chunks){buffer.set(chunk,offset);offset+=chunk.byteLength}
  const data=safeJsonParse(new TextDecoder().decode(buffer));
  return data&&typeof data==="object"&&!Array.isArray(data)?{data}:invalid;
}

async function registrationInfo(request,env,tournamentId){
  const t=await one(env,"SELECT id,name,status,entry_fee,registration_note FROM tournaments WHERE id=? AND public_visible=1",tournamentId);
  if(!t)return failure(request,env,"TOURNAMENT_NOT_FOUND",404);
  const divisions=await rows(env,"SELECT d.id,d.name,d.event_type,d.relay_team_size,d.registration_open,d.registration_deadline,d.registration_max_teams,"+APPROVED_COUNT+" AS approved FROM divisions d WHERE d.tournament_id=? AND d.active=1 ORDER BY d.rowid",t.id);
  return reply(request,env,{
    tournament:{id:t.id,name:t.name,entryFee:t.entry_fee||null,registrationNote:t.registration_note||null},
    divisions:divisions.map(d=>{
      const reason=closedReason({...d,tournament_status:t.status}),limit=d.registration_max_teams;
      const {min,max}=memberRange(d);
      return {id:d.id,name:d.name,eventType:d.event_type,minMembers:min,maxMembers:max,open:!reason,closedReason:reason,
        deadline:d.registration_deadline||null,maxTeams:limit??null,
        remaining:limit===null||limit===undefined?null:Math.max(0,Number(limit)-Number(d.approved))};
    })
  });
}

async function register(request,env,divisionId){
  const parsed=await readBody(request);
  if(parsed.error)return failure(request,env,parsed.error,parsed.status);
  const body=parsed.data;
  const division=await one(env,"SELECT d.id,d.event_type,d.relay_team_size,d.registration_open,d.registration_deadline,t.status AS tournament_status FROM divisions d JOIN tournaments t ON t.id=d.tournament_id WHERE d.id=? AND d.active=1 AND t.public_visible=1",divisionId);
  if(!division)return failure(request,env,"DIVISION_NOT_FOUND",404);
  const now=Date.now(),reason=closedReason(division,now);
  if(reason)return failure(request,env,CLOSED_CODES[reason],409);
  // Honeypot: people never see this field. Answer like a success, store nothing.
  if(body.website)return reply(request,env,{ok:true,status:"pending",statusToken:randomToken()},201);
  const {errors,value}=validateRequest(body,division,now);
  if(errors.length)return reply(request,env,{error:errors[0].code,message:errors[0].message,errors},400);

  // A browser-generated random key makes a retry of the same submission (double
  // tap, lost response) return the same code instead of a dead end.
  const key=typeof body.submissionKey==="string"&&/^[A-Za-z0-9_-]{22,100}$/.test(body.submissionKey)?body.submissionKey:null;
  const submissionHash=key?await sha256(JSON.stringify([key,value])):null;
  const teamKey=await membersKey(value.members);
  const tokenFor=async requestId=>key?await hmacHex(env,"registration-status|"+requestId+"|"+key):null;
  const replay=async()=>{
    const row=await one(env,"SELECT id,status,submission_hash,status_token_hash FROM registration_requests WHERE division_id=? AND contact_phone=? AND members_key=? AND status IN ('pending','approved','waitlist')",division.id,value.contactPhone,teamKey);
    if(!row)return null;
    const token=submissionHash&&row.submission_hash===submissionHash?await tokenFor(row.id):null;
    if(token&&await sha256(token)===row.status_token_hash)return reply(request,env,{ok:true,status:row.status,statusToken:token,repeated:true});
    return failure(request,env,"DUPLICATE_REGISTRATION",409);
  };
  // An approval whose registration the organizer later removed no longer blocks.
  await env.DB.prepare("UPDATE registration_requests SET status='cancelled',updated_at=? WHERE division_id=? AND contact_phone=? AND members_key=? AND status='approved' AND NOT EXISTS (SELECT 1 FROM registrations r WHERE r.id=registration_requests.registration_id AND r.status<>'cancelled')")
    .bind(nowIso(),division.id,value.contactPhone,teamKey).run();
  const repeated=await replay();
  if(repeated)return repeated;

  const ip=request.headers.get("CF-Connecting-IP")||"unknown";
  const ipHash=await hmacHex(env,"registration-ip|"+ip)||await sha256("registration-ip|"+ip);
  const id=uid(),token=await tokenFor(id)||randomToken(),at=new Date(now).toISOString(),since=new Date(now-RATE_WINDOW_MS).toISOString();
  let saved;
  try{
    // One statement, so the limits and the waitlist decision cannot be raced.
    saved=await env.DB.prepare(
      "INSERT INTO registration_requests(id,division_id,members,members_key,contact_name,contact_phone,club_name,note,status,status_token_hash,submission_hash,ip_hash,created_at,updated_at) "+
      "SELECT ?,d.id,?,?,?,?,?,?,CASE WHEN d.registration_max_teams IS NOT NULL AND "+APPROVED_COUNT+">=d.registration_max_teams THEN 'waitlist' ELSE 'pending' END,?,?,?,?,? "+
      "FROM divisions d JOIN tournaments t ON t.id=d.tournament_id WHERE d.id=? AND d.active=1 AND d.registration_open=1 AND t.public_visible=1 AND t.status NOT IN ('completed','cancelled') "+
      "AND (SELECT COUNT(*) FROM registration_requests q WHERE q.ip_hash=? AND q.created_at>?)<? "+
      "AND (SELECT COUNT(*) FROM registration_requests q WHERE q.division_id=d.id AND q.status IN ('pending','waitlist'))<?"
    ).bind(id,JSON.stringify(value.members),teamKey,value.contactName,value.contactPhone,value.clubName||null,value.note||null,
      await sha256(token),submissionHash,ipHash,at,at,division.id,ipHash,since,RATE_LIMIT,PENDING_LIMIT).run();
  }catch(error){
    if(!String(error?.message||"").includes("UNIQUE constraint failed"))throw error;
    return await replay()||failure(request,env,"DUPLICATE_REGISTRATION",409);
  }
  if(!changes(saved)){
    const recent=await rows(env,"SELECT created_at FROM registration_requests WHERE ip_hash=? AND created_at>? ORDER BY created_at DESC LIMIT ?",ipHash,since,RATE_LIMIT);
    if(recent.length>=RATE_LIMIT){
      const wait=Math.max(1,Math.ceil((Date.parse(recent[recent.length-1].created_at)+RATE_WINDOW_MS-now)/1000));
      return failure(request,env,"RATE_LIMITED",429,{},{"Retry-After":String(wait)});
    }
    const queued=await one(env,"SELECT COUNT(*) AS n FROM registration_requests WHERE division_id=? AND status IN ('pending','waitlist')",division.id);
    if(Number(queued.n)>=PENDING_LIMIT)return failure(request,env,"DIVISION_QUEUE_FULL",429,{},{"Retry-After":"3600"});
    return failure(request,env,"REGISTRATION_NOT_OPEN",409);
  }
  const row=await one(env,"SELECT status FROM registration_requests WHERE id=?",id);
  return reply(request,env,{ok:true,status:row.status,statusToken:token},201);
}

async function findByToken(env,token){
  if(typeof token!=="string"||!/^[0-9a-f]{48,64}$/.test(token))return null;
  return one(env,
    "SELECT q.id,q.members,q.contact_phone,q.status,q.reject_reason,q.created_at,q.registration_id,r.status AS registration_status,r.payment_status,"+
    "d.name AS division_name,d.event_type,t.id AS tournament_id,t.name AS tournament_name,t.public_visible,t.entry_fee,t.registration_note,t.contact_name AS organizer_name "+
    "FROM registration_requests q JOIN divisions d ON d.id=q.division_id JOIN tournaments t ON t.id=d.tournament_id LEFT JOIN registrations r ON r.id=q.registration_id WHERE q.status_token_hash=?",
    await sha256(token));
}

// After approval the registration row is the truth: the organizer may still
// move it to the waitlist, cancel it or delete it.
export function effectiveStatus(row){
  if(row.status!=="approved")return row.status;
  if(!row.registration_status)return "cancelled";
  return row.registration_status;
}

async function statusView(request,env){
  const parsed=await readBody(request);
  if(parsed.error)return failure(request,env,parsed.error,parsed.status);
  const row=await findByToken(env,parsed.data.token);
  if(!row)return failure(request,env,"NOT_FOUND",404);
  const status=effectiveStatus(row);
  return reply(request,env,{
    tournament:{id:row.tournament_id,name:row.tournament_name,public:Boolean(row.public_visible),entryFee:row.entry_fee||null,contactName:row.organizer_name||null},
    divisionName:row.division_name,eventType:row.event_type,
    members:safeJsonParse(row.members,[]).map(m=>m.fullName),
    status,rejectReason:status==="rejected"?row.reject_reason||null:null,
    paymentStatus:row.registration_status?row.payment_status:"unpaid",
    registrationNote:row.registration_note||null,
    contactPhone:maskPhone(row.contact_phone),createdAt:row.created_at,
    canCancel:["pending","waitlist"].includes(row.status)
  });
}

async function cancel(request,env){
  const parsed=await readBody(request);
  if(parsed.error)return failure(request,env,parsed.error,parsed.status);
  const row=await findByToken(env,parsed.data.token);
  if(!row)return failure(request,env,"NOT_FOUND",404);
  const saved=await env.DB.prepare("UPDATE registration_requests SET status='cancelled',updated_at=? WHERE id=? AND status IN ('pending','waitlist')").bind(nowIso(),row.id).run();
  if(changes(saved))return reply(request,env,{ok:true,status:"cancelled"});
  const current=await findByToken(env,parsed.data.token);
  return effectiveStatus(current)==="approved"
    ?failure(request,env,"CONTACT_ORGANIZER",409,{contactName:current.organizer_name||null})
    :failure(request,env,"CANNOT_CANCEL",409);
}

// Returns null for paths that belong to other handlers.
export async function handlePublicRegistration(request,env){
  const path=new URL(request.url).pathname,method=request.method.toUpperCase();
  let match;
  if(method==="GET"&&(match=path.match(/^\/api\/public\/tournaments\/([A-Za-z0-9_-]{1,100})\/registration$/)))return registrationInfo(request,env,match[1]);
  if(method!=="POST")return null;
  if((match=path.match(/^\/api\/public\/divisions\/([A-Za-z0-9_-]{1,100})\/register$/)))return register(request,env,match[1]);
  if(path==="/api/public/registrations/status")return statusView(request,env);
  if(path==="/api/public/registrations/cancel")return cancel(request,env);
  return null;
}
