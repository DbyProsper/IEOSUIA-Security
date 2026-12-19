import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,appendFileSync,unlinkSync,rmdirSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fixture} from './patrol-test-fixture.mjs';

function store(t) {
  const dir=mkdtempSync(join(tmpdir(),'sec029-')),path=join(dir,'drill.jsonl');
  t.after(()=>{if(existsSync(path)) unlinkSync(path);rmdirSync(dir);});
  return path;
}
async function setup(t,path=store(t),org='A',now) {
  const f=await fixture(t,org,'site-sos',path,now);
  const send=(body=null,id=f.guard)=>f.call(body,id,'sos-drill',body?.commandId);
  const command=(data,op,extra={})=>({...f.base,commandId:randomUUID(),id:data.drill?.id??'',
    version:data.drill?.version??0,op,...extra});
  const initial=await send();
  const raise=command(initial,'raise',{clockIn:initial.evidence.clockIn,createdAt:initial.now});
  const handover=()=>f.call(null,f.supervisor,'occurrence-book/'+f.base.site+'/briefing');
  return {...f,send,command,raise,initial,operator:'operator-'+org,handover};
}

test('SEC-029 requires enrolled duty and binds site, role, evidence and receipt to the original tap',async t=>{
  const {send,raise,initial,call,clock,guard,operator,handover}=await setup(t);
  assert.equal((await call(raise,guard,'sos-drill',raise.commandId,null)).status,403);
  assert.equal((await send({...raise,clockIn:randomUUID()})).status,409);
  assert.equal((await send({...raise,post:'Other gate'})).status,400);
  assert.equal((await send(raise,operator)).status,403);
  assert.equal((await send({...raise,org:'B'})).status,403);
  const [first,second]=await Promise.all([send(raise),send(raise)]);
  assert.deepEqual(first.receipt,second.receipt);
  assert.notEqual(first.replay,second.replay);
  assert.deepEqual(first.drill.evidence,initial.evidence);
  assert.equal(first.drill.events.length,1);
  assert.equal((await send({...raise,clockIn:randomUUID()})).status,409);
  assert.equal((await send({...raise,commandId:randomUUID()})).status,409);
  assert.equal((await send(null,'operator-B')).drill,null);
  assert.ok((await handover()).items.some(i=>i.sos && i.id===first.drill.id));
  await clock('out');
  assert.equal((await send(raise)).status,403);
  assert.equal((await send(null,operator)).drill.state,'Received');
});

test('SEC-029 delayed tap starts timer on receipt, missed deadline escalates once and still needs acknowledgement',async t=>{
  const {send,raise,advance,command,operator,supervisor,handover}=await setup(t,store(t),'B');
  advance(65000);
  const first=await send(raise);
  assert.equal(Date.parse(first.drill.receivedAt)-Date.parse(first.drill.createdAt),65000);
  advance(29999);
  assert.equal((await send(null,operator)).drill.state,'Received');
  advance(1);
  assert.equal((await send(command(first,'acknowledge'),operator)).status,409);
  const late=await send(null,supervisor);
  assert.equal(late.drill.state,'Escalated');
  assert.equal(late.drill.events[1].actor,'Demo timer');
  const outcome=late.outcomes[1];
  assert.equal((await send(command(late,'resolve',{outcome,confirmed:true}),supervisor)).status,409);
  const ack=await send(command(late,'acknowledge'),operator);
  assert.ok(ack.drill.acknowledgedAt);
  assert.equal(ack.drill.state,'Escalated');
  assert.equal((await send(command(ack,'resolve',{outcome,confirmed:false}),supervisor)).status,400);
  const done=await send(command(ack,'resolve',{outcome,confirmed:true}),supervisor);
  assert.equal(done.drill.outcome,'Accidental activation confirmed');
  assert.deepEqual(done.drill.events.map(e=>e.op),['raise','escalate','acknowledge','resolve']);
  assert.ok(!(await handover()).items.some(i=>i.id===done.drill.id));
});

test('SEC-029 on-time acknowledgement suppresses timer, manual escalation and separate supervisor closure',async t=>{
  const {send,raise,advance,command,operator,supervisor}=await setup(t);
  const first=await send(raise);
  assert.equal((await send(command(first,'escalate'),operator)).status,409);
  const ack=await send(command(first,'acknowledge'),operator);
  advance(60000);
  assert.equal((await send(null,supervisor)).drill.state,'Acknowledged');
  const review=await send(command(ack,'escalate'),operator);
  const close=command(review,'resolve',{outcome:review.outcomes[0],confirmed:true});
  assert.equal((await send(close,operator)).status,403);
  assert.equal((await send(close,supervisor)).drill.state,'Resolved');
  assert.equal((await send(close,supervisor)).replay,true);
  const next=await send({...raise,id:close.id,version:4,commandId:randomUUID()});
  assert.equal(next.previous[0].id,first.drill.id);
  assert.notEqual(next.drill.id,first.drill.id);
});

test('SEC-029 restart recovers a lost response, catches up unattended escalation and rejects stale unreceived commands',async t=>{
  const path=store(t),a=await setup(t,path);
  const receipt=(await a.send(a.raise)).receipt;
  await new Promise(resolve=>a.server.close(resolve));
  const b=await setup(t,path,'A',Date.UTC(2026,11,19,10,1));
  assert.equal(b.initial.drill.state,'Escalated');
  assert.equal(b.initial.drill.events.length,2);
  const recovered=await b.send(a.raise);
  assert.equal(recovered.replay,true);
  assert.deepEqual(recovered.receipt,receipt);
  assert.equal((await b.send({...a.raise,commandId:randomUUID()})).code,'SHIFT_CHANGED');
});

test('SEC-029 failed storage cannot confirm a receipt, and a torn journal blocks restart',async t=>{
  const path=store(t),f=await setup(t,join(path,'missing.jsonl'));
  assert.equal((await f.send(f.raise)).status,503);
  assert.equal((await f.send(null,f.operator)).code,'RECEIPT_UNAVAILABLE');
  appendFileSync(path,'{"event":');
  await assert.rejects(setup(t,path),/Cannot verify/);
});
