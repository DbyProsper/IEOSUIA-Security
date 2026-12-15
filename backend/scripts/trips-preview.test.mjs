import { it } from 'node:test';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { startOperationsPreview } from './operations-preview.mjs';
import example from '../../web/public/operations/example.cjs';

const plan={kind:'plan',plate:'DEMO-103',version:1,from:0,to:2,consent:true};
const officer='fleet-01',operator='operator-north';

async function fixture(t) {
  let now=Date.parse('2026-12-15T09:00:00Z');
  const shift=example();
  const server=await startOperationsPreview(0,shift,()=>now);
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const origin='http://127.0.0.1:'+server.address().port;
  const api=origin+'/api/preview/operations';
  async function send(body,{actor=officer,branch='north',resource='trips',key=randomUUID(),status=200}={}) {
    const res=await fetch(api+'/'+resource+'/'+branch,{method:body?'POST':'GET',
      headers:{origin,'X-Demo-Actor':actor,'Idempotency-Key':key,'Content-Type':'application/json'},
      body:body?JSON.stringify({shiftId:shift.shiftId,...body}):undefined});
    const data=await res.json();
    if (status!==null) assert.equal(res.status,status,data.error);
    assert.ok(data.requestId);
    if (!res.ok) {assert.equal(data.rows,undefined);assert.equal(data.receipt,undefined);}
    return {...data,status:res.status};
  }
  const act=(kind,version,options)=>send({kind,id:'TR-001',version},options);
  async function start(consent=true) {
    await send({...plan,consent});
    return (await act('start',1)).rows[0];
  }
  return {send,act,start,shift,tick:ms=>now+=ms,general:async()=>(await fetch(api)).text()};
}

it('SEC-038 no feed, distinct source and receipt times, stale at five minutes even after retry',async t=>{
  const {start,act,tick,send}=await fixture(t);
  const row=await start();
  assert.equal(row.telemetry.status,'No feed');
  assert.equal(row.telemetry.latest,null);
  const timeout=await act('timeout',2);
  assert.equal(timeout.rows[0].telemetry.health,'Timed out');
  assert.equal(timeout.rows[0].telemetry.count,0);
  tick(299999);
  const delivered=(await act('retry',3)).rows[0].telemetry;
  assert.equal(delivered.status,'Recent');
  assert.equal(delivered.provider,'Atlas simulator');
  assert.equal(delivered.latest.sourceAt,timeout.receipt.at);
  assert.equal(delivered.latest.receivedAt,'2026-12-15T09:04:59.999Z');
  tick(1);
  assert.equal((await send()).rows[0].telemetry.status,'Stale');
  await act('retry',4,{status:409});
});

it('SEC-038 duplicate delivery preserves the original event, timestamp and stale marker',async t=>{
  const {start,act,tick}=await fixture(t);
  await start();
  const first=await act('import',2);
  tick(600000);
  const retry=await act('duplicate',3);
  assert.equal(retry.receipt.outcome,'Duplicate ignored');
  assert.equal(retry.receipt.eventId,first.receipt.eventId);
  assert.equal(retry.rows[0].telemetry.count,1);
  assert.equal(retry.rows[0].telemetry.status,'Stale');
  assert.deepEqual(retry.rows[0].telemetry.latest,first.rows[0].telemetry.latest);
});

it('SEC-038 out-of-order GPS stays in history without moving the latest position',async t=>{
  const {start,act,tick}=await fixture(t);
  await start();
  tick(150000);
  const first=await act('import',2);
  tick(1000);
  const older=await act('older',3);
  assert.equal(older.receipt.outcome,'Older point ignored');
  assert.ok(older.receipt.sourceAt<first.receipt.sourceAt);
  assert.equal(older.rows[0].telemetry.count,2);
  assert.deepEqual(older.rows[0].telemetry.latest,first.rows[0].telemetry.latest);
  assert.equal((await act('duplicate',4)).rows[0].telemetry.count,2);
});

it('SEC-038 ignored deliveries cannot clear a signature failure or change the last known point',async t=>{
  const {start,act}=await fixture(t);
  await start();
  const initial=(await act('import',2)).rows[0].telemetry;
  for (const [index,kind] of ['invalid','duplicate','older'].entries()) {
    const {telemetry}=(await act(kind,3+index)).rows[0];
    assert.equal(telemetry.status,'Last known');
    assert.equal(telemetry.health,'Signature rejected');
    assert.deepEqual(telemetry.latest,initial.latest);
  }
  assert.equal((await act('import',6)).rows[0].telemetry.status,'Recent');
});

it('SEC-038 rejects invalid signatures and revoked device callbacks, including abandoned retries',async t=>{
  const {start,act,send}=await fixture(t);
  await start();
  const bad=await act('invalid',2);
  assert.equal(bad.receipt.outcome,'Signature rejected');
  assert.equal(bad.rows[0].telemetry.count,0);
  await act('import',3);
  const outage=await act('timeout',4);
  assert.equal(outage.rows[0].telemetry.status,'Last known');
  await act('revoke',5);
  await act('retry',6,{status:409});
  const rejected=await act('import',6);
  assert.equal(rejected.receipt.outcome,'Device rejected');
  const result=(await send(undefined,{actor:operator})).rows[0];
  assert.equal(result.telemetry.count,1);
  assert.equal(result.telemetry.latest,null);
  assert.equal(result.telemetry.health,'Device revoked');
  assert.equal(JSON.stringify(result).includes('progress'),false);
});

it('SEC-038 manual trips, closed trips and untrusted input cannot import positions',async t=>{
  const {start,act,send}=await fixture(t);
  await send({...plan,provider:'custom'},{status:400});
  await send({...plan,consent:'true'},{status:400});
  await send({...plan,to:0},{status:400});
  const trip=await start(false);
  assert.equal(trip.telemetry.status,'Manual only');
  await act('import',2,{status:409});
  await send({id:trip.id,kind:'import',version:2,position:20},{status:400});
  await act('complete',2);
  await act('import',3,{status:409});
  assert.equal((await send()).rows[0].state,'Completed');
});

it('SEC-038 branch, site, company, operator and revoked permissions are rechecked on replay',async t=>{
  const {shift,send,act,general}=await fixture(t);
  await send({...plan,to:5},{status:403});
  await send({...plan,plate:'DEMO-202'},{status:403});
  await send(plan,{actor:operator,status:403});
  await send(undefined,{actor:'manager-01',status:403});
  const key=randomUUID();
  await send(plan,{key});
  assert.equal((await send(undefined,{actor:operator})).rows[0].actions.length,0);
  assert.equal((await send(undefined,{actor:'fleet-02',branch:'south'})).rows.length,0);
  await act('start',1,{actor:'fleet-02',branch:'south',status:403});
  assert.ok(!(await general()).includes('TR-001'));
  shift.tripActors[0].company='demo-company-b';
  await send(plan,{key,status:403});
  shift.tripActors[0].company='demo-company-a';
  shift.fleetActors=shift.fleetActors.filter(a=>a.id!==officer);
  await send(plan,{key,status:403});
});

it('SEC-038 overlapping reservations and stale vehicle or command versions cannot win twice',async t=>{
  const {send,act}=await fixture(t);
  const results=await Promise.all([plan,{...plan,to:1}].map(b=>send(b,{status:null})));
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  const key=randomUUID();
  const started=await act('start',1,{key});
  await act('import',2);
  const retry=await act('start',1,{key});
  assert.deepEqual(retry.receipt,started.receipt);
  assert.equal(retry.rows[0].version,3);
  await act('cancel',1,{key,status:409});
  await act('complete',2,{status:409});
  await act('complete',3);
  await send({...plan,version:0},{status:409});
  assert.equal((await send(plan)).rows.length,2);
});

it('SEC-038 SEC-037 handoff blocks unsafe starts, retirement and transfer until cancellation',async t=>{
  const {send,act}=await fixture(t);
  const manager={actor:'manager-01',resource:'vehicles'};
  const move={kind:'transfer',destination:'south',plate:plan.plate,version:1};
  await send({...plan,plate:'DEMO-102'},{status:409});
  await send(plan);
  await send(move,{...manager,status:409});
  await send({kind:'retire',plate:plan.plate,version:1},{...manager,status:409});
  await send({kind:'hold',reason:'Awaiting parts',plate:plan.plate,version:1},manager);
  await act('start',1,{status:409});
  await act('cancel',1);
  await send({...move,version:2},manager);
  assert.equal((await send()).rows[0].state,'Cancelled');
  const south=await send(undefined,{branch:'south',actor:'fleet-02'});
  assert.equal(south.rows.length,0);
  assert.ok(south.vehicles.some(v=>v.plate===plan.plate && !v.reserved));
});
