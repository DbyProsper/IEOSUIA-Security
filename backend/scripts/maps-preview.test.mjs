import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {startOperationsPreview} from './operations-preview.mjs';
import {mapsExample,mapsPreview} from './maps-preview.mjs';

const start=Date.UTC(2026,11,16,9);
async function fixture(t) {
  let now=start;
  const server=await startOperationsPreview(0,undefined,()=>now);
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const origin='http://127.0.0.1:'+server.address().port;
  const api=origin+'/api/preview/operations';
  const desk=await (await fetch(api)).json();
  assert.equal(desk.mapActors.length,3);
  assert.ok(desk.mapActors.every(a=>Object.keys(a).length===2));
  async function call(input,actor='operator-A',key=randomUUID(),from=origin) {
    const res=await fetch(api+'/maps',{method:input?'POST':'GET',
      headers:{origin:from,'X-Demo-Actor':actor,'Content-Type':'application/json','Idempotency-Key':key},
      body:input?JSON.stringify({shiftId:desk.shiftId,...input}):undefined});
    const data=await res.json();
    assert.equal(res.headers.get('cache-control'),'no-store');
    if (from===origin) assert.ok(data.requestId);
    return {status:res.status,...data};
  }
  const initial=await call();
  assert.equal(initial.external,'BLOCKED_EXTERNAL');
  assert.equal(initial.contract,'mock-v1');
  const first=initial.sites[0];
  async function simulate(s,sample,actor) {
    const res=await call({id:s.id,version:s.version,sample},actor);
    assert.equal(res.status,200);
    return res.sites.find(r=>r.id===s.id);
  }
  return {initial,first,call,simulate,advance:ms=>{now+=ms;}};
}

test('SEC-046 expiry is exclusive and a future reading cannot become valid by waiting',async t=>{
  const {first,simulate,call,advance}=await fixture(t);
  const near=await simulate(first,'nearExpiry');
  assert.equal(near.visibleUntil,start+5000);
  advance(4999);
  assert.ok((await call()).sites[0].fix);
  advance(1);
  assert.equal((await call()).sites[0].fix,null);
  const future=await simulate(near,'future');
  assert.equal(future.reason,'CLOCK_SKEW');
  advance(60000);
  assert.equal((await call()).sites[0].fix,null);
  assert.ok((await simulate(future,'current')).fix);
});

test('SEC-046 provider, independent site geocode, reading and tile ages are scoped',async t=>{
  const {initial,first,call}=await fixture(t);
  assert.equal(initial.provider,'Demo Atlas');
  assert.equal(first.state,'ACTIVE');
  assert.equal(first.tiles.at,start-900000);
  assert.equal(first.site.at,start);
  assert.equal(first.reading.at,start-5000);
  assert.equal(first.reading.accuracy,12);
  assert.notEqual(first.fix.x,first.site.x);
  assert.deepEqual(initial.sites.map(s=>s.id),[1,2,3,5]);
  assert.deepEqual((await call(null,'supervisor-A')).sites.map(s=>s.id),[1,3]);
  assert.deepEqual((await call(null,'operator-B')).sites.map(s=>s.id),[4,6]);
  assert.equal((await call(null,'guard')).status,403);
});

test('SEC-046 outage, rate limit, timeout and bad signature keep only the original site reference',async t=>{
  const {simulate,advance,first,call}=await fixture(t);
  let s=first;
  for (const [sample,reason] of Object.entries({outage:'OFFLINE',limited:'RATE_LIMIT',timeout:'TIMEOUT',unsigned:'REJECTED'})) {
    advance(10000);
    s=await simulate(s,sample);
    assert.equal(s.reason,reason);
    assert.equal(s.state,'DEGRADED');
    assert.equal(s.cached,true);
    assert.deepEqual(s.site,first.site);
    assert.deepEqual(s.tiles,first.tiles);
    assert.equal(s.fix,null);
    assert.equal(s.reading,null);
    assert.equal(s.events[0].after.visible,false);
  }
  advance(86400000);
  assert.equal((await call()).sites[0].tiles.stale,true);
  advance(6*86400000);
  const expired=(await call()).sites[0];
  assert.equal(expired.reason,'EXPIRED');
  assert.equal(expired.site,null);
  assert.equal(expired.tiles,null);
  assert.equal((await simulate(expired,'current')).state,'ACTIVE');
});

test('SEC-046 stale tiles, poor accuracy and missing or expired readings suppress the overlay',async t=>{
  const {simulate,advance,first,call}=await fixture(t);
  advance(114999);
  assert.ok((await call()).sites[0].fix);
  advance(1);
  assert.equal((await call()).sites[0].fix,null);
  let s=first;
  for (const [sample,reason] of Object.entries({oldTiles:'OLD_TILES',poor:'POOR',missing:'MISSING',oldReading:'OLD_READING'})) {
    s=await simulate(s,sample);
    assert.equal(s.reason,reason);
    assert.equal(s.fix,null);
    if (sample==='poor') assert.deepEqual(s.reading,{accuracy:180,at:start+110000});
    if (sample==='oldTiles') assert.equal(s.tiles.stale,true);
    if (sample==='missing') assert.equal(s.reading,null);
  }
});

test('SEC-046 signed wrong-company cache cannot leak a site, tiles or reading',async t=>{
  const {first,simulate}=await fixture(t);
  let s=await simulate(first,'foreign');
  for (const sample of ['outage','timeout']) {
    assert.equal(s.reason,'CACHE_REJECTED');
    assert.equal(s.site,null);
    assert.equal(s.reading,null);
    assert.equal(s.fix,null);
    assert.equal(s.tiles,null);
    assert.doesNotMatch(JSON.stringify(s),/"[xy]"|unrelated|mac"/);
    s=await simulate(s,sample);
  }
  assert.equal((await simulate(s,'current')).state,'ACTIVE');
});

test('SEC-046 consent and admission are explicit and never restored by a lookup',async t=>{
  const {first,simulate}=await fixture(t);
  let s=await simulate(first,'withdraw');
  for (const sample of ['current','duplicate','admitted']) {
    s=await simulate(s,sample);
    assert.equal(s.reason,'NO_CONSENT');
    assert.equal(s.site,null);
    assert.equal(s.fix,null);
  }
  s=await simulate(s,'restore');
  assert.equal(s.state,'ADMITTED');
  assert.equal(s.site,null);
  s=await simulate(s,'unconfigured');
  s=await simulate(s,'current');
  assert.equal(s.state,'NOT_CONFIGURED');
  s=await simulate(s,'admitted');
  assert.equal(s.state,'ADMITTED');
  assert.equal((await simulate(s,'current')).state,'ACTIVE');
});

test('SEC-046 repeated provider response cannot freshen expired data or undo an outage',async t=>{
  const {first,simulate,advance}=await fixture(t);
  advance(120000);
  let s=await simulate(first,'duplicate');
  assert.equal(s.events[0].outcome,'DUPLICATE');
  assert.equal(s.reason,'OLD_READING');
  assert.deepEqual(s.reading,first.reading);
  s=await simulate(s,'outage');
  s=await simulate(s,'duplicate');
  assert.equal(s.reason,'OFFLINE');
  assert.equal(s.fix,null);
});

test('SEC-046 lost response returns one receipt and rechecks current consent, actor and version',async t=>{
  const {first,call,simulate}=await fixture(t);
  const key=randomUUID(),cmd={id:first.id,version:first.version,sample:'current'};
  const sent=await call(cmd,'operator-A',key);
  assert.equal(sent.receipt.by,'Operator · A');
  assert.equal(sent.receipt.before.visible,true);
  await simulate(sent.sites[0],'withdraw','supervisor-A');
  const retry=await call(cmd,'operator-A',key);
  assert.equal(retry.replay,true);
  assert.deepEqual(retry.receipt,sent.receipt);
  assert.equal(retry.sites[0].events.length,2);
  assert.equal(retry.sites[0].site,null);
  assert.equal((await call({...cmd,id:2},'operator-A',key)).code,'KEY_CONFLICT');
  assert.equal((await call(cmd,'supervisor-A',key)).code,'REFRESH');
  assert.equal((await call(cmd,'operator-B',key)).status,403);
});

test('SEC-046 refuses out-of-scope sites, extra coordinates, bad keys and stale shifts',async t=>{
  const {call}=await fixture(t);
  const cmd={id:2,version:1,sample:'current'};
  assert.equal((await call(cmd,'supervisor-A')).status,403);
  assert.equal((await call({...cmd,x:10})).status,400);
  assert.equal((await call({...cmd,sample:'custom'})).status,400);
  assert.equal((await call({...cmd,shiftId:'old'})).status,409);
  assert.equal((await call(cmd,'operator-A','bad')).status,400);
  assert.equal((await call(cmd,'operator-A',randomUUID(),'https://invalid.example')).status,403);
  assert.equal((await call()).sites[1].version,1);
});

test('SEC-046 tampered cached points, invalid geometry, revoked roles and changed contracts fail closed',async()=>{
  const sites=[{name:'Example',x:12,y:42},{name:'Invalid',x:101,y:12}];
  const db=mapsExample(sites,start);
  const handle=mapsPreview({sites,shiftId:'example'},null,()=>start,db);
  const read=()=>handle({method:'GET',headers:{'x-demo-actor':'operator-A'}},(status,m)=>({status,...m}));
  db.rows[0].cache.body.reading.x=65;
  const m=await read();
  assert.equal(m.sites[0].reason,'CACHE_REJECTED');
  assert.equal(m.sites[1].site,null);
  db.actors[0].revoked=true;
  assert.equal((await read()).status,403);
  db.actors[0].revoked=false;
  db.contract='unknown';
  assert.equal((await read()).status,503);
});

test('SEC-046 restored reading expires on its original clock and edited visibility is refused',async()=>{
  const shift={shiftId:randomUUID(),sites:[{name:'Example',x:12,y:42}]};
  const rows=[{kind:'seed',at:new Date(start).toISOString()}];
  const headers={'x-demo-actor':'operator-A','idempotency-key':randomUUID()};
  const open=now=>mapsPreview(shift,r=>({input:r.input}),()=>now,mapsExample(shift.sites,now),{
    open(org,scope,apply) {
      if(org==='A') for(const row of rows) apply(structuredClone(row));
      return async row=>{rows.push(structuredClone(row));apply(row);return true;};
    }
  });
  await open(start)({method:'POST',headers,input:{shiftId:shift.shiftId,id:1,version:1,sample:'nearExpiry'}},
    (status,m)=>assert.ok(m.sites[0].fix));
  await open(start+5000)({method:'GET',headers},(status,m)=>assert.equal(m.sites[0].fix,null));
  rows[1].event.after.visible=false;
  assert.throws(()=>open(start+5000),/Atlas receipt mismatch/);
});
