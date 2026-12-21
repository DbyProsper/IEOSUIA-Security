import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {startOperationsPreview} from './operations-preview.mjs';
import {mockPayos,subscriptionExample,subscriptionsPreview} from './subscriptions-preview.mjs';

const period=30*86400000;
const start=Date.UTC(2026,11,16,9);
const cmd=(m,op,extra={})=>({id:m.id,version:m.version,op,...extra});
const proposal=(m,plan='core')=>cmd(m,'propose',{plan});
const event=(m,sample)=>cmd(m,'simulate',{sample});

async function fixture(t) {
  let now=start;
  const server=await startOperationsPreview(0,undefined,()=>now);
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const origin='http://127.0.0.1:'+server.address().port;
  const url=origin+'/api/preview/operations';
  const desk=await (await fetch(url)).json();
  assert.equal(desk.subscriptionActors.length,4);
  assert.ok(!JSON.stringify(desk).includes('SUB-A'));
  async function call(input,actor='owner-A',key=randomUUID(),from=origin) {
    const res=await fetch(url+'/subscriptions',{method:input?'POST':'GET',
      headers:{origin:from,'X-Demo-Actor':actor,'Content-Type':'application/json','Idempotency-Key':key},
      body:input?JSON.stringify({shiftId:desk.shiftId,...input}):undefined});
    const data=await res.json();
    assert.equal(res.headers.get('cache-control'),'no-store');
    if (from===origin) assert.ok(data.requestId);
    return {status:res.status,...data};
  }
  const initial=await call();
  assert.equal(initial.provider,'BLOCKED_EXTERNAL');
  assert.equal(initial.contract,'mock-v1');
  const simulate=(m,sample,key)=>call(event(m,sample),'admin-A',key);
  async function checkout(m=initial,plan='core') {
    const p=await call(proposal(m,plan));
    assert.equal(p.intent.state,'PROPOSED');
    const a=await call(cmd(p,'authorize'));
    assert.equal(a.intent.state,'AUTHORIZED');
    const i=await call(cmd(a,'checkout'));
    assert.equal(i.intent.state,'REDIRECTED');
    return i;
  }
  return {call,initial,checkout,simulate,advance:ms=>now+=ms};
}

test('SEC-045 signed sequence gaps and duplicates never move the accepted callback marker',async t=>{
  const {call,checkout,simulate}=await fixture(t);
  const pending=await simulate(await checkout(),'pending');
  const gap=await simulate(pending,'gap');
  assert.equal(gap.receipt.outcome,'OUT_OF_ORDER');
  assert.equal(gap.access,'INACTIVE');
  assert.deepEqual(gap.callback,{sequence:1,at:start,type:'pending'});
  const paid=await simulate(gap,'paid');
  assert.deepEqual(paid.callback,{sequence:2,at:start,type:'paid'});
  assert.deepEqual((await simulate(paid,'duplicate')).callback,paid.callback);
  assert.equal((await call(null,'owner-B')).callback,null);
});

test('SEC-045 browser success and pending callbacks confer no entitlement',async t=>{
  const {call,checkout,simulate}=await fixture(t);
  const i=await checkout(undefined,'plus');
  const returned=await call(cmd(i,'return'));
  assert.equal(returned.receipt.outcome,'RETURN_ONLY');
  assert.equal(returned.access,'INACTIVE');
  assert.equal(returned.terms.length,0);
  assert.equal(returned.intent.state,'REDIRECTED');
  const waiting=await simulate(returned,'pending');
  assert.equal(waiting.receipt.outcome,'PENDING');
  assert.equal(waiting.access,'INACTIVE');
  const paid=await simulate(waiting,'paid');
  assert.equal(paid.access,'ACTIVE');
  assert.equal(paid.terms[0].receipt,paid.receipt.eventId);
  assert.equal(paid.terms[0].cents,89000);
  assert.equal(paid.terms[0].until,start+period);
  assert.equal(paid.intent.state,'VERIFIED');
  assert.equal(paid.receipt.before.access,'INACTIVE');
  assert.equal(paid.receipt.after.access,'ACTIVE');
  assert.equal(paid.receipt.actor,'admin-A');
  assert.ok(!JSON.stringify(paid).includes('signature'));
  assert.equal((await simulate(paid,'paid')).status,409);
});

test('SEC-045 forged and mispriced callbacks fail closed, timeout permits retry of the same checkout',async t=>{
  const {checkout,simulate}=await fixture(t);
  const i=await checkout();
  let m=i;
  for (const [sample,expected] of [['forged','BAD_SIGNATURE'],['mismatch','MISMATCH'],['timeout','TIMEOUT']]) {
    m=await simulate(m,sample);
    assert.equal(m.receipt.outcome,expected);
    assert.equal(m.receipt.after.sequence,0);
    assert.equal(m.terms.length,0);
    assert.deepEqual(m.intent,i.intent);
  }
  const recovered=await simulate(m,'paid');
  assert.equal(recovered.terms[0].id,i.intent.id);
  assert.equal(recovered.receipt.sequence,1);
});

test('SEC-045 command concurrency, lost result recovery and provider replay add exactly one term',async t=>{
  const {checkout,simulate}=await fixture(t);
  const i=await checkout(),key=randomUUID();
  const results=await Promise.all([simulate(i,'paid',key),simulate(i,'paid',key)]);
  assert.deepEqual(results.map(r=>r.replay).sort(),[false,true]);
  const paid=results[0];
  assert.deepEqual(paid.receipt,results[1].receipt);
  assert.equal((await simulate(i,'paid')).code,'REFRESH');
  assert.equal((await simulate(i,'pending',key)).code,'KEY_CONFLICT');
  const duplicate=await simulate(paid,'duplicate');
  assert.equal(duplicate.receipt.outcome,'DUPLICATE');
  assert.equal(duplicate.receipt.eventId,paid.receipt.eventId);
  assert.deepEqual(duplicate.terms,paid.terms);
  const current=await simulate(i,'paid',key);
  assert.deepEqual(current.receipt,paid.receipt);
  assert.equal(current.version,duplicate.version);
  assert.equal(current.events.length,5);
});

test('SEC-045 cancellation and failure close only the attempted term, a new proposal gets a new reference',async t=>{
  const {checkout,simulate}=await fixture(t);
  const cancelled=await simulate(await checkout(),'cancelled');
  assert.equal(cancelled.intent.reason,'CANCELLED');
  assert.equal(cancelled.intent.state,'FAILED');
  assert.equal(cancelled.access,'INACTIVE');
  assert.equal((await simulate(cancelled,'paid')).status,409);
  const paid=await simulate(await checkout(cancelled),'paid');
  assert.notEqual(paid.intent.id,cancelled.intent.id);
  const failed=await simulate(await checkout(paid),'failed');
  assert.equal(failed.intent.reason,'FAILED');
  assert.equal(failed.access,'ACTIVE');
  assert.deepEqual(failed.terms,paid.terms);
});

test('SEC-045 renewal extends from existing end, refund restores prior term and expiry is server-side',async t=>{
  const {checkout,simulate,call,advance}=await fixture(t);
  const paid=await simulate(await checkout(),'paid');
  advance(1000);
  assert.equal((await call(proposal(paid,'plus'))).status,409);
  const renewal=await checkout(paid);
  assert.equal(renewal.intent.renewal,true);
  const renewed=await simulate(renewal,'paid');
  assert.equal(renewed.terms[0].until,start+period*2);
  const refunded=await simulate(renewed,'refund');
  assert.equal(refunded.terms[0].refund,refunded.receipt.eventId);
  assert.deepEqual(refunded.terms[1],paid.terms[0]);
  assert.equal(refunded.access,'ACTIVE');
  advance(period-1000);
  assert.equal((await call()).access,'EXPIRED');
  const last=await simulate(refunded,'refund');
  assert.equal(last.access,'REFUNDED');
  assert.equal((await simulate(last,'duplicate')).access,'REFUNDED');
});

test('SEC-045 suspension blocks checkout and payment, lifting it cannot restore refunded access',async t=>{
  const {checkout,simulate,call}=await fixture(t);
  const paid=await simulate(await checkout(),'paid');
  const renewal=await checkout(paid);
  const suspended=await simulate(renewal,'suspend');
  assert.equal(suspended.access,'SUSPENDED');
  const blocked=await simulate(suspended,'paid');
  assert.equal(blocked.receipt.outcome,'BLOCKED');
  assert.deepEqual(blocked.terms,paid.terms);
  const closed=await simulate(blocked,'cancelled');
  assert.equal((await call(proposal(closed))).status,409);
  const refunded=await simulate(closed,'refund');
  assert.equal(refunded.access,'SUSPENDED');
  assert.ok(refunded.samples.includes('resume'));
  assert.equal((await simulate(refunded,'resume')).access,'REFUNDED');
});

test('SEC-045 scope, profile, origin and exact command allowlist are enforced',async t=>{
  const {initial,checkout,call}=await fixture(t);
  const p=proposal(initial);
  assert.equal((await call(null,'finance-A')).status,403);
  assert.equal((await call(p,'owner-B')).status,403);
  assert.equal((await call(p,'admin-A')).status,403);
  assert.equal((await call(p,'owner-A',randomUUID(),'http://other.invalid')).status,403);
  assert.equal((await call(p,'owner-A','invalid')).status,400);
  for (const extra of [{amount:1},{paid:true},{plan:'custom'},{org:'B'},{callback:{}},{op:'verify'}])
    assert.equal((await call({...p,...extra})).status,400);
  assert.equal((await call({...p,shiftId:'old'})).code,'REFRESH');
  const i=await checkout();
  assert.equal((await call(event(i,'paid'))).status,403);
  assert.equal((await call(event(i,'paid'),'admin-B')).status,403);
  assert.equal((await call({...event(i,'paid'),signature:'fake'},'admin-A')).status,400);
  const b=await call(null,'owner-B');
  assert.equal(b.id,'SUB-B');
  assert.equal(b.events.length,0);
  assert.ok(!JSON.stringify(b).includes(i.intent.id));
});

test('SEC-045 proposal changes require discard and redirected checkout cannot be replaced',async t=>{
  const {initial,call,checkout}=await fixture(t);
  assert.equal((await call(cmd(initial,'checkout'))).status,409);
  const p=await call(proposal(initial));
  assert.equal((await call(cmd(p,'checkout'))).status,409);
  assert.equal((await call(proposal(p))).status,409);
  const cleared=await call(cmd(p,'discard'));
  assert.equal(cleared.intent,null);
  const i=await checkout(cleared,'plus');
  assert.equal((await call(cmd(i,'discard'))).status,409);
  assert.equal((await call(proposal(i))).status,409);
});

test('SEC-045 live revocation and signed events for another account or wrong sequence cannot activate',async()=>{
  const provider=mockPayos(),db=subscriptionExample(provider),shift={shiftId:randomUUID()};
  const a=db.accounts.get('A');
  const route=subscriptionsPreview(shift,async req=>({input:req.body}),()=>start,db);
  const call=(input,actor='owner-A',key=randomUUID())=>route({method:'POST',body:{shiftId:shift.shiftId,...input},
    headers:{'x-demo-actor':actor,'idempotency-key':key}},(status,data)=>({status,...data}));
  const key=randomUUID(),p=proposal(a);
  await call(p,'owner-A',key);
  db.actors[0].revoked=true;
  assert.equal((await call(p,'owner-A',key)).status,403);
  db.actors[0].revoked=false;
  await call(cmd(a,'authorize'));
  await call(cmd(a,'checkout'));
  const issue=provider.deliver;
  for (const [fields,outcome] of [[{org:'B'},'MISMATCH'],[{sequence:5},'OUT_OF_ORDER']]) {
    provider.deliver=(account,s,n)=>issue({...account,...fields},s,n);
    const m=await call(event(a,'paid'),'admin-A');
    assert.equal(m.receipt.outcome,outcome);
    assert.equal(m.terms.length,0);
    assert.equal(a.sequence,0);
  }
});

test('SEC-045 restored access requires the matching paid callback and exact duration',async()=>{
  const shift={shiftId:randomUUID()},rows=[];
  const open=()=>subscriptionsPreview(shift,r=>({input:r.input}),()=>start,subscriptionExample(),{
    open(org,scope,apply) {
      if(org==='A') for(const row of rows) apply(structuredClone(row));
      return async row=>{rows.push(structuredClone(row));apply(row);return true;};
    }
  });
  const run=open();
  for(const op of ['propose','authorize','checkout','return','simulate']) {
    const extra=op==='propose'?{plan:'core'}:op==='simulate'?{sample:'paid'}:{};
    await run({method:'POST',headers:{'x-demo-actor':op==='simulate'?'admin-A':'owner-A','idempotency-key':randomUUID()},
      input:{shiftId:shift.shiftId,id:'SUB-A',version:rows.length+1,op,...extra}},s=>assert.equal(s,200));
  }
  open();
  const paid=rows.at(-1);
  paid.termChange.until++;
  assert.throws(open,/Subscription transition mismatch/);
  paid.termChange.until--;
  delete paid.callback;
  assert.throws(open,/Subscription transition mismatch/);
});
