import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const ctx={window:{},document:{addEventListener(){}}};
vm.runInNewContext(readFileSync(new URL('../assets/match-format.js',import.meta.url),'utf8'),ctx);
const mf=ctx.window.PickleMatchFormat;

test('MLP relay division yields numbered steps from its own fields',()=>{
  const steps=mf.howToSteps({format:'pool_to_knockout',eventType:'team',pointsToWin:27,relaySegmentPoints:9,relayTeamSize:3,advanceCount:2,bestOf:1},{});
  assert.ok(steps.length>=4);
  assert.equal(JSON.stringify(steps.find(s=>s.marks).marks),"[9,18,27]");
  assert.ok(steps.some(s=>/Top 2/.test(s.text)));
});
test('fields the tournament does not have produce no step',()=>{
  const steps=mf.howToSteps({format:'round_robin',eventType:'doubles'},{});
  assert.equal(steps.length,1); // only the format step -> page hides the block (needs >= 2)
  assert.equal(mf.howToSteps(null,{}).length,0);
  assert.ok(!mf.howToSteps({format:'round_robin',pointsToWin:11,bestOf:1},{}).some(s=>/Top|Hạng ba|đổi cặp/.test(s.title+s.text)));
});
test('organiser note is added only when present',()=>{
  const base={format:'single_elimination',pointsToWin:11,bestOf:3};
  assert.ok(!mf.howToSteps(base,{}).some(s=>s.title==='Lưu ý từ BTC'));
  assert.ok(mf.howToSteps(base,{description:'Mang giày đế mềm'}).some(s=>s.title==='Lưu ý từ BTC'));
});
test('tournament.html hides the block by default and tournament.js hides it under 2 steps',()=>{
  assert.match(readFileSync(new URL('../tournament.html',import.meta.url),'utf8'),/id="tourHowTo"[^>]*hidden/);
  assert.match(readFileSync(new URL('../assets/tournament.js',import.meta.url),'utf8'),/box\.hidden=steps\.length<2/);
});

test('an empty division is ignored; differing rules are labelled per division, identical rules merged',()=>{
  const main={id:'main',name:'Nội dung chính',format:'pool_to_knockout',pointsToWin:11,bestOf:3,advanceCount:2};
  const a={id:'a',name:'Đôi nam',format:'single_elimination',pointsToWin:11,bestOf:1};
  const b={id:'b',name:'Đôi nữ',format:'single_elimination',pointsToWin:15,bestOf:1};
  const run=(divs,ids,t={})=>JSON.parse(JSON.stringify(mf.howToGroups(divs,t,new Set(ids))));
  const two=run([main,a,b],['a','b'],{description:'Mang giày đế mềm'});
  assert.deepEqual(two.map(g=>g.names),[['Đôi nam'],['Đôi nữ'],['Chung cho cả giải']]);
  assert.ok(!JSON.stringify(two).includes('Thắng 2 trong 3'),'rules of the empty division are not shown');
  assert.deepEqual(run([main,a,{...a,id:'c',name:'Đôi nam U40'}],['a','c'])[0].names,['Đôi nam','Đôi nam U40']);
  assert.deepEqual(run([a],['a'])[0].names,[],'a single division needs no label');
  assert.deepEqual(run([main],[])[0].names,[],'before any team registers the only division is used');
});
