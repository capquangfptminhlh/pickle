// Runs the real Worker in workerd (Miniflare, installed with wrangler) so that
// HTMLRewriter, D1 and R2 behave as in production. Nothing leaves this machine.
import {DatabaseSync} from "node:sqlite";
import {readFileSync,readdirSync,existsSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {build} from "esbuild";
import {Miniflare,Response,convertV4MiniflareOptions} from "miniflare";

const root=new URL("../../../",import.meta.url);
export const ASSET_HEADERS={"Content-Security-Policy":"default-src 'self'","X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY","Cache-Control":"public, max-age=0, must-revalidate",ETag:'"asset"'};
const TYPES={html:"text/html; charset=utf-8",png:"image/png",jpg:"image/jpeg",svg:"image/svg+xml"};

function asset(request){
  let path=new URL(request.url).pathname;
  if(path==="/")path="/index.html";
  else if(!/\.[a-z0-9]+$/i.test(path))path+=".html";
  const file=fileURLToPath(new URL("."+path,root));
  if(path.includes("..")||!existsSync(file))return new Response("Not found",{status:404});
  if(request.headers.get("If-None-Match"))return new Response(null,{status:304});
  return new Response(readFileSync(file),{headers:{...ASSET_HEADERS,"Content-Type":TYPES[path.split(".").pop()]||"application/octet-stream"}});
}

function schema(){
  const db=new DatabaseSync(":memory:"),dir=new URL("cloudflare/migrations/",root);
  for(const file of readdirSync(dir).filter(f=>f.endsWith(".sql")).sort())db.exec(readFileSync(new URL(file,dir),"utf8"));
  const statements=db.prepare("SELECT sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY CASE type WHEN 'table' THEN 0 ELSE 1 END").all().map(r=>r.sql);
  db.close();return statements;
}

export async function workerRuntime({migrate=true,bindings={}}={}){
  const bundle=await build({entryPoints:[fileURLToPath(new URL("cloudflare/src/index.js",root))],bundle:true,format:"esm",write:false,external:["cloudflare:*"]});
  const mf=new Miniflare(convertV4MiniflareOptions({
    modules:true,script:bundle.outputFiles[0].text,compatibilityDate:"2026-09-30",
    d1Databases:{DB:"link-preview-test"},r2Buckets:["MEDIA"],durableObjects:{ROOMS:"TournamentRoom"},
    bindings:{PUBLIC_APP_URL:"https://pickleup.vn",...bindings},serviceBindings:{ASSETS:asset}
  }));
  const DB=await mf.getD1Database("DB");
  if(migrate)for(const sql of schema())await DB.prepare(sql).run();
  return {
    mf,DB,
    media:await mf.getR2Bucket("MEDIA"),
    sql:(text,...args)=>DB.prepare(text).bind(...args).run(),
    get:(path,init)=>mf.dispatchFetch("https://pickleup.vn"+path,init),
    close:()=>mf.dispose()
  };
}

// Small strict tag reader: enough to prove that data never creates an element.
export function parseTags(html){
  const tags=[],pattern=/<!--[\s\S]*?-->|<!doctype[^>]*>|<(\/?)([a-zA-Z][\w:-]*)((?:\s+[^\s"'<>\/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*(\/?)>/gi;
  let match;
  while((match=pattern.exec(html))){
    const [,closing,name,rawAttrs]=match;
    if(!name||closing)continue;
    const tag={name:name.toLowerCase(),attrs:{},text:""};
    for(const [,key,a,b,c] of rawAttrs.matchAll(/([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g))tag.attrs[key.toLowerCase()]=decode(a??b??c??"");
    if(["script","style","title","textarea"].includes(tag.name)){
      const end=new RegExp("</"+tag.name+"[\\s/>]","ig");end.lastIndex=pattern.lastIndex;
      const found=end.exec(html);
      const raw=html.slice(pattern.lastIndex,found?found.index:html.length);
      tag.text=tag.name==="title"||tag.name==="textarea"?decode(raw):raw;
      pattern.lastIndex=found?found.index:html.length;
    }
    tags.push(tag);
  }
  return tags;
}
function decode(value){return value.replace(/&(amp|lt|gt|quot|#39);/g,(_,e)=>({amp:"&",lt:"<",gt:">",quot:'"',"#39":"'"}[e]))}

export function headOf(html){
  const tags=parseTags(html.slice(0,html.indexOf("</head>")));
  const meta=key=>tags.filter(t=>t.name==="meta"&&(t.attrs.property===key||t.attrs.name===key)).map(t=>t.attrs.content);
  return {
    tags,
    titles:tags.filter(t=>t.name==="title").map(t=>t.text),
    canonicals:tags.filter(t=>t.name==="link"&&t.attrs.rel==="canonical").map(t=>t.attrs.href),
    jsonLd:tags.filter(t=>t.name==="script"&&t.attrs.type==="application/ld+json").map(t=>JSON.parse(t.text)),
    meta,one:key=>meta(key)[0]
  };
}
