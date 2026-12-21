import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {startOperationsPreview} from './operations-preview.mjs';
import {slaExample,slaPreview} from './sla-preview.mjs';
import example from '../../web/public/operations/example.cjs';

const start=Date.parse('2026-12-16T15:00:00+02:00'),minute=60000;
const manager='sla-A-0',first='sla-A-1',second='sla-A-2';
const simulate=(trigger='incident',changes={})=>({op:'simulate',trigger,minutes:5,cooldown:15,
  override:'manager',owner:first,...changes});
const review=(trigger='incident',revision=1)=>({op:'review',trigger,revision});
const activate=(trigger='incident',revision=1,replace=null)=>({op:'activate',trigger,revision,replace});
const replay={op:'replay',source:'INC-001'};
const ack={...replay,op:'ack'};
const reroute={...replay,op:'reroute',owner:second,reason:'Owner unavailable'};
const off={op:'duty',owner:first,enabled:false};

async function fixture(t) {
  const shift=example();
  let now=start;
  shift.incidents[0].loggedAt=new Date(start-minute).toISOString();
  const server=await startOperationsPreview(0,shift,()=>now);
  t.after(()=>new Promise(done=>server.close(done)));
  const origin='http://127.0.0.1:'+server.address().port,api=origin+'/api/preview/operations';
  const desk=await (await fetch(api)).json();
  assert.equal(desk.slaActors.length,6);
  assert.equal(desk.rules,undefined);
  const headers={origin,'Content-Type':'application/json'};
  const post=async(path,b,key=randomUUID())=>{
    const r=await fetch(api+path,{method:'POST',headers:{...headers,'Idempotency-Key':key},
      body:b?JSON.stringify(b):undefined});
    assert.ok(r.ok,String(r.status));
    return r.json();
  };
  let version=1;
  const call=async(input,id=manager,v=version,key=randomUUID())=>{
    const site=desk.slaActors.find(a=>a.id===id)?.site;
    const res=await fetch(api+'/automation-rules',{method:input?'POST':'GET',
      headers:{...headers,'X-Demo-Actor':id,'Idempotency-Key':key},
      body:input?JSON.stringify({site,shiftId:desk.shiftId,version:v,...input}):undefined});
    assert.equal(res.headers.get('cache-control'),'no-store');
    const data=await res.json();
    assert.ok(data.requestId);
    if (res.ok && site===3) version=data.version;
    return {status:res.status,...data};
  };
  const enable=async(trigger='incident',opts={})=>{
    const s=await call(simulate(trigger,opts));
    assert.equal(s.status,200);
    assert.equal((await call(review(trigger))).status,200);
    const a=await call(activate(trigger));
    assert.equal(a.status,200);
    return a;
  };
  return {call,post,enable,advance:ms=>{now+=ms;}};
}

test('SEC-049 saves evidence, rejects skipped review and evaluates at the exact deadline',async t=>{
  const {call,advance}=await fixture(t);
  const draft=await call(simulate());
  assert.equal(draft.rules[0].dryRun.requestId,draft.requestId);
  assert.deepEqual(draft.rules[0].dryRun.rows.map(r=>r.outcome),['watch','satisfied']);
  assert.deepEqual(draft.cases,[]);
  assert.equal((await call(activate())).code,'RULE_STATE');
  await call(review());
  const live=await call(activate());
  assert.equal(live.cases[0].due,start+4*minute);
  advance(4*minute-1);
  assert.equal((await call()).cases[0].state,'watching');
  advance(1);
  const s=await call();
  assert.equal(s.cases[0].state,'escalated');
  assert.equal(s.audit[0].op,'escalate');
  assert.deepEqual(s.rules[0].dryRun,draft.rules[0].dryRun);
});

test('SEC-049 duplicate incident intake, replay cooldown and one human handoff',async t=>{
  const {call,enable,post,advance}=await fixture(t);
  await enable();
  const key=randomUUID(),event={site:3,priority:'High',name:'Door alarm'};
  for(let i=0;i<2;i++) await post('/incidents',event,key);
  advance(5*minute);
  const overdue=await call();
  assert.deepEqual(overdue.cases.map(c=>c.source),['INC-001','INC-004']);
  assert.equal((await call(replay)).receipt.after,'duplicate suppressed');
  advance(15*minute);
  assert.equal((await call(replay)).cases[0].reminders,1);
  await post('/incidents/INC-001/acknowledge');
  assert.equal((await call()).cases[0].state,'escalated');
  assert.equal((await call(ack,second)).status,403);
  assert.equal((await call(ack,manager)).status,403);
  const received=await call(ack,first);
  assert.equal(received.cases[0].ack.by,'Operator 1 · A');
  assert.equal((await call(ack,first)).code,'CASE_STATE');
  assert.equal((await call(replay)).code,'CASE_STATE');
  assert.equal((await call()).cases.length,2);
});

test('SEC-049 manager sees stale predictions before activation while original evidence stays intact',async t=>{
  const {call,post,advance}=await fixture(t);
  const draft=await call(simulate());
  assert.deepEqual(draft.rules[0].changes,[]);
  await call(review());
  advance(4*minute);
  assert.deepEqual((await call()).rules[0].changes,[{id:'INC-001',from:'watch',to:'escalate'}]);
  await post('/incidents/INC-001/acknowledge');
  await post('/incidents',{site:3,priority:'High',name:'Door alarm'});
  const stale=(await call()).rules[0];
  assert.deepEqual(stale.changes,[{id:'INC-004',from:null,to:'watch'},{id:'INC-001',from:'watch',to:'satisfied'}]);
  assert.deepEqual(stale.dryRun,draft.rules[0].dryRun);
  assert.equal((await call(activate())).code,'SOURCE_CHANGED');
  assert.deepEqual((await call(simulate())).rules[1].changes,[]);
});

test('SEC-049 refuses a stale source at review or activation, including deadline changes',async t=>{
  const {call,post,advance}=await fixture(t);
  await call(simulate());
  advance(4*minute);
  assert.equal((await call(review())).code,'SOURCE_CHANGED');
  await call(simulate());
  await call(review('incident',2));
  await post('/incidents/INC-001/acknowledge');
  assert.equal((await call(activate('incident',2))).code,'SOURCE_CHANGED');
  assert.deepEqual((await call()).cases,[]);
});

test('SEC-049 patrol uses scheduled SAST due plus grace, rejects stale progress and satisfies before the deadline',async t=>{
  const {call,post,advance}=await fixture(t);
  await call(simulate('patrol'));
  await post('/patrols/PAT-002/checkpoints/3');
  assert.deepEqual((await call()).rules[0].changes,[{id:'PAT-002',from:'watch',to:'watch'}]);
  assert.equal((await call(review('patrol'))).code,'SOURCE_CHANGED');
  await call(simulate('patrol'));
  await call(review('patrol',2));
  const active=await call(activate('patrol',2));
  assert.equal(active.cases[0].due,start+15*minute);
  await post('/patrols/PAT-002/checkpoints/4');
  await post('/patrols/PAT-002/checkpoints/5');
  advance(20*minute);
  const s=await call();
  assert.equal(s.cases[0].state,'satisfied');
  assert.ok(!s.audit.some(r=>r.op==='escalate'));
});

test('SEC-049 late patrol remains escalated after the last checkpoint, early incident is satisfied',async t=>{
  const {call,enable,post}=await fixture(t);
  await enable();
  await enable('patrol');
  await post('/incidents/INC-001/acknowledge');
  await call();
  await call({op:'advance'});
  for (const n of [3,4,5]) await post('/patrols/PAT-002/checkpoints/'+n);
  assert.deepEqual((await call()).cases.map(c=>c.state),['satisfied','escalated']);
});

test('SEC-049 conflicting versions require explicit replacement and cannot restart the existing deadline',async t=>{
  const {enable,call,post}=await fixture(t);
  const initial=await enable();
  await call(simulate('incident',{minutes:30,owner:second}));
  await call(review('incident',2));
  assert.equal((await call(activate('incident',2))).code,'RULE_CONFLICT');
  const replaced=await call(activate('incident',2,1));
  assert.deepEqual(replaced.rules.map(r=>r.state),['retired','active']);
  assert.deepEqual(replaced.cases,initial.cases);
  await post('/incidents',{site:3,priority:'Low',name:'Access query'});
  const s=await call();
  assert.equal(s.cases[1].owner,second);
  assert.equal(s.cases[1].revision,2);
  assert.equal(s.cases[1].due,start+30*minute);
});

test('SEC-049 off-call owner blocks approval and forces visible manual routing on an existing case',async t=>{
  const {enable,call}=await fixture(t);
  await enable('incident',{override:'unavailable'});
  assert.equal((await call(reroute)).status,403);
  await call(simulate('patrol'));
  await call(review('patrol'));
  await call(off);
  assert.equal((await call(activate('patrol'))).code,'OWNER_DISABLED');
  const s=await call({op:'advance'});
  assert.equal(s.audit[0].reason,'Manual routing required');
  assert.equal((await call(ack,first)).status,403);
  assert.equal((await call({...reroute,reason:''})).status,400);
  const changed=await call(reroute);
  assert.equal(changed.cases[0].state,'escalated');
  assert.equal(changed.receipt.reason,'Owner unavailable');
  assert.equal((await call(ack,second)).cases[0].state,'acknowledged');
});

test('SEC-049 exact retry, changed fingerprint, competing stale write and superseded draft',async t=>{
  const {call}=await fixture(t);
  const key=randomUUID();
  const results=await Promise.all([call(simulate(),manager,1,key),call(simulate(),manager,1,key)]);
  assert.equal(results[0].receipt.requestId,results[1].receipt.requestId);
  assert.equal(results.filter(r=>r.replay).length,1);
  assert.equal((await call(simulate('patrol'),manager,1,key)).code,'KEY_CONFLICT');
  assert.equal((await call(simulate(),manager,1)).code,'REFRESH');
  await call(simulate());
  assert.equal((await call(review())).code,'RULE_STATE');
  assert.equal((await call()).rules[0].state,'superseded');
});

test('SEC-049 company, site, role, shift and input checks',async t=>{
  const {call,enable}=await fixture(t);
  assert.equal((await call(null,'unknown')).status,403);
  for(const op of [simulate(),review(),activate(),off,reroute,replay,{op:'advance'}])
    assert.equal((await call(op,first)).status,403);
  assert.equal((await call({...simulate(),site:0})).status,403);
  assert.equal((await call({...simulate(),owner:'sla-B-1'})).status,403);
  assert.equal((await call({...simulate(),shiftId:'old'})).code,'SHIFT_CHANGED');
  for(const extra of [{minutes:0},{trigger:'other'},{ownerId:'other'},{override:'dismiss'},{cooldown:-1}])
    assert.equal((await call(simulate('incident',extra))).status,400);
  await enable();
  const other=await call(null,'sla-B-0');
  assert.deepEqual([other.rules,other.cases,other.audit],[[],[],[]]);
  const d=await call(simulate('patrol',{owner:'sla-B-1'}),'sla-B-0',1);
  assert.deepEqual(d.rules[0].dryRun.rows.map(r=>r.id),['PAT-001']);
  assert.equal((await call(replay,'sla-B-0',2)).status,403);
});

test('SEC-049 revoked or foreign manager loses scoped reads',async()=>{
  const groups=slaExample(),sla=slaPreview({},null,()=>start,groups);
  const read=()=>sla.handle({method:'GET',headers:{'x-demo-actor':manager}},code=>code);
  assert.equal(await read(),200);
  groups[0].actors[0].revoked=true;
  assert.equal(await read(),403);
  groups[0].actors[0].revoked=false;
  groups[0].actors[0].org='B';
  assert.equal(await read(),403);
  sla.dispose();
});

test('SEC-049 saved rules must match the reviewed revision, owner and original deadlines',async t=>{
  const shift=example(),rows=[];
  shift.shiftId=randomUUID();
  for(const r of shift.incidents) r.loggedAt=new Date(start).toISOString();
  const open=()=>{
    const sla=slaPreview(shift,r=>({input:r.input}),()=>start,slaExample(),null,{
      open(org,scope,apply) {
        if(org==='A') for(const row of rows) apply(structuredClone(row));
        return async row=>{rows.push(structuredClone(row));apply(row);return true;};
      }
    });
    t.after(sla.dispose);
    return sla;
  };
  const sla=open();
  for(const command of [simulate(),review(),activate()]) {
    await sla.handle({method:'POST',headers:{'x-demo-actor':manager,'idempotency-key':randomUUID()},
      input:{...command,version:rows.length+1,site:3,shiftId:shift.shiftId}},status=>assert.equal(status,200));
  }
  open();
  rows[2].rules[0].owner=second;
  assert.throws(open,/Invalid SLA receipt/);
  rows[2].rules[0].owner=first;
  rows[0].rules[0].dryRun.rows[0].due++;
  assert.throws(open,/Invalid SLA receipt/);
});
