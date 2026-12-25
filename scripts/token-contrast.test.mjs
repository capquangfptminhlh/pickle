// WCAG AA for the design-system token pairs in light and dark: 4.5:1 text, 3:1 control borders.
import assert from "node:assert/strict";
import {test} from "node:test";
import {readFile} from "node:fs/promises";

const css=await readFile(new URL("../assets/design-system.css",import.meta.url),"utf8");
const tokens=selector=>{
  const start=css.indexOf(selector+" {");assert.ok(start>=0,selector);
  const block=css.slice(start,css.indexOf("}",start));
  return Object.fromEntries([...block.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\b/g)].map(m=>[m[1],m[2]]));
};
const light=tokens(":root"),dark={...light,...tokens('html[data-theme="dark"]')};
const lum=hex=>{const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*r+.7152*g+.0722*b};
const ratio=(a,b)=>{const [x,y]=[lum(a),lum(b)].sort((p,q)=>q-p);return (x+.05)/(y+.05)};

// Labels on solid fills, exactly as the component rules declare them per theme.
const fills={light:{primary:"#FFFFFF",live:"#FFFFFF",danger:"#FFFFFF"},dark:{primary:"#04140B",live:"#2A0A06",danger:"#2A0A06"}};

for(const [name,t] of [["light",light],["dark",dark]]){
  const pairs=[];
  for(const fg of ["ink","ink-2","ink-3","green","green-deep"])for(const bg of ["bg","surface"])pairs.push([fg,bg]);
  for(const fg of ["ink","ink-2"])for(const bg of ["surface-2","surface-raised"])pairs.push([fg,bg]);
  pairs.push(["lime-ink","lime"],["pause","pause-bg"],["done","surface-2"],["danger","surface"],["danger","danger-bg"],["on-dark","dark-surface"],["on-dark-2","dark-surface"],["lime","dark-surface"]);
  const on=fills[name];
  pairs.push([on.primary,"green"],[on.live,"live"],[on.danger,"danger"]);
  const value=k=>k.startsWith("#")?k:t[k];
  test(`${name}: text pairs reach 4.5:1`,()=>{
    const bad=pairs.filter(([f,b])=>!(ratio(value(f),value(b))>=4.5)).map(([f,b])=>`${f} on ${b} = ${ratio(value(f),value(b)).toFixed(2)}`);
    assert.deepEqual(bad,[]);
  });
  test(`${name}: control borders and focus ring reach 3:1`,()=>{
    // ink-3 = input border, ink = ghost/pill button border and focus outline.
    const bad=[];
    for(const f of ["ink-3","ink"])for(const b of ["bg","surface"])if(!(ratio(t[f],t[b])>=3))bad.push(`${f} on ${b} = ${ratio(t[f],t[b]).toFixed(2)}`);
    assert.deepEqual(bad,[]);
  });
}
