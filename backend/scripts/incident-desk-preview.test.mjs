import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {fixture} from './patrol-test-fixture.mjs';

async function desk(t) {
  const f=await fixture(t,'A','incidents');
  const operator='operator-A',route='site-incidents';
  const read=(a=operator)=>f.call(null,a,route);
  const command=(op,row,extra={})=>({...f.base,op,id:row?.id??'',version:row?.version??0,
    commandId:randomUUID(),...(op==='evidence'?{}:{note:'Synthetic '+op}),
    ...(op==='report'?{category:'Door alarm',severity:'Medium'}:{}),...extra});
  const send=(b,a=operator)=>f.call(b,a,route,b.commandId);
  async function step(op,row,a,extra) {
    const r=await send(command(op,row,extra),a);
    assert.equal(r.status,200,op+' '+r.code);
    return r.cases.find(c=>c.id===r.receipt.id);
  }
  return {...f,operator,route,read,command,send,step};
}

test('SEC-026 role gates, attributable severity and assignment changes, evidence and witnessed closure',async t=>{
  const {step,send,command,guard,supervisor,operator,advance}=await desk(t);
  let r=await step('report',null,guard);
  assert.equal(r.reporter,guard);
  assert.equal(r.loggedAt,'2026-12-19T10:00:00.000Z');
  assert.equal((await send(command('assign',r,{target:guard}))).status,403);
  assert.equal((await send(command('triage',r),guard)).status,403);
  advance(1000);
  r=await step('triage',r,operator);
  r=await step('severity',r,supervisor,{severity:'High'});
  r=await step('assign',r,operator,{target:operator});
  r=await step('assign',r,supervisor,{target:guard});
  assert.equal((await send(command('investigate',r),operator)).status,403);
  r=await step('investigate',r,guard);
  assert.equal((await send(command('resolve',r),guard)).status,403);
  r=await step('evidence',r,guard);
  assert.equal(createHash('sha256').update(r.evidence.text).digest('hex'),r.evidence.sha256);
  r=await step('resolve',r,guard);
  assert.equal((await send(command('close',r,{witnessed:true}),guard)).status,403);
  assert.equal((await send(command('close',r,{witnessed:false}),supervisor)).status,400);
  r=await step('close',r,supervisor,{witnessed:true});
  assert.equal(r.assignee,guard);
  assert.deepEqual(r.actions,[]);
  assert.equal((await send(command('escalate',r))).status,403);
  assert.deepEqual(r.history.map(e=>e.to.state),['New','Triaged','Triaged','Assigned','Assigned',
    'Investigating','Investigating','Resolved','Closed']);
  assert.deepEqual(r.history.map(e=>e.actor),[guard,operator,supervisor,operator,supervisor,guard,guard,guard,supervisor]);
  assert.equal(r.history[1].at,'2026-12-19T10:00:01.000Z');
  assert.equal(r.history[2].from.severity,'Medium');
  assert.equal(r.history[4].from.assignee,operator);
  for(let i=1;i<r.history.length;i++) assert.deepEqual(r.history[i].from,r.history[i-1].to);
});

test('SEC-026 refuses forged time, location, actor, category, evidence and command identity',async t=>{
  const {command,send,read,call,operator,route}=await desk(t);
  for(const extra of [{gps:[1,2]},{at:Date.now()},{loggedAt:'yesterday'},{actor:operator},
    {evidence:true},{severity:'urgent'},{category:'other'},{note:' '},{note:'a'.repeat(501)}])
    assert.equal((await send(command('report',null,extra))).status,400);
  assert.equal((await call(command('report'),operator,route)).status,400);
  assert.deepEqual((await read()).cases,[]);
});

test('SEC-026 site and guard duty checked again on access and replay, no private notes in shared shift',async t=>{
  const {command,read,send,api,clock,guard,call,route}=await desk(t);
  const report=command('report',null,{note:'Private demo narrative'});
  const r=(await send(report,guard)).cases[0];
  assert.deepEqual((await read('operator-B')).cases,[]);
  assert.equal((await read('client-A')).status,403);
  assert.equal((await send({...command('triage',r),org:'B',site:4},'operator-B')).status,403);
  assert.equal((await send(command('report',null,{site:4}))).status,403);
  assert.equal((await send(command('report',null,{org:'B'}))).status,403);
  assert.equal((await call(null,guard,route,randomUUID(),null)).status,403);
  assert.doesNotMatch(await (await fetch(api)).text(),/Private demo narrative/);
  await clock('out');
  assert.equal((await send(report,guard)).code,'DUTY_REQUIRED');
  assert.equal((await read(guard)).cases,undefined);
});

test('SEC-026 conflicting simultaneous edits and lost responses preserve one revision',async t=>{
  const {command,send,read,step,supervisor}=await desk(t);
  const initial=command('report');
  const [first,replay]=await Promise.all([send(initial),send(initial)]);
  assert.deepEqual(first.receipt,replay.receipt);
  assert.equal((await send({...initial,note:'Changed'})).status,409);
  assert.equal((await send(initial,supervisor)).status,409);
  const r=first.cases[0],edit=command('triage',r),other=command('severity',r,{severity:'High'});
  const pair=await Promise.all([send(edit),send(other)]);
  assert.deepEqual(pair.map(x=>x.status).sort(),[200,409]);
  assert.equal((await read()).cases[0].history.length,2);
  assert.equal((await send(initial)).replay,true);
  assert.notEqual((await step('report')).id,r.id);
});

test('SEC-026 emergency escalation publishes once, preserves assignment and invalidates stale handover',async t=>{
  const {command,step,send,guard,supervisor,operator,call,base}=await desk(t);
  const book='occurrence-book/1/briefing';
  let r=await step('triage',await step('report'));
  assert.equal((await send(command('assign',r,{target:'guard-B'}))).status,403);
  r=await step('assign',r,operator,{target:guard});
  const m=await call(null,supervisor,book);
  assert.equal(m.items.find(i=>i.id===r.id).assignee,'Guard 11 · A');
  const key=randomUUID();
  const pending=await call({shiftId:base.shiftId,site:0,version:m.version,actor:supervisor,digest:m.digest,
    commandId:key,step:'outgoing',checked:m.items.map(i=>i.id),sos:[],reviewed:true,target:guard,note:''},supervisor,book,key);
  assert.equal(pending.status,200);
  const b=command('escalate',r);
  const emergency=await send(b,guard);
  assert.equal(emergency.cases[0].severity,'Critical');
  assert.equal(emergency.cases[0].assignee,guard);
  assert.equal((await send(b,guard)).replay,true);
  const queue=await call(null,'operator-01','alerts');
  assert.equal(queue.alerts.filter(a=>a.source===r.id && a.priority==='Critical').length,1);
  const latest=await call(null,supervisor,book);
  assert.notEqual(latest.digest,pending.digest);
  assert.equal(latest.items.find(i=>i.id===r.id).priority,'Critical');
  assert.ok(latest.items.some(i=>i.id===emergency.cases[0].alert));
  assert.ok(!(await call(null,'supervisor-B','occurrence-book/4/briefing')).items.some(i=>i.id===r.id));
  const critical=await step('report',null,operator,{severity:'Critical'});
  assert.ok(critical.alert);
  assert.equal((await send(command('severity',critical,{severity:'Low'}))).status,403);
});
