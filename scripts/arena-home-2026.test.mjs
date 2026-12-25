import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const css=readFileSync(new URL("../assets/site.css",import.meta.url),"utf8");

test("Homepage uses the single shared public stylesheet, not the legacy layers",()=>{
  assert.match(html,/assets\/design-system\.css\?v=\d+[\s\S]*assets\/site\.css\?v=\d+/);
  for(const old of ["styles.css","public.css","site-sport.css","public-refresh.css","arena-home-2026.css","arena-suite-2026.css"])assert.ok(!html.includes("assets/"+old),old+" no longer linked");
  assert.match(css,/\.home-hero/);
  assert.match(css,/\.arena-action-grid/);
  assert.match(css,/\.hero-score/);
  assert.match(css,/@media \(max-width:760px\)/);
  assert.match(css,/prefers-reduced-motion:reduce/);
});

test("player-first actions are real routes and live data hooks remain stable",()=>{
  for(const path of ["/open-play-discover.html","/open-play-admin.html","/open-play-referee.html","/submit-tournament.html"]){
    assert.ok(html.includes('href="'+path+'"'),path+" action missing");
  }
  for(const id of ["site-main","desktopLiveCount","desktopTournamentCount","desktopPlayerCount","desktopPostCount","desktopFeaturedName","heroLive","liveCount","publicTours","publicMatches","publicTopPlayers","publicStandings","publicBracket","publicNews","publicSponsors"]){
    const hits=html.match(new RegExp('id="'+id+'"',"g"))||[];
    assert.equal(hits.length,1,id+" should occur once");
  }
});

test("page has responsive hierarchy and does not claim phantom live matches",()=>{
  assert.ok(html.indexOf('id="open-play"')<html.indexOf('id="tournaments"'));
  assert.ok(html.indexOf('id="tournaments"')<html.indexOf('id="live"'));
  assert.match(html,/id="desktopLiveCount">0/);
  assert.match(html,/id="liveCount">0 trận/);
  assert.doesNotMatch(html,/href="#"/);
});