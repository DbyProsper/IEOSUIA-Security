import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {startOperationsPreview} from './operations-preview.mjs';
import {readinessExample,readinessPreview} from './readiness-preview.mjs';

const run={op:'run',scenario:'standard'},damaged={...run,scenario:'damaged'};
const step=(runId,step)=>({op:'step',runId,step});
const review=(runId,decision='forward')=>({op:'review',runId,decision});
const hold=runId=>({op:'hold',runId,reason:'Owner approval pending'});
const engineering='readiness-A-engineering',ops='readiness-A-operations',reviewer='readiness-A-security_reviewer';
const other='readiness-B-engineering';
async function fixture(t) {
  const server=await startOperationsPreview(0);
  t.after(()=>new Promise(done=>server.close(done)));
  const origin='http://127.0.0.1:'+server.address().port,base=origin+'/api/preview/operations';
  const shift=await (await fetch(base)).json();
  assert.equal(shift.readinessActors.length,6);
  assert.equal(shift.runs,undefined);
  const versions={A:1,B:1};
  const call=async(body=null,id=engineering,options={})=>{
    const actor=shift.readinessActors.find(a=>a.id===id);
    const org=actor?.org;
    const response=await fetch(base+'/readiness',{method:body?'POST':'GET',
      headers:{origin,'Content-Type':'application/json','X-Demo-Actor':id,'Idempotency-Key':options.key??randomUUID()},
      body:body?JSON.stringify({site:actor?.site,shiftId:shift.shiftId,version:options.version??versions[org],...body}):undefined});
    const data=await response.json();
    assert.equal(response.headers.get('cache-control'),'no-store');
    assert.ok(data.requestId);
    if (response.ok) {
      assert.equal(data.release,'HOLD');
      assert.equal(data.org,org);
      versions[org]=data.version;
    } else assert.deepEqual(Object.keys(data).sort(),['code','requestId']);
    return {status:response.status,...data};
  };
  return call;
}
async function rehearse(call,id) {
  for (const n of [1,2,3]) {
    const res=await call(step(id,n),ops);
    assert.equal(res.receipt.after,n===3?'review':'executed');
    assert.equal(res.runs.at(-1).completed,n);
  }
}
test('SEC-050 exercises both synthetic companies and isolates report, queue and outage evidence',async t=>{
  const call=await fixture(t);
  for (const actor of [engineering,other]) {
    const data=await call(run,actor);
    assert.equal(data.runs.length,1);
    const {log,digest,state,completed,...evidence}=data.runs[0];
    assert.equal(state,'executed');
    assert.equal(log.length,1);
    assert.equal(digest,createHash('sha256').update(JSON.stringify(evidence)).digest('hex'));
    assert.deepEqual(evidence.checks.map(c=>c.id),['isolation','load','restore','failover','outage']);
    assert.ok(evidence.checks.every(c=>c.ok && c.durationMs>=0));
    const [scope,load,restore,replay,outage]=evidence.checks;
    assert.equal(scope.summary,'4 / 4 denied');
    assert.match(load.detail,/24 completed · 12 shed/);
    assert.match(load.summary,/^p95 [\d.]+ ms/);
    assert.match(restore.detail,/Revoked device access blocked/);
    assert.equal(restore.summary,'2 / 2 recovered');
    assert.match(restore.detail,/one evidence-only decision preserved/);
    assert.equal(replay.summary,'1 event after replay');
    assert.equal(outage.summary,'1 job · 2 attempts');
    assert.doesNotMatch(JSON.stringify(data),/Demo handset|providerRef|Guard 01|shift reminder/i);
  }
});
test('SEC-050 damaged snapshot fails closed and remains after correction',async t=>{
  const call=await fixture(t);
  const failed=(await call(damaged)).runs[0];
  assert.equal(failed.state,'failed');
  assert.deepEqual(failed.checks.filter(c=>!c.ok).map(c=>c.id),['restore']);
  assert.match(failed.checks[2].detail,/Checksum mismatch/);
  assert.equal((await call(step(failed.id,1),ops)).code,'SEQUENCE');
  assert.equal((await call(review(failed.id),reviewer)).code,'SEQUENCE');
  const result=await call(run);
  assert.deepEqual(result.runs[0],failed);
  assert.equal(result.runs[1].state,'executed');
  assert.equal((await call(step(failed.id,1),ops)).status,403);
});
test('SEC-050 ordered operations rehearsal, reviewer and recorded hold never unlock activation',async t=>{
  const call=await fixture(t);
  const {id}=(await call(run)).runs[0];
  assert.equal((await call(step(id,2),ops)).code,'SEQUENCE');
  assert.equal((await call(hold(id),ops)).code,'SEQUENCE');
  assert.equal((await call(review(id),reviewer)).code,'SEQUENCE');
  assert.equal((await call(run)).code,'SEQUENCE');
  await rehearse(call,id);
  assert.equal((await call(step(id,4),ops)).code,'SEQUENCE');
  assert.equal((await call(review(id,'approve'),reviewer)).status,400);
  assert.equal((await call(review(id),reviewer)).receipt.after,'decision');
  assert.equal((await call({...hold(id),reason:'Deploy'},ops)).status,400);
  const held=await call(hold(id),ops);
  assert.equal(held.runs[0].state,'held');
  assert.ok(held.runs[0].log.every(row=>row.evidenceDigest===held.runs[0].digest));
  assert.deepEqual(held.runs[0].log.map(r=>r.actor),[engineering,ops,ops,ops,reviewer,ops]);
  assert.equal((await call(hold(id),ops)).status,409);
  assert.equal((await call({op:'activate'},ops)).status,400);
  assert.equal((await call()).version,7);
});
test('SEC-050 return for correction preserves the first review',async t=>{
  const call=await fixture(t);
  const {id}=(await call(run)).runs[0];
  await rehearse(call,id);
  const rejected=await call(review(id,'return'),reviewer);
  assert.equal(rejected.receipt.after,'returned');
  assert.equal((await call(hold(id),ops)).status,409);
  const rerun=await call(run);
  assert.deepEqual(rerun.runs[0],rejected.runs[0]);
  assert.notEqual(rerun.runs[1].id,id);
  assert.equal(rerun.runs[1].completed,0);
});
test('SEC-050 role matrix, foreign run, company, site and shift checks',async t=>{
  const call=await fixture(t);
  assert.equal((await call(null,'unknown')).status,403);
  assert.equal((await call({...run,site:4})).status,403);
  assert.equal((await call({...run,shiftId:randomUUID()})).code,'SHIFT_CHANGED');
  const {id}=(await call(run)).runs[0];
  for (const [body,roles] of [[run,[ops,reviewer]],[step(id,1),[engineering,reviewer]],
    [review(id),[ops,engineering]],[hold(id),[engineering,reviewer]]]) {
    for (const role of roles) assert.equal((await call(body,role)).status,403);
  }
  assert.equal((await call(step(id,1),'readiness-B-operations')).status,403);
  const b=await call(null,other);
  assert.deepEqual(b.runs,[]);
  assert.equal(b.version,1);
  assert.equal((await call()).version,2);
});
test('SEC-050 rejects malformed commands and forged evidence',async t=>{
  const call=await fixture(t);
  for (const b of [{...run,checks:[]},{...run,org:'B'},{...run,scenario:'live'},{op:'__proto__'},
    {...run,release:'APPROVED'},{...run,version:'1'}]) assert.equal((await call(b)).status,400);
  assert.equal((await call(run,engineering,{key:'bad'})).status,400);
  assert.equal((await call()).version,1);
});
test('SEC-050 lost response retry returns original receipt, changed input conflicts',async t=>{
  const call=await fixture(t),options={key:randomUUID(),version:1};
  const original=await call(run,engineering,options);
  const replay=await call(run,engineering,options);
  assert.equal(replay.replay,true);
  assert.deepEqual(replay.receipt,original.receipt);
  assert.deepEqual(replay.runs,original.runs);
  assert.equal((await call(damaged,engineering,options)).code,'KEY_CONFLICT');
  assert.equal((await call(run,engineering,{version:1})).code,'REFRESH');
});
test('SEC-050 concurrent attempts publish a single complete run',async t=>{
  const call=await fixture(t);
  const result=await Promise.all([call(run),call(damaged)]);
  assert.deepEqual(result.map(r=>r.status).sort(),[200,409]);
  const data=await call();
  assert.equal(data.runs.length,1);
  assert.equal(data.runs[0].checks.length,5);
});
test('SEC-050 changed results or detached receipts block the rehearsal without advancing it',async()=>{
  const groups=readinessExample(),shift={shiftId:randomUUID()};
  const handler=readinessPreview(shift,async req=>({input:req.input}),groups);
  const send=(id,body)=>handler({method:body?'POST':'GET',input:{...body,shiftId:shift.shiftId,site:1,version:groups[0].version},
    headers:{'x-demo-actor':id,'idempotency-key':randomUUID()}},(status,data)=>({status,...data}));
  await send(engineering,run);
  const saved=groups[0].runs[0];
  const original=saved.checks[0].summary;
  saved.checks[0].summary='Changed';
  assert.equal((await send(ops,step(saved.id,1))).code,'EVIDENCE_CHANGED');
  saved.checks[0].summary=original;
  saved.log[0].evidenceDigest='wrong';
  assert.equal((await send(ops)).code,'EVIDENCE_CHANGED');
  assert.equal((await send(ops,step(saved.id,1))).status,409);
  assert.equal((await send(other)).status,200);
  assert.equal(saved.completed,0);
  assert.equal(saved.log.length,1);
});

test('SEC-050 revocation during work stops publication and denies readback',async()=>{
  const groups=readinessExample(),shift={shiftId:randomUUID()};
  const handler=readinessPreview(shift,async()=>({input:{...run,shiftId:shift.shiftId,site:1,version:1}}),groups);
  const headers={'x-demo-actor':engineering,'idempotency-key':randomUUID()};
  const pending=handler({method:'POST',headers},status=>status);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(groups[0].busy,true);
  groups[0].actors[0].revoked=true;
  assert.equal(await pending,403);
  assert.equal(await handler({method:'GET',headers},status=>status),403);
  assert.equal(groups[0].runs.length,0);
  assert.equal(groups[0].busy,false);
});

test('SEC-050 replay checks role, evidence, runbook order, review and hold before publishing',async()=>{
  const events=[],shift={shiftId:randomUUID()},groups=readinessExample();
  const storage={open:(org,scope,apply)=>async change=>{
    events.push(structuredClone(change));
    apply(change);
    return true;
  }};
  const handler=readinessPreview(shift,async req=>({input:req.input}),groups,storage);
  const send=(id,body)=>handler({method:'POST',input:{...body,shiftId:shift.shiftId,site:1,version:groups[0].version},
    headers:{'x-demo-actor':id,'idempotency-key':randomUUID()}},status=>assert.equal(status,200));
  await send(engineering,run);
  const id=groups[0].runs[0].id;
  for(let i=1;i<=3;i++) await send(ops,step(id,i));
  await send(reviewer,review(id));
  await send(ops,hold(id));
  function restore(changes) {
    const restored=readinessExample();
    readinessPreview(shift,null,restored,{open(org,scope,apply){
      if(org==='A') changes.forEach(apply);
    }});
    return restored[0].runs;
  }
  assert.deepEqual(restore(events),groups[0].runs);
  for(const alter of [
    rows=>rows[0].evidence.checks[0].summary='changed',
    rows=>rows[1].receipt.after='review',
    rows=>rows[2].payload=rows[2].payload.replace(',2]',',3]'),
    rows=>rows[4].receipt.actor=engineering,
    rows=>rows[5].receipt.reason='Unsigned criteria',
    rows=>rows[5].key=rows[1].key
  ]) {
    const rows=structuredClone(events);
    alter(rows);
    assert.throws(()=>restore(rows),/Invalid readiness/);
  }
});
