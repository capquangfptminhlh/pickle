// Link preview and search tags for the public pages (Zalo, Facebook, Google).
// Crawlers do not run JavaScript, so the Worker writes these tags into <head>
// from public data only. Pages never depend on them to render.
import {isStaleLive} from "./stale.js";

export const SITE_NAME="Pickleup.vn";
export const META_TIMEOUT_MS=300;
// Link-preview and search crawlers read the tags once and keep what they saw, so
// they wait longer for a cold database. A person's browser keeps the short limit:
// the page script fills the title in anyway.
export const META_TIMEOUT_CRAWLER_MS=2500;
const CRAWLER_AGENT=/bot\b|crawler|spider|preview|facebookexternalhit|whatsapp/i;
// Browsers mark a page that a person opened (Sec-Fetch-Dest: document). Anything
// else, and any self-declared bot, is treated as a crawler.
export function metaTimeoutFor(request){
  const opened=request.headers.get("Sec-Fetch-Dest")==="document";
  return opened&&!CRAWLER_AGENT.test(request.headers.get("User-Agent")||"")?META_TIMEOUT_MS:META_TIMEOUT_CRAWLER_MS;
}
export const DEFAULT_IMAGE={path:"/assets/og-default.png",width:1200,height:630};

const HOME_TITLE="Pickleup.vn — Cộng đồng & Giải đấu Pickleball";
const HOME_DESCRIPTION="Cộng đồng pickleball: giải đấu, live score, bảng xếp hạng, người chơi và hoạt động thể thao trong một ứng dụng.";

// kind "static": fixed text. Other kinds look up one public record by ?id.
const PAGES={
  "/":{title:HOME_TITLE,description:HOME_DESCRIPTION},
  "/tournament":{kind:"tournament",param:"id",title:"Chi tiết giải | Pickleup.vn",description:"Thông tin giải, nội dung thi đấu, đội tham dự, lịch, live score, bảng xếp hạng và bracket."},
  "/match":{kind:"match",param:"id",title:"Trận đấu | Pickleup.vn",description:"Tỉ số trực tiếp và kết quả trận pickleball trên Pickleup.vn."},
  "/player":{kind:"player",param:"id",title:"Hồ sơ VĐV | Pickleup.vn",description:"Hồ sơ VĐV pickleball: avatar, rating, bảng điểm cá nhân, lịch sử trận và thành tích."},
  "/court-board":{kind:"board",param:"tournament",optional:true,title:"Bảng sân trực tiếp | Pickleup.vn",description:"Sân nào đang đấu, trận nào sắp vào sân: bảng gọi sân pickleball cập nhật trực tiếp."},
  "/ranking":{title:"Bảng xếp hạng | Pickleup.vn",description:"Bảng xếp hạng rating VĐV pickleball trên Pickleup.vn."},
  "/open-play":{title:"Open Play pickleball | Pickleup.vn",description:"Tổ chức buổi chơi pickleball: điểm danh, chia cặp, xoay sân và ghi điểm."},
  "/open-play-discover":{title:"Tìm buổi Open Play pickleball | Pickleup.vn",description:"Tìm buổi chơi pickleball đang mở gần bạn và đăng ký tham gia."},
  "/about":{title:"Giới thiệu | Pickleup.vn",description:"Pickleup.vn là nền tảng vận hành giải pickleball: lịch đấu, live score, BXH và bracket."},
  "/submit-tournament":{title:"Đăng giải đấu & Quảng bá | Pickleup.vn",description:"Đăng ký đưa giải đấu pickleball lên hệ thống Pickleup.vn, tiếp cận VĐV và đưa giải lên vị trí nổi bật."}
};

export function pageKey(pathname){
  let path=pathname.replace(/\.html$/,"");
  if(path==="/index"||path==="")path="/";
  return Object.hasOwn(PAGES,path)?path:null;
}

const CONTROL=/[\u0000-\u001f\u007f\u2028\u2029]+/g;
export function clean(value,max=200){
  const text=String(value??"").replace(CONTROL," ").replace(/\s+/g," ").trim();
  const chars=Array.from(text);
  return chars.length>max?chars.slice(0,max-1).join("")+"…":text;
}
export const escapeAttr=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
// JSON inside <script type="application/ld+json">: no "<" means no </script> and no <!--.
export const jsonForScript=data=>JSON.stringify(data).replace(/[<>&\u2028\u2029]/g,c=>"\\u"+c.charCodeAt(0).toString(16).padStart(4,"0"));

export function validId(value){return typeof value==="string"&&/^[\p{L}\p{M}\p{N}_.:~-]{1,128}$/u.test(value)}

export function siteOrigin(url,env){
  if(["localhost","127.0.0.1","[::1]"].includes(url.hostname))return url.origin;
  return String(env.PUBLIC_APP_URL||url.origin).replace(/\/+$/,"");
}

const DAY=7*3600000; // Vietnam has no daylight saving time.
export function vnDate(value){
  const ms=Date.parse(value||"");
  if(!Number.isFinite(ms))return "";
  const [y,m,d]=new Date(ms+DAY).toISOString().slice(0,10).split("-");
  return d+"/"+m+"/"+y;
}
function isoDate(value){
  const s=String(value||"").trim();
  if(/^\d{4}-\d{2}-\d{2}$/.test(s))return s;
  const ms=Date.parse(s);
  return Number.isFinite(ms)?new Date(ms+DAY).toISOString().slice(0,19)+"+07:00":null;
}

// ------------------------------------------------------------------ images
export function imageSize(bytes){
  const b=bytes;
  if(b.length>24&&b[0]===0x89&&b[1]===0x50&&b[2]===0x4e&&b[3]===0x47){
    const u32=i=>((b[i]<<24)|(b[i+1]<<16)|(b[i+2]<<8)|b[i+3])>>>0;
    return {width:u32(16),height:u32(20)};
  }
  if(b.length>4&&b[0]===0xff&&b[1]===0xd8){
    let i=2;
    while(i+9<b.length){
      if(b[i]!==0xff){i++;continue}
      const marker=b[i+1];
      if(marker===0xff){i++;continue}
      if(marker===0x01||(marker>=0xd0&&marker<=0xd9)){i+=2;continue}
      if(marker>=0xc0&&marker<=0xcf&&![0xc4,0xc8,0xcc].includes(marker))return {height:(b[i+5]<<8)|b[i+6],width:(b[i+7]<<8)|b[i+8]};
      i+=2+((b[i+2]<<8)|b[i+3]);
    }
  }
  return null;
}

// An uploaded or bundled picture is used only when it really exists and its
// size can be read; an https JPG/PNG elsewhere is used as is (size unknown).
async function publicImage(raw,env,origin){
  if(!raw)return null;
  let url;try{url=new URL(String(raw),origin+"/")}catch{return null}
  if(url.protocol!=="https:"&&url.origin!==origin)return null;
  let path=url.pathname;
  const bundled=/^\/assets\/tournaments\/([\w-]+?)(?:-original\.(?:jpg|webp)|-640\.webp|-1024\.webp)$/.exec(path);
  if(bundled)path="/assets/tournaments/"+bundled[1]+"-original.jpg";
  try{
    if(path.startsWith("/assets/")){
      if(!/\.(?:jpe?g|png)$/i.test(path)||!env.ASSETS)return null;
      const res=await env.ASSETS.fetch(new Request(origin+path));
      if(res.status!==200)return null;
      const size=imageSize(new Uint8Array(await res.arrayBuffer()));
      return size?{url:origin+path,...size}:null;
    }
    if(path.startsWith("/api/media/")){
      const key=decodeURIComponent(path.slice("/api/media/".length));
      if(!/^(?:posters|banners|tournament-banners|media|avatars)\/[^?#]+\.(?:jpe?g|png)$/i.test(key)||!env.MEDIA)return null;
      const object=await env.MEDIA.get(key,{range:{offset:0,length:262144}});
      if(!object)return null;
      const size=imageSize(new Uint8Array(await new Response(object.body).arrayBuffer()));
      return size?{url:origin+path,...size}:null;
    }
  }catch{return null}
  // Any other path on this site is not a picture we can vouch for.
  return url.origin!==origin&&url.protocol==="https:"&&/\.(?:jpe?g|png)$/i.test(url.pathname)?{url:url.href}:null;
}

// ------------------------------------------------------------------ records
async function all(env,sql,...args){const r=await env.DB.prepare(sql).bind(...args).all();return r.results||[]}
const first=(env,sql,...args)=>env.DB.prepare(sql).bind(...args).first();
const isDone=m=>["completed","walkover"].includes(m.status);

// Same choice of final match as PickleBracket.champion() in assets/bracket-ui.js.
export function finalMatch(matches){
  const rows=matches.filter(m=>!(m.bracket_series==="B"||String(m.bracket_slot||"").startsWith("B-SE-")));
  return rows.find(m=>/^DE-GF(?:-|$)/.test(m.bracket_slot||""))||
    rows.filter(m=>/^SE-R\d+-/.test(m.bracket_slot||"")).sort((a,b)=>b.bracket_slot.localeCompare(a.bracket_slot,undefined,{numeric:true}))[0]||
    rows.find(m=>/^chung kết(?: tổng)?$/i.test(String(m.stage||"").normalize("NFC")))||null;
}

async function tournamentRow(env,id){
  return first(env,"SELECT id,name,venue_name,start_at,end_at,poster_url FROM tournaments WHERE id=? AND public_visible=1",id);
}

async function tournamentMeta(env,id,origin){
  const t=await tournamentRow(env,id);
  if(!t)return null;
  const divisions=await all(env,"SELECT id,name FROM divisions WHERE tournament_id=? AND active=1 ORDER BY rowid",id);
  const knockout=await all(env,
    "SELECT m.division_id,m.stage,m.bracket_slot,m.bracket_series,m.status,m.winner_team_id,w.name AS winner_name FROM matches m JOIN divisions d ON d.id=m.division_id LEFT JOIN teams w ON w.id=m.winner_team_id AND w.division_id=m.division_id AND w.status='active' WHERE d.tournament_id=? AND d.active=1 AND m.status<>'cancelled' AND (m.bracket_slot IS NOT NULL OR m.stage LIKE '%chung k%')",id);
  const champions=[];
  for(const d of divisions){
    const final=finalMatch(knockout.filter(m=>m.division_id===d.id));
    if(final&&isDone(final)&&final.winner_name)champions.push({division:d.name,team:final.winner_name});
  }
  const from=vnDate(t.start_at),to=vnDate(t.end_at);
  const date=from&&to&&from!==to?from+" – "+to:from||to||"Ngày chưa chốt";
  const winners=champions.map(c=>(divisions.length>1?"Vô địch "+clean(c.division,40):"Vô địch")+": "+clean(c.team,60)).join("; ");
  return {
    title:clean(t.name),
    description:clean([date,t.venue_name||"Địa điểm chưa chốt",divisions.map(d=>d.name).join(", ")||"Giải pickleball",winners].filter(Boolean).join(" · "),300),
    imageSource:t.poster_url,
    event:{name:clean(t.name),startDate:isoDate(t.start_at),endDate:isoDate(t.end_at),venue:clean(t.venue_name)}
  };
}

const REASONS={walkover:"Thắng không thi đấu",no_show:"Đối thủ vắng mặt",retired:"Đối thủ bỏ cuộc",injury:"Đối thủ chấn thương",disqualified:"Đối thủ bị loại"};

export function matchTitle(m,sets,now=Date.now()){
  const a=clean(m.team_a_name||"Chưa xác định",70),b=clean(m.team_b_name||"Chưa xác định",70);
  const line=score=>a+" "+score+" "+b;
  if(isDone(m)){
    const winner=m.winner_team_id===m.team_a_id?a:m.winner_team_id===m.team_b_id?b:"";
    const reason=m.result_reason||(m.status==="walkover"?"walkover":"");
    if(winner&&(reason||!sets.length))return winner+" thắng "+(winner===a?b:a)+(reason?" ("+(REASONS[reason]||"Kết quả đặc biệt")+")":"");
    return sets.length?line(sets.map(s=>s.score_a+"–"+s.score_b).join(", ")):a+" vs "+b;
  }
  const current=Number(m.current_score_a||0)+"–"+Number(m.current_score_b||0);
  if(m.status==="paused"||(m.status==="live"&&(m.court_state==="paused"||isStaleLive(m,now))))return "Tạm dừng: "+line(current);
  if(m.status==="live")return "Đang đấu: "+line(current);
  return a+" vs "+b;
}

async function matchMeta(env,id){
  const m=await first(env,
    "SELECT m.id,m.stage,m.status,m.court_state,m.team_a_id,m.team_b_id,m.winner_team_id,m.result_reason,m.current_score_a,m.current_score_b,m.started_at,m.warmup_at,m.created_at,CASE WHEN m.status='live' THEN (SELECT MAX(e.created_at) FROM score_events e WHERE e.match_id=m.id) END AS last_event_at,tr.name AS tournament_name,tr.poster_url,c.name AS court_name,ta.name AS team_a_name,tb.name AS team_b_name FROM matches m JOIN divisions d ON d.id=m.division_id AND d.active=1 JOIN tournaments tr ON tr.id=d.tournament_id AND tr.public_visible=1 LEFT JOIN courts c ON c.id=m.court_id AND c.tournament_id=tr.id LEFT JOIN teams ta ON ta.id=m.team_a_id AND ta.status='active' LEFT JOIN teams tb ON tb.id=m.team_b_id AND tb.status='active' WHERE m.id=? AND m.status<>'cancelled'",id);
  if(!m)return null;
  const sets=await all(env,"SELECT score_a,score_b FROM match_sets WHERE match_id=? ORDER BY set_no",id);
  return {
    title:matchTitle(m,sets),
    description:clean([m.stage||"Trận đấu",m.tournament_name,m.court_name||"Chưa gán sân"].join(" · "),300),
    imageSource:m.poster_url
  };
}

const rating=value=>{const r=Math.round(Number(value||0)*100)/100;return r%1===0?r.toFixed(1):String(r)};

async function playerMeta(env,id){
  const p=await first(env,"SELECT full_name,rating,avatar_url FROM players WHERE id=? AND active=1",id);
  if(!p)return null;
  // Same rule as loadPublicPlayer(): public, active, decided matches only.
  const s=await first(env,
    "SELECT COALESCE(SUM(CASE WHEN winner=mine THEN 1 ELSE 0 END),0) AS wins,COALESCE(SUM(CASE WHEN winner<>mine THEN 1 ELSE 0 END),0) AS losses FROM (SELECT m.id,m.winner_team_id AS winner,COALESCE(MAX(CASE WHEN t.id=m.team_a_id THEN t.id END),MAX(t.id)) AS mine FROM team_players tp JOIN teams t ON t.id=tp.team_id AND t.status='active' JOIN matches m ON m.division_id=t.division_id AND (m.team_a_id=t.id OR m.team_b_id=t.id) JOIN divisions d ON d.id=m.division_id AND d.active=1 JOIN tournaments tr ON tr.id=d.tournament_id AND tr.public_visible=1 WHERE tp.player_id=? AND m.status IN ('completed','walkover') AND m.team_a_id<>m.team_b_id AND m.winner_team_id IN (m.team_a_id,m.team_b_id) GROUP BY m.id)",id);
  return {
    title:clean(p.full_name),
    description:"Rating "+rating(p.rating)+" · "+Number(s?.wins||0)+" trận thắng, "+Number(s?.losses||0)+" trận thua trên Pickleup.vn.",
    imageSource:p.avatar_url
  };
}

async function boardMeta(env,id){
  const t=await tournamentRow(env,id);
  if(!t)return null;
  return {title:clean("Bảng sân trực tiếp — "+t.name),description:clean("Sân đang đấu và trận sắp vào sân của "+t.name+".",300),imageSource:t.poster_url};
}

const LOADERS={tournament:tournamentMeta,match:matchMeta,player:playerMeta,board:boardMeta};

// ------------------------------------------------------------------ assembly
export async function resolveMeta(url,env,{timeoutMs=META_TIMEOUT_MS}={}){
  const key=pageKey(url.pathname);
  if(key===null)return null;
  const page=PAGES[key],origin=siteOrigin(url,env);
  const path=key==="/"?"/":key+".html";
  const fallbackImage={url:origin+DEFAULT_IMAGE.path,width:DEFAULT_IMAGE.width,height:DEFAULT_IMAGE.height};
  const meta={title:page.title,description:page.description,url:origin+path,image:fallbackImage,noindex:false,jsonLd:null};
  if(!page.kind)return meta;
  const id=url.searchParams.get(page.param);
  if(id===null&&page.optional)return meta;
  if(!validId(id))return {...meta,noindex:true};
  const canonical=origin+path+"?"+page.param+"="+encodeURIComponent(id);
  let timer;
  try{
    const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error("META_TIMEOUT")),timeoutMs)});
    return await Promise.race([timeout,(async()=>{
      const found=await LOADERS[page.kind](env,id,origin);
      if(!found)return {...meta,noindex:true};
      const image=await publicImage(found.imageSource,env,origin)||fallbackImage;
      const result={...meta,title:found.title||meta.title,description:found.description||meta.description,url:canonical,image};
      if(found.event){
        const e=found.event;
        result.jsonLd={"@context":"https://schema.org","@type":"SportsEvent",name:e.name,sport:"Pickleball",url:canonical,image:[image.url],
          ...(e.startDate?{startDate:e.startDate}:{}),...(e.endDate?{endDate:e.endDate}:{}),
          ...(e.venue?{location:{"@type":"Place",name:e.venue,address:e.venue}}:{})};
      }
      return result;
    })()]);
  }catch(e){
    // A slow or failing database never breaks the page: generic tags only.
    console.warn("page meta unavailable",String(e?.message||e));
    return {...meta,url:canonical};
  }finally{clearTimeout(timer)}
}

export function headHtml(meta,{hasRobots=false}={}){
  const tag=(attr,name,value)=>"<meta "+attr+'="'+name+'" content="'+escapeAttr(value)+'">';
  const out=[
    "<title>"+escapeAttr(meta.title)+"</title>",
    tag("name","description",meta.description),
    '<link rel="canonical" href="'+escapeAttr(meta.url)+'">',
    tag("property","og:type","website"),
    tag("property","og:site_name",SITE_NAME),
    tag("property","og:locale","vi_VN"),
    tag("property","og:url",meta.url),
    tag("property","og:title",meta.title),
    tag("property","og:description",meta.description),
    tag("property","og:image",meta.image.url),
    ...(meta.image.width&&meta.image.height?[tag("property","og:image:width",meta.image.width),tag("property","og:image:height",meta.image.height)]:[]),
    tag("name","twitter:card","summary_large_image")
  ];
  if(meta.noindex&&!hasRobots)out.push(tag("name","robots","noindex"));
  if(meta.jsonLd)out.push('<script type="application/ld+json">'+jsonForScript(meta.jsonLd)+"</script>");
  return out.join("\n")+"\n";
}

const REPLACED=['head > title','head > meta[name="description"]','head > link[rel="canonical"]','head > meta[property^="og:"]','head > meta[name^="twitter:"]'];

export function rewriteHead(response,meta){
  let hasRobots=false;
  const rewriter=new HTMLRewriter();
  for(const selector of REPLACED)rewriter.on(selector,{element(el){el.remove()}});
  rewriter.on('head > meta[name="robots"]',{element(){hasRobots=true}});
  rewriter.on("head",{element(el){el.onEndTag(end=>{end.before(headHtml(meta,{hasRobots}),{html:true})})}});
  const out=new Response(response.body,response);
  // The body now depends on live data: the static file's validators no longer describe it.
  for(const name of ["ETag","Last-Modified","Content-Length"])out.headers.delete(name);
  return rewriter.transform(out);
}

// GET/HEAD of a public page: returns the asset response with fresh tags.
export async function withPageMeta(request,env,url,fetchPage){
  const eligible=["GET","HEAD"].includes(request.method)&&pageKey(url.pathname)!==null&&typeof HTMLRewriter!=="undefined";
  if(!eligible)return fetchPage(request);
  // Without these the asset server always answers 200 with a body to rewrite.
  const headers=new Headers(request.headers);
  headers.delete("If-None-Match");headers.delete("If-Modified-Since");
  const response=await fetchPage(new Request(request.url,{method:request.method,headers,redirect:request.redirect}));
  if(response.status!==200||!String(response.headers.get("Content-Type")||"").includes("text/html"))return response;
  try{
    const meta=await resolveMeta(url,env,{timeoutMs:metaTimeoutFor(request)});
    return meta?rewriteHead(response,meta):response;
  }catch(e){
    console.warn("page meta skipped",String(e?.message||e));
    return response;
  }
}
