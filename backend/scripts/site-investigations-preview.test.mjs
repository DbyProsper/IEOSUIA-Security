import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture} from './patrol-test-fixture.mjs';

const manager='manager-A',lead='supervisor-A';
const add={owner:lead,due:'2026-12-19',note:'Check north door'};
const submit={note:'Latch secured',witness:true,consent:true};

async function setup(t) {
  const {call,base,api,advance}=await fixture(t,'A','investigations');
  const send=(path,body,actor)=>call(body,actor,path,body?.commandId);
  let row;
  async function incident(op,extra={},status=200) {
    const data=await send('site-incidents',{...base,commandId:randomUUID(),id:op==='report'?'':row.id,
      version:op==='report'?0:row.version,op,...(op==='report'?{category:'Door alarm',severity:'Medium'}:{}),
      ...(op==='evidence'?{}:{note:'Drill'}),...extra},op==='close'?lead:'operator-A');
    assert.equal(data.status,status,op);
    if(status!==200) return row;
    const saved=data.cases.find(c=>c.id===data.receipt.id);
    if(!row || row.id===saved.id) row=saved;
    return saved;
  }
  const {id}=await incident('report'),path='site-incidents/'+id+'/evidence';
  const attach=async (sample,source=row)=>{
    const result=await send('site-incidents/'+source.id+'/evidence',{...base,commandId:randomUUID(),op:'attach',version:source.version,
      file:'',fileVersion:0,sample},lead);
    assert.equal(result.status,200);
    assert.equal(result.incident,source.id);
    return result.files[0];
  };
  const get=(actor=manager)=>send('site-investigations',null,actor);
  const command=(version,op,extra={})=>({...base,commandId:randomUUID(),id,version,caseVersion:row.version,op,...extra});
  const post=(b,actor=lead)=>send('site-investigations',b,actor);
  async function step(version,op,extra={},actor=lead,status=200) {
    const data=await post(command(version,op,extra),actor);
    assert.equal(data.status,status,op);
    return data.cases?.find(c=>c.id===id);
  }
  const assign=()=>step(0,'assign',{target:lead},manager);
  const start=async()=>{
    await assign();
    const r=await step(1,'add',add),f=await attach('gate');
    return {task:r.tasks[0].id,file:f.id,note:'Latch checked'};
  };
  return {api,advance,get,command,post,step,assign,start,attach,incident,custody:()=>send(path,null,lead)};
}

test('SEC-028 limits investigations to the site manager and assigned supervisor',async t=>{
  const {assign,step,get,api}=await setup(t);
  for(const actor of ['operator-A','guard-A','client-A','auditor-A']) assert.equal((await get(actor)).status,403);
  for(const actor of [lead,'manager-B','supervisor-B']) assert.deepEqual((await get(actor)).cases,[]);
  await step(0,'assign',{target:'supervisor-B'},manager,403);
  await assign();
  await step(1,'add',{...add,owner:'manager-B'},lead,403);
  await step(1,'add',add,manager,403);
  for(const due of ['','2026-02-29','2026-12-18','2026-12-32']) await step(1,'add',{...add,due},lead,400);
  await step(1,'add',{...add,actor:manager},lead,400);
  await step(1,'add',add);
  assert.equal((await get(lead)).cases[0].tasks.length,1);
  assert.deepEqual((await get('manager-B')).cases,[]);
  assert.ok(!(await (await fetch(api)).text()).includes(add.note));
});

test('SEC-028 evidence must belong to this incident and every assigned owner must finish',async t=>{
  const {start,step,incident,attach}=await setup(t);
  const done=await start();
  const r=await step(2,'add',{...add,note:'Confirm repair',owner:manager});
  const secondCase=await incident('report');
  assert.notEqual(secondCase.id,r.id);
  const unrelated=await attach('summary',secondCase);
  assert.equal(unrelated.events[0].incident,secondCase.id);
  await step(3,'complete',{...done,file:unrelated.id},lead,400);
  await step(3,'complete',done);
  await step(4,'submit',submit,lead,409);
  const second={...done,task:r.tasks[1].id,note:'Repair confirmed'};
  await step(4,'complete',second,lead,403);
  await step(4,'complete',second,manager);
  assert.equal((await step(5,'submit',submit)).submission.tasks.length,2);
});

test('SEC-028 action conflicts, owner checks, custody links and receipt replay',async t=>{
  const {start,step,command,post,attach,custody,advance,get}=await setup(t);
  const done=await start(),q=await attach('quarantine');
  await step(2,'complete',{...done,file:q.id},lead,400);
  await step(2,'complete',{...done,note:' '},lead,400);
  await step(2,'complete',done,manager,403);
  const b=command(2,'complete',done);
  const results=await Promise.all([post(b),post({...b,commandId:randomUUID()})]);
  assert.deepEqual(results.map(d=>d.status).sort(),[200,409]);
  const saved=results.find(d=>d.status===200),key=saved.receipt.commandId;
  const replay=await post({...b,commandId:key});
  assert.equal(replay.replay,true);
  assert.deepEqual(replay.receipt,saved.receipt);
  assert.equal((await post({...b,commandId:key,note:'Changed'})).status,409);
  const f=(await custody()).files.find(f=>f.id===done.file);
  assert.equal(f.events.length,5);
  assert.equal(f.events.at(-1).requestId,saved.receipt.requestId);
  assert.equal(f.sha256,saved.cases[0].tasks[0].evidence.sha256);
  advance(12*3600000);
  assert.equal((await get()).today,'2026-12-20');
  await step(3,'add',add,lead,400);
});

test('SEC-028 missing consent, stale review, return and audited reopen preserve earlier findings',async t=>{
  const {start,step,incident,api}=await setup(t);
  const done=await start();
  await step(2,'submit',submit,lead,409);
  await step(2,'complete',done);
  await step(3,'submit',{...submit,consent:false},lead,400);
  await step(3,'submit',{note:'Missing',witness:true},lead,400);
  const submitted=await step(3,'submit',submit);
  await step(4,'add',add,lead,403);
  await step(4,'verify',{confirmed:true},lead,403);
  await step(4,'verify',{confirmed:false},manager,400);
  await incident('triage');
  await step(4,'verify',{confirmed:true},manager,409);
  await step(4,'return',{note:'Check new assessment'},manager);
  await step(5,'submit',{...submit,consent:false,witness:false});
  const closed=await step(6,'verify',{confirmed:true},manager);
  assert.equal(closed.state,'Closed');
  await step(7,'reopen',{note:' '},manager,400);
  await step(7,'reopen',{note:'New information'},manager);
  const reopened=await step(8,'reopenTask',{task:done.task,note:'Inspect again'});
  assert.equal(reopened.tasks[0].state,'Reopened');
  assert.equal(reopened.tasks[0].evidence,undefined);
  assert.deepEqual(reopened.history[3].submission,submitted.submission);
  assert.equal(reopened.history.at(-2).actor,manager);
  assert.equal(reopened.history.at(-1).previous.evidence.id,done.file);
  assert.equal(reopened.history.at(-1).note,'Inspect again');
  assert.ok(reopened.history.at(-1).at);
  assert.ok(!(await (await fetch(api)).text()).includes(submit.note));
});

test('SEC-028 blocks incident closure through mandatory work and review, then locks both records',async t=>{
  const {start,step,incident}=await setup(t);
  const done=await start();
  await incident('triage');
  await incident('assign',{target:'operator-A'});
  await incident('investigate');
  await incident('evidence');
  const resolved=await incident('resolve');
  assert.deepEqual(resolved.actions,[]);
  assert.equal(resolved.investigation.remaining,1);
  const close=version=>({investigationVersion:version,witnessed:true});
  await incident('close',close(2),403);
  await step(2,'complete',done);
  await step(3,'submit',submit);
  await incident('close',close(4),403);
  await step(4,'verify',{confirmed:true},manager);
  await incident('close',close(2),409);
  assert.equal((await incident('close',close(5))).state,'Closed');
  await step(5,'reopen',{note:'Too late'},manager,409);
});
