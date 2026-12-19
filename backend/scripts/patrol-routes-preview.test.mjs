import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {startOperationsPreview} from './operations-preview.mjs';
import {patrolRoutesPreview} from './patrol-routes-preview.mjs';

const supervisor='route-supervisor-A';
const first=m=>m.sites[0].routes[0];
const current=m=>first(m).versions.at(-1);
const command=(m,op,values={},r=first(m),site=m.sites[0].site)=>({shiftId:m.shiftId,org:m.org,
  site,route:r?.id??null,revision:r?.revision??0,op,values});
const edited=m=>({name:current(m).name,points:current(m).points.slice().reverse()});
async function fixture(t) {
  const server=await startOperationsPreview(0);
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const origin='http://127.0.0.1:'+server.address().port,api=origin+'/api/preview/operations';
  async function call(b=null,id='ops-A',key=randomUUID()) {
    const res=await fetch(api+'/patrol-routes',{method:b?'POST':'GET',
      headers:{origin,'Content-Type':'application/json','X-Demo-Actor':id,'Idempotency-Key':key},
      body:b?JSON.stringify(b):undefined});
    const data=await res.json();
    assert.ok(data.requestId);
    if(!res.ok) assert.deepEqual(Object.keys(data).sort(),['code','requestId']);
    return {...data,status:res.status};
  }
  const scan=()=>fetch(api+'/patrols/PAT-001/checkpoints/5',{method:'POST',headers:{origin}});
  return {call,scan,start:await call(),api};
}

test('SEC-020 changing the order mid-patrol keeps progress and subsequent checkpoints on v1',async t=>{
  const {start,call,scan}=await fixture(t),original=current(start);
  assert.equal(first(start).run.completed,4);
  const draft=await call(command(start,'save',edited(start)));
  assert.equal(current(draft).state,'Draft');
  assert.deepEqual(first(draft).versions[0],original);
  const approved=await call(command(draft,'approve'),supervisor);
  assert.equal(current(approved).state,'Approved');
  const published=await call(command(approved,'publish'));
  assert.deepEqual(first(published).versions.map(v=>v.state),['Superseded','Effective']);
  assert.deepEqual(first(published).versions[0].points,original.points);
  assert.deepEqual(current(published).points,edited(start).points);
  assert.equal((await scan()).status,200);
  assert.equal((await scan()).status,200);
  const run=first(await call()).run;
  assert.equal(run.version,1);
  assert.equal(run.completed,5);
  assert.equal(run.events.length,1);
  assert.equal(run.events[0].checkpoint,original.points[4].id);
  assert.deepEqual(first(published).history.map(e=>e.actor),['ops-A',supervisor,'ops-A']);
});

test('SEC-020 retiring a route preserves evidence and prevents reuse',async t=>{
  const {start,call,scan}=await fixture(t);
  assert.equal((await call(command(start,'retire',{reason:' '}))).status,400);
  const removed=await call(command(start,'retire',{reason:'Replaced circuit'}));
  assert.equal(current(removed).state,'Retired');
  assert.equal((await call(command(removed,'save',edited(removed)))).code,'INACTIVE');
  assert.equal((await scan()).status,200);
  assert.deepEqual(current(await call()).points,current(start).points);
});

test('SEC-020 normalized labels, checkpoint identities, positions and required instructions',async t=>{
  const {start,call}=await fixture(t);
  for(const [change,expected] of [
    [{label:'SERVICE   gate'},'DUPLICATE_POINT'],[{id:current(start).points[4].id},'DUPLICATE_POINT'],
    [{x:88,y:84},'DUPLICATE_POSITION'],[{instructions:''},'INVALID_COMMAND'],
    [{x:101},'INVALID_COMMAND'],[{y:0.5},'INVALID_COMMAND'],[{number:1},'INVALID_COMMAND']]) {
    const v=structuredClone(edited(start));
    Object.assign(v.points[0],change);
    assert.equal((await call(command(start,'save',v))).code,expected);
  }
  assert.equal((await call(command(start,'save',{name:'Route',points:[]}))).status,400);
  assert.deepEqual(first(await call()),first(start));
});

test('SEC-020 site and company mismatch and copied checkpoint IDs are refused',async t=>{
  const {start,call,api}=await fixture(t),b=await call(null,'ops-B');
  assert.deepEqual(start.sites.map(s=>s.site),[1,2]);
  assert.deepEqual(b.sites.map(s=>s.site),[4]);
  for(const id of ['guard-A','client-a','unknown']) assert.equal((await call(null,id)).status,403);
  const save=command(start,'save',edited(start));
  for(const input of [{...save,site:2},{...save,org:'B'},{...save,site:3},{...save,route:first(b).id},
    {...save,values:edited(b)},command(start,'save',edited(start),null,2)]) assert.equal((await call(input)).status,403);
  save.values.points[0].id=current(b).points[0].id;
  assert.equal((await call(save)).status,403);
  assert.ok(!JSON.stringify(await (await fetch(api)).json()).includes(current(start).points[0].id));
});

test('SEC-020 create and edit a new route at Alder, discard and retain history',async t=>{
  const {start,call}=await fixture(t);
  const v={name:'Lobby',points:[{site:2,id:null,label:'Front desk',instructions:'Inspect <register>',x:0,y:100}]};
  const created=await call(command(start,'save',v,null,2)),route=created.sites[1].routes[0];
  assert.ok(route.versions[0].points[0].id);
  assert.equal((await call(command(start,'save',v,null,2))).code,'DUPLICATE_ROUTE');
  const m=await call(command(created,'save',{...v,name:'Lobby inspection',points:route.versions[0].points},route,2));
  const editedRoute=m.sites[1].routes[0];
  assert.equal(editedRoute.versions.length,1);
  const discarded=await call(command(m,'discard',{},editedRoute,2));
  assert.equal(discarded.sites[1].routes[0].versions[0].state,'Discarded');
  assert.equal(discarded.sites[1].routes[0].history.length,3);
});

test('SEC-020 stale, replay and competing commands cannot double-publish or skip approval',async t=>{
  const {start,call}=await fixture(t),key=randomUUID(),b=command(start,'save',edited(start));
  assert.equal((await call(b,supervisor)).status,403);
  assert.equal((await call({...b,shiftId:'old'})).code,'SHIFT_CHANGED');
  const m=await call(b,'ops-A',key);
  assert.equal((await call(b,'ops-A',key)).replay,true);
  assert.equal((await call({...b,op:'discard',values:{}},'ops-A',key)).code,'KEY_CONFLICT');
  assert.equal((await call(b)).code,'STALE');
  assert.equal((await call(command(m,'approve'))).status,403);
  assert.equal((await call(command(m,'publish'))).code,'STATE');
  const approved=await call(command(m,'approve'),supervisor);
  assert.equal((await call(command(approved,'save',edited(approved)))).code,'STATE');
  assert.equal((await call(command(approved,'publish'),supervisor)).status,403);
  const publish=command(approved,'publish');
  const responses=await Promise.all([call(publish),call(publish)]);
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);
});

test('SEC-020 checks current site, role and revoked rights on every read',async()=>{
  const actor={org:'A',role:'operations_manager',id:'ops-A',sites:[1]};
  const site={org:'A',site:1,state:'Active'},shift={patrols:[]};
  const {handle}=patrolRoutesPreview(shift,null,Date.now,[site],[site],[actor]);
  const read=()=>handle({method:'GET',headers:{'x-demo-actor':actor.id}},(status,data)=>({status,...data}));
  assert.equal((await read()).sites.length,1);
  actor.sites=[];
  assert.deepEqual((await read()).sites,[]);
  actor.sites=[1];
  actor.revoked=true;
  assert.equal((await read()).status,403);
  actor.revoked=false;
  actor.role='supervisor';
  assert.equal((await read()).status,403);
});
