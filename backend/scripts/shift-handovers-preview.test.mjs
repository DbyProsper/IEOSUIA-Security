import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture} from './patrol-test-fixture.mjs';

async function setup(t,org='A') {
  const f=await fixture(t,org,'handovers');
  const book='occurrence-book/'+f.base.site,route=book+'/briefing';
  const read=(id=f.supervisor)=>f.call(null,id,route);
  function command(m,actor,step,extra={}) {
    const {site,shiftId,version,digest,items}=m;
    const review=['outgoing','incoming'].includes(step)?{
      reviewed:true,checked:items.map(i=>i.id),sos:items.filter(i=>i.sos).map(i=>i.id)}:{};
    return {site,shiftId,version,digest,actor,step,commandId:randomUUID(),...review,...extra};
  }
  const send=(b,id=b.actor,key=b.commandId)=>f.call(b,id,route,key);
  const start=(m,actor=f.supervisor,target=f.guard)=>command(m,actor,'outgoing',{target,note:'Briefing note 025'});
  return {...f,read,send,command,start,book,route,relief:'relief-'+org};
}

test('SEC-025 two selected staff acknowledge the same site items, without deleting their sources',async t=>{
  const {read,start,send,guard,supervisor,command,api}=await setup(t,'B');
  const m=await read(guard);
  assert.equal(m.assignment.guard,'Guard 31 · B');
  assert.deepEqual(m.items.map(i=>i.id),['ALT-002','INC-001','INC-003','OB-04-0002']);
  const out=await send(start(m,guard,supervisor));
  assert.equal(out.status,200);
  const closed=await send(command(out,supervisor,'incoming'));
  assert.equal(closed.status,200);
  const [r]=(await read()).records;
  assert.equal(r.outgoing.actor,guard);
  assert.equal(r.incoming.actor,supervisor);
  assert.equal(r.incoming.digest,r.outgoing.digest);
  assert.deepEqual(r.items,m.items);
  assert.deepEqual(closed.items,m.items);
  assert.equal(r.note,'Briefing note 025');
  assert.doesNotMatch(await (await fetch(api)).text(),/Briefing note 025|OB-04-0002/);
});

test('SEC-025 site, signer, same actor, checklist, client and relief restrictions',async t=>{
  const {read,start,send,guard,supervisor,relief,command,book,call,route}=await setup(t);
  for(const id of ['supervisor-B','relief-B','guard-B','client-A','supervisor-01']) {
    const result=await read(id);
    assert.equal(result.status,403);
    assert.equal(result.items,undefined);
  }
  assert.equal((await call(null,relief,book)).status,403);
  const m=await read(),b=start(m);
  assert.equal((await send(b,guard)).status,403);
  assert.equal((await send({...b,site:3})).status,403);
  assert.equal((await send({...b,target:'relief-B'})).status,403);
  assert.equal((await send({...b,target:supervisor})).status,403);
  assert.equal((await send(start(m,relief))).status,403);
  assert.equal((await send({...b,checked:[]})).status,400);
  assert.equal((await send({...b,reviewed:false})).status,400);
  assert.equal((await send({...b,at:123})).status,400);
  assert.equal((await send(b,supervisor,randomUUID())).status,400);
  assert.equal((await call(null,guard,route,randomUUID(),null)).status,403);
  assert.equal((await call(b,supervisor,'handovers/acknowledge')).status,403);
  const pending=await send(b);
  assert.equal((await send(command(pending,supervisor,'incoming'))).status,403);
  assert.equal((await send(command(pending,relief,'incoming'))).status,403);
  assert.equal((await read()).records[0].incoming,undefined);
});

test('SEC-025 absence is visible and never signs on behalf of an unavailable guard',async t=>{
  const {read,start,send,command,guard,supervisor,relief,clock}=await setup(t);
  await clock('out');
  assert.equal((await read(guard)).code,'DUTY_REQUIRED');
  const m=await read(),b=command(m,supervisor,'unavailable',{target:guard,reason:'Travel delay'});
  assert.equal((await send({...b,reason:' '})).status,400);
  const delay=await send(b);
  assert.equal(delay.delays.length,1);
  assert.equal(delay.records.length,0);
  assert.equal((await send(command(delay,relief,'incoming'))).status,409);
  assert.equal((await send(start(m))).status,409);
  const result=await send(start(delay,supervisor,relief));
  assert.equal(result.records[0].outgoing.actor,supervisor);
  assert.equal(result.delays[0].reason,'Travel delay');
});

test('SEC-025 replacement keeps the original outgoing receipt and requires the replacement to sign',async t=>{
  const {read,start,send,command,guard,supervisor,relief}=await setup(t);
  const pending=await send(start(await read()));
  const old=command(pending,guard,'incoming');
  const replace=command(pending,supervisor,'replace',{target:relief,reason:'Cover changed'});
  assert.equal((await send({...replace,actor:guard})).status,403);
  assert.equal((await send({...replace,target:supervisor})).status,409);
  const updated=await send(replace);
  assert.equal(updated.status,200);
  assert.equal((await send(old)).status,409);
  assert.equal((await send(command(updated,guard,'incoming'))).status,403);
  const final=await send(command(updated,relief,'incoming'));
  const [r]=final.records;
  assert.equal(r.changes[0].previous,guard);
  assert.equal(r.changes[0].reason,'Cover changed');
  assert.deepEqual(r.outgoing,pending.records[0].outgoing);
  assert.equal(r.incoming.actor,relief);
  assert.equal((await send(command(final,supervisor,'replace',{target:guard,reason:'Too late'}))).status,409);
});

test('SEC-025 simultaneous review, changed replay and lost-response retries produce one receipt',async t=>{
  const {read,start,send,command,guard}=await setup(t);
  const m=await read(),b=start(m);
  const results=await Promise.all([send(b),send(b),send(start(m))]);
  const accepted=results.find(r=>r.status===200);
  const winner=accepted.receipt.commandId===b.commandId?b:{...b,commandId:accepted.receipt.commandId};
  const retry=await send(winner);
  assert.ok(retry.replay);
  assert.deepEqual(retry.receipt,accepted.receipt);
  assert.equal((await send({...winner,note:'Altered'})).status,409);
  const incoming=command(retry,guard,'incoming');
  const pair=await Promise.all([send(incoming),send(incoming)]);
  assert.deepEqual(pair.map(r=>r.replay).sort(),[false,true]);
  assert.equal((await read()).version,2);
  assert.equal((await read()).records.length,1);
});

test('SEC-025 a new book follow-up or queue change invalidates pending review and retains the previous copy',async t=>{
  const {read,start,send,command,guard,supervisor,call,book,base}=await setup(t);
  const pending=await send(start(await read()));
  const edit=await call({shiftId:base.shiftId,correctionOf:'OB-01-0002',text:'Check north light'},guard,book);
  assert.equal(edit.status,201);
  assert.equal((await send(command(pending,guard,'incoming'))).status,409);
  const next=await send(start(await read()));
  assert.deepEqual(next.records[0],pending.records[0]);
  assert.equal(next.records[1].items.at(-1).history.length,2);
  const change=await call({shiftId:base.shiftId,id:'ALT-001',version:1,action:'claim',note:'',target:''},'operator-01','alerts');
  assert.equal(change.status,200);
  assert.equal((await send(command(next,guard,'incoming'))).status,409);
  assert.equal((await read(supervisor)).items[0].assignee,'Operator 01');
});

test('SEC-025 unacknowledged SOS before escalation, and subsequent alert, require explicit fresh reviews',async t=>{
  const {read,start,send,command,guard,call,base,advance}=await setup(t,'B');
  const before=await read();
  const drill=await call({shiftId:base.shiftId,id:'',version:0,action:'raise',
    value:new Date(Date.UTC(2026,11,19,10)).toISOString()},'guard-01','sos-drill');
  assert.equal(drill.status,200);
  assert.equal((await send(start(before))).status,409);
  const b=start(await read());
  assert.deepEqual(b.sos,['SOS-001']);
  assert.equal((await send({...b,sos:[]})).status,400);
  const pending=await send(b);
  advance(31000);
  assert.equal((await send(command(pending,guard,'incoming'))).status,409);
  const next=await send(start(await read()));
  assert.deepEqual(next.receipt.sos,['SOS-001','ALT-003']);
  assert.equal((await send(command(next,guard,'incoming',{sos:[]}))).status,400);
  assert.equal((await send(command(next,guard,'incoming'))).items.filter(i=>i.sos).length,2);
  const other=await call(null,'supervisor-A','occurrence-book/1/briefing');
  assert.ok(!other.items.some(i=>i.sos));
});

test('SEC-025 open patrol escalations and roster expiry force fresh review',async t=>{
  const {read,start,send,advance}=await setup(t);
  const initial=await read();
  advance(21*60000);
  assert.equal((await send(start(initial))).status,409);
  const late=await read();
  assert.equal(late.items.find(i=>i.id==='SLA-PAT-001').state,'escalated');
  advance(8*3600000);
  const expired=await read();
  assert.equal(expired.assignment,null);
  assert.equal((await send(start(expired))).status,409);
});
