import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {startOperationsPreview} from './operations-preview.mjs';
import {staffExample,staffPreview} from './staff-preview.mjs';
import {appProof,createAppKey} from '../../web/public/operations/device-proof.js';

const now=Date.parse('2026-12-16T22:05:00Z');
const hr='staff-A-hr',admin='staff-A-company_admin',other='staff-B-hr';
const fields={name:'Guard 15',contract:'Relief',qualification:'Patrol',documents:true};
const create=(m,person='DEMO-015')=>({op:'create',org:m.org,shiftId:m.shiftId,id:null,version:0,
  values:{person,branch:'North',...fields}});
const row=(m,person='DEMO-011')=>m.rows.find(r=>r.person===person);
const cmd=(m,op,person,values={reason:'Demo change'})=>{
  const {id,version}=row(m,person);
  return {org:m.org,shiftId:m.shiftId,id,version,op,values};
};
const check=(m,op)=>cmd(m,op,undefined,null);
async function fixture(t) {
  const server=await startOperationsPreview(0,undefined,()=>now);
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const origin='http://127.0.0.1:'+server.address().port;
  const api=origin+'/api/preview/operations';
  async function call(body=null,actor=hr,route='staff',key=randomUUID(),proof={}) {
    const res=await fetch(api+'/'+route,{method:body?'POST':'GET',
      headers:{...proof,origin,'Content-Type':'application/json','X-Demo-Actor':actor,'Idempotency-Key':key},
      body:body?JSON.stringify(body):undefined});
    assert.equal(res.headers.get('cache-control'),'no-store');
    const data=await res.json();
    assert.ok(data.requestId);
    if(!res.ok && route==='staff') assert.deepEqual(Object.keys(data).sort(),['code','requestId']);
    return {status:res.status,...data};
  }
  return {call,m:await call(),desk:async()=>(await fetch(api)).json()};
}

test('SEC-011 staff details stay inside company HR and administrator responses',async t=>{
  const {call,m,desk}=await fixture(t);
  const b=await call(null,other);
  assert.ok(m.rows.length && b.rows.length);
  assert.ok(m.rows.every(r=>r.org==='A'));
  assert.ok(b.rows.every(r=>r.org==='B'));
  assert.equal((await call(null,'guard-11')).status,403);
  assert.equal((await call(null,'ops-A')).status,403);
  assert.equal((await call(cmd(m,'terminate'),other)).status,403);
  assert.equal((await call({...cmd(m,'terminate'),org:'B'},other)).status,403);
  const shift=await desk();
  assert.ok(shift.staffActors.every(a=>Object.keys(a).length===2));
  assert.ok(!JSON.stringify(shift).includes('DEMO-011'));
  assert.deepEqual((await call(null,admin)).rows,m.rows);
});

test('SEC-011 concurrent duplicate identities collapse per company and remain reserved after termination',async t=>{
  const {call,m}=await fixture(t);
  const results=await Promise.all([call(create(m)),call(create(m,' demo-015 '),admin)]);
  assert.deepEqual(results.map(o=>o.status).sort(),[200,409]);
  assert.equal(results.find(o=>o.status===409).code,'DUPLICATE_PERSON');
  const a=row(await call(),'DEMO-015');
  assert.equal(a.state,'Applicant');
  const b=await call(create(await call(null,other)),other);
  assert.notEqual(row(b,'DEMO-015').id,a.id);
  const ended=await call(cmd(m,'terminate'));
  assert.equal((await call(create(ended,'DEMO-011'))).code,'DUPLICATE_PERSON');
  assert.equal((await call(cmd(ended,'reinstate'))).code,'TRANSITION');
  assert.equal((await call(cmd(ended,'edit',undefined,fields))).code,'TRANSITION');
});

test('SEC-011 document and qualification gates, effective dates and immutable profile history',async t=>{
  const {call,m}=await fixture(t);
  const p='DEMO-014';
  const update=(model,changes)=>call(cmd(model,'edit',p,{...fields,...changes}));
  assert.equal((await call(cmd(m,'activate',p))).code,'DOCUMENTS');
  const pending=await update(m,{qualification:'Pending'});
  assert.equal((await call(cmd(pending,'activate',p))).code,'DOCUMENTS');
  const ready=await update(pending,{name:'Training guard'});
  const active=await call(cmd(ready,'activate',p),admin);
  assert.equal(row(active,p).started,'2026-12-17');
  assert.equal(row(active,p).eligible,true);
  assert.equal((await update(active,{documents:false})).code,'DOCUMENTS');
  const ended=await call(cmd(active,'terminate',p));
  const r=row(ended,p);
  assert.equal(r.ended,'2026-12-17');
  assert.equal(r.eligible,false);
  assert.equal(r.history[1].actor,admin);
  assert.equal(r.history[1].after.state,'Active');
  assert.equal(r.history.at(-1).before.name,'Guard 14');
  assert.deepEqual(r.history.slice(1),row(active,p).history);
});

test('SEC-011 suspended and terminated guards fail both checks and old positive receipts cannot grant access',async t=>{
  const {call,m}=await fixture(t);
  const key=randomUUID();
  const first=await call(check(m,'shift'),hr,'staff',key);
  assert.equal(first.receipt.decision,'Eligible');
  assert.equal((await call(check(m,'device'))).receipt.decision,'Eligible');
  const suspended=await call(cmd(m,'suspend'));
  assert.equal((await call(check(m,'shift'),hr,'staff',key)).code,'STALE');
  for(const op of ['shift','device']) assert.equal((await call(check(suspended,op))).receipt.decision,'Blocked');
  const back=await call(cmd(suspended,'reinstate'));
  assert.equal(row(back).eligible,true);
  const ended=await call(cmd(back,'terminate'));
  assert.deepEqual(row(ended).actions,[]);
  for(const op of ['shift','device']) assert.equal((await call(check(ended,op))).receipt.decision,'Blocked');
});

test('SEC-011 termination preserves the published roster and invalidates stale leave reviews',async t=>{
  const {call,m}=await fixture(t);
  const leave=(actor='hr-north',body)=>call(body,actor,'leave/north');
  const before=await leave();
  const request={kind:'request',revision:0,today:before.today,shiftId:m.shiftId,from:before.today,to:before.today};
  const sent=await leave('guard-11',request);
  assert.equal(sent.status,200);
  await call(cmd(m,'terminate'));
  assert.equal((await leave('guard-11')).status,403);
  assert.equal((await leave('hr-north',{kind:'deny',acknowledged:false,id:sent.receipt.id,revision:sent.revision,
    today:before.today,shiftId:m.shiftId})).status,409);
  const after=await leave();
  assert.deepEqual(after.inactive,['Guard 11']);
  assert.deepEqual(after.shifts.map(s=>s.assigned),before.shifts.map(s=>s.assigned));
  assert.deepEqual(after.shifts.filter(s=>s.to<after.today),before.shifts.filter(s=>s.to<before.today));
  assert.ok(after.shifts.some(s=>s.absent.includes('Guard 11')));
  assert.equal(after.rows[0].history[0].requestId,sent.receipt.requestId);
  assert.equal((await call(null,'hr-south','leave/south')).revision,0);
});

test('SEC-011 employment checks block a linked handset including retries and preserve supervisor evidence',async t=>{
  const {call,m,desk}=await fixture(t);
  const pair=await createAppKey(),profiles=(await desk()).offlineActors;
  const offline=async(actor,body=null,key=randomUUID())=>call(body,actor,'offline-sync',key,
    await appProof(m.shiftId,profiles.find(a=>a.id===actor),body,key,pair,now));
  const {device,site,shiftId}=await offline('guard-A'),key=randomUUID();
  const sync={device,site,shiftId,op:'sync',event:{seq:1,id:randomUUID(),at:now,kind:'incident'}};
  const sent=await offline('guard-A',sync,key);
  assert.equal(sent.status,200);
  const suspended=await call(cmd(m,'suspend'));
  assert.equal((await offline('guard-A',sync,key)).code,'DEVICE_EMPLOYMENT');
  assert.equal((await offline('guard-B')).blocked,null);
  const active=await call(cmd(suspended,'reinstate'));
  assert.equal((await offline('guard-A')).blocked,null);
  await call(cmd(active,'terminate'));
  assert.deepEqual((await offline('guard-A')).rows,[]);
  assert.equal((await offline('guard-A',sync)).status,403);
  assert.deepEqual((await offline('supervisor-A')).rows,sent.rows);
});

test('SEC-011 retries, key conflicts, stale versions and malformed changes leave one audit entry',async t=>{
  const {call,m}=await fixture(t);
  const key=randomUUID(),send=b=>call(b,hr,'staff',key);
  const original=await send(cmd(m,'suspend'));
  assert.deepEqual((await send(cmd(m,'suspend'))).receipt,original.receipt);
  assert.equal((await send(cmd(m,'terminate'))).code,'KEY_CONFLICT');
  assert.equal((await call(cmd(m,'terminate'),admin)).code,'STALE');
  assert.equal((await call({...create(m),shiftId:'old'})).code,'SHIFT_CHANGED');
  for(const body of [create(m,'DEMO-000'),create(m,'DEMO-015A'),{...create(m),state:'Active'},
    cmd(original,'terminate',undefined,{reason:'  '}),cmd(original,'edit',undefined,{...fields,person:'DEMO-019'}),
    cmd(original,'edit',undefined,{...fields,documents:'true'})]) assert.equal((await call(body)).status,400);
  assert.equal(row(await call()).history.length,1);
});

test('SEC-011 revocation during body read prevents mutation',async()=>{
  const groups=staffExample(now);
  const input={op:'terminate',org:'A',shiftId:'test',id:'A-0001',version:1,values:{reason:'Demo'}};
  const handler=staffPreview({shiftId:'test'},async()=>{
    groups[0].actors[0].revoked=true;
    return {input};
  },()=>now,groups);
  const status=await handler.handle({method:'POST',headers:{'x-demo-actor':hr,'idempotency-key':randomUUID()}},s=>s);
  assert.equal(status,403);
  assert.equal(groups[0].rows[0].state,'Active');
});
