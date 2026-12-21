import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {startOperationsPreview} from './operations-preview.mjs';
import {qrExample,qrPreview,restoreQr} from './qr-preview.mjs';

async function fixture(t) {
  let now = Date.UTC(2026,11,16,9);
  const server = await startOperationsPreview(0,undefined,()=>now);
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const origin='http://127.0.0.1:'+server.address().port;
  const url=origin+'/api/preview/operations';
  const desk=async()=> (await fetch(url)).json();
  const shift=await desk();
  assert.equal(shift.qrActors.length,4);
  assert.equal(shift.qrActors.some(a=>'device' in a),false);
  async function call(input,actor='admin-A',key=randomUUID(),from=origin) {
    const res=await fetch(url+'/qr-adapter',{method:input?'POST':'GET',
      headers:{origin:from,'X-Demo-Actor':actor,'Content-Type':'application/json','Idempotency-Key':key},
      body:input?JSON.stringify({shiftId:shift.shiftId,...input}):undefined});
    const data=await res.json();
    if (from===origin) assert.ok(data.requestId);
    assert.equal(res.headers.get('cache-control'),'no-store');
    return {status:res.status,...data};
  }
  const data=await call();
  assert.equal(data.provider,'BLOCKED_EXTERNAL');
  assert.equal(data.contract,'mock-v1');
  const active=data.points.find(p=>p.rows.length);
  const empty=data.points.find(p=>!p.rows.length);
  return {call,active,empty,desk,shift,advance:ms=>now+=ms};
}
const action=(p,op,extra={})=>({point:p.id,version:p.version,op,...(op==='issue'?{}:{id:p.rows[0].id}),...extra});
const scan=(p,sample='current')=>action(p,'scan',{sample});
const at=(data,p)=>data.points.find(x=>x.id===p.id);

test('SEC-043 route readiness rechecks the active binding without consuming a presentation',async t=>{
  const {call,active,empty,advance}=await fixture(t);
  assert.equal(empty.readiness,'UNISSUED');
  const guard=await call(null,'guard-A');
  assert.ok(guard.points.every(p=>p.routeId===active.routeId && !p.events.length));
  assert.equal(at(guard,active).readiness,'VALID');
  assert.equal((await call(scan(active),'guard-A')).receipt.outcome,'VALID');
  advance(8*3600_000);
  assert.equal(at(await call(),active).readiness,'EXPIRED');
  const revoked=await call(action(active,'revoke',{reason:'Damaged'}));
  assert.equal(at(revoked,active).readiness,'REVOKED');
});

test('SEC-043 issuance, verification and activation are ordered, replayable and version bound',async t=>{
  const {call,empty}=await fixture(t);
  const key=randomUUID(), issue=action(empty,'issue');
  const parallel=await Promise.all([call(issue,'admin-A',key),call(issue,'admin-A',key)]);
  assert.deepEqual(parallel.map(x=>x.replay).sort(),[false,true]);
  assert.deepEqual(parallel[0].receipt,parallel[1].receipt);
  const candidate=at(parallel[0],empty);
  assert.equal(candidate.rows[0].state,'CANDIDATE');
  assert.equal((await call(issue)).status,409);
  assert.equal((await call(action(candidate,'activate'))).status,409);
  assert.equal((await call(scan(candidate),'guard-A')).receipt.outcome,'INACTIVE');
  const verify=action(candidate,'verify');
  assert.equal((await call(verify,'admin-A',key)).code,'KEY_CONFLICT');
  const verified=at(await call(verify),empty);
  assert.equal(verified.rows[0].state,'VERIFIED');
  assert.equal((await call(verify)).status,409);
  const active=at(await call(action(verified,'activate')),empty);
  assert.equal(active.rows[0].state,'ACTIVE');
  assert.equal(active.version,3);
  assert.equal(active.events.length,4);
  assert.equal((await call(scan(active),'guard-A')).receipt.outcome,'VALID');
});

test('SEC-043 one accepted sample, command replay and a copied badge leave patrol progress unchanged',async t=>{
  const {call,active,shift,desk}=await fixture(t);
  const key=randomUUID();
  const first=await call(scan(active),'guard-A',key);
  assert.equal(first.receipt.outcome,'VALID');
  assert.equal(first.receipt.device,'Handset A');
  assert.equal(first.receipt.shiftId,shift.shiftId);
  assert.equal(first.receipt.actor,'guard-A');
  assert.equal(first.receipt.point,active.id);
  assert.deepEqual((await call(scan(active),'guard-A',key)).receipt,first.receipt);
  const copy=await call(scan(active,'copy'),'guard-A');
  assert.equal(copy.receipt.outcome,'REPLAY');
  assert.equal(at(copy,active).events.length,2);
  assert.deepEqual((await desk()).patrols,shift.patrols);
});

test('SEC-043 revoked and superseded badges stay rejected, including after a delayed retry',async t=>{
  const {call,active}=await fixture(t);
  const first=await call(scan(active),'guard-A');
  const revoke=action(active,'revoke',{reason:'Damaged'});
  const revoked=at(await call(revoke),active);
  assert.equal(revoked.events[0].before,'ACTIVE');
  assert.equal(revoked.events[0].reason,'Damaged');
  assert.equal((await call(scan(active),'guard-A')).status,409);
  assert.equal((await call(scan(revoked),'guard-A')).receipt.outcome,'REVOKED');
  let p=revoked;
  for (const op of ['issue','verify','activate']) p=at(await call(action(p,op)),active);
  assert.equal(p.rows.length,2);
  assert.equal((await call({...scan(p),id:first.receipt.id},'guard-A')).receipt.outcome,'REVOKED');
  assert.equal((await call(scan(p),'guard-A')).receipt.outcome,'VALID');
});

test('SEC-043 wrong company or route, invalid signature, unknown, expiry, offline and outage fail closed',async t=>{
  const {call,active}=await fixture(t);
  for (const [sample,code] of Object.entries({company:'MISMATCH',route:'MISMATCH',signature:'BAD_SIGNATURE',
    unknown:'UNKNOWN',expired:'EXPIRED',offline:'STALE_VALIDATOR',outage:'UNAVAILABLE'})) {
    const res=await call(scan(active,sample),'guard-A');
    assert.equal(res.receipt.outcome,code);
    assert.equal(at(res,active).events[0].outcome,code);
    assert.equal(at(res,active).version,active.version);
  }
});

test('SEC-043 exact expiry prevents both activation and scanning',async t=>{
  const {call,active,empty,advance}=await fixture(t);
  const candidate=at(await call(action(empty,'issue')),empty);
  const verified=at(await call(action(candidate,'verify')),empty);
  advance(8*3600_000);
  const result=await call(action(verified,'activate'));
  assert.equal(result.receipt.outcome,'EXPIRED');
  assert.equal(result.receipt.after,'VERIFIED');
  assert.equal((await call(scan(active),'guard-A')).receipt.outcome,'EXPIRED');
});

test('SEC-043 admin, guard, organization and route scopes filter reads, mutations and history',async t=>{
  const {call,active,empty}=await fixture(t);
  const b=await call(null,'admin-B');
  assert.doesNotMatch(JSON.stringify(b),/Northbank|Riverside|North perimeter/);
  const guard=await call(null,'guard-A');
  assert.ok(guard.points.every(p=>p.route===active.route));
  assert.equal(at(guard,active).events.length,0);
  assert.deepEqual(Object.keys(active.rows[0]).sort(),['expired','expires','id','issued','state']);
  assert.equal(active.rows[0].expired,false);
  for (const op of ['verify','activate','revoke','issue']) {
    const input=action(op==='issue'?empty:active,op,op==='revoke'?{reason:'Damaged'}:{});
    for (const actor of ['admin-B','guard-A','unknown']) assert.equal((await call(input,actor)).status,403);
  }
  assert.equal((await call(scan(active))).status,403);
  assert.equal((await call(scan(active),'guard-B')).status,403);
  const hidden=(await call()).points.find(p=>p.route!==active.route && p.rows.length);
  assert.equal((await call(scan(hidden),'guard-A')).status,403);
  assert.equal((await call({...scan(active),id:hidden.rows[0].id},'guard-A')).status,403);
});

test('SEC-043 malformed requests, unrelated origin and stale shift are refused',async t=>{
  const {call,empty}=await fixture(t);
  const issue=action(empty,'issue');
  for (const extra of [{op:'start'},{id:'x'},{org:'A'},{version:'0'},{signature:'x'},{reason:'Bad'}])
    assert.equal((await call({...issue,...extra})).status,400);
  assert.equal((await call(issue,'admin-A','bad')).status,400);
  assert.equal((await call(issue,'admin-A',randomUUID(),'https://example.invalid')).status,403);
  assert.equal((await call({...issue,shiftId:'old'})).status,409);
  assert.equal(at(await call(),empty).rows.length,0);
});

test('SEC-043 adapter rechecks signature, revoked identities, handset and contract on the server',async()=>{
  const shift={shiftId:randomUUID(),sites:[{name:'Example'}],patrols:[{id:'PAT-001',site:0,total:1,completed:0,name:'Example'}]};
  const db=qrExample(shift,Date.now);
  const handler=qrPreview(shift,async req=>({input:req.input}),Date.now,db);
  const p=[...db.points.values()][0],guard=db.actors[1],key=randomUUID();
  const run=async()=>{
    let result;
    await handler({method:'POST',input:{shiftId:shift.shiftId,...scan(p)},headers:{'x-demo-actor':guard.id,'idempotency-key':key}},
      (status,data)=>{result={status,...data};});
    return result;
  };
  p.rows[0].expires+=1;
  assert.equal((await run()).receipt.outcome,'BAD_SIGNATURE');
  guard.deviceRevoked=true;
  assert.equal((await run()).status,403);
  guard.deviceRevoked=false;
  guard.revoked=true;
  assert.equal((await run()).status,403);
  guard.revoked=false;
  db.provider.contract=null;
  assert.equal((await run()).status,503);
  assert.equal(p.events.length,2);
});

test('SEC-043 restore checks scan outcomes at scan time, even after expiry',async()=>{
  const shift={shiftId:randomUUID(),sites:[{name:'Example'}],patrols:[{id:'PAT-001',site:0,total:1,completed:0,name:'Example'}]};
  let now=Date.UTC(2026,11,16,9);
  const clock=()=>now,events=[];
  const start=async()=>{
    const db=qrExample(shift,clock);
    await restoreQr(db,{open(org,scope,apply) {
      for(const event of events) apply(structuredClone(event));
      return async payload=>{
        const event={seq:events.length+1,...structuredClone(payload)};
        events.push(event);
        apply(structuredClone(event));
        return true;
      };
    }},clock);
    return db;
  };
  const db=await start(),point=db.points.values().next().value;
  const handler=qrPreview(shift,()=>({input:{...scan(point),shiftId:db.shifts.get('A')}}),clock,db);
  await handler({method:'POST',headers:{'x-demo-actor':'guard-A','idempotency-key':randomUUID()}},
    (status,data)=>assert.equal(data.receipt.outcome,'VALID'));
  now+=86400000;
  assert.equal((await start()).points.get(point.id).events.at(-1).outcome,'VALID');
  events.at(-1).receipt.outcome='UNKNOWN';
  await assert.rejects(start,/Invalid QR register/);
});
