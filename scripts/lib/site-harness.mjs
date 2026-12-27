// Máy chủ tĩnh + Worker trong bộ nhớ và dữ liệu thử cỡ giải thật, dùng chung cho các test giao diện.
// Mọi tên đều bịa.
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {resolve,extname} from "node:path";
import {chromium} from "playwright";
import worker from "../../cloudflare/src/index.js";
import {scoringFixture} from "../../cloudflare/tests/helpers/scoring-fixture.mjs";

export const root=fileURLToPath(new URL("../../",import.meta.url));
const TYPES={".js":"application/javascript",".mjs":"application/javascript",".html":"text/html; charset=utf-8",".css":"text/css",
  ".svg":"image/svg+xml",".jpg":"image/jpeg",".png":"image/png",".webp":"image/webp",".woff2":"font/woff2",".webmanifest":"application/manifest+json"};
export const POSTER="/assets/tournaments/pickleup-tour-binh-loi-20261015-original.jpg";
export const LONG_NAME="NGUYỄN HOÀNG MINH PHƯƠNG THẢO / TRẦN LÊ QUỐC BẢO KHÁNH AN"; // 59 ký tự, in hoa sẵn

export async function startSite(){
  const server=createServer(async(req,res)=>{
    try{
      const pathname=new URL(req.url,"http://localhost").pathname;
      if(pathname==="/socket.io/socket.io.js"||pathname==="/assets/pwa.js"){res.setHeader("Content-Type","application/javascript");res.end("");return}
      const full=resolve(root,"."+(pathname==="/"?"/index.html":pathname==="/login"?"/login.html":pathname));
      if(!full.startsWith(root)){res.writeHead(403).end();return}
      res.setHeader("Content-Type",TYPES[extname(full)]||"application/octet-stream");
      res.end(await readFile(full));
    }catch{res.writeHead(404).end()}
  });
  await new Promise(done=>server.listen(0,"127.0.0.1",done));
  const base=`http://127.0.0.1:${server.address().port}`;
  const browser=await chromium.launch({headless:true});
  return {
    base,browser,
    async close(){await browser.close();await new Promise(done=>server.close(done))},
    // run(page, errors) với API do Worker trong bộ nhớ trả lời.
    async withPage(fixture,{width=390,height=844,theme="light",colorScheme,reducedMotion="reduce"}={},run){
      const context=await browser.newContext({viewport:{width,height},serviceWorkers:"block",reducedMotion,colorScheme});
      try{
        const page=await context.newPage(),errors=[];
        page.on("pageerror",e=>errors.push(e.message));
        page.setDefaultTimeout(10000);
        await page.addInitScript(theme=>{try{localStorage.setItem("pickleup-theme-v2",theme)}catch{/* khung video bị chặn không có localStorage */}},theme);
        await page.route("**/api/**",async route=>{
          const req=route.request();
          const answer=await worker.fetch(new Request(req.url(),{method:req.method(),headers:req.headers(),...(req.postData()?{body:req.postData()}:{})}),fixture.env);
          await route.fulfill({status:answer.status,headers:Object.fromEntries(answer.headers),body:Buffer.from(await answer.arrayBuffer())});
        });
        await page.route(/^https:\/\//,route=>route.abort());
        await run(page,errors);
      }finally{await context.close()}
    }
  };
}

const q=v=>v===null||v===undefined?"NULL":typeof v==="number"?String(v):"'"+String(v).replace(/'/g,"''")+"'";
const insert=(db,table,row)=>db.exec(`INSERT INTO ${table}(${Object.keys(row).join(",")}) VALUES(${Object.values(row).map(q).join(",")})`);
const day=offset=>new Date(Date.now()+offset*86400000).toISOString();

// state: "upcoming" | "ongoing" | "done". Giải 16 đội, 4 bảng, tứ kết → chung kết + tranh hạng ba (32 trận), 4 sân.
export async function tournamentFixture(state="ongoing",{id="cup",name="Giải Pickleup Mở Rộng Bình Thạnh 2026",poster=POSTER,drawn=true,db:existing}={}){
  const fixture=existing||await scoringFixture();
  const {db}=fixture;
  if(!existing)db.exec("DELETE FROM matches; DELETE FROM teams; DELETE FROM divisions; DELETE FROM tournaments");
  const start=state==="upcoming"?day(10):state==="ongoing"?day(0):day(-7);
  insert(db,"tournaments",{id,name,slug:id,owner_user_id:"organizer",public_visible:1,venue_name:"Cụm sân Bình Lợi, Bình Thạnh",
    status:state==="upcoming"?"registration":state==="ongoing"?"live":"completed",start_at:start,poster_url:poster,
    entry_fee:"600.000đ / đội",prize_pool:"Vô địch 10 triệu · Á quân 5 triệu · Đồng hạng ba 2 triệu",contact_name:"Ban tổ chức thử",contact_phone:"0900000000"});
  const division=id+"-d";
  insert(db,"divisions",{id:division,tournament_id:id,name:"Đôi nam nữ 6.0",event_type:"mixed_doubles",format:"pool_to_knockout",best_of:1,third_place_match:1});
  const names=["Minh Búa / Quốc Anh","Hoàng Nam / Tuấn Kiệt","Thanh Tùng / Hải Đăng","Bảo Minh / Trọng Nhân",LONG_NAME,"Quang Huy / Gia Khoa",
    "Đức Phúc / Ngọc Hân","Văn Lộc / Thu Trang","Hữu Phước / Mỹ Linh","Công Danh / Bích Ngọc","Tấn Tài / Kim Ngân","Nhật Hào / Thảo Vy",
    "Anh Dũng / Phương Uyên","Xuân Trường / Hồng Nhung","Thế Vinh / Lan Chi","Đình Khang / Yến Nhi"];
  const teamIds=names.map((teamName,i)=>{
    const team=id+"-t"+i,group="ABCD"[i%4];
    insert(db,"teams",{id:team,division_id:division,name:teamName,group_code:drawn?group:null,seed:i+1});
    teamName.split(" / ").forEach((full,j)=>{
      const player=team+"-p"+j;
      insert(db,"players",{id:player,full_name:full,rating:2.5+((i*2+j)%15)/10,gender:j?"female":"male"});
      insert(db,"team_players",{team_id:team,player_id:player});
    });
    return team;
  });
  for(let c=1;c<=4;c++)insert(db,"courts",{id:id+"-c"+c,tournament_id:id,name:"Sân "+c,sort_order:c});
  if(!drawn)return fixture;
  let order=0;
  const match=(a,b,stage,extra={})=>{
    const n=order++,done=state==="done"||(state==="ongoing"&&n<12),live=state==="ongoing"&&[12,17,18,23].includes(n); // 4 trận không trùng VĐV
    const aWins=n%3!==0;
    insert(db,"matches",{id:id+"-m"+n,division_id:division,court_id:id+"-c"+(n%4+1),team_a_id:a,team_b_id:b,stage,
      scheduled_at:new Date(new Date(start).getTime()+n*900000).toISOString(),
      status:done&&a&&b?"completed":live?"live":"scheduled",
      winner_team_id:done&&a&&b?(aWins?a:b):null,completed_at:done?start:null,
      started_at:live?new Date().toISOString():null,current_score_a:live?7:0,current_score_b:live?5:0,...extra});
    if(done&&a&&b)insert(db,"match_sets",{id:id+"-s"+n,match_id:id+"-m"+n,set_no:1,score_a:aWins?11:7,score_b:aWins?7:11,completed:1});
    return {a,b,winner:aWins?a:b,loser:aWins?b:a};
  };
  for(let g=0;g<4;g++){
    const group=teamIds.filter((_,i)=>i%4===g);
    for(let i=0;i<4;i++)for(let j=i+1;j<4;j++)match(group[i],group[j],"Bảng "+"ABCD"[g]);
  }
  const known=state==="done";
  const quarter=[0,1,2,3].map(i=>match(known?teamIds[i]:null,known?teamIds[7-i]:null,"Tứ kết",{bracket_slot:"SE-QF-"+(i+1),round_no:1}));
  const semi=[0,1].map(i=>match(known?quarter[i*2].winner:null,known?quarter[i*2+1].winner:null,"Bán kết",{bracket_slot:"SE-SF-"+(i+1),round_no:2}));
  match(known?semi[0].winner:null,known?semi[1].winner:null,"Chung kết",{bracket_slot:"SE-F-1",round_no:3});
  match(known?semi[0].loser:null,known?semi[1].loser:null,"Tranh hạng ba",{bracket_slot:"SE-3RD-1",round_no:3});
  return fixture;
}
