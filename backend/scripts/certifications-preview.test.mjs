import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {startOperationsPreview} from './operations-preview.mjs';
import {staffExample} from './staff-preview.mjs';
import {certificationActors,certificationsPreview} from './certifications-preview.mjs';

const start=Date.parse('2026-12-17T21:59:59Z');
const hr='staff-A-hr',north='review-A-North',south='review-A-South',other='staff-B-hr';
const row=(m,id)=>m.rows.find(r=>r.id===id);
const item=(m,id,type='licence')=>row(m,id).items.find(i=>i.type===type);
const cmd=(m,id,op,values)=>({op,id,values,org:m.org,today:m.today,shiftId:m.shiftId,
  version:row(m,id).version,staffVersion:row(m,id).staffVersion});
const check=(m,id,slot='day',date=m.today)=>cmd(m,id,'check',{slot,date});
const submit=(m,id,type='licence')=>cmd(m,id,'submit',{type,...item(m,id,type).sample});
const review=(m,id,op='verify',type='licence')=>cmd(m,id,op,{type,reason:'Demo review',
  source:item(m,id,type)[op==='revoke'?'current':'pending'].source});
const first='A-0001',expired='A-0002',boundary='A-0003';
async function fixture(t) {
  let now=start;
  const server=await startOperationsPreview(0,undefined,()=>now);
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const origin='http://127.0.0.1:'+server.address().port;
  async function call(body=null,actor=hr,key=randomUUID(),route='certifications') {
    const res=await fetch(origin+'/api/preview/operations/'+route,{method:body?'POST':'GET',
      headers:{origin,'Content-Type':'application/json','X-Demo-Actor':actor,'Idempotency-Key':key},
      body:body?JSON.stringify(body):undefined});
    assert.equal(res.headers.get('cache-control'),'no-store');
    const data=await res.json();
    if(!res.ok) assert.deepEqual(Object.keys(data).sort(),['code','requestId']);
    return {...data,status:res.status};
  }
  const staff=(body,key)=>call(body,hr,key,'staff');
  return {call,staff,m:await call(),advance:ms=>{now+=ms;}};
}

test('SEC-012 company and branch isolation, no HR records in supervisor responses',async t=>{
  const {call,m}=await fixture(t);
  const n=await call(null,north),s=await call(null,south),b=await call(null,other);
  assert.ok(n.rows.every(r=>r.branch==='North' && r.items.every(i=>!i.sample)));
  assert.ok(s.rows.every(r=>r.branch==='South'));
  assert.ok(b.rows.every(r=>r.id.startsWith('B-')));
  assert.ok(!JSON.stringify(n).includes('DEMO-011'));
  for(const actor of ['guard-A','staff-A-company_admin','review-B-South'])
    assert.equal((await call(null,actor)).status,403);
  assert.equal((await call(check(m,first),south)).status,403);
  assert.equal((await call({...check(m,first),org:'B'},other)).status,403);
  assert.equal((await call(submit(m,first),north)).status,403);
});

test('SEC-012 last valid day includes shifts ending at midnight, excludes overnight coverage',async t=>{
  const {call,m,advance}=await fixture(t);
  const key=randomUUID();
  assert.equal((await call(check(m,boundary,'evening'),north,key)).receipt.check.allowed,true);
  const night=await call(check(m,boundary,'night'),north);
  assert.deepEqual(night.receipt.check.reasons,['Safety training · Expires during shift']);
  assert.equal((await call(check(m,boundary,'day','2026-12-18'))).receipt.check.allowed,false);
  advance(1000);
  assert.equal((await call(check(m,boundary,'evening'),north,key)).code,'STALE');
  assert.equal(row(await call(),boundary).check.allowed,false);
});

test('SEC-012 effective alerts are stable across reads and change on SAST rollover',async t=>{
  const {call,m,advance}=await fixture(t);
  const before=item(m,boundary,'training').alert;
  assert.equal(before.state,'Expiring');
  assert.equal(before.due,'2026-11-17');
  assert.deepEqual(item(await call(),boundary,'training').alert,before);
  assert.equal(item(m,first,'training').alert,null);
  advance(1000);
  const after=item(await call(),boundary,'training').alert;
  assert.notEqual(after.id,before.id);
  assert.equal(after.due,'2026-12-18');
  assert.equal(after.state,'Expired');
  assert.deepEqual(item(await call(null,north),boundary,'training').alert,after);
  advance(89*86400000);
  assert.equal(item(await call(),first,'training').alert.state,'Expiring');
});

test('SEC-012 company policy separates optional expiries, required and missing credentials',async t=>{
  const {call,m}=await fixture(t);
  assert.equal(row(m,expired).check.allowed,false);
  assert.equal(row(m,'A-0004').check.allowed,false);
  assert.ok(item(m,'A-0005','document').alert);
  assert.equal(row(m,'A-0005').check.allowed,true);
  const b=await call(null,other);
  assert.equal(item(b,'B-0001','training').state,'Expired');
  assert.equal(row(b,'B-0001').check.allowed,true);
  assert.equal(item(m,'A-0007').state,'Missing');
});

test('SEC-012 rejects forged dates, wrong guard, stale evidence and silent overrides',async t=>{
  const {call,m}=await fixture(t);
  const input=submit(m,expired);
  assert.equal((await call({...input,values:{...input.values,until:'2099-12-31'}})).code,'EVIDENCE');
  assert.equal((await call({...input,id:first})).code,'EVIDENCE');
  assert.equal((await call({...input,override:true})).status,400);
  assert.equal((await call(check(m,first,'day','2027-02-29'))).status,400);
  assert.equal((await call(check(m,first,'unknown'))).status,400);
  const sent=await call(input);
  const verify=review(sent,expired);
  assert.equal((await call(verify)).status,403);
  assert.equal((await call(verify,south)).status,403);
  assert.equal((await call({...verify,values:{...verify.values,reason:' '}},north)).status,400);
  const rejected=await call(review(sent,expired,'reject'),north);
  assert.equal(item(rejected,expired).pending,null);
  assert.equal((await call(verify,north)).code,'STALE');
  assert.equal(row(rejected,expired).history.length,2);
});

test('SEC-012 renewal retains expiry until verification and concurrent review records one decision',async t=>{
  const {call,m}=await fixture(t);
  const key=randomUUID(),input=submit(m,expired);
  const sent=await call(input,hr,key);
  assert.equal(row(sent,expired).check.allowed,false);
  assert.deepEqual(item(sent,expired).alert,item(m,expired).alert);
  assert.deepEqual((await call(input,hr,key)).receipt,sent.receipt);
  assert.equal((await call(submit(m,first),hr,key)).code,'KEY_CONFLICT');
  const results=await Promise.all([call(review(sent,expired),north),call(review(sent,expired),north)]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  const verified=await call();
  assert.equal(item(verified,expired).alert,null);
  assert.ok(row(verified,expired).check.allowed);
  assert.equal(row(verified,expired).history[0].before.current.source,item(m,expired).current.source);
  assert.equal(row(verified,expired).history[0].actor,north);
  assert.equal(row(verified,expired).history.length,2);
});

test('SEC-012 connects revocation to staff shift checks and rejects old positive receipts',async t=>{
  const {call,staff,m}=await fixture(t);
  const key=randomUUID(),staffKey=randomUUID();
  const shift={org:'A',id:first,version:1,shiftId:m.shiftId,op:'shift',values:null};
  assert.ok((await call(check(m,first),north,key)).receipt.check.allowed);
  assert.equal((await staff(shift,staffKey)).receipt.decision,'Eligible');
  const sent=await call(submit(m,first));
  assert.ok(row(sent,first).check.allowed);
  const revoked=await call(review(sent,first,'revoke'));
  assert.equal(item(revoked,first).state,'Revoked');
  assert.equal((await call(check(m,first),north,key)).code,'STALE');
  assert.equal((await staff(shift,staffKey)).code,'STALE');
  assert.equal((await staff(shift)).receipt.decision,'Blocked');
  assert.equal((await staff({...shift,op:'device'})).receipt.decision,'Eligible');
  assert.equal((await call(review(revoked,first),north)).status,200);
  assert.equal((await staff(shift)).receipt.decision,'Eligible');
});

test('SEC-012 staff edits invalidate reviews and termination preserves history',async t=>{
  const {call,staff,m}=await fixture(t);
  const sent=await call(submit(m,first));
  await staff({org:'A',id:first,version:1,shiftId:m.shiftId,op:'terminate',values:{reason:'Demo'}});
  assert.equal((await call(review(sent,first),north)).code,'STALE');
  const latest=await call();
  assert.equal((await call(review(latest,first),north)).code,'TERMINATED');
  assert.equal(row(latest,first).check.allowed,false);
  assert.equal(item(latest,first).alert,null);
  assert.equal(row(latest,first).history[0].requestId,sent.receipt.requestId);
});

test('SEC-012 revoked reviewer denied after body read',async()=>{
  const actors=certificationActors(),groups=staffExample(start);
  const api=certificationsPreview({shiftId:'demo'},async()=>{
    actors.find(a=>a.id===north).revoked=true;
    return {input:{}};
  },()=>start,groups,actors);
  assert.equal(await api.handle({headers:{'x-demo-actor':north},method:'POST'},s=>s),403);
});
