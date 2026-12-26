// Every root page loads design-system.css, and the shape of buttons, status chips, form fields, cards, top bars and
// bottom docks is defined there once (legacy class names included), not redefined by each page stylesheet.
import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync,readdirSync} from "node:fs";

const root=new URL("../",import.meta.url);
const read=p=>readFileSync(new URL(p,root),"utf8").replace(/\r\n/g,"\n");
const system=read("assets/design-system.css");
const selectorsWith=declaration=>system.split("\n").filter(l=>l.includes("{")&&l.includes(declaration)).map(l=>l.slice(0,l.indexOf("{"))).join(",");

test("every root page loads the design system",()=>{
  for(const f of readdirSync(root).filter(f=>f.endsWith(".html")))assert.match(read(f),/assets\/design-system\.css\?v=/,f);
});

test("shared components are defined in design-system.css",()=>{
  const groups={
    "text-decoration:none; cursor:pointer":[".ds-btn",".btn",".mini",".ref-btn",".op-btn"],
    "letter-spacing:.06em; text-transform:uppercase; white-space:nowrap":[".ds-chip",".badge",".queue-badge",".op-chip",".status-chip"],
    "border:1.5px solid var(--ink-3)":[".ds-input",".ds-select",".ds-textarea","textarea"],
    "border-radius:var(--r); background:var(--surface)":[".ds-card",".op-card",".ref-control-card",".panel",".tour-card"],
    "border-bottom:1px solid var(--line); }":[".public-header",".topbar",".match-topbar",".board-header",".op-top",".courtside-top"],
    "border-top:1px solid var(--line); background:var(--surface)":[".public-mobile-dock",".arena-public-dock",".arena-mobile-dock",".mobile-dock"]
  };
  for(const [declaration,names] of Object.entries(groups)){
    const selectors=selectorsWith(declaration);
    for(const name of names)assert.ok(selectors.includes(name),`${name} missing from the shared rule "${declaration}"`);
  }
});

test("page stylesheets do not redefine the shared chip and button shape",()=>{
  for(const f of readdirSync(new URL("assets/",root)).filter(f=>f.endsWith(".css")&&f!=="design-system.css")){
    for(const line of read("assets/"+f).split("\n")){
      if(/^\.(btn|mini|badge|op-chip)[ ,{]/.test(line))assert.ok(!/font:italic|border-radius/.test(line),`${f}: ${line.slice(0,80)}`);
    }
  }
});

test("a ticking score never swallows taps meant for the button under it",()=>{
  // The roll-in starts translated down over the controls below (referee "Thắng rally").
  assert.match(system,/\[data-score-key\]\.is-tick \{[^}]*pointer-events:none/);
});
