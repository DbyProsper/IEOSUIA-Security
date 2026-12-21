import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {startOperationsPreview} from './operations-preview.mjs';
import {offlineExample,offlinePreview,validateOfflineChange} from './offline-preview.mjs';
import {appProof,createAppKey} from '../../web/public/operations/device-proof.js';

const start=Date.UTC(2026,11,16,9);
const event=(seq,kind='incident',at=start-600000+seq)=>({seq,id:randomUUID(),at,kind});
const sync=event=>({op:'sync',event});
const resolve=(target,version,decision='retain')=>({op:'resolve',target,version,decision});

async function fixture(t) {
  let now=start;
  const server=await startOperationsPreview(0,undefined,()=>now);
  t.after(()=>new Promise(done=>server.close(done)));
  const origin='http://127.0.0.1:'+server.address().port;
  const base=origin+'/api/preview/operations';
  const desk=await (await fetch(base)).json();
  assert.equal(desk.offlineActors.length,8);
  const pairs=new Map();
  for(const a of desk.offlineActors.filter(a=>a.role==='guard')) pairs.set(a.id,await createAppKey());
  const call=async(input,actor='guard-A',key=randomUUID(),from=origin)=>{
    const profile=desk.offlineActors.find(a=>a.id===actor);
    const {site,device}=profile??{};
    const body=input?{shiftId:desk.shiftId,site,device,...input}:null;
    const proof=pairs.has(actor)?await appProof(desk.shiftId,profile,body,key,pairs.get(actor),now):{};
    const res=await fetch(base+'/offline-sync',{method:input?'POST':'GET',
      headers:{...proof,origin:from,'Content-Type':'application/json','X-Demo-Actor':actor,'Idempotency-Key':key},
      body:body?JSON.stringify(body):undefined});
    const m=await res.json();
    assert.equal(res.headers.get('cache-control'),'no-store');
    if (from===origin) assert.ok(m.requestId);
    return {status:res.status,...m};
  };
  return {call,advance:ms=>{now+=ms;}};
}

test('SEC-047 confirmations count replay once and separate review decisions by handset',async t=>{
  const {call}=await fixture(t);
  const a=event(1),b=event(2,'clock'),c=event(3,'clock');
  await call(sync(a));
  await call(sync(b));
  const batch=await call(sync(c));
  assert.deepEqual(batch.delivery,{through:3,applied:1,open:2,retained:0,excluded:0});
  const kept=await call(resolve(b.id,batch.version),'supervisor-A');
  const reviewed=await call(resolve(c.id,kept.version,'exclude'),'supervisor-A');
  assert.deepEqual(reviewed.delivery,{through:3,applied:1,open:0,retained:1,excluded:1});
  assert.deepEqual((await call(sync(b))).delivery,reviewed.delivery);
  assert.equal((await call(null,'supervisor-B')).delivery.through,0);
  await call({op:'revoke',version:reviewed.version},'supervisor-A');
  assert.equal((await call()).delivery,null);
});

test('SEC-047 out of order leaves a visible gap, ordered retry preserves device times and IDs',async t=>{
  const {call,advance}=await fixture(t);
  const a=event(1),b=event(2,'checkpoint');
  const gap=await call(sync(b),'guard-A',b.id);
  assert.equal(gap.status,409);
  assert.equal(gap.code,'GAP');
  assert.equal(gap.expected,1);
  assert.equal((await call()).rows.length,0);
  const first=await call(sync(a));
  assert.equal(first.receipt.at,start);
  advance(4000);
  const result=await call(sync(b),'guard-A',b.id);
  assert.equal(result.receipt.at,start+4000);
  assert.deepEqual(result.rows.map(r=>r.event),[a,b]);
  assert.equal(result.receipt.after,'APPLIED');
  assert.equal(result.receipt.actor,'guard-A');
  assert.equal(result.receipt.org,'A');
  assert.equal(result.receipt.site,1);
});

test('SEC-047 lost reply, parallel retries and repeated SOS drills cannot duplicate original effects',async t=>{
  const {call}=await fixture(t);
  const sos=event(1,'sos');
  const results=await Promise.all([sos.id,sos.id,randomUUID()].map(key=>call(sync(sos),'guard-A',key)));
  assert.equal(new Set(results.map(r=>r.receipt.requestId)).size,1);
  assert.equal(results.filter(r=>r.replay).length,2);
  assert.ok(results.every(r=>r.rows.length===1));
  const repeat=await call(sync(event(2,'sos')));
  assert.equal(repeat.receipt.reason,'REPEAT_DRILL');
  assert.equal(repeat.receipt.after,'CONFLICT');
  assert.equal(repeat.rows.length,2);
});

test('SEC-047 rejects UUID, sequence and command collisions without replacing an original',async t=>{
  const {call}=await fixture(t);
  const a=event(1),key=randomUUID();
  await call(sync(a),'guard-A',key);
  assert.equal((await call(sync({...a,id:a.id.toUpperCase(),seq:2}))).code,'ID_COLLISION');
  assert.equal((await call(sync({...a,seq:2}))).code,'ID_COLLISION');
  assert.equal((await call(sync({...a,at:a.at+1}))).code,'ID_COLLISION');
  assert.equal((await call(sync(event(1)))).code,'SEQUENCE_TAKEN');
  assert.equal((await call(sync(event(2)),'guard-A',key)).code,'KEY_CONFLICT');
  assert.deepEqual((await call()).rows.map(r=>r.event),[a]);
});

test('SEC-047 quarantine repeated scan, missing evidence and clock skew without blocking later sequences',async t=>{
  const {call}=await fixture(t);
  for (const [e,reason] of [[event(1,'checkpoint'),null],[event(2,'checkpoint'),'REPEAT_SCAN'],
    [event(3,'clock'),'MISSING_EVIDENCE'],[event(4,'incident',start-700000),'CLOCK_SKEW'],
    [event(5),null],[event(6,'incident',start+70000),'CLOCK_SKEW']]) {
    const {receipt,rows}=await call(sync(e));
    assert.equal(receipt.after,reason?'CONFLICT':'APPLIED');
    assert.equal(receipt.reason,reason);
    assert.deepEqual(rows.at(-1).event,e);
  }
});

test('SEC-047 supervisor decision is append-only, versioned, replayable and never grants credit',async t=>{
  const {call}=await fixture(t);
  const e=event(1,'clock'),sup='supervisor-A';
  const original=await call(sync(e),'guard-A',e.id);
  const cmd=resolve(e.id,original.version),key=randomUUID();
  assert.equal((await call(cmd)).status,403);
  assert.equal((await call(cmd,'supervisor-B')).status,403);
  const reviewed=await call(cmd,sup,key);
  assert.equal(reviewed.receipt.after,'RETAINED');
  assert.equal(reviewed.receipt.actor,sup);
  assert.deepEqual((await call(cmd,sup,key)).receipt,reviewed.receipt);
  assert.equal((await call({...cmd,decision:'exclude'},sup,key)).code,'KEY_CONFLICT');
  assert.equal((await call(cmd,sup)).code,'REFRESH');
  assert.equal((await call(resolve(e.id,reviewed.version),sup)).code,'NOT_OPEN');
  const replay=await call(sync(e),'guard-A',e.id);
  assert.deepEqual(replay.receipt,original.receipt);
  assert.deepEqual(replay.rows[0].event,e);
  assert.deepEqual(replay.rows[0].review,reviewed.receipt);
  const second=await call(sync(event(2,'clock')));
  const excluded=await call(resolve(second.receipt.target,second.version,'exclude'),sup);
  assert.equal(excluded.receipt.after,'REJECTED');
  assert.equal(excluded.rows.length,2);
});

test('SEC-047 revocation while offline blocks uploads, prior replays and protected readback',async t=>{
  const {call}=await fixture(t);
  const e=event(1),pending=event(2);
  await call(sync(e),'guard-A',e.id);
  const revoked=await call({op:'revoke',version:2},'supervisor-A');
  assert.equal(revoked.blocked,'REVOKED');
  assert.equal((await call(sync(pending))).code,'DEVICE_REVOKED');
  assert.equal((await call(sync(e),'guard-A',e.id)).status,403);
  assert.deepEqual((await call()).rows,[]);
  assert.equal((await call(null,'supervisor-A')).rows.length,1);
  assert.equal((await call(sync(event(1)),'guard-B')).status,200);
});

test('SEC-047 scope, actor, origin, enrollment expiry and stale shift checks precede sync',async t=>{
  const {call,advance}=await fixture(t);
  const e=event(1);
  assert.equal((await call(null,'unknown')).status,403);
  assert.equal((await call(sync(e),'supervisor-A')).status,403);
  assert.equal((await call({op:'revoke',version:1})).status,403);
  assert.equal((await call({...sync(e),device:'Demo handset B'})).status,403);
  assert.equal((await call({...sync(e),site:4})).status,403);
  assert.equal((await call({...sync(e),shiftId:'old'})).code,'SHIFT_CHANGED');
  assert.equal((await call(sync(e),'guard-A',e.id,'https://invalid.example')).status,403);
  await call(sync(e));
  assert.equal((await call(resolve(e.id,1),'supervisor-B')).status,403);
  assert.deepEqual((await call(null,'supervisor-B')).rows,[]);
  advance(86400000);
  assert.equal((await call(sync(event(2)))).code,'DEVICE_EXPIRED');
});

test('SEC-047 malformed envelopes cannot reserve a device sequence',async t=>{
  const {call}=await fixture(t);
  for (const change of [{at:'later'},{at:-1},{id:'invalid'},{kind:'live'},{seq:0},{seq:1.2},{accepted:true}]) {
    assert.equal((await call(sync({...event(1),...change}))).status,400);
  }
  assert.equal((await call(sync(event(1)),'guard-A','bad')).status,400);
  assert.equal((await call()).version,1);
});

test('SEC-047 rechecks enrollment owner and actor status after request body arrives',async()=>{
  const db=offlineExample(start);
  const req={method:'POST',headers:{'x-demo-actor':'guard-A','idempotency-key':randomUUID()}};
  const handle=offlinePreview({shiftId:'demo'},async()=>{
    db[0].actors[0].revoked=true;
    return {input:{...sync(event(1)),device:db[0].device,site:1,shiftId:'demo'}};
  },()=>start,db);
  assert.equal(await handle(req,status=>status),403);
  db[0].actors[0].revoked=false;
  db[0].owner='other';
  assert.equal(await handle({...req,method:'GET'},status=>status),403);
  assert.equal(db[0].rows.length,0);
});

test('SEC-047 restoring a retained conflict cannot silently change the recorded decision',()=>{
  const [g]=offlineExample(start),target=randomUUID(),requestId=randomUUID();
  const actor='supervisor-A',command='A/supervisor-A/resolve/'+randomUUID();
  const change={actor,command,kind:'resolve',at:start,requestId,payload:JSON.stringify([1,target,'retain']),
    auditReceipt:{actor,by:'Supervisor · A',device:g.device,org:g.org,site:g.site,at:start,requestId,
      version:2,target,before:'CONFLICT',after:'RETAINED'}};
  assert.equal(validateOfflineChange(g,change),command);
  change.auditReceipt.after='REJECTED';
  assert.throws(()=>validateOfflineChange(g,change),/Offline decision mismatch/);
});
