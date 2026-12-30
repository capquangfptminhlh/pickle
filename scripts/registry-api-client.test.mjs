import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
const source=await readFile(new URL('../assets/api.js',import.meta.url),'utf8');
function client(response){
  const context={window:{},localStorage:{getItem:()=>null,removeItem(){},setItem(){}},location:{pathname:'/admin.html'},fetch:async()=>response,Error};
  vm.runInNewContext(source,context);return context.window.PickleAPI;
}
for(const status of [200,500])test(`aborted JSON body (${status}) rejects instead of returning an empty state`,async()=>{
  const abort=new DOMException('The response body was aborted.','AbortError');
  const response=new Response(new ReadableStream({start(controller){controller.error(abort)}}),{status});
  await assert.rejects(client(response).adminState(),e=>e===abort);
});
test('a non-JSON server error still exposes the request status',async()=>{
  await assert.rejects(client(new Response('<h1>Unavailable</h1>',{status:503})).adminState(),e=>e.message==='REQUEST_FAILED'&&e.status===503);
});
test('an empty no-content response remains supported',async()=>{
  assert.equal(JSON.stringify(await client(new Response(null,{status:204})).request('/api/auth/logout',{method:'POST'})),'{}');
});

// Trạng thái lưu của giải không tự đổi khi đá xong, nên trang khách phải suy ra từ các trận.
function spectatorStatus(matches,{format='groups_knockout',status='draft',pastEvent=false}={}){
  const state={tournaments:[{id:'t',status,pastEvent}],divisions:[{id:'d',tournamentId:'t',format}],
    teams:[{id:'a',divisionId:'d'},{id:'b',divisionId:'d'}],matches:matches.map(m=>({divisionId:'d',a:'a',b:'b',...m}))};
  return client(new Response('{}')).spectatorView(state).tournaments[0].status;
}
const groupDone={status:'done',stage:'Bảng A',winner:'a'};
const final={stage:'Chung kết',bracketSlot:'F',status:'wait'};
test('a tournament with results reads as running, and as finished once the final has a winner',()=>{
  assert.equal(spectatorStatus([]),'draft');
  assert.equal(spectatorStatus([{status:'wait',stage:'Bảng A'}]),'draft');
  assert.equal(spectatorStatus([groupDone,{status:'wait',stage:'Bảng A'}]),'live');
  assert.equal(spectatorStatus([groupDone]),'live','finished pools are not the end of a knockout tournament');
  assert.equal(spectatorStatus([groupDone,final]),'live');
  assert.equal(spectatorStatus([groupDone,{...final,status:'done',winner:'a'}]),'completed');
  assert.equal(spectatorStatus([groupDone],{format:'round_robin'}),'completed');
  assert.equal(spectatorStatus([groupDone,{status:'wait',stage:'Bảng A'}],{pastEvent:true}),'past');
  assert.equal(spectatorStatus([groupDone],{status:'cancelled'}),'cancelled');
});
