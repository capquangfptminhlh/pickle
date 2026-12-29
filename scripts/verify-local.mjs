#!/usr/bin/env node
// Local equivalent of .github/workflows/ci.yml + cloudflare.yml that runs on
// Windows/macOS/Linux without Postgres or a Cloudflare account.
//
//   node scripts/verify-local.mjs                 # everything
//   node scripts/verify-local.mjs --jobs 2        # fewer parallel browser jobs
//   VERIFY_MIN_FREE_MB=1500 (default)              # start parallel steps only while this much RAM is free
//   VERIFY_MAX_CPU=85 (default, percent)           # ... and while the CPU is less busy than this
//   node scripts/verify-local.mjs --only sweep    # only steps whose name contains "sweep"
//   node scripts/verify-local.mjs --list          # print the plan
//
// Never touches remote infrastructure: wrangler is only used with --local and a
// throw-away --persist-to directory. Every wrangler/workerd process started here
// is killed (process tree) on success, failure and Ctrl+C.
import {spawn,spawnSync} from "node:child_process";
import {existsSync,mkdirSync,readFileSync,readdirSync,rmSync,writeFileSync,renameSync,mkdtempSync,createWriteStream} from "node:fs";
import {join,resolve,dirname,relative} from "node:path";
import {fileURLToPath} from "node:url";
import {createServer} from "node:net";
import {tmpdir,freemem,cpus} from "node:os";

const root=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const cfDir=join(root,"cloudflare");
const logDir=join(root,"ui-artifacts","verify-local");
const isWin=process.platform==="win32";
const argv=process.argv.slice(2);
const opt=(name,def)=>{const i=argv.indexOf(name);return i>=0?argv[i+1]:def};
const jobs=Math.max(1,Number(opt("--jobs",process.env.VERIFY_JOBS||3))||3);
const only=opt("--only","");
const listOnly=argv.includes("--list");
const results=[];
const children=new Set();

// ---------------------------------------------------------------- helpers
function parseCommand(cmd){
  // "A=1 B=2 node args..." -> {env,args}
  const parts=cmd.trim().split(/\s+/),env={};
  while(parts.length&&/^[A-Z_][A-Z0-9_]*=/.test(parts[0])){const [k,...v]=parts.shift().split("=");env[k]=v.join("=")}
  if(parts.shift()!=="node")throw Error("Only node commands are supported: "+cmd);
  return {env,args:parts};
}
const slug=s=>s.replace(/[^a-z0-9]+/gi,"-").replace(/^-|-$/g,"").slice(0,90);

function killTree(child){
  if(!child||child.exitCode!==null||child.killed&&!isWin)return;
  try{
    if(isWin)spawnSync("taskkill",["/PID",String(child.pid),"/T","/F"],{stdio:"ignore"});
    else process.kill(-child.pid,"SIGTERM");
  }catch{try{child.kill("SIGKILL")}catch{}}
}
function cleanupAll(){for(const c of children)killTree(c);children.clear()}
process.on("exit",cleanupAll);
for(const sig of ["SIGINT","SIGTERM","SIGHUP"])process.on(sig,()=>{cleanupAll();restoreDevVars();process.exit(130)});

function run(step){
  // step: {name, args, env, cwd, timeoutMs}
  return new Promise(done=>{
    const started=Date.now(),logFile=join(logDir,slug(step.name)+".log");
    const out=createWriteStream(logFile);
    out.write("$ "+Object.entries(step.env||{}).map(([k,v])=>k+"="+v+" ").join("")+"node "+step.args.join(" ")+"\n(cwd "+(step.cwd||root)+")\n\n");
    const child=spawn(process.execPath,step.args,{cwd:step.cwd||root,env:{...process.env,FORCE_COLOR:"0",...step.env},stdio:["ignore","pipe","pipe"],detached:!isWin,windowsHide:true});
    children.add(child);
    let tail="";
    const onData=d=>{out.write(d);tail=(tail+d.toString()).slice(-6000)};
    child.stdout.on("data",onData);child.stderr.on("data",onData);
    let timedOut=false;
    const timer=setTimeout(()=>{timedOut=true;killTree(child)},step.timeoutMs||900_000);
    child.on("close",(code,signal)=>{
      clearTimeout(timer);children.delete(child);
      // A process killed from outside (taskkill /F) exits 1 with no output; say so in the log.
      const end=`[exit code ${code}${signal?" signal "+signal:""}${timedOut?" (timed out, killed by verify-local)":""}]`;
      out.end("\n"+end+"\n");tail+="\n"+end;
      const ok=code===0&&!timedOut;
      const r={section:step.section,name:step.name,ok,status:ok?"PASS":timedOut?"TIMEOUT":"FAIL",ms:Date.now()-started,log:relative(root,logFile),tail};
      results.push(r);
      console.log(`${r.status.padEnd(7)} ${(r.ms/1000).toFixed(1).padStart(6)}s  [${step.section}] ${step.name}`);
      if(!ok)console.log(tail.split(/\r?\n/).slice(-25).map(l=>"        | "+l).join("\n"));
      done(r);
    });
  });
}
// Chromium renderers crash ("Page crashed"/"Target crashed") when the machine runs out of RAM.
// A step only starts in parallel with others while enough memory is free; one step always runs.
const minFreeMb=Math.max(0,Number(process.env.VERIFY_MIN_FREE_MB||1500)||0);
// A saturated CPU (e.g. other programs on a developer PC) starves the browsers until short
// page.goto/locator limits in the suites expire, so parallel steps also wait for CPU headroom.
const maxCpu=Math.max(1,Number(process.env.VERIFY_MAX_CPU||85)||85);
const cpuTimes=()=>cpus().reduce((sum,{times})=>({idle:sum.idle+times.idle,all:sum.all+times.user+times.nice+times.sys+times.idle+times.irq}),{idle:0,all:0});
async function cpuBusy(){
  const a=cpuTimes();await new Promise(r=>setTimeout(r,2000));const b=cpuTimes();
  return b.all>a.all?100*(1-(b.idle-a.idle)/(b.all-a.all)):0;
}
let active=0,throttleNoted=false;
async function resourceGate(){
  while(active>0){
    const freeMb=freemem()/1048576,busy=await cpuBusy();
    if(freeMb>=minFreeMb&&busy<=maxCpu)return;
    if(!throttleNoted){throttleNoted=true;console.log(`(free RAM ${Math.round(freeMb)} MB, CPU ${Math.round(busy)}% busy: waiting before starting parallel steps)`)}
  }
}
async function pool(steps,n){
  const queue=[...steps];const workers=[];
  for(let i=0;i<Math.min(n,queue.length);i++)workers.push((async()=>{
    while(queue.length){
      await resourceGate();const step=queue.shift();if(!step)break;
      active++;try{await run(step)}finally{active--}
    }
  })());
  await Promise.all(workers);
}
function record(section,name,ok,detail=""){
  results.push({section,name,ok,status:ok?"PASS":"FAIL",ms:0,log:"",tail:detail});
  console.log(`${(ok?"PASS":"FAIL").padEnd(7)}      -   [${section}] ${name}${ok?"":"\n        | "+detail}`);
}
function skip(section,name,why){
  results.push({section,name,ok:true,status:"SKIP",ms:0,log:"",tail:why});
  console.log(`SKIP              [${section}] ${name}`);
}
const freePort=()=>new Promise((res,rej)=>{const s=createServer();s.once("error",rej);s.listen(0,"127.0.0.1",()=>{const p=s.address().port;s.close(()=>res(p))})});
const wanted=name=>!only||name.toLowerCase().includes(only.toLowerCase());

// ---------------------------------------------------------------- plan
// 1. Syntax: every CI `node --check` target plus all browser/worker sources.
const ciCheck=[
  "assets/motion-system.js","assets/ui-motion.js","assets/bracket-motion.js","server/index.js","server/seed.js",
  "assets/admin-app.js","assets/player-avatar-input.js","assets/referee-courtside.js","assets/timeout-clock.js",
  "assets/team-lineup.js","assets/court-timeline.js","assets/court-timeline-model.mjs","assets/court-board.js",
  "assets/legacy-migrate.js","assets/open-play-admin.js","assets/open-play-discover.js","assets/open-play-page.js",
  "assets/match-live.js","assets/admin-modules.js","assets/admin-crud.js","assets/player-picker.js","assets/roster-paste.js",
  "shared/team-player-selection.js","shared/scoring-rules.js","shared/relay-draw.js","assets/public.js",
  "assets/player.js","assets/checkin.js","assets/pwa.js","assets/api.js","assets/login.js",
  "preview/preview-guard.js","preview/preview-api.js","scripts/e2e.mjs","scripts/ui-smoke.mjs",
  "assets/draw-reveal.js","assets/draw-flex.js","assets/tournament.js","assets/register.js","assets/registration.js",
  "assets/signup-common.js","assets/tournament-signup.js","assets/tournament-tabs.js","assets/site-nav.js","assets/admin-registration.js"
];
const globJs=dir=>existsSync(join(root,dir))?readdirSync(join(root,dir)).filter(f=>/\.(m?js)$/.test(f)).map(f=>dir+"/"+f):[];
const syntaxFiles=[...new Set([...ciCheck,...globJs("assets"),...globJs("shared"),...globJs("preview"),...globJs("cloudflare/src"),...globJs("scripts"),"service-worker.js"])];

// 2. Unit/browser `node --test` suites: every scripts/*.test.mjs + Worker tests.
const testFiles=readdirSync(join(root,"scripts")).filter(f=>f.endsWith(".test.mjs")).sort();

// 3. Browser scripts from ci.yml (registry-ci-shard + named steps). Commands
// already covered by the per-file test runs above are not duplicated.
const shardSrc=readFileSync(join(root,"scripts/registry-ci-shard.mjs"),"utf8");
const shardCommands=JSON.parse("["+shardSrc.match(/const commands=\[([\s\S]*?)\];/)[1].replace(/,\s*$/,"")+"]");
const browserCommands=[];
for(const cmd of shardCommands){
  const {env,args}=parseCommand(cmd);
  if(args[0]==="--test"){
    const extra=args.slice(1).filter(f=>!f.endsWith(".test.mjs"));
    if(extra.length)browserCommands.push({env,args:["--test",...extra]});
  }else browserCommands.push({env,args});
}
browserCommands.push(
  {env:{SITE_WIDTH:"375",SITE_PAGE:"tournament.html?id=tour",SITE_MOTION:"no-preference"},args:["scripts/registry-site-design-ui.mjs"],label:"tournament visibility 375 dark"},
  {env:{SITE_WIDTH:"375",SITE_PAGE:"tournament.html?id=tour",SITE_MOTION:"no-preference",SITE_THEME:"light"},args:["scripts/registry-site-design-ui.mjs"],label:"tournament visibility 375 light"},
  {env:{},args:["scripts/registry-player-avatar-ui.mjs"]}
);
// Suites added on this branch (not yet in ci.yml): run when present.
for(const f of ["scripts/registry-stale-tournament-ui.mjs","scripts/registry-camera-ui.mjs"])if(existsSync(join(root,f)))browserCommands.push({env:{},args:[f]});
const browserName=c=>c.label||(Object.entries(c.env).map(([k,v])=>k+"="+v).join(" ")+" "+c.args.join(" ")).trim();

// 4. Integration smoke against `wrangler dev --local` (same order as cloudflare.yml).
const integrationScripts=[
  ["cloudflare/scripts/smoke.mjs"],["cloudflare/scripts/permissions-v2.mjs"],
  ["scripts/registry-api.mjs"],["scripts/registry-accounts-api.mjs"],["scripts/registry-operations-api.mjs"],
  ["scripts/registry-public-api.mjs"],["scripts/registry-legacy-api.mjs"],["scripts/registry-bracket-api.mjs"],
  ["scripts/registry-series-api.mjs"],["scripts/registry-relay-draw-api.mjs"],["scripts/registry-draw-reset-api.mjs"],
  ["scripts/registry-gallery-api.mjs"],["scripts/registry-court-safety-api.mjs"]
];
// Extra Worker-backed suites added by this project (run after the CI list).
const extraIntegration=["scripts/registry-page-sweep.mjs","scripts/registry-camera-live-ui.mjs","scripts/registry-share-ui.mjs","scripts/registry-signup-ui.mjs"].filter(f=>existsSync(join(root,f)));

const postgresOnly=[
  "ci.yml integration: npm run migrate / npm run seed / npm start (Node + Postgres server)",
  "ci.yml integration: curl login + /api/admin/state against Node server :8080",
  "ci.yml integration: node scripts/e2e.mjs (Node server)",
  "ci.yml integration: REGISTRY_TEST_URL=:8080 registry-*-api.mjs (same scripts run below against the Worker)",
  "ci.yml integration: node scripts/ui-smoke.mjs (needs Node server :8080 + python preview :8090)",
  "cloudflare.yml validate: npm run check (`wrangler deploy --dry-run`) — replaced by build:assets + static release check; no deploy command is run locally"
];

if(listOnly){
  console.log("Syntax:",syntaxFiles.length,"files");
  console.log("node --test:",testFiles.join(", "),"+ cloudflare npm test");
  console.log("Browser:\n  "+browserCommands.map(browserName).join("\n  "));
  console.log("Integration:\n  "+[...integrationScripts.map(a=>a[0]),...extraIntegration].join("\n  "));
  console.log("Skipped (Postgres/deploy):\n  "+postgresOnly.join("\n  "));
  process.exit(0);
}

mkdirSync(logDir,{recursive:true});
const t0=Date.now();
console.log(`verify-local: node ${process.version}, ${process.platform}, jobs=${jobs}${only?", only="+only:""}\nLogs: ${relative(root,logDir)}\n`);

// ---------------------------------------------------------------- 1. syntax + guards
if(wanted("syntax")){
  const bad=[];
  for(const f of syntaxFiles){
    if(!existsSync(join(root,f))){bad.push(f+": missing");continue}
    const r=spawnSync(process.execPath,["--check",f],{cwd:root,encoding:"utf8"});
    if(r.status!==0)bad.push(f+": "+(r.stderr||"").split("\n").slice(0,4).join(" "));
  }
  record("syntax",`node --check (${syntaxFiles.length} files)`,!bad.length,bad.join("\n"));
}
if(wanted("guard")){
  const read=f=>readFileSync(join(root,f),"utf8");
  const htmls=[...readdirSync(root).filter(f=>f.endsWith(".html")),...readdirSync(join(root,"preview")).filter(f=>f.endsWith(".html")).map(f=>"preview/"+f)];
  const problems=[];
  if(/(^|[^$])\$\(selectors\)\.forEach/m.test(read("assets/ui-motion.js")))problems.push("Broken ui-motion selector helper");
  for(const h of htmls){const s=read(h);if(s.includes("mobile-native.css"))problems.push(h+": obsolete mobile-native.css");if(s.includes("<script>"))problems.push(h+": inline <script> (CSP)")}
  for(const f of ["assets/admin.css","assets/site.css"]){const s=read(f);if(s.includes("--n-bg:"))problems.push(f+": native-dark tokens");if(s.includes("Native Mobile UI"))problems.push(f+": native-dark theme block")}
  record("guard","Design system guard (ci.yml)",!problems.length,problems.join("\n"));
}

// ---------------------------------------------------------------- 2. unit + browser (parallel)
const steps=[];
if(wanted("cloudflare"))steps.push({section:"worker",name:"cloudflare npm test",args:["--test","--test-concurrency=4",...readdirSync(join(cfDir,"tests")).filter(f=>f.endsWith(".test.mjs")).sort().map(f=>"tests/"+f)],cwd:cfDir,timeoutMs:1_200_000});
for(const f of testFiles)if(wanted(f))steps.push({section:"node-test",name:"node --test scripts/"+f,args:["--test","scripts/"+f],timeoutMs:900_000});
for(const c of browserCommands){const n=browserName(c);if(wanted(n))steps.push({section:"browser",name:n,args:c.args,env:c.env,timeoutMs:900_000})}
// Longest suites first so the pool finishes sooner.
const heavy=n=>/design-ui|registry-ui\.mjs|court-timeline-ui|cloudflare npm/.test(n)?0:1;
steps.sort((a,b)=>heavy(a.name)-heavy(b.name));
await pool(steps,jobs);

// ---------------------------------------------------------------- 3. static build
if(wanted("build")||wanted("integration")||extraIntegration.some(wanted)||wanted("sweep")||wanted("camera")){
  const b=await run({section:"build",name:"cloudflare build:assets",args:["scripts/build-assets.mjs"],cwd:cfDir,timeoutMs:300_000});
  if(b.ok){
    try{
      const pub=join(cfDir,"public");
      const release=JSON.parse(readFileSync(join(pub,"release.json"),"utf8"));
      const worker=readFileSync(join(pub,"service-worker.js"),"utf8");
      const index=readFileSync(join(pub,"index.html"),"utf8"),admin=readFileSync(join(pub,"admin.html"),"utf8");
      if(!/^pickleup-v\d+-[0-9a-f]{16}$/.test(release.version))throw Error("Invalid generated PWA version "+release.version);
      if(!worker.includes('const VERSION="'+release.version+'";'))throw Error("PWA script does not match release revision");
      if(!index.includes(release.version)||!admin.includes(release.version))throw Error("Published pages do not identify their release");
      const op=readFileSync(join(pub,"shared/open-play.js"),"utf8");if(!op.length)throw Error("open-play.js not packaged");
      record("build","Static release identity + open-play module packaged",true);
    }catch(e){record("build","Static release identity + open-play module packaged",false,e.message)}
  }
}

// ---------------------------------------------------------------- 4. wrangler integration
const devVars=join(cfDir,".dev.vars"),devVarsBackup=join(cfDir,".dev.vars.verify-local-backup");
let devVarsCreated=false;
function restoreDevVars(){
  if(!devVarsCreated)return;
  try{rmSync(devVars,{force:true});if(existsSync(devVarsBackup))renameSync(devVarsBackup,devVars)}catch{}
  devVarsCreated=false;
}
async function integration(){
  const wranglerJs=join(cfDir,"node_modules","wrangler","bin","wrangler.js");
  if(!existsSync(wranglerJs)){record("integration","wrangler installed",false,"Run `npm ci --ignore-scripts` in cloudflare/");return}
  const persist=mkdtempSync(join(tmpdir(),"pickle-verify-d1-"));
  const env={CI:"1",WRANGLER_SEND_METRICS:"false",NO_UPDATE_NOTIFIER:"1"};
  if(existsSync(devVars))renameSync(devVars,devVarsBackup);
  // Values copied verbatim from .github/workflows/cloudflare.yml.
  writeFileSync(devVars,'SESSION_SECRET="cloudflare-local-test-secret-1234567890-abcdef"\nBOOTSTRAP_ADMIN_EMAIL="admin@pickle.test"\nBOOTSTRAP_ADMIN_PASSWORD="cloudflare-test-password-123"\nBOOTSTRAP_ADMIN_NAME="CI Super Admin"\n');
  devVarsCreated=true;
  let wrangler;
  try{
    const m=await run({section:"integration",name:"wrangler d1 migrations apply DB --local",args:[wranglerJs,"d1","migrations","apply","DB","--local","--persist-to",persist],cwd:cfDir,env,timeoutMs:300_000});
    if(!m.ok)return;
    const port=await freePort(),base="http://127.0.0.1:"+port;
    const logFile=join(logDir,"wrangler-dev.log"),out=createWriteStream(logFile);
    wrangler=spawn(process.execPath,[wranglerJs,"dev","--local","--port",String(port),"--ip","127.0.0.1","--persist-to",persist,"--show-interactive-dev-session=false"],{cwd:cfDir,env:{...process.env,...env},stdio:["ignore","pipe","pipe"],detached:!isWin,windowsHide:true});
    children.add(wrangler);
    wrangler.stdout.pipe(out);wrangler.stderr.pipe(out);
    let ready=false;const started=Date.now();
    while(Date.now()-started<120_000&&wrangler.exitCode===null){
      try{const r=await fetch(base+"/api/health",{signal:AbortSignal.timeout(3000)});if(r.ok){ready=true;break}}catch{}
      await new Promise(r=>setTimeout(r,1000));
    }
    record("integration",`wrangler dev --local ready on ${base}`,ready,ready?"":"see "+relative(root,logFile));
    if(!ready)return;
    const urlEnv={PICKLE_CF_TEST_URL:base,REGISTRY_TEST_URL:base,UI_BASE_URL:base,ADMIN_EMAIL:"admin@pickle.test",ADMIN_PASSWORD:"cloudflare-test-password-123"};
    if(wanted("integration")){
      for(const [script] of integrationScripts)
        await run({section:"integration",name:"node "+script,args:[relative(cfDir,join(root,script))],cwd:cfDir,env:urlEnv,timeoutMs:600_000});
    }
    for(const script of extraIntegration)if(wanted(script)||wanted("integration"))
      await run({section:"integration",name:"node "+script,args:[script],env:urlEnv,timeoutMs:1_200_000});
  }finally{
    killTree(wrangler);children.delete(wrangler);
    restoreDevVars();
    // workerd may hold the sqlite files briefly after being killed.
    for(let i=0;i<10;i++){try{rmSync(persist,{recursive:true,force:true});break}catch{await new Promise(r=>setTimeout(r,500))}}
  }
}
if(wanted("integration")||extraIntegration.some(wanted)||wanted("sweep")||wanted("camera"))await integration();

for(const s of postgresOnly)skip("skipped",s,"not runnable locally without Postgres or Cloudflare credentials");

// ---------------------------------------------------------------- summary
cleanupAll();
const failed=results.filter(r=>!r.ok);
console.log("\n================ verify-local summary ================");
console.log("Status   Time     Section      Step");
for(const r of results)console.log(`${r.status.padEnd(8)} ${(r.ms/1000).toFixed(1).padStart(6)}s  ${String(r.section).padEnd(12)} ${r.name}`);
const count=s=>results.filter(r=>r.status===s).length;
console.log(`------------------------------------------------------\nPASS ${count("PASS")}  FAIL ${count("FAIL")}  TIMEOUT ${count("TIMEOUT")}  SKIP ${count("SKIP")}  total ${((Date.now()-t0)/60000).toFixed(1)} min`);
if(failed.length){console.log("FAILED:\n"+failed.map(r=>"  - "+r.name+(r.log?"  ("+r.log+")":"")).join("\n"));process.exitCode=1}
else console.log("VERIFY_LOCAL_OK");
