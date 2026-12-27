import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import {resolve} from "node:path";
import {fileURLToPath} from "node:url";

const root=fileURLToPath(new URL("../",import.meta.url));
const publicRoutes=["index.html","about.html","tournament.html","ranking.html","player.html","submit-tournament.html","login.html","checkin.html"];
const openRoutes=["open-play-admin.html","open-play-discover.html","open-play-referee.html","open-play.html"];
const scores=["referee.html","court-board.html","court-timeline.html","match.html"];
const routes=[...publicRoutes,...openRoutes,...scores,"admin.html"];
// Open Play pages use the shared tokens through their own sheet (assets/open-play-ui.css).
// Pages already moved to the shared design system (assets/site.css) no longer load the old suite layer.
const migrated=["court-timeline.html","court-board.html","match.html","tournament.html","submit-tournament.html","index.html","about.html","ranking.html","player.html","login.html","checkin.html"];
const read=p=>readFileSync(resolve(root,p),"utf8");
const css=read("assets/admin.css"),shared=read("assets/design-system.css")+read("assets/site.css");

test("Every primary PickleUp route loads a shared stylesheet",()=>{
  for(const file of routes){
    const html=read(file);
    assert.match(html,/<meta[^>]+name="viewport"/,file+" missing mobile viewport");
    assert.match(html,/<html[^>]+lang="vi"/,file+" missing Vietnamese language");
    if(openRoutes.includes(file)){assert.match(html,/assets\/design-system\.css\?v=\d+[\s\S]*assets\/open-play-ui\.css\?v=\d+[\s\S]*<\/head>/,file+" missing shared stylesheet");continue}
    if(file==="referee.html"){assert.match(html,/assets\/referee-arena\.css\?v=\d+/,file+" missing shared stylesheet");continue}
    if(migrated.includes(file)){assert.match(html,/assets\/site\.css\?v=\d+/,file+" missing shared stylesheet");continue}
    assert.match(html,/assets\/admin\.css\?v=\d+[\s\S]*<\/head>/,file+" missing admin stylesheet");
  }
});
test("Shared CSS covers accessibility",()=>{
  for(const sheet of [css,shared]){
    assert.match(sheet,/prefers-reduced-motion:reduce/);
    assert.match(sheet,/focus-visible/);
  }
  assert.match(css,/@media \(max-width:760px\)/);
});
test("Open Play operational stage shortcuts are not dead links",()=>{
  const html=read("open-play-admin.html");
  const nav=html.match(/<nav class="arena-flow-nav"[\s\S]*?<\/nav>/);
  assert.ok(nav,"Missing studio stage navigator");
  const targets=[...nav[0].matchAll(/href="#([^"]+)"/g)].map(m=>m[1]);
  assert.equal(targets.length,8);
  for(const id of targets)assert.ok(html.includes('id="'+id+'"'),"Dead Studio anchor "+id);
});
test("Open Play discovery shortcuts target actual sections",()=>{
  const html=read("open-play-discover.html");
  for(const id of ["sessionsPanel","registrations","myWaitlist","myMatches"]){
    assert.ok(html.includes('href="#'+id+'"'),"Missing shortcut "+id);
    assert.ok(html.includes('id="'+id+'"'),"Missing section "+id);
  }
});
test("Cross-module navigation routes exist",()=>{
  for(const file of ["open-play-admin.html","open-play-discover.html","open-play-referee.html","admin.html","court-timeline.html"]){
    const html=read(file);
    for(const a of html.matchAll(/\bhref="(\/?(?:open-play|court|referee|ranking|admin)[^"#?]*\.html)"/g)){
      const route=a[1].replace(/^\//,"");
      assert.ok(existsSync(resolve(root,route)),file+" has dead link to "+route);
    }
  }
});
test("Existing app hooks remain unique, preserving API/score flows",()=>{
  for(const file of routes){
    const ids=[...read(file).matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
    assert.equal(new Set(ids).size,ids.length,file+" has duplicate IDs");
  }
  assert.match(read("index.html"),/id="publicTours"/);
  assert.match(read("admin.html"),/id="opsLauncher"/);
  assert.match(read("open-play-admin.html"),/id="confirmRounds"/);
  assert.match(read("tournament.html"),/id="tourBannerImage"/);
  assert.match(read("referee.html"),/data-rally="A"/);
  assert.match(read("referee.html"),/data-rally="B"/);
  assert.match(read("court-board.html"),/id="courtGrid"/);
});

test("Public pages share one navigation module with four items",()=>{
  const nav=read("assets/site-nav.js");
  for(const href of ["/","/#tournaments","/ranking.html","/login","/open-play-discover.html"])assert.ok(nav.includes('href:"'+href+'"'),"shared navigation does not link to "+href);
  for(const page of ["index.html","tournament.html","match.html","ranking.html","player.html","about.html","login.html","court-board.html","court-timeline.html",...openRoutes]){
    assert.match(read(page),/assets\/site-nav\.js\?v=\d+/,page+" does not load the shared navigation");
    assert.doesNotMatch(read(page),/arena-public-dock|arena-mobile-dock/,page+" still hand-writes a bottom bar");
  }
  assert.match(shared,/\.site-nav--dock/);
});
