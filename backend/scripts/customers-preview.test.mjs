import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {startOperationsPreview} from './operations-preview.mjs';
import {customerExample,customersPreview,contactEligible} from './customers-preview.mjs';

const a='crm-A-account_manager',b='crm-B-company_admin',admin='crm-A-company_admin';
const lead={name:'Ridge Demo',reference:'rd-500'};
const person={name:'Ada Demo',role:'Escalation',consent:'Granted'};
function command(view,op,values,row=view.customers[0]) {
  return {op,org:view.org,shiftId:view.shiftId,values,customerId:op==='create'?null:row.id,version:op==='create'?0:row.version};
}
async function fixture(t) {
  const s=await startOperationsPreview(0);
  t.after(()=>new Promise(resolve=>s.close(resolve)));
  const origin='http://127.0.0.1:'+s.address().port,base=origin+'/api/preview/operations';
  const shift=await (await fetch(base)).json();
  assert.equal(shift.customerActors.length,4);
  assert.doesNotMatch(JSON.stringify(shift),/Nandi Demo|Bay Logistics|Acacia Properties/);
  return async (body=null,actor=a,key=randomUUID())=>{
    const res=await fetch(base+'/customers',{method:body?'POST':'GET',headers:{origin,
      'Content-Type':'application/json','X-Demo-Actor':actor,'Idempotency-Key':key},
      body:body?JSON.stringify(body):undefined});
    const data=await res.json();
    assert.equal(res.headers.get('cache-control'),'no-store');
    assert.ok(data.requestId);
    if(!res.ok) assert.deepEqual(Object.keys(data).sort(),['code','requestId']);
    return {status:res.status,...data};
  };
}

test('SEC-007 company isolation covers contacts, links, history and denied foreign IDs',async t=>{
  const call=await fixture(t),one=await call(),two=await call(null,b);
  assert.equal(one.customers[0].sites.length,3);
  assert.deepEqual(one.customers[1].sites.map(s=>s.number),['SVC-205']);
  assert.doesNotMatch(JSON.stringify(one),/BL-102|SVC-204|Bay Logistics|Lebo Demo/);
  assert.equal((await call(command(one,'addContact',person),admin)).status,200);
  const other=await call(null,b);
  assert.deepEqual(other.history,[]);
  assert.doesNotMatch(JSON.stringify(other),/AC-101|SVC-201|Acacia Properties|Ada Demo/);
  const foreign=command(two,'revoke',{contactId:one.customers[0].contacts[0].id});
  for(const cmd of [foreign,{...foreign,customerId:one.customers[0].id},
    {...foreign,customerId:randomUUID()},command(one,'addContact',person)]) {
    assert.equal((await call(cmd,b)).code,'UNAVAILABLE');
  }
  assert.equal((await call(null,'operator-a')).status,403);
});

test('SEC-007 lead reference is unique per company and create replay is actor bound',async t=>{
  const call=await fixture(t),key=randomUUID(),cmd=command(await call(),'create',lead);
  const saved=await call(cmd,a,key);
  assert.equal(saved.customers.at(-1).stage,'Lead');
  assert.equal(saved.customers.at(-1).reference,'RD-500');
  const replay=await call(cmd,a,key);
  assert.equal(replay.replay,true);
  assert.deepEqual(replay.receipt,saved.receipt);
  assert.equal(replay.history.length,1);
  const upper={...cmd,values:{...lead,reference:'RD-500'}};
  assert.equal((await call(upper,a,key)).code,'KEY_CONFLICT');
  assert.equal((await call(upper,admin,key)).code,'DUPLICATE');
  assert.equal((await call({...upper,org:'B'},b,key)).status,200);
});

test('SEC-007 eligibility follows lifecycle and archiving locks contact edits',async t=>{
  const call=await fixture(t);
  let view=await call();
  const last=()=>view.customers.at(-1);
  const update=stage=>call(command(view,'update',{name:last().name,stage},last()));
  assert.equal((await update('Archived')).code,'INVALID_STAGE');
  view=await call(command(view,'addContact',person,last()));
  for(const stage of ['Active','Inactive','Active','Archived']) {
    view=await update(stage);
    assert.equal(last().contacts[0].eligible,stage==='Active');
  }
  assert.equal((await update('Active')).code,'LOCKED');
  assert.equal((await call(command(view,'addContact',person,last()))).code,'LOCKED');
});

test('SEC-007 consent and role must be explicit, inputs are allowlisted and bounded',async t=>{
  const call=await fixture(t),view=await call();
  for(const values of [{name:person.name,role:person.role},{...person,consent:true},{...person,role:'Owner'},
      {...person,name:'<demo>'},{...person,email:'test@example.invalid'},{...person,consent:''}]) {
    assert.equal((await call(command(view,'addContact',values))).status,400);
  }
  const cmd=command(view,'create',lead);
  assert.equal((await call({...cmd,shiftId:randomUUID()})).code,'SHIFT_CHANGED');
  assert.equal((await call(cmd,a,'bad')).status,400);
  assert.equal((await call({...cmd,extra:'x'.repeat(3000)})).status,413);
  assert.deepEqual((await call()).history,[]);
});

test('SEC-007 concurrent edits accept one revision and preserve original consent in history',async t=>{
  const call=await fixture(t),view=await call(),link=view.customers[0].contacts[0];
  const cmd=command(view,'editContact',{...person,contactId:link.id,consent:'Withdrawn'});
  const results=await Promise.all([call(cmd),call(cmd,admin)]);
  assert.equal(results.filter(r=>r.code==='STALE').length,1);
  const now=await call(),[entry]=now.history;
  assert.equal(now.history.length,1);
  assert.equal(entry.before.consent,'Granted');
  assert.equal(entry.after.consent,'Withdrawn');
  assert.ok(entry.by && entry.at && entry.requestId && [a,admin].includes(entry.actor));
  assert.equal(now.customers[0].contacts[0].eligible,false);
  const revoked=await call(command(now,'revoke',{contactId:link.id}));
  assert.equal(revoked.customers[0].contacts[0].revoked,true);
  assert.equal((await call({...cmd,version:3})).code,'LOCKED');
  assert.deepEqual((await call()).history[1],entry);
});

test('SEC-007 delayed eligibility rechecks purpose, withdrawal and contact version even after regrant',async()=>{
  const groups=customerExample(),[g]=groups,[row]=g.rows,[link]=row.contacts;
  const queued={org:g.org,customerId:row.id,contactId:link.id,version:1,purpose:link.role};
  const handler=customersPreview({shiftId:'test'},async req=>({input:req.body}),Date.now,[],groups);
  const apply=(consent,version)=>handler({method:'POST',headers:{'x-demo-actor':a,'idempotency-key':randomUUID()},
    body:{op:'editContact',org:g.org,shiftId:'test',customerId:row.id,version,
      values:{...person,consent,contactId:link.id}}},status=>status);
  assert.equal(contactEligible(g,queued),true);
  assert.equal(contactEligible(groups[1],queued),false);
  assert.equal(contactEligible(g,{...queued,purpose:'Billing'}),false);
  assert.equal(await apply('Withdrawn',1),200);
  assert.equal(contactEligible(g,queued),false);
  assert.equal(await apply('Granted',2),200);
  assert.equal(contactEligible(g,queued),false);
  assert.equal(contactEligible(g,{...queued,version:3}),true);
});

test('SEC-007 revoked and unauthorized profiles cannot read or repeat a saved command',async()=>{
  const groups=customerExample(),actor=groups[0].actors[0];
  const handler=customersPreview({shiftId:'demo'},async req=>({input:req.body}),Date.now,[],groups);
  const headers={'x-demo-actor':actor.id,'idempotency-key':randomUUID()};
  const post=()=>handler({headers,method:'POST',body:{op:'create',values:lead,version:0,org:'A',
    shiftId:'demo',customerId:null}},status=>status);
  assert.equal(await post(),200);
  actor.revoked=true;
  assert.equal(await post(),403);
  actor.revoked=false;
  actor.role='guard';
  assert.equal(await handler({headers,method:'GET'},status=>status),403);
  assert.equal(groups[0].history.length,1);
});
