// Renders docs/design/og-default.html to assets/og-default.png (1200×630).
//   node scripts/build-og-image.mjs
import {chromium} from "playwright";
import {readFile,stat} from "node:fs/promises";
import {extname,join,resolve,sep,dirname} from "node:path";
import {fileURLToPath} from "node:url";

const root=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const target=join(root,"assets","og-default.png");
const types={".html":"text/html; charset=utf-8",".css":"text/css",".svg":"image/svg+xml",".woff2":"font/woff2"};
const browser=await chromium.launch();
try{
  const page=await browser.newPage({viewport:{width:1200,height:630},deviceScaleFactor:1});
  // Files are served from the working tree; nothing is fetched from the network.
  await page.route("**/*",async route=>{
    const file=resolve(root,"."+new URL(route.request().url()).pathname);
    if(!file.startsWith(root+sep))return route.abort();
    try{await route.fulfill({body:await readFile(file),contentType:types[extname(file)]||"application/octet-stream"})}
    catch{await route.abort()}
  });
  await page.goto("http://og.local/docs/design/og-default.html",{waitUntil:"networkidle"});
  await page.evaluate(async()=>{await document.fonts.ready});
  await page.screenshot({path:target});
}finally{await browser.close()}
console.log("assets/og-default.png",(await stat(target)).size,"bytes");
