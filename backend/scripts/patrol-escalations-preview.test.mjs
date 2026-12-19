import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture} from './patrol-test-fixture.mjs';

const lead='sla-A-0',first='sla-A-1',second='sla-A-2',minute=60000;
async function setup(t) {
  const f=await fixture(t,'A','escalations');
  const sla=(body=null,id=lead,key)=>f.call(body,id,'automation-rules',key);
  const read=await sla();
  const body=(m,op,values={})=>({shiftId:m.shiftId,site:m.site,version:m.version,op,
    ...(op==='duty'?{}:{source:m.cases[0].source}),...values});
  const act=(m,op,id=lead,values={},key)=>sla(body(m,op,values),id,key);
  const run=async(op,reason='')=>{
    const m=await f.call(null,f.guard,'patrol-runs');
    if(!op) return m;
    const {shiftId,org,site,device,patrol,route,version,session:{assignment,clockIn}}=m;
    return f.call({shiftId,org,site,device,assignment,clockIn,patrol,route,version,revision:m.execution.revision,op,reason},f.guard,'patrol-runs');
  };
  const finish=async m=>{
    for(let i=m.completed;i<m.total;i++) m=await f.call(f.scan(m));
    return run('finish');
  };
  return {...f,sla,read,act,body,run,finish};
}

test('SEC-023 exact due and grace boundaries, duplicated workers, late observation and timeout',async t=>{
  const {sla,read,advance}=await setup(t);
  const c=read.cases[0];
  assert.equal(c.source,'PAT-001');
  assert.equal(c.due-c.sourceAt,5*minute);
  advance(c.sourceAt-read.now-1);
  assert.equal((await sla()).cases[0].state,'watching');
  advance(1);
  assert.equal((await sla()).cases[0].state,'overdue');
  advance(5*minute-1);
  assert.equal((await sla()).cases[0].attempts.length,0);
  advance(1);
  const checks=await Promise.all([sla(),sla(),sla()]);
  for(const m of checks) {
    assert.equal(m.cases[0].kind,'Missed patrol');
    assert.equal(m.cases[0].state,'escalated');
    assert.equal(m.patrolHistory.filter(r=>r.op==='escalate').length,1);
    assert.equal(m.cases[0].attempts.length,1);
    assert.equal(m.cases[0].attempts[0].receipt,checks[0].cases[0].attempts[0].receipt);
  }
  advance(7*minute);
  assert.equal((await sla()).cases[0].timeout.target,'supervisor');
  assert.equal((await sla()).cases[0].attempts.length,2);
});

test('SEC-023 late patrol retains its case after finish and a delayed timer skips no threshold',async t=>{
  const {run,finish,sla,read,advance}=await setup(t);
  await run('start');
  advance(32*minute);
  assert.equal((await finish(await run())).state,'Complete');
  const m=await sla(),c=m.cases[0];
  assert.equal(c.kind,'Late patrol');
  assert.equal(c.state,'escalated');
  assert.equal(c.atTrigger.completed,0);
  assert.equal(c.progress.state,'Complete');
  assert.equal(c.ackDue,read.cases[0].due+5*minute);
  assert.equal(c.attempts.length,2);
});

test('SEC-023 explicit finish in grace satisfies the watch',async t=>{
  const {run,finish,sla,advance}=await setup(t);
  advance(16*minute);
  await finish(await run('start'));
  advance(15*minute);
  const c=(await sla()).cases[0];
  assert.equal(c.state,'satisfied');
  assert.deepEqual(c.attempts,[]);
});

test('SEC-023 early finish with missed stops remains actionable',async t=>{
  const {run,sla,advance}=await setup(t);
  await run('start');
  await run('incomplete','Duty interrupted');
  advance(22*minute);
  const c=(await sla()).cases[0];
  assert.equal(c.kind,'Missed patrol');
  assert.equal(c.progress.state,'Incomplete');
});

test('SEC-023 shift patrol cancellation stops a scheduled run, guard start and future timers',async t=>{
  const {read,act,sla,advance,run}=await setup(t);
  const m=await act(read,'jump');
  assert.equal((await act(m,'cancel',lead,{reason:' '})).status,400);
  const cancelled=await act(m,'cancel',lead,{reason:'Demo shift cancelled'});
  assert.equal(cancelled.cases[0].state,'cancelled');
  assert.equal((await run('start')).code,'RUN_STATE');
  advance(60*minute);
  assert.deepEqual((await sla()).cases[0].attempts,[]);
});

test('SEC-023 failed notification has no receipt, retry and ack are idempotent and scoped',async t=>{
  const {read,sla,act}=await setup(t);
  const m=await act(await act(await act(read,'failNext'),'jump'),'jump');
  const [failed,notice]=m.cases[0].attempts;
  assert.equal(failed.status,'Failed');
  assert.equal(failed.receipt,undefined);
  assert.ok(notice.receipt);
  assert.equal((await act(m,'cancel',lead,{reason:'Too late'})).status,409);
  const k=randomUUID(),retry=await act(m,'retry',lead,{},k);
  assert.equal((await act(m,'retry',lead,{},k)).replay,true);
  assert.ok(retry.cases[0].attempts[2].receipt);
  assert.equal((await act(retry,'retry')).status,409);
  assert.equal((await act(retry,'ack',second)).status,403);
  assert.equal((await act(retry,'ack',lead)).status,403);
  assert.equal((await act(retry,'ack','sla-B-1')).status,403);
  assert.equal((await sla(null,'guard-A')).status,403);
  const other=await sla(null,'sla-B-0');
  assert.equal(other.cases[0].source,'PAT-002');
  assert.ok(!JSON.stringify(other).includes('PAT-001'));
  const key=randomUUID(),ack=await act(retry,'ack',first,{},key);
  assert.equal((await act(retry,'ack',first,{},key)).receipt.requestId,ack.receipt.requestId);
  assert.equal((await act(ack,'resolve',first,{reason:'Covered'},key)).code,'KEY_CONFLICT');
});

test('SEC-023 owner retained until relief accepts, stale writes fail and resolution preserves patrol',async t=>{
  const {read,act,sla,advance}=await setup(t);
  const m=await act(await act(read,'jump'),'jump');
  const ack=await act(m,'ack',first);
  assert.equal((await act(ack,'resolve',first,{reason:''})).status,400);
  const offer=await act(ack,'offer',first,{owner:second,reason:'Relief on site'});
  assert.equal(offer.cases[0].owner,first);
  assert.equal((await act(offer,'accept',first)).status,403);
  assert.equal((await act(offer,'resolve',first,{reason:'Close'})).status,409);
  assert.equal((await act(offer,'reroute',lead,{owner:second,reason:'Shift handover'})).status,403);
  const accepted=await act(offer,'accept',second);
  assert.equal(accepted.receipt.reason,offer.receipt.requestId);
  assert.equal(accepted.cases[0].owner,second);
  assert.equal((await act(offer,'accept',second)).code,'REFRESH');
  assert.equal((await act(accepted,'resolve',first,{reason:'Close'})).status,403);
  const resolved=await act(accepted,'resolve',second,{reason:'Replacement arranged'});
  advance(25*minute);
  assert.equal((await sla()).cases[0].state,'resolved');
  assert.equal(resolved.cases[0].progress.state,'Scheduled');
  assert.equal(resolved.cases[0].attempts.length,2);
});

test('SEC-023 off-call owner triggers supervisor routing with explicit acceptance',async t=>{
  const {read,act,sla}=await setup(t);
  const off=await act(read,'duty',lead,{owner:first,enabled:false});
  const m=await act(await act(off,'jump'),'jump');
  assert.equal(m.cases[0].attempts[0].status,'Unavailable');
  assert.equal(m.cases[0].attempts[1].target,'supervisor');
  assert.equal((await sla(null,first)).status,403);
  const offer=await act(m,'offer',lead,{owner:second,reason:'Off call'});
  assert.equal(offer.cases[0].owner,first);
  const accepted=await act(offer,'accept',second);
  assert.equal(accepted.cases[0].state,'acknowledged');
  assert.equal(accepted.cases[0].owner,second);
});

test('SEC-023 losing relief cover withdraws the offer without transferring ownership',async t=>{
  const {read,act}=await setup(t);
  const m=await act(await act(read,'jump'),'jump');
  const offer=await act(m,'offer',lead,{owner:second,reason:'Shift handover'});
  const lost=await act(offer,'duty',lead,{owner:second,enabled:false});
  assert.equal(lost.cases[0].offer,null);
  assert.equal(lost.cases[0].owner,first);
  assert.equal(lost.cases[0].attempts.at(-1).kind,'Relief operator unavailable');
  const restored=await act(lost,'duty',lead,{owner:second,enabled:true});
  assert.equal((await act(restored,'accept',second)).status,403);
  assert.equal((await act(restored,'ack',first)).cases[0].state,'acknowledged');
});

test('SEC-023 replacing the rule cannot reset a watch or create a second escalation',async t=>{
  const {read,sla,advance}=await setup(t);
  const update=(m,op,values)=>sla({site:m.site,shiftId:m.shiftId,version:m.version,op,trigger:'patrol',...values});
  const draft=await update(read,'simulate',{minutes:30,cooldown:15,owner:second,override:'manager'});
  const reviewed=await update(draft,'review',{revision:2});
  const replaced=await update(reviewed,'activate',{revision:2,replace:1});
  assert.equal(replaced.rules[1].state,'active');
  advance(21*minute);
  const m=await sla();
  assert.equal(m.cases.length,1);
  assert.equal(m.cases[0].revision,1);
  assert.equal(m.cases[0].due,read.cases[0].due);
  assert.equal(m.cases[0].state,'escalated');
  assert.equal(m.cases[0].attempts[0].target,first);
});
