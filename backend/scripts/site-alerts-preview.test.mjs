import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,unlinkSync,rmdirSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fixture} from './patrol-test-fixture.mjs';

async function setup(t,org='A') {
  const dir=mkdtempSync(join(tmpdir(),'sec030-')),path=join(dir,'sos.jsonl');
  t.after(()=>{if(existsSync(path)) unlinkSync(path);rmdirSync(dir);});
  const f=await fixture(t,org,'site-alerts',path);
  const one='operator-'+org,two='operator2-'+org;
  const read=(actor=one)=>f.call(null,actor,'alerts');
  const command=(a,action,note='',target='')=>({...f.base,commandId:randomUUID(),id:a.id,version:a.version,action,note,target});
  const send=(b,actor=one)=>f.call(b,actor,'alerts',b.commandId);
  const step=async(a,op,actor=one,note,target)=>{
    const result=await send(command(a,op,note,target),actor);
    assert.equal(result.status,200,op+' '+result.code);
    return result.alerts.find(r=>r.id===a.id);
  };
  const briefing=()=>f.call(null,f.supervisor,'occurrence-book/'+f.base.site+'/briefing');
  const initial=(await read()).alerts[0];
  return {...f,one,two,read,command,send,step,initial,briefing};
}

test('SEC-030 scoped simultaneous claims and closes each have one winner and one recorded event',async t=>{
  const {one,two,read,command,send,step,initial}=await setup(t);
  const claims=await Promise.all([one,two].map(a=>send(command(initial,'claim'),a)));
  assert.deepEqual(claims.map(r=>r.status).sort(),[200,409]);
  const row=(await read()).alerts[0],actor=row.owner;
  assert.equal(row.version,2);
  assert.equal((await send(command(row,'acknowledge'),actor===one?two:one)).status,403);
  const ack=await step(row,'acknowledge',actor);
  const closes=await Promise.all(['First','Second'].map(note=>send(command(ack,'resolve',note),actor)));
  assert.deepEqual(closes.map(r=>r.status).sort(),[200,409]);
  const done=(await read()).alerts[0];
  assert.deepEqual(done.history.map(e=>e.action),['new','claim','acknowledge','resolve']);
  assert.equal(done.history.at(-1).requestId,closes.find(r=>r.status===200).receipt.requestId);
  assert.equal(done.history[2].to.acknowledgedAt,done.acknowledgedAt);
  assert.equal(done.state,'Resolved');
});

test('SEC-030 offline owner loses authority on audited transfer, fresh acknowledgement required and reopen retains history',async t=>{
  const {initial,step,advance,send,command,supervisor,one,two,briefing}=await setup(t);
  const ack=await step(await step(initial,'claim'),'acknowledge');
  const escalated=await step(ack,'escalate',one,'Needs review');
  const old=command(escalated,'resolve','Old offline edit');
  const assigned=await step(escalated,'reassign',supervisor,'Lost connection',two);
  const change=assigned.history.at(-1);
  assert.equal(change.from.acknowledgedAt,ack.acknowledgedAt);
  assert.equal(change.to.acknowledgedAt,null);
  assert.equal(change.to.escalatedAt,escalated.escalatedAt);
  assert.equal(change.to.owner,two);
  assert.equal((await send(old)).status,409);
  assert.equal((await send(command(assigned,'acknowledge'))).status,403);
  assert.equal((await send(command(assigned,'resolve','Premature'),two)).status,409);
  advance(5000);
  const accepted=await step(assigned,'acknowledge',two);
  assert.notEqual(accepted.acknowledgedAt,ack.acknowledgedAt);
  const note=await step(accepted,'note',two,'Fictional note');
  const report=await briefing();
  assert.equal(report.items.find(i=>i.id===initial.id).assignee,'Operator 2 · A');
  assert.ok(!JSON.stringify(report).includes('Fictional note'));
  const done=await step(note,'resolve',two,'Checked');
  assert.ok(!(await briefing()).items.some(i=>i.id===initial.id));
  assert.equal((await send(command(done,'reopen','Recheck'),two)).status,403);
  const reopened=await step(done,'reopen',supervisor,'Recheck');
  assert.equal(reopened.owner,null);
  assert.equal(reopened.state,'New');
  assert.deepEqual(reopened.history.slice(0,-1),done.history);
});

test('SEC-030 scoped receipts replay exactly and foreign sites, profiles and targets are denied',async t=>{
  const {initial,read,api,call,send,command,supervisor,two}=await setup(t);
  const b=command(initial,'claim');
  const first=await send(b),retry=await send(b);
  assert.equal(retry.replay,true);
  assert.deepEqual(first.receipt,retry.receipt);
  assert.equal((await send(b,two)).status,409);
  assert.equal((await send({...b,version:2})).status,409);
  assert.equal((await call(b,'operator-A','alerts',randomUUID())).status,400);
  assert.equal((await send({...b,site:4})).status,403);
  assert.equal((await send({...b,org:'B',site:4},'operator-B')).status,403);
  assert.equal((await send(command(first.alerts[0],'reassign','Outside site','operator-B'),supervisor)).status,403);
  for(const id of ['operator-01','guard-A','operator-C','relief-A']) {
    const denied=await read(id);
    assert.equal(denied.status,403);
    assert.deepEqual(Object.keys(denied).sort(),['code','requestId','status']);
  }
  const other=await read('operator-B');
  assert.equal(other.revision,1);
  assert.ok(other.alerts.every(a=>a.site===3));
  assert.ok(other.people.every(p=>p.id.endsWith('-B')));
  assert.ok(!JSON.stringify(other).includes(initial.id));
  assert.ok(!(await (await fetch(api)).text()).includes(initial.id));
});

test('SEC-030 scoped critical incident and missed patrol arrive once, in priority order, without narrative disclosure',async t=>{
  const {one,read,call,base,advance,api,briefing}=await setup(t);
  const report={...base,commandId:randomUUID(),op:'report',id:'',version:0,category:'Door alarm',severity:'Critical',note:'Private drill narrative'};
  const post=()=>call(report,one,'site-incidents',report.commandId);
  const incident=(await post()).cases[0];
  assert.equal((await post()).replay,true);
  const sla=()=>call(null,'sla-A-0','automation-rules');
  const m=await sla();
  advance(m.cases[0].due-m.now);
  await sla();await sla();
  const data=await read();
  assert.deepEqual(data.alerts.map(a=>a.priority),['Critical','High','Medium']);
  assert.equal(data.alerts[0].id,incident.alert);
  assert.equal(data.alerts[0].source,incident.id);
  assert.equal(data.alerts[1].source,m.cases[0].source);
  assert.ok(!JSON.stringify(data).includes(report.note));
  assert.ok(!(await (await fetch(api)).text()).includes(incident.alert));
  assert.ok((await briefing()).items.some(i=>i.id===incident.alert));
  assert.ok(!JSON.stringify(await read('operator-B')).includes(incident.id));
});

test('SEC-030 advancing the patrol fixture does not future-date the queue receipt',async t=>{
  const {call,read,step,initial}=await setup(t);
  const sla=body=>call(body,'sla-A-0','automation-rules');
  let m=await sla();
  for(const state of ['overdue','escalated']) {
    const {shiftId,site,version,cases}=m;
    m=await sla({shiftId,site,version,op:'jump',source:cases[0].source});
    assert.equal(m.cases[0].state,state);
  }
  const alert=(await read()).alerts[0];
  assert.equal(alert.source,m.cases[0].source);
  assert.equal(alert.at,initial.at);
  const ack=await step(await step(alert,'claim'),'acknowledge');
  assert.ok(ack.acknowledgedAt>=alert.at);
});

test('SEC-030 Company B overdue SOS becomes one critical alert, queue acknowledgement leaves SOS outstanding',async t=>{
  const {call,base,guard,read,advance,step,briefing,one}=await setup(t,'B');
  const sos=body=>call(body,guard,'sos-drill',body?.commandId);
  const start=await sos(null);
  const tap={...base,id:'',version:0,op:'raise',createdAt:start.now,clockIn:start.evidence.clockIn,commandId:randomUUID()};
  const received=await sos(tap);
  assert.equal((await read()).alerts.length,1);
  advance(30000);
  await sos(null);await sos(tap);
  const alerts=(await read()).alerts;
  assert.equal(alerts.length,2);
  assert.equal(alerts[0].source,received.drill.id);
  assert.equal(alerts[0].priority,'Critical');
  assert.ok(!JSON.stringify(alerts).includes(start.evidence.clockIn));
  const ack=await step(await step(alerts[0],'claim'),'acknowledge');
  await step(ack,'resolve',one,'Queue work complete');
  const current=await sos(null);
  assert.equal(current.drill.state,'Escalated');
  assert.ok(!current.drill.acknowledgedAt);
  const items=(await briefing()).items;
  assert.ok(items.some(i=>i.id===received.drill.id && i.sos));
  assert.ok(!items.some(i=>i.id===ack.id));
  assert.ok(!JSON.stringify(await read('operator-A')).includes(received.drill.id));
});
