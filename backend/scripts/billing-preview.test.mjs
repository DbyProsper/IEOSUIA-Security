import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {startOperationsPreview} from './operations-preview.mjs';
import {portalExample} from './client-portal-preview.mjs';
import {billingPreview,billingExample,mockInvoices} from './billing-preview.mjs';

async function fixture(t) {
  const server=await startOperationsPreview(0);
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const origin='http://127.0.0.1:'+server.address().port;
  const url=origin+'/api/preview/operations';
  const desk=await (await fetch(url)).json();
  assert.equal(desk.billingActors.length,4);
  assert.ok(!JSON.stringify(desk).includes('CHG-201'));
  async function call(input,actor='finance-A',key=randomUUID(),from=origin) {
    const res=await fetch(url+'/billing-integration',{method:input?'POST':'GET',
      headers:{origin:from,'X-Demo-Actor':actor,'Content-Type':'application/json','Idempotency-Key':key},
      body:input?JSON.stringify({shiftId:desk.shiftId,...input}):undefined});
    const data=await res.json();
    assert.equal(res.headers.get('cache-control'),'no-store');
    if (from===origin) assert.ok(data.requestId);
    return {status:res.status,...data};
  }
  const model=await call();
  assert.equal(model.provider,'BLOCKED_EXTERNAL');
  assert.equal(model.contract,'mock-v1');
  const initial=model.charges[0];
  const approve=async(c=initial)=>first(await call(cmd(c,'approve'),'owner-A'));
  return {call,initial,approve};
}
const first=data=>data.charges[0];
const cmd=(c,op,sample)=>({id:c.id,version:c.version,op,sample});

test('SEC-044 approved effective contract required, no browser amounts, receipts or payment updates',async t=>{
  const {call,initial:c}=await fixture(t);
  assert.equal(c.source.revision,2);
  assert.deepEqual([c.source.net,c.source.vat,c.source.total],[400000,60000,460000]);
  const expired=(await call()).charges.find(x=>x.source.number==='SVC-203');
  assert.equal(expired.eligible,false);
  assert.equal((await call(cmd(expired,'approve'),'owner-A')).status,409);
  assert.equal((await call(cmd(c,'send','confirmed'))).status,409);
  assert.equal((await call(cmd(c,'approve'))).status,403);
  assert.equal((await call(cmd(c,'send','confirmed'),'owner-A')).status,403);
  for (const extra of [{total:1},{invoice:'INV'},{paid:true},{client:'B'},{sample:'unknown'}])
    assert.equal((await call({...cmd(c,'send','confirmed'),...extra})).status,400);
  assert.equal((await call(cmd(c,'approve'),'owner-A',randomUUID(),'http://other.invalid')).status,403);
  assert.equal((await call({...cmd(c,'approve'),shiftId:'old'},'owner-A')).status,409);
  assert.deepEqual(first(await call()),c);
});

test('SEC-044 scope is company and role specific on reads and writes',async t=>{
  const {call,initial}=await fixture(t);
  const b=await call(null,'owner-B');
  assert.deepEqual(b.charges.map(c=>c.name),['Westgate Logistics']);
  assert.ok(!JSON.stringify(b).includes('Northbank'));
  assert.ok(!JSON.stringify(b).includes('@'));
  assert.equal((await call(cmd(initial,'approve'),'owner-B')).status,403);
  assert.equal((await call(cmd(first(b),'send','confirmed'))).status,403);
  assert.equal((await call(null,'guard-A')).status,403);
  const approved=first(await call(cmd(first(b),'approve'),'owner-B'));
  assert.equal(first(await call(cmd(approved,'send','confirmed'),'finance-B')).state,'CONFIRMED');
  assert.deepEqual(first(await call()),initial);
});

test('SEC-044 concurrent handoff and lost response recover one source and one original receipt',async t=>{
  const {call,approve}=await fixture(t);
  const approved=await approve();
  const key=randomUUID(),send=cmd(approved,'send','lost');
  const pair=await Promise.all([call(send,'finance-A',key),call(send,'finance-A',key)]);
  assert.deepEqual(pair.map(r=>r.replay).sort(),[false,true]);
  assert.deepEqual(pair[0].receipt,pair[1].receipt);
  const sent=first(pair[0]);
  assert.equal(sent.state,'SENT');
  assert.equal(sent.receipt,null);
  assert.equal((await call(send)).code,'REFRESH');
  assert.equal((await call({...send,sample:'confirmed'},'finance-A',key)).code,'KEY_CONFLICT');
  assert.equal((await call(cmd(sent,'send','confirmed'))).status,409);
  assert.equal((await call(cmd(sent,'reconcile'))).status,409);
  const confirmed=first(await call(cmd(sent,'lookup')));
  assert.equal(confirmed.state,'CONFIRMED');
  assert.equal(confirmed.receipt.amount,confirmed.source.total);
  const reconciled=first(await call(cmd(confirmed,'reconcile')));
  assert.equal(reconciled.state,'RECONCILED');
  assert.equal(reconciled.events.length,4);
  assert.equal(reconciled.events[0].before.state,'CONFIRMED');
  assert.equal(reconciled.events[0].after.invoice,confirmed.receipt.invoice);
  const replay=await call(send,'finance-A',key);
  assert.deepEqual(replay.receipt,pair[0].receipt);
  assert.deepEqual(first(replay),reconciled);
  assert.equal((await call(cmd(reconciled,'send','confirmed'))).status,409);
});

test('SEC-044 changed VAT policy invalidates approval and preserves the original quote',async t=>{
  const {call,approve}=await fixture(t);
  const approved=await approve();
  const revised=first(await call(cmd(approved,'send','policy')));
  assert.equal(revised.approved,false);
  assert.equal(revised.source.total,456000);
  assert.equal(revised.events[0].before.total,460000);
  assert.equal(revised.events[0].after.total,456000);
  assert.equal((await call(cmd(revised,'send','confirmed'))).status,409);
  const next=await approve(revised);
  assert.equal(first(await call(cmd(next,'send','confirmed'))).receipt.amount,456000);
});

test('SEC-044 outage records no invoice and mismatched reply requires verified lookup',async t=>{
  const {call,approve}=await fixture(t);
  const offline=first(await call(cmd(await approve(),'send','outage')));
  assert.equal(offline.receipt,null);
  assert.equal(offline.state,'DRAFT');
  const mismatch=first(await call(cmd(offline,'send','mismatch')));
  assert.equal(mismatch.events[0].outcome,'MISMATCH');
  assert.equal(mismatch.receipt,null);
  assert.equal((await call(cmd(mismatch,'reconcile'))).status,409);
  const corrected=first(await call(cmd(mismatch,'lookup')));
  assert.equal(corrected.receipt.amount,460000);
  assert.equal(corrected.events[0].after.variance,null);
  assert.deepEqual(corrected.events[1].after.variance,{expected:460000,reported:460100,difference:100});
  assert.equal(first(await call(cmd(corrected,'reconcile'))).state,'RECONCILED');
  assert.ok(!(await call(null,'finance-B')).charges.some(c=>c.events.some(e=>e.after.variance)));
});

test('SEC-044 rejection reconciles to no invoice and cannot be credited',async t=>{
  const {call,approve}=await fixture(t);
  const rejected=first(await call(cmd(await approve(),'send','rejected')));
  assert.equal(rejected.state,'REJECTED');
  assert.equal(rejected.receipt.invoice,null);
  assert.equal(rejected.receipt.amount,0);
  const closed=first(await call(cmd(rejected,'reconcile')));
  assert.equal(closed.events[0].outcome,'CLOSED_REJECTION');
  assert.equal((await call(cmd(closed,'credit'))).status,409);
});

test('SEC-044 credit linked once to original invoice, reversal reconciles to zero',async t=>{
  const {call,approve}=await fixture(t);
  const confirmed=first(await call(cmd(await approve(),'send','confirmed')));
  assert.equal((await call(cmd(confirmed,'credit'))).status,409);
  const matched=first(await call(cmd(confirmed,'reconcile')));
  const credited=first(await call(cmd(matched,'credit')));
  assert.equal(credited.credit.invoice,confirmed.receipt.invoice);
  assert.equal(credited.credit.amount+confirmed.receipt.amount,0);
  const reversed=first(await call(cmd(credited,'reconcile')));
  assert.equal(reversed.events[0].outcome,'REVERSED');
  assert.deepEqual(reversed.receipt,confirmed.receipt);
  assert.equal((await call(cmd(reversed,'credit'))).status,409);
});

test('SEC-044 mock deduplicates the business source across command keys and policy revisions',()=>{
  const provider=mockInvoices();
  const source=billingExample(portalExample().contracts).rows[0].source;
  const receipt=provider.send(source,'confirmed');
  assert.equal(provider.send({...source,policy:2},'confirmed'),'DUPLICATE');
  assert.deepEqual(provider.lookup(source.key),receipt);
});

test('SEC-044 interrupted handoff stays sent through a failed lookup without a second submission',async()=>{
  const provider=mockInvoices();
  let sends=0;
  const db=billingExample(portalExample().contracts,{
    ...provider,
    send(source,sample) {
      sends++;
      provider.send(source,sample);
      throw new Error('private provider detail');
    },
    lookup() { throw new Error('private provider detail'); }
  });
  const row=db.rows[0],shift={shiftId:randomUUID()};
  const route=billingPreview(shift,async req=>({input:req.input}),Date.now,null,db);
  const call=op=>route({method:'POST',input:{shiftId:shift.shiftId,id:row.id,version:row.version,op,
    ...(op==='send'?{sample:'confirmed'}:{})},headers:{'x-demo-actor':op==='approve'?'owner-A':'finance-A',
    'idempotency-key':randomUUID()}},(status,data)=>({status,...data}));
  await call('approve');
  assert.equal(first(await call('send')).state,'SENT');
  const failure=await call('lookup');
  assert.equal(failure.status,503);
  assert.equal(failure.code,'CONTRACT_UNAVAILABLE');
  assert.ok(!JSON.stringify(failure).includes('private'));
  assert.equal((await call('send')).status,409);
  db.provider.lookup=provider.lookup;
  assert.equal(first(await call('lookup')).state,'CONFIRMED');
  assert.equal(sends,1);
});

test('SEC-044 recheck live access, binding, receipt identity and credit mapping before accepting',async()=>{
  const db=billingExample(portalExample().contracts);
  const row=db.rows[0],shift={shiftId:randomUUID()};
  const route=billingPreview(shift,async req=>({input:req.input}),Date.now,null,db);
  const call=(op,sample,key=randomUUID(),version=row.version)=>route({method:'POST',input:{
    id:row.id,version,op,shiftId:shift.shiftId,...(sample?{sample}:{})},
    headers:{'x-demo-actor':op==='approve'?'owner-A':'finance-A','idempotency-key':key}},status=>status);
  const key=randomUUID();
  assert.equal(await call('approve',null,key),200);
  db.actors[0].revoked=true;
  assert.equal(await call('approve',null,key,1),403);
  row.contract.client='X';
  assert.equal(await call('send','confirmed'),409);
  row.contract.client='A';
  assert.equal(await call('send','confirmed'),200);
  const original=db.provider.lookup;
  db.provider.lookup=k=>({...original(k),invoice:'different'});
  assert.equal(await call('reconcile'),409);
  db.provider.lookup=original;
  assert.equal(await call('reconcile'),200);
  const credit=db.provider.credit;
  db.provider.credit=k=>({...credit(k),invoice:'different'});
  assert.equal(await call('credit'),409);
  assert.equal(row.credit,null);
  assert.equal(row.events.length,3);
});

test('SEC-044 restore rejects changed approval lines even with the original total',async()=>{
  const {contracts}=portalExample(),shift={shiftId:randomUUID()},events=[];
  const start=()=>billingPreview(shift,r=>({input:r.input}),Date.now,contracts,billingExample(contracts),{
    open(org,scope,apply) {
      if(org==='A') for(const e of events) apply(structuredClone(e));
      return async event=>{events.push(structuredClone(event));apply(event);return true;};
    }
  });
  const run=start();
  await run({method:'POST',headers:{'x-demo-actor':'owner-A','idempotency-key':randomUUID()},
    input:{shiftId:shift.shiftId,id:'CHG-201',version:1,op:'approve'}},s=>assert.equal(s,200));
  start();
  events[0].charge.approval.source.lines[0].quantity++;
  assert.throws(start,/Invalid billing transition/);
});
