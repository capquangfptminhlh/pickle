import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const root=new URL("../",import.meta.url);
const load=p=>readFile(new URL(p,root),"utf8");

test("Open Play uses the shared self-hosted Barlow fonts, no remote font CDN",async()=>{
 const pages=["open-play.html","open-play-admin.html","open-play-discover.html","open-play-referee.html"];
 const [css,typography,...html]=await Promise.all(["assets/open-play-ui.css","assets/typography.css",...pages].map(load));
 assert.doesNotMatch(css,/fonts\.googleapis|@import|@font-face/);
 assert.match(css,/font:500 16px\/1\.5 var\(--body\)/);
 assert.match(css,/font-family:var\(--display\)/);
 assert.match(typography,/barlow-condensed-800-italic-vietnamese\.woff2/);
 html.forEach((page,i)=>{
  assert.doesNotMatch(page,/fonts\.(googleapis|gstatic)/,pages[i]);
  for(const sheet of ["typography","design-system","open-play-ui"])
   assert.match(page,new RegExp("assets/"+sheet+"\\.css\\?v=\\d+"),pages[i]+" missing "+sheet);
 });
});
