import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {startOperationsPreview} from './operations-preview.mjs';
import {privacyRegister} from './privacy-register.mjs';
import {privacyExample,privacyPreview} from './privacy-preview.mjs';

const start=Date.UTC(2026,11,16,10),hour=3600000;
const admin='company_admin-A',auditor='auditor-A',guard='guard-A';
const policy=(days,exports=true)=>({op:'policy',days,exports});
const disclosure={op:'export',purpose:'duty-compliance'};

async function fixture(t) {
  let now=start;
  const server=await startOperationsPreview(0,undefined,()=>now);
  t.after(()=>new Promise(done=>server.close(done)));
  const origin='http://127.0.0.1:'+server.address().port,base=origin+'/api/preview/operations';
  const desk=await (await fetch(base)).json();
  assert.equal(desk.privacyActors.length,6);
  assert.equal(desk.privacyRecords,undefined);
  const call=async(input,actor=guard,version=1,key=randomUUID(),from=origin)=>{
    const site=desk.privacyActors.find(a=>a.id===actor)?.site;
    const r=await fetch(base+'/location-policy',{method:input?'POST':'GET',
      headers:{origin:from,'Content-Type':'application/json','X-Demo-Actor':actor,'Idempotency-Key':key},
      body:input?JSON.stringify({shiftId:desk.shiftId,site,version,...(typeof input==='string'?{op:input}:input)}):undefined});
    assert.equal(r.headers.get('cache-control'),'no-store');
    const data=await r.json();
    if (origin===from) assert.ok(data.requestId);
    return {status:r.status,...data};
  };
  return {call,advance:hours=>{now+=hours*hour;}};
}

test('SEC-048 access view survives sample churn and purge without disclosing location details',async t=>{
  const {call}=await fixture(t);
  await call('allow');
  await call('sample',guard,2);
  await call(disclosure,auditor,3);
  await call({...disclosure,purpose:'marketing'},auditor,3);
  for(let i=0;i<31;i++) await call('sample',guard,3+i);
  const out=await call('advance',admin,34);
  assert.equal(out.count,0);
  assert.ok(!out.audit.some(r=>r.op==='export'));
  assert.deepEqual(out.access.map(r=>[r.reason,r.disclosed]),[['PURPOSE_DENIED',0],[null,1]]);
  assert.doesNotMatch(JSON.stringify(out.access),/Demo gate|accuracyMeters|sourceAt/);
  assert.deepEqual((await call(null,'guard-B')).access,[]);
  const mine=await call('dsar',guard,out.version);
  assert.equal(mine.access[0].disclosed,0);
  assert.equal(mine.report.history.find(r=>r.op==='export').disclosed,1);
});

test('SEC-048 explicit opt-in, decline, withdrawal and attempted exception',async t=>{
  const {call}=await fixture(t);
  assert.equal((await call()).consent,'pending');
  assert.equal((await call('sample')).code,'NO_CONSENT');
  assert.equal((await call('decline')).consent,'declined');
  assert.equal((await call('sample',guard,2)).status,403);
  assert.equal((await call('allow',guard,2)).consent,'allowed');
  assert.equal((await call('sample',guard,3)).count,1);
  assert.equal((await call('withdraw',guard,4)).consent,'withdrawn');
  assert.equal((await call({op:'sample',override:true},guard,5)).status,400);
  assert.equal((await call('sample',guard,5)).code,'NO_CONSENT');
  assert.equal((await call()).count,1);
});

test('SEC-048 off-duty refusal at exact time boundary and fresh notice on new assignment',async t=>{
  const {call,advance}=await fixture(t);
  await call('allow');
  advance(8);
  assert.equal((await call('sample',guard,2)).code,'OFF_DUTY');
  assert.equal((await call()).consent,'ended');
  assert.equal((await call('assign',admin,3)).consent,'pending');
  assert.equal((await call('sample',guard,4)).code,'NO_CONSENT');
  assert.equal((await call('end',guard,4)).consent,'ended');
  assert.equal((await call('allow',guard,5)).code,'OFF_DUTY');
});

test('SEC-048 scoped DSAR and purpose-bound auditor export with access receipts',async t=>{
  const {call}=await fixture(t);
  await call('allow');
  await call('sample',guard,2);
  const denied=await call({...disclosure,purpose:'marketing'},auditor,3);
  assert.equal(denied.code,'PURPOSE_DENIED');
  assert.equal(denied.report,undefined);
  const res=await call(disclosure,auditor,3);
  assert.equal(res.report.records[0].sourceAt,start);
  assert.equal(res.report.records[0].accuracyMeters,12);
  assert.equal(res.report.history,undefined);
  assert.equal(res.receipt.requestId,res.report.requestId);
  const mine=await call('dsar',guard,3);
  assert.equal(mine.report.subject,guard);
  assert.deepEqual(mine.report.records,res.report.records);
  assert.equal(mine.report.history.at(-1).purpose,'duty-compliance');
  assert.equal(mine.report.history.at(-2).reason,'PURPOSE_DENIED');
  for (const actor of [admin,guard,auditor]) {
    const summary=await call(null,actor);
    assert.equal(summary.audit[0].op,'dsar');
    assert.doesNotMatch(JSON.stringify(summary),/Demo gate|accuracyMeters|Synthetic site fixture/);
  }
});

test('SEC-048 policy change revokes consent, restricts exports and never extends older samples',async t=>{
  const {call,advance}=await fixture(t);
  await call('allow');
  await call('sample',guard,2);
  const key=randomUUID();
  assert.equal((await call(disclosure,auditor,3,key)).report.records.length,1);
  const change=await call(policy(7,false),admin,3);
  assert.equal(change.consent,'pending');
  assert.equal(change.policy.revision,2);
  assert.equal((await call(disclosure,auditor,3,key)).code,'PURPOSE_DENIED');
  assert.equal((await call('sample',guard,4)).code,'NO_CONSENT');
  await call('allow',guard,4);
  await call('sample',guard,5);
  advance(24);
  const s=await call();
  assert.equal(s.count,1);
  assert.equal(s.nextExpiry,start+7*24*hour);
  assert.equal(s.audit[0].op,'purge');
  const shorter=await call(policy(1),admin,s.version);
  assert.equal(shorter.count,0);
  assert.equal(shorter.nextExpiry,null);
});

test('SEC-048 enabling exports cannot widen an earlier notice or restore withdrawn access',async t=>{
  const {call}=await fixture(t);
  await call('allow');
  await call('sample',guard,2);
  await call(policy(1,false),admin,3);
  await call('allow',guard,4);
  await call('sample',guard,5);
  await call(policy(1,true),admin,6);
  await call('allow',guard,7);
  await call('sample',guard,8);
  const exported=await call(disclosure,auditor,9);
  assert.equal(exported.exportable,1);
  assert.equal(exported.receipt.disclosed,1);
  assert.deepEqual(exported.report.records.map(r=>r.notice),[3]);
  assert.equal((await call('dsar',guard,9)).report.records.length,3);
});

test('SEC-048 clock advance purges at expiry, old request cannot restore exported data',async t=>{
  const {call}=await fixture(t);
  await call('allow');
  await call('sample',guard,2);
  const key=randomUUID();
  const original=await call('dsar',guard,3,key);
  assert.equal(original.report.records.length,1);
  const advanced=await call('advance',admin,3);
  assert.equal(advanced.count,0);
  assert.equal(advanced.consent,'ended');
  const replay=await call('dsar',guard,3,key.toUpperCase());
  assert.equal(replay.replay,true);
  assert.equal(replay.report,null);
  assert.equal(replay.receipt.requestId,original.requestId);
  assert.deepEqual((await call(disclosure,auditor,advanced.version)).report.records,[]);
});

test('SEC-048 actor operation boundaries, company and site isolation, invalid payloads',async t=>{
  const {call}=await fixture(t);
  for (const [actor,ops] of [[guard,[policy(1),'advance','assign',disclosure]],
    [admin,['sample','allow','withdraw','decline','end','dsar',disclosure]],
    [auditor,['sample','allow','withdraw','decline','end','dsar','advance','assign',policy(1)]]]) {
    for (const op of ops) assert.equal((await call(op,actor)).status,403);
  }
  assert.equal((await call('allow','supervisor-A')).status,403);
  assert.equal((await call({op:'dsar',site:4})).status,403);
  assert.equal((await call({...disclosure,site:1},'auditor-B')).status,403);
  assert.equal((await call(policy(0),admin)).status,400);
  assert.equal((await call({op:'sample',lat:0,lon:0})).status,400);
  assert.equal((await call({op:'allow',shiftId:'old'})).code,'SHIFT_CHANGED');
  assert.equal((await call('allow',guard,1,randomUUID(),'http://other.invalid')).status,403);
  await call('allow');
  await call('sample',guard,2);
  const other=await call('dsar','guard-B');
  assert.equal(other.report.records.length,0);
  assert.ok(other.audit.every(r=>r.org==='B' && r.site===4));
  assert.equal(other.consent,'pending');
});

test('SEC-048 stale notice, concurrent retries and changed idempotency fingerprint',async t=>{
  const {call}=await fixture(t);
  await call(policy(7),admin);
  assert.equal((await call('allow')).code,'REFRESH');
  await call('allow',guard,2);
  const key=randomUUID();
  const both=await Promise.all([call('sample',guard,3,key),call('sample',guard,3,key)]);
  assert.ok(both.every(r=>r.count===1));
  assert.equal(both[0].receipt.requestId,both[1].receipt.requestId);
  assert.equal((await call('sample',guard,4,key)).code,'KEY_CONFLICT');
  assert.equal((await call('sample',guard,3)).code,'REFRESH');
  assert.equal((await call()).count,1);
});

test('SEC-048 revoked actor, wrong site and wrong guard cannot read',async()=>{
  const groups=privacyExample(start);
  const handle=privacyPreview({},null,()=>start,groups);
  const read=()=>handle({method:'GET',headers:{'x-demo-actor':guard}},status=>status);
  assert.equal(await read(),200);
  const actor=groups[0].actors[0];
  actor.revoked=true;
  assert.equal(await read(),403);
  actor.revoked=false;
  actor.site=4;
  assert.equal(await read(),403);
  actor.site=1;
  groups[0].owner='someone-else';
  assert.equal(await read(),403);
});

test('SEC-048 recovery rejects a consent state that contradicts its withdrawal',async()=>{
  const rows=[],shift={shiftId:randomUUID()};
  function open() {
    const groups=privacyExample(start);
    const register=privacyRegister({liveSamples:new Map([['A',[]],['B',[]]]),
      open(org,scope,apply) {
        if(org==='A') for(const row of rows) apply(structuredClone(row));
        return async row=>{rows.push(JSON.parse(JSON.stringify(row)));apply(row);return true;};
      }
    },groups,shift,()=>start);
    return register.wrap(privacyPreview(shift,r=>({input:r.input}),()=>start,groups));
  }
  const run=open();
  await run({method:'POST',headers:{'x-demo-actor':guard,'idempotency-key':randomUUID()},
    input:{op:'sample',site:1,shiftId:shift.shiftId,version:1}},status=>assert.equal(status,403));
  open();
  for(const op of ['allow','withdraw']) {
    await run({method:'POST',headers:{'x-demo-actor':guard,'idempotency-key':randomUUID()},
      input:{op,site:1,shiftId:shift.shiftId,version:rows.length}},status=>assert.equal(status,200));
  }
  open();
  rows[2].state.consent='allowed';
  assert.throws(open,/Policy history mismatch/);
});
