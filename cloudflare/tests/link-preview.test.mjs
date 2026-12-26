import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {workerRuntime,headOf,parseTags,ASSET_HEADERS} from "./helpers/worker-runtime.mjs";
import {resolveMeta,finalMatch,imageSize,metaTimeoutFor,META_TIMEOUT_MS,META_TIMEOUT_CRAWLER_MS} from "../src/page-meta.js";
import {CAMERA_PAGE_CSP} from "../src/camera-csp.js";

const ORIGIN="https://pickleup.vn";
const DEFAULT_IMAGE=ORIGIN+"/assets/og-default.png";
const EVIL=`Giải "A" <b>&'x'</b></script><!--<script>alert(1)</script>`;
const hoursAgo=h=>new Date(Date.now()-h*3600000).toISOString();
const OG=["og:type","og:site_name","og:locale","og:url","og:title","og:description","og:image","og:image:width","og:image:height","twitter:card","description"];

let rt;
test.before(async()=>{
  rt=await workerRuntime();
  const q=rt.sql;
  const tournament=(id,name,visible,poster=null)=>q("INSERT INTO tournaments(id,name,slug,venue_name,start_at,end_at,public_visible,poster_url,contact_name,contact_phone,contact_email,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
    id,name,id,"Sân Bình Lợi","2026-10-10T01:00:00Z","2026-10-11T10:00:00Z",visible,poster,"Người liên hệ riêng","0900000999","rieng@example.com","2026-10-12 08:30:00");
  await tournament("open","Giải Pickleball Mùa Thu",1,"assets/tournaments/pickleup-tour-binh-loi-20261015-original.webp");
  await tournament("plain","Giải không poster",1,"assets/tournaments/missing-original.jpg");
  await tournament("evil",EVIL,1);
  await tournament("secret","Giải Bí Mật",0);
  await q("INSERT INTO divisions(id,tournament_id,name) VALUES('d','open','Đôi nam'),('d2','open','Đôi nữ'),('dp','plain','Đơn'),('de','evil',?),('ds','secret','Nội dung kín')",EVIL);
  await q("INSERT INTO teams(id,division_id,name) VALUES('a','d','PHƯƠNG MINH / NẤM'),('b','d','HOA / XƯƠNG RỒNG'),('ea','de',?),('eb','de','B'),('sa','ds','Đội kín A'),('sb','ds','Đội kín B'),('a2','d2','PHƯƠNG MINH / NẤM'),('b2','d2','HOA / XƯƠNG RỒNG')",EVIL);
  await q("INSERT INTO courts(id,tournament_id,name) VALUES('c','open','Sân số 1')");
  const match=(id,division,a,b,status,extra={})=>{
    const row={id,division_id:division,team_a_id:a,team_b_id:b,status,stage:"Bán kết",...extra};
    const keys=Object.keys(row);
    return q(`INSERT INTO matches(${keys.join(",")}) VALUES(${keys.map(()=>"?").join(",")})`,...keys.map(k=>row[k]));
  };
  await q("INSERT INTO players(id,full_name,phone,rating,avatar_url) VALUES('p','Nguyễn Văn An','0911222333',3.25,?),('pe',?,null,3,null),('gone','Đã ẩn',null,3,null)",ORIGIN+"/api/media/avatars%2Fan.png",EVIL);
  await q("UPDATE players SET active=0 WHERE id='gone'");
  await q("INSERT INTO team_players(team_id,player_id) VALUES('a','p'),('sa','p')");
  await match("done","d","a","b","completed",{winner_team_id:"a",court_id:"c"});
  await match("series","d","a","b","completed",{winner_team_id:"a"});
  await match("forfeit","d","a","b","walkover",{winner_team_id:"b",result_reason:"retired"});
  await match("live","d","a","b","live",{current_score_a:5,current_score_b:3,started_at:hoursAgo(1)});
  await match("stale","d2","a2","b2","live",{current_score_a:7,current_score_b:2,started_at:hoursAgo(30),created_at:hoursAgo(31)});
  await match("wait","d","a","b","scheduled");
  await match("evil-match","de","ea","eb","scheduled");
  await match("secret-match","ds","sa","sb","completed",{winner_team_id:"sa"});
  await match("final","d","a","b","completed",{winner_team_id:"b",stage:"Chung kết",bracket_slot:"SE-R2-M1"});
  await q("INSERT INTO match_sets(id,match_id,set_no,score_a,score_b,completed) VALUES('s1','done',1,11,7,1),('s2','series',1,11,7,1),('s3','series',2,9,11,1),('s4','series',3,11,5,1)");
  await rt.media.put("avatars/an.png",readFileSync(new URL("../../assets/icon-192.png",import.meta.url)),{httpMetadata:{contentType:"image/png"}});
});
test.after(async()=>{await rt?.close()});

async function page(path,init){
  const response=await rt.get(path,init),html=await response.text();
  return {response,html,head:headOf(html)};
}
function assertOneOfEach(head,{sized=true}={}){
  assert.equal(head.titles.length,1);assert.equal(head.canonicals.length,1);
  for(const key of OG)assert.equal(head.meta(key).length,sized||!key.startsWith("og:image:")?1:0,key);
  assert.equal(head.titles[0],head.one("og:title"));
  assert.equal(head.one("description"),head.one("og:description"));
  assert.equal(head.canonicals[0],head.one("og:url"));
  assert.equal(head.one("og:site_name"),"Pickleup.vn");assert.equal(head.one("og:locale"),"vi_VN");
  assert.equal(head.one("twitter:card"),"summary_large_image");
}

test("public tournament: name, date, venue, format, champion, JPG poster and SportsEvent",async()=>{
  const {response,head,html}=await page("/tournament.html?id=open&utm=1");
  assert.equal(response.status,200);assertOneOfEach(head);
  assert.equal(head.one("og:title"),"Giải Pickleball Mùa Thu");
  assert.equal(head.one("og:description"),"10/10/2026 – 11/10/2026 · Sân Bình Lợi · Đôi nam, Đôi nữ · Vô địch Đôi nam: HOA / XƯƠNG RỒNG");
  assert.equal(head.one("og:image"),ORIGIN+"/assets/tournaments/pickleup-tour-binh-loi-20261015-original.jpg");
  assert.equal(head.one("og:image:width"),"1024");assert.equal(head.one("og:image:height"),"1536");
  assert.equal(head.canonicals[0],ORIGIN+"/tournament.html?id=open");
  assert.equal(head.meta("robots").length,0);
  assert.equal(head.jsonLd.length,1);
  assert.deepEqual(head.jsonLd[0],{"@context":"https://schema.org","@type":"SportsEvent",name:"Giải Pickleball Mùa Thu",sport:"Pickleball",url:ORIGIN+"/tournament.html?id=open",
    image:[head.one("og:image")],startDate:"2026-10-10T08:00:00+07:00",endDate:"2026-10-11T17:00:00+07:00",location:{"@type":"Place",name:"Sân Bình Lợi",address:"Sân Bình Lợi"}});
  for(const secret of ["0900000999","rieng@example.com","Người liên hệ riêng"])assert.ok(!html.includes(secret));
  const image=await rt.get(new URL(head.one("og:image")).pathname);
  assert.equal(image.status,200);assert.match(image.headers.get("Content-Type"),/^image\//);
});

test("missing poster falls back to the default 1200×630 image",async()=>{
  const {head}=await page("/tournament.html?id=plain");
  assert.equal(head.one("og:image"),DEFAULT_IMAGE);
  assert.equal(head.one("og:image:width"),"1200");assert.equal(head.one("og:image:height"),"630");
  const image=await rt.get("/assets/og-default.png");
  assert.equal(image.status,200);assert.equal(image.headers.get("Content-Type"),"image/png");
});

test("a path on this site outside assets and media is not trusted as a picture",async()=>{
  for(const poster of ["/assets/../../secret.png","secret.jpg",ORIGIN+"/secret.png"]){
    await rt.sql("UPDATE tournaments SET poster_url='"+poster+"' WHERE id='plain'");
    const {head}=await page("/tournament.html?id=plain");
    assert.equal(head.one("og:image"),DEFAULT_IMAGE,poster);assertOneOfEach(head);
  }
  await rt.sql("UPDATE tournaments SET poster_url=NULL WHERE id='plain'");
});

test("an https poster elsewhere is used without guessing its size",async()=>{
  await rt.sql("UPDATE tournaments SET poster_url='https://cdn.example.com/p.jpg' WHERE id='plain'");
  const {head}=await page("/tournament.html?id=plain");
  assert.equal(head.one("og:image"),"https://cdn.example.com/p.jpg");assertOneOfEach(head,{sized:false});
  await rt.sql("UPDATE tournaments SET poster_url=NULL WHERE id='plain'");
});

const A="PHƯƠNG MINH / NẤM",B="HOA / XƯƠNG RỒNG";
for(const [id,title] of [
  ["done",`${A} 11–7 ${B}`],
  ["series",`${A} 11–7, 9–11, 11–5 ${B}`],
  ["forfeit",`${B} thắng ${A} (Đối thủ bỏ cuộc)`],
  ["live",`Đang đấu: ${A} 5–3 ${B}`],
  ["stale",`Tạm dừng: ${A} 7–2 ${B}`],
  ["wait",`${A} vs ${B}`]
])test("match preview: "+id,async()=>{
  const {response,head}=await page("/match.html?id="+id);
  assert.equal(response.status,200);assertOneOfEach(head);
  assert.equal(head.one("og:title"),title);
  assert.equal(head.one("og:description"),"Bán kết · Giải Pickleball Mùa Thu · "+(id==="done"?"Sân số 1":"Chưa gán sân"));
  assert.equal(head.one("og:image"),ORIGIN+"/assets/tournaments/pickleup-tour-binh-loi-20261015-original.jpg");
  // The page keeps its own robots tag and never gets a second one.
  assert.deepEqual(head.meta("robots"),["noindex,nofollow"]);
});

test("player preview: public rating and record only, with the public avatar",async()=>{
  const {head,html}=await page("/player.html?id=p");
  assertOneOfEach(head);
  assert.equal(head.one("og:title"),"Nguyễn Văn An");
  // Matches of the hidden tournament do not count.
  assert.equal(head.one("og:description"),"Rating 3.25 · 2 trận thắng, 2 trận thua trên Pickleup.vn.");
  const api=await (await rt.get("/api/public/players/p")).json();
  assert.deepEqual([api.stats.wins,api.stats.losses],[2,2]);
  assert.equal(head.one("og:image"),ORIGIN+"/api/media/avatars%2Fan.png");
  assert.equal(head.one("og:image:width"),"192");
  const image=await rt.get(new URL(head.one("og:image")).pathname);
  assert.equal(image.status,200);assert.equal(image.headers.get("Content-Type"),"image/png");
  assert.ok(!html.includes("0911222333"));
});

test("court board names the public tournament",async()=>{
  const {head}=await page("/court-board.html?tournament=open");
  assertOneOfEach(head);assert.equal(head.one("og:title"),"Bảng sân trực tiếp — Giải Pickleball Mùa Thu");
  assert.equal((await page("/court-board.html")).head.one("og:title"),"Bảng sân trực tiếp | Pickleup.vn");
});

test("static pages have their own complete tag set",async()=>{
  const titles=new Set();
  for(const path of ["/","/ranking.html","/open-play.html","/open-play-discover.html","/about.html","/submit-tournament.html"]){
    const {response,head}=await page(path);
    assert.equal(response.status,200,path);assertOneOfEach(head);
    assert.equal(head.one("og:image"),DEFAULT_IMAGE);assert.equal(head.canonicals[0],ORIGIN+path);
    assert.equal(head.meta("robots").length,0,path);titles.add(head.titles[0]);
  }
  assert.equal(titles.size,6);
  assert.equal((await page("/")).head.titles[0],"Pickleup.vn — Cộng đồng & Giải đấu Pickleball");
  // Clean URLs and /index.html are the same pages.
  assert.equal((await page("/index.html")).head.canonicals[0],ORIGIN+"/");
  assert.equal((await page("/tournament?id=open")).head.one("og:title"),"Giải Pickleball Mùa Thu");
});

test("hidden, unknown and junk ids give the generic card with noindex and leak nothing",async()=>{
  const junk=[encodeURIComponent(`'"><script>`),"x".repeat(5000),"%E0%A4%A","", "nope"];
  const cases=[["/tournament.html","id",["secret",...junk]],["/match.html","id",["secret-match",...junk]],["/player.html","id",["gone",...junk]],["/court-board.html","tournament",["secret",...junk]]];
  for(const [path,param,ids] of cases)for(const id of [...ids,null]){
    if(id===null&&path==="/court-board.html")continue;
    const label=path+" "+String(id).slice(0,20);
    const {response,head,html}=await page(path+(id===null?"":"?"+param+"="+id));
    assert.equal(response.status,200,label);assertOneOfEach(head);
    assert.equal(head.meta("robots").length,1,label);assert.match(head.one("robots"),/noindex/,label);
    assert.equal(head.one("og:image"),DEFAULT_IMAGE,label);assert.equal(head.jsonLd.length,0);
    assert.equal(head.canonicals[0],ORIGIN+path,label);
    for(const secret of ["Bí Mật","Đội kín","Nội dung kín","Đã ẩn","'\"><script>"])assert.ok(!html.includes(secret),label+" "+secret);
  }
  // A match of a cancelled or hidden-division record is not public either.
  await rt.sql("UPDATE matches SET status='cancelled' WHERE id='wait'");
  assert.match((await page("/match.html?id=wait")).head.one("robots"),/noindex/);
  await rt.sql("UPDATE matches SET status='scheduled' WHERE id='wait'");
});

test("hostile names are escaped in every tag and in JSON-LD",async()=>{
  const clean=parseTags((await page("/tournament.html?id=open")).html).map(t=>t.name);
  for(const [path,expected] of [["/tournament.html?id=evil",EVIL],["/match.html?id=evil-match",EVIL+" vs B"],["/player.html?id=pe",EVIL],["/court-board.html?tournament=evil","Bảng sân trực tiếp — "+EVIL]]){
    const {response,html,head}=await page(path);
    assert.equal(response.status,200);
    assert.equal(head.one("og:title"),expected,path);assert.equal(head.titles[0],expected);
    assert.ok(!html.includes("<script>alert(1)"),path);assert.ok(!head.tags.some(t=>t.name==="b"),path);
    assert.equal(head.tags.filter(t=>t.name==="script"&&!t.attrs.src&&t.attrs.type!=="application/ld+json").length,0,path);
  }
  const {html,head}=await page("/tournament.html?id=evil");
  assert.equal(head.jsonLd[0].name,EVIL);
  assert.deepEqual(parseTags(html).map(t=>t.name).filter(n=>n==="script").length,clean.filter(n=>n==="script").length);
});

test("security and cache headers are unchanged; conditional requests get fresh tags",async()=>{
  for(const path of ["/tournament.html?id=open","/match.html?id=done","/court-board.html","/player.html?id=p","/about.html","/admin.html"]){
    const response=await rt.get(path,{headers:{"If-None-Match":'"asset"'}});
    const camera=/^\/(tournament|match|court-board)\./.test(path);
    if(path==="/admin.html"){assert.equal(response.status,304);continue}
    assert.equal(response.status,200,path);
    assert.equal(response.headers.get("Content-Security-Policy"),camera?CAMERA_PAGE_CSP:ASSET_HEADERS["Content-Security-Policy"],path);
    for(const name of ["X-Content-Type-Options","X-Frame-Options","Cache-Control"])assert.equal(response.headers.get(name),ASSET_HEADERS[name],path+" "+name);
    assert.equal(response.headers.get("ETag"),null);
  }
});

test("operator pages are untouched and marked noindex",async()=>{
  for(const name of ["admin","referee","open-play-admin","open-play-referee","login","checkin","legacy-migrate","register","registration"]){
    const {html,head}=await page("/"+name+".html");
    assert.equal(html,readFileSync(new URL("../../"+name+".html",import.meta.url),"utf8"),name);
    assert.match(head.one("robots")||"",/noindex/,name);
  }
});

test("page body is the original file apart from the head tags",async()=>{
  const {html}=await page("/tournament.html?id=open");
  const source=readFileSync(new URL("../../tournament.html",import.meta.url),"utf8");
  assert.equal(html.slice(html.indexOf("</head>")),source.slice(source.indexOf("</head>")));
});

test("a failing database still serves the page with generic tags",async()=>{
  const broken=await workerRuntime({migrate:false});
  try{
    for(const [path,title,file] of [["/tournament.html?id=open","Chi tiết giải | Pickleup.vn","tournament"],["/match.html?id=done","Trận đấu | Pickleup.vn","match"],["/player.html?id=p","Hồ sơ VĐV | Pickleup.vn","player"]]){
      const response=await broken.get(path),html=await response.text(),head=headOf(html);
      assert.equal(response.status,200);assert.equal(head.one("og:title"),title);assertOneOfEach(head);
      const source=readFileSync(new URL("../../"+file+".html",import.meta.url),"utf8");
      assert.equal(html.slice(html.indexOf("</head>")),source.slice(source.indexOf("</head>")));
    }
    const sitemap=await broken.get("/sitemap.xml");assert.equal(sitemap.status,503);
  }finally{await broken.close()}
});

test("a slow database is abandoned after the time limit",async()=>{
  const DB={prepare:()=>({bind:()=>({first:()=>new Promise(()=>{}),all:()=>new Promise(()=>{})})})};
  const started=Date.now();
  const meta=await resolveMeta(new URL(ORIGIN+"/tournament.html?id=open"),{DB},{timeoutMs:50});
  assert.ok(Date.now()-started<2000);
  assert.equal(meta.title,"Chi tiết giải | Pickleup.vn");assert.equal(meta.noindex,false);
});

test("crawlers get a longer time limit than a person's browser",()=>{
  const limit=headers=>metaTimeoutFor(new Request(ORIGIN+"/tournament.html?id=open",{headers}));
  const chrome="Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
  assert.equal(limit({"User-Agent":chrome,"Sec-Fetch-Dest":"document"}),META_TIMEOUT_MS);
  assert.equal(limit({"User-Agent":chrome+" Zalo android/24110","Sec-Fetch-Dest":"document"}),META_TIMEOUT_MS);
  // Preview fetchers send no browser navigation marker, whatever they call themselves.
  for(const agent of ["facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)","Mozilla/5.0 (compatible; unknown-link-fetcher)","",chrome])
    assert.equal(limit({"User-Agent":agent}),META_TIMEOUT_CRAWLER_MS,agent);
  // A rendering crawler looks like a browser but names itself.
  for(const agent of ["Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html) Chrome/131.0 Safari/537.36","Twitterbot/1.0","TelegramBot (like TwitterBot)","Mozilla/5.0 (compatible; bingbot/2.0)"])
    assert.equal(limit({"User-Agent":agent,"Sec-Fetch-Dest":"document"}),META_TIMEOUT_CRAWLER_MS,agent);
  assert.ok(META_TIMEOUT_CRAWLER_MS>=2000&&META_TIMEOUT_CRAWLER_MS<=5000&&META_TIMEOUT_MS<=500);
});

test("robots.txt blocks private areas and points to the sitemap",async()=>{
  const response=await rt.get("/robots.txt"),text=await response.text();
  assert.equal(response.status,200);assert.match(response.headers.get("Content-Type"),/^text\/plain/);
  const lines=text.split("\n");
  for(const line of ["User-agent: *","Allow: /","Allow: /api/media/","Disallow: /api/","Disallow: /admin","Disallow: /referee","Disallow: /open-play-admin","Disallow: /open-play-referee","Disallow: /login","Disallow: /checkin","Disallow: /legacy-migrate","Disallow: /register","Disallow: /registration","Sitemap: "+ORIGIN+"/sitemap.xml"])assert.ok(lines.includes(line),line);
});

test("sitemap.xml lists static pages and public tournaments only",async()=>{
  const response=await rt.get("/sitemap.xml"),xml=await response.text();
  assert.equal(response.status,200);assert.match(response.headers.get("Content-Type"),/^application\/xml/);
  assert.match(response.headers.get("Cache-Control"),/max-age=600/);
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  const locs=[...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map(m=>m[1]);
  for(const path of ["/","/ranking.html","/open-play.html","/about.html","/tournament.html?id=open","/tournament.html?id=plain","/tournament.html?id=evil"])assert.ok(locs.includes(ORIGIN+path),path);
  assert.ok(!xml.includes("secret"));
  assert.ok(!/\/regist(er|ration)\b/.test(xml),"sign-up pages stay out of the sitemap");
  assert.match(xml,/tournament\.html\?id=open<\/loc><lastmod>2026-10-12<\/lastmod>/);
  assert.equal(parseTags(xml.slice(xml.indexOf("<urlset"))).filter(t=>t.name==="url").length,locs.length);
});

test("champion comes from the last round of series A; image sizes are read from the file",()=>{
  const m=(bracket_slot,extra={})=>({bracket_slot,stage:"",...extra});
  assert.equal(finalMatch([m("SE-R1-M1"),m("SE-R2-M1"),m("SE-3RD-M1"),m("B-SE-R3-M1",{bracket_series:"B"})]).bracket_slot,"SE-R2-M1");
  assert.equal(finalMatch([m("DE-W-R1-M1"),m("DE-GF-M1")]).bracket_slot,"DE-GF-M1");
  assert.equal(finalMatch([m(null,{stage:"Bảng A"})]),null);
  assert.deepEqual(imageSize(new Uint8Array(readFileSync(new URL("../../assets/og-default.png",import.meta.url)))),{width:1200,height:630});
});
