import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const css=readFileSync(new URL("../assets/site.css",import.meta.url),"utf8");

test("Homepage uses the single shared public stylesheet, not the legacy layers",()=>{
  assert.match(html,/assets\/design-system\.css\?v=\d+[\s\S]*assets\/site\.css\?v=\d+/);
  for(const old of ["styles.css","public.css","site-sport.css","public-refresh.css","arena-home-2026.css","arena-suite-2026.css"])assert.ok(!html.includes("assets/"+old),old+" no longer linked");
  assert.match(css,/\.home-hero/);
  assert.match(css,/\.tour-poster-fallback/);
  assert.doesNotMatch(css+html,/arena-action|home-today/,"role cards are gone");
  assert.match(css,/@media \(max-width:760px\)/);
  assert.match(css,/prefers-reduced-motion:reduce/);
});

test("player-first actions are real routes and live data hooks remain stable",()=>{
  // Organizer and referee tools are linked from the footer block that site-nav.js adds.
  for(const path of ["/open-play-discover.html","/submit-tournament.html"]){
    assert.ok(html.includes('href="'+path+'"'),path+" action missing");
  }
  for(const id of ["site-main","homePrimary","homeOpenPlay","homeNoUpcoming","publicTours","publicMatches","publicTopPlayers","publicNews","publicSponsors"]){
    const hits=html.match(new RegExp('id="'+id+'"',"g"))||[];
    assert.equal(hits.length,1,id+" should occur once");
  }
});

test("page has responsive hierarchy and does not claim phantom live matches",()=>{
  const order=["class=\"home-hero\"",'id="live"','id="tournaments"','id="top-players"',"<footer"].map(x=>html.indexOf(x));
  assert.ok(order.every((at,i)=>at>0&&(!i||at>order[i-1])),"header, live, tournaments, ranking, footer: "+order);
  assert.match(html,/<section id="live" class="public-section" hidden>/);
  assert.doesNotMatch(html,/href="#"/);
});