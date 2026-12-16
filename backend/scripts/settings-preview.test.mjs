import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {startOperationsPreview} from './operations-preview.mjs';
import {settingsExample,settingsPreview} from './settings-preview.mjs';

const a='settings-A-company_owner',b='settings-B-company_owner',admin='settings-A-company_admin';
async function fixture(t) {
  const server=await startOperationsPreview(0);
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const origin='http://127.0.0.1:'+server.address().port,base='/api/preview/operations';
  const shift=await (await fetch(origin+base)).json();
  assert.equal(shift.settingsActors.length,4);
  assert.ok(!JSON.stringify(shift).includes('overridesByOrganization'));
  async function call(actor=a,body=null,key=randomUUID(),path=base+'/settings') {
    const res=await fetch(origin+path,{method:body?'POST':'GET',headers:{origin,
      'X-Demo-Actor':actor,'Content-Type':'application/json','Idempotency-Key':key},
      body:body?JSON.stringify(body):undefined});
    const data=await res.json();
    assert.equal(res.headers.get('cache-control'),'no-store');
    assert.ok(data.requestId);
    if (!res.ok) assert.deepEqual(Object.keys(data).sort(),['code','requestId']);
    return {status:res.status,...data};
  }
  const report=(actor='owner-a',snapshot)=>call(actor,null,randomUUID(),'/api/preview/analytics'+
    (snapshot?'/export':'')+'?site=all&from=2026-12-07&to=2026-12-13'+(snapshot?'&snapshot='+snapshot:''));
  return {call,report};
}
const edit=({org,version,shiftId,values},patch)=>({org,version,shiftId,values:{...values,...patch}});

test('SEC-005 report preferences follow company scope and preserve locked defaults',async t=>{
  const {call,report}=await fixture(t);
  const start=await call();
  assert.deepEqual(start.flags,{tracking:false,dispatch:false,externalMessaging:false,csv:true,notices:false});
  const result=await call(a,edit(start,{heading:'Operations North',notices:true,target:100}));
  assert.equal(result.version,2);
  assert.deepEqual((await report('manager-north')).policy,{heading:'Operations North',target:100,notices:true,csv:true,version:2});
  assert.equal((await report('owner-b')).policy.heading,'Company B');
  assert.equal((await call(b)).history.length,0);
  assert.equal((await call(a,edit(result,{dispatch:true}))).status,400);
  assert.equal((await call()).version,2);
});

test('SEC-005 disabling CSV invalidates open reports without affecting company B',async t=>{
  const {call,report}=await fixture(t);
  const prior=await report(),other=await report('owner-b');
  assert.ok(prior.exportable);
  const off=await call(a,edit(await call(),{csv:false}));
  assert.equal((await report('owner-a',prior.snapshot)).code,'STALE_REPORT');
  const fresh=await report();
  assert.equal(fresh.exportable,false);
  assert.equal((await report('owner-a',fresh.snapshot)).status,403);
  assert.ok((await report('owner-b',other.snapshot)).csv);
  await call(a,edit(off,{csv:true}));
  assert.equal((await report('owner-a',prior.snapshot)).status,409);
});

test('SEC-005 rejects invalid limits and enforces the inclusive cap without losing totals',async t=>{
  const {call,report}=await fixture(t);
  const s=await call();
  for (const limit of [0,2001,2.1,'4',null]) assert.equal((await call(a,edit(s,{limit}))).code,'LIMIT');
  const {records}=await report();
  const updated=await call(a,edit(s,{limit:records-1}));
  const over=await report();
  assert.equal(over.records,records);
  assert.equal(over.exportable,false);
  assert.equal((await report('owner-a',over.snapshot)).status,413);
  await call(a,edit(updated,{limit:records}));
  assert.ok((await report('owner-a',(await report()).snapshot)).csv);
});

test('SEC-005 admin may edit notices but cannot set export policy or view billing',async t=>{
  const {call}=await fixture(t);
  const s=await call(admin);
  assert.equal(s.plan,null);
  assert.equal((await call(admin,edit(s,{csv:false}))).status,403);
  assert.equal((await call(admin,edit(s,{limit:400}))).status,403);
  const next=await call(admin,edit(s,{notices:true}));
  assert.equal(next.receipt.actor,admin);
  assert.equal((await call()).history.length,1);
  assert.equal((await call()).plan.access,'INACTIVE');
});

test('SEC-005 only the matching owner sees the SEC-045 simulated plan and access state',async t=>{
  const {call}=await fixture(t);
  const sub=(actor,body)=>call(actor,body,randomUUID(),'/api/preview/operations/subscriptions');
  let m=await sub('owner-A');
  for (const command of [{op:'propose',plan:'core'},{op:'authorize'},{op:'checkout'},{op:'simulate',sample:'paid'}]) {
    const actor=command.op==='simulate'?'admin-A':'owner-A';
    m=await sub(actor,{id:m.id,version:m.version,shiftId:m.shiftId,...command});
    assert.equal(m.status,200);
  }
  assert.deepEqual((await call()).plan,{access:'ACTIVE',plan:'Core'});
  assert.deepEqual((await call(b)).plan,{access:'INACTIVE',plan:null});
  assert.equal((await call(admin)).plan,null);
});

test('SEC-005 rejects wrong company, unknown actors, old shift, malformed commands and invalid headings',async t=>{
  const {call}=await fixture(t);
  const s=await call(),cmd=edit(s,{target:99});
  assert.equal((await call('manager-north')).status,403);
  assert.equal((await call(b,cmd)).status,403);
  assert.equal((await call(a,{...cmd,shiftId:'old'})).status,409);
  assert.equal((await call(a,cmd,'bad')).status,400);
  assert.equal((await call(a,{...cmd,owner:true})).status,400);
  for(const heading of ['',' blank','<b>','a\nb','z'.repeat(49)]) assert.equal((await call(a,edit(s,{heading}))).status,400);
  for(const patch of [{target:0},{target:101},{csv:1},{notices:'true'}]) assert.equal((await call(a,edit(s,patch))).status,400);
  assert.equal((await call(a,edit(s,{}))).code,'UNCHANGED');
  assert.equal((await call()).history.length,0);
});

test('SEC-005 simultaneous changes commit one version and refuse stale writes',async t=>{
  const {call}=await fixture(t);
  const s=await call();
  const results=await Promise.all([92,93].map(target=>call(a,edit(s,{target}))));
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  assert.equal(results.find(r=>r.status===409).code,'STALE');
  assert.equal((await call()).history.length,1);
});

test('SEC-005 identical retry returns original receipt and current settings without another audit entry',async t=>{
  const {call}=await fixture(t);
  const s=await call(),cmd=edit(s,{target:100}),key=randomUUID();
  const update=await call(a,cmd,key);
  await call(admin,edit(update,{heading:'Company desk'}));
  const again=await call(a,cmd,key);
  assert.equal(again.replay,true);
  assert.deepEqual(again.receipt,update.receipt);
  assert.equal(again.values.heading,'Company desk');
  assert.deepEqual(again.history.map(e=>e.version),[3,2]);
  assert.deepEqual(again.history[1].before,s.values);
  assert.deepEqual(again.history[1].after,cmd.values);
  assert.equal((await call(a,edit(s,{target:99}),key)).code,'KEY_CONFLICT');
});

test('SEC-005 rechecks actor after reading the body and before issuing a receipt',async()=>{
  const groups=settingsExample(),g=groups[0];
  const api=settingsPreview({shiftId:'demo'},async()=>{
    g.actors[0].revoked=true;
    return {input:edit({...g,shiftId:'demo'},{csv:false})};
  },()=>null,groups);
  const status=await api.handle({method:'POST',headers:{'x-demo-actor':a,'idempotency-key':randomUUID()}},code=>code);
  assert.equal(status,403);
  assert.equal(g.log.length,0);
  assert.equal(api.reportScope({org:3,canExport:true}),undefined);
  assert.equal(api.reportScope({org:1,canExport:false}).canExport,false);
});
