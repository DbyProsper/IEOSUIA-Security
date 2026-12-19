import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture} from './patrol-test-fixture.mjs';

function command(m,op='start',reason='') {
  const {shiftId,org,site,device,patrol,route,version,session:{assignment,clockIn}}=m;
  return {shiftId,org,site,device,assignment,clockIn,patrol,route,version,revision:m.execution.revision,op,reason};
}
async function setup(t,org) {
  const f=await fixture(t,org,'runs');
  const run=(body=null,id=f.guard,key,signer)=>f.call(body,id,'patrol-runs',key,signer);
  const start=await run();
  assert.equal(start.state,'Scheduled');
  assert.equal(start.completed,0);
  assert.equal(start.capture,undefined);
  return {...f,run,start};
}

test('SEC-022 concurrent starts and recovery from a lost reply create exactly one start',async t=>{
  const {run,start,guard,api}=await setup(t);
  const b=command(start),key=randomUUID();
  const [one,two]=await Promise.all([run(b,guard,key),run(b,guard,key)]);
  assert.equal(one.state,'In progress');
  assert.deepEqual(one.receipt,two.receipt);
  assert.notEqual(one.replay,two.replay);
  assert.equal((await run(b)).code,'RUN_CHANGED');
  assert.equal((await run(command(one))).code,'RUN_STATE');
  assert.equal((await run(command(one,'finish'),guard,key)).code,'KEY_CONFLICT');
  assert.equal((await run()).execution.changes.length,1);
  for(const op of ['start','checkpoints/1']) assert.equal((await fetch(api+'/patrols/PAT-001/'+op,
    {method:'POST',headers:{origin:new URL(api).origin}})).status,409);
});

test('SEC-022 verified stops advance once, the last stop still requires explicit finish',async t=>{
  const {run,start,scan,call,guard,supervisor,api}=await setup(t);
  let m=await run(command(start));
  const key=randomUUID(),first=scan(m);
  m=await call(first,guard,undefined,key);
  const again=await call(first,guard,undefined,key);
  assert.deepEqual(again.execution,m.execution);
  assert.equal((await call(first)).receipt.outcome,'REPLAY');
  assert.equal((await run()).completed,1);
  for(let i=1;i<start.total;i++) m=await call(scan(m,'current',i%2?'NFC':'QR'));
  assert.equal(m.completed,6);
  assert.equal(m.state,'In progress');
  assert.equal(m.capture,undefined);
  assert.equal((await run(command(m,'incomplete','Stopped'))).code,'ALL_RECORDED');
  const finish=command(m,'finish'),k=randomUUID(),end=await run(finish,guard,k);
  assert.equal(end.state,'Complete');
  assert.deepEqual(end.receipt.missed,[]);
  assert.deepEqual((await run(finish,guard,k)).receipt,end.receipt);
  const review=await run(null,supervisor);
  assert.equal(review.execution.changes.length,2);
  assert.ok(review.execution.points.every(p=>p.state==='Recorded' && p.receipt));
  const register=await (await fetch(api)).json();
  assert.equal(register.patrols[0].state,'Complete');
  assert.ok(!JSON.stringify(register).includes(end.receipt.requestId));
});

test('SEC-022 early finish retains missed stops and late offline sync cannot rewrite the outcome',async t=>{
  const {run,start,scan,call,api,supervisor}=await setup(t,'B');
  const m=await run(command(start)),next=await call(scan(m)),pending=scan(next);
  assert.equal((await run(command(next,'finish'))).code,'STOPS_REMAIN');
  assert.equal((await run(command(next,'incomplete',' '))).status,400);
  const closed=await run(command(next,'incomplete','Gate inaccessible'));
  assert.equal(closed.state,'Incomplete');
  assert.equal(closed.completed,1);
  assert.deepEqual(closed.receipt.missed,start.execution.points.slice(1).map(p=>p.id));
  const late=await call(pending);
  assert.equal(late.receipt.outcome,'RUN_CLOSED');
  assert.equal(late.capture,undefined);
  const review=await run(null,supervisor);
  assert.equal(review.execution.changes[1].reason,'Gate inaccessible');
  assert.deepEqual(review.execution.points.map(p=>p.state),['Recorded','Missed','Missed','Missed','Missed']);
  assert.equal((await run(command(late))).code,'RUN_STATE');
  assert.equal((await (await fetch(api)).json()).patrols[1].state,'Incomplete');
});

test('SEC-022 delayed sync changes the revision and invalidates a stale finish request',async t=>{
  const {run,start,scan,call,advance}=await setup(t);
  const m=await run(command(start)),pending=scan(m);
  advance(23000);
  const recorded=await call(pending);
  assert.equal(recorded.execution.points[0].at,pending.at);
  assert.equal((await run(command(m,'incomplete','Obstruction'))).code,'RUN_CHANGED');
  assert.equal((await run()).state,'In progress');
});

test('SEC-022 route publication mid-run preserves the assigned plan and original checkpoint IDs',async t=>{
  const {run,start,scan,call}=await setup(t);
  const m=await run(command(start));
  let routes=await call(null,'ops-A','patrol-routes');
  const original=routes.sites[0].routes[0].versions[0];
  for(const op of ['save','approve','publish']) {
    const route=routes.sites[0].routes[0];
    routes=await call({op,org:'A',site:start.site,shiftId:start.shiftId,route:route.id,revision:route.revision,
      values:op==='save'?{name:'New order',points:original.points.slice().reverse()}:{}},
      op==='approve'?'route-supervisor-A':'ops-A','patrol-routes');
    assert.equal(routes.status,200);
  }
  assert.equal(routes.receipt.number,2);
  assert.deepEqual((await run()).execution,m.execution);
  const next=await call(scan(m));
  assert.equal(next.receipt.checkpoint,original.points[0].id);
  assert.equal(next.version,1);
});

test('SEC-022 guard commands enforce scope, signed handset, active duty and read-only supervision',async t=>{
  const {run,start,guard,supervisor,clock}=await setup(t);
  const b=command(start);
  for(const delta of [{org:'B'},{site:4},{patrol:'PAT-002'},{route:randomUUID()},{version:2},{device:'Spare'}])
    assert.equal((await run({...b,...delta})).status,403);
  assert.equal((await run({...b,clockIn:randomUUID()})).code,'DUTY_CHANGED');
  assert.equal((await run(b,supervisor)).status,403);
  assert.equal((await run(b,guard,undefined,null)).code,'PROOF_REQUIRED');
  assert.equal((await run(b,'supervisor-B')).status,403);
  const active=await run(b);
  assert.equal((await run(null,supervisor)).capture,undefined);
  assert.equal((await run(null,'supervisor-B')).state,'Scheduled');
  assert.equal((await clock('out')).receipt.status,'Accepted');
  assert.equal((await run(command(active,'incomplete','Closed'))).code,'DUTY_CHANGED');
  assert.equal((await run()).capture,undefined);
});
