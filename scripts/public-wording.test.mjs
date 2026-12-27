// Từ ngữ thống nhất trên trang công khai: "Trực tiếp" (không "Live"), "Xếp hạng" (không "BXH"), xưng "bạn".
// Quét chữ người xem đọc được trong HTML (trừ <head>, vì title/mô tả thuộc quy trình SEO) và trong chuỗi của JS.
import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync,existsSync} from "node:fs";
import {fileURLToPath} from "node:url";

const root=fileURLToPath(new URL("../",import.meta.url));
const read=p=>readFileSync(root+p,"utf8");
const PAGES=["index.html","tournament.html","match.html","ranking.html","player.html","about.html","court-board.html",
  "court-timeline.html","register.html","registration.html","submit-tournament.html","login.html","checkin.html",
  "offline.html","open-play-discover.html","open-play.html"];
// Ngoại lệ, mỗi dòng kèm lý do.
const EXCEPTIONS=[
  "YouTube Live", // tên sản phẩm của YouTube (hướng dẫn link camera)
  "Facebook Live" // tên sản phẩm của Facebook (hướng dẫn link camera)
];
const RULES=[
  ["Live (viết hoa)",/(?<![\p{L}\p{N}_])(Live|LIVE)(?![\p{L}\p{N}_])/u],
  ["live trong câu tiếng Việt",/^(?=.*[À-ỹ]).*(?<![\p{L}\p{N}_.#\-\/])live(?![\p{L}\p{N}_\-])/iu],
  ["live score",/live\s+(score|center)/i],
  ["BXH",/(?<![\p{L}\p{N}_])BXH(?![\p{L}\p{N}_])/u],
  ["anh/chị",/anh\s*\/\s*chị/iu],
  ["xưng anh",/(?<![\p{L}])[Aa]nh (muốn|có|vui|hãy|cần|đang|chưa|sẽ|được|chọn)(?![\p{L}])/u]
];

// Phần người xem đọc được của một đoạn HTML: chữ giữa các thẻ và các thuộc tính được đọc lên.
const visible=html=>{
  const attrs=[...html.matchAll(/(?:aria-label|title|alt|placeholder)\s*=\s*"([^"]*)"/g)].map(m=>m[1]);
  return [html.replace(/<[^<>]*>/g,"\n").replace(/<[a-z/][^<>]*$/i,"").replace(/^[^<>]*">/,""),...attrs].join("\n");
};
// Các chuỗi trong JS (bỏ chú thích và biểu thức chính quy).
function literals(source){
  const out=[];let i=0,last="";
  while(i<source.length){
    const c=source[i],next=source[i+1];
    if(c==="/"&&next==="/"){i=source.indexOf("\n",i);if(i<0)break;continue}
    if(c==="/"&&next==="*"){i=source.indexOf("*/",i+2);if(i<0)break;i+=2;continue}
    if(c==="/"&&(last===""||"(,=:[!&|?{};+-*<>".includes(last))){
      let inClass=false;
      for(i++;i<source.length&&source[i]!=="\n";i++){
        if(source[i]==="\\"){i++;continue}
        if(source[i]==="[")inClass=true;else if(source[i]==="]")inClass=false;else if(source[i]==="/"&&!inClass)break;
      }
      i++;last="x";continue;
    }
    if(c==="'"||c==='"'||c==="`"){
      let text="";
      for(i++;i<source.length&&source[i]!==c;i++){
        if(source[i]==="\\"){text+=source[i+1];i++;continue}
        if(c==="`"&&source[i]==="$"&&source[i+1]==="{"){
          let depth=1,j=i+2;
          for(;j<source.length&&depth;j++){if(source[j]==="{")depth++;else if(source[j]==="}")depth--}
          out.push(...literals(source.slice(i+2,j-1)));text+=" ";i=j-1;continue;
        }
        text+=source[i];
      }
      out.push(text);i++;last="x";continue;
    }
    if(!/\s/.test(c))last=c;
    i++;
  }
  return out;
}
function scripts(){
  const found=new Set(),queue=[];
  for(const page of PAGES)for(const m of read(page).matchAll(/<script[^>]*src="\/?((?:assets|shared)\/[^"?]+)/g))queue.push(m[1]);
  while(queue.length){
    const file=queue.pop();
    if(found.has(file)||file.includes("vendor/")||!existsSync(root+file))continue;
    found.add(file);
    for(const m of read(file).matchAll(/(?:from\s*|import\s*\(?\s*)["'](\.{1,2}\/[^"'?]+)/g))queue.push(new URL(m[1],"file:///"+file).pathname.slice(1));
  }
  return [...found].sort();
}
const offences=(file,texts)=>{
  const bad=[];
  for(let text of texts)for(let line of text.split("\n")){
    for(const allowed of EXCEPTIONS)line=line.replaceAll(allowed,"");
    line=line.trim();
    for(const [name,rule] of RULES)if(line&&rule.test(line))bad.push(file+": ["+name+"] "+line.slice(0,120));
  }
  return bad;
};

test("bộ quét bắt được các từ cũ và bỏ qua mã",()=>{
  const sample=`const a='<span class="badge live">LIVE</span>',b="Chưa có trận live",c="live",d=".badge.live";// Live
  const e=/Live/;const f=\`BXH \${x?"Anh/chị":""}\`;`;
  assert.equal(offences("x",literals(sample).map(visible)).length,4);
});
test("trang công khai không còn từ cũ trong HTML",()=>{
  const bad=PAGES.flatMap(page=>offences(page,[visible(read(page).replace(/<head[\s\S]*?<\/head>/i,"").replace(/<!--[\s\S]*?-->/g,""))]));
  assert.deepEqual(bad,[]);
});
test("trang công khai không còn từ cũ trong chuỗi JS",()=>{
  const files=scripts();
  assert.ok(files.includes("assets/public.js")&&files.includes("assets/tournament.js"),files.join(","));
  const bad=files.flatMap(file=>offences(file,literals(read(file)).map(visible)));
  assert.deepEqual(bad,[]);
});
