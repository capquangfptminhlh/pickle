// robots.txt and sitemap.xml, built by the Worker (read only).
import {escapeAttr,siteOrigin,validId} from "./page-meta.js";

const PRIVATE_PATHS=["/api/","/admin","/referee","/open-play-admin","/open-play-referee","/login","/checkin","/legacy-migrate","/register","/registration"];
const STATIC_PAGES=["/","/ranking.html","/open-play.html","/open-play-discover.html","/about.html"];
const MAX_URLS=5000;

export function robotsTxt(origin){
  // Uploaded posters live under /api/media/ and are used as preview images.
  return ["User-agent: *","Allow: /","Allow: /api/media/",...PRIVATE_PATHS.map(p=>"Disallow: "+p),"","Sitemap: "+origin+"/sitemap.xml",""].join("\n");
}

function lastmod(value){
  const s=String(value||"").trim().replace(" ","T");
  const ms=Date.parse(/T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(s)?s+"Z":s);
  return Number.isFinite(ms)?new Date(ms).toISOString().slice(0,10):"";
}

export async function sitemapXml(env,origin){
  const r=await env.DB.prepare("SELECT id,updated_at FROM tournaments WHERE public_visible=1 ORDER BY start_at DESC,id LIMIT ?").bind(MAX_URLS-STATIC_PAGES.length).all();
  const url=(loc,date)=>"  <url><loc>"+escapeAttr(loc)+"</loc>"+(date?"<lastmod>"+date+"</lastmod>":"")+"</url>";
  return ['<?xml version="1.0" encoding="UTF-8"?>','<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...STATIC_PAGES.map(p=>url(origin+p)),
    ...(r.results||[]).filter(t=>validId(t.id)).map(t=>url(origin+"/tournament.html?id="+encodeURIComponent(t.id),lastmod(t.updated_at))),
    "</urlset>",""].join("\n");
}

export async function handleSeo(request,env,url){
  if(!["GET","HEAD"].includes(request.method))return null;
  const headers=type=>({"Content-Type":type,"Cache-Control":"public, max-age=600","X-Content-Type-Options":"nosniff"});
  const origin=siteOrigin(url,env),head=request.method==="HEAD";
  if(url.pathname==="/robots.txt")return new Response(head?null:robotsTxt(origin),{headers:headers("text/plain; charset=utf-8")});
  if(url.pathname==="/sitemap.xml"){
    try{
      const body=await sitemapXml(env,origin);
      return new Response(head?null:body,{headers:headers("application/xml; charset=utf-8")});
    }catch(e){
      console.error("sitemap unavailable",e);
      return new Response("Sitemap tạm thời không khả dụng",{status:503,headers:{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-store","Retry-After":"300"}});
    }
  }
  return null;
}
