import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {startOperationsPreview} from './operations-preview.mjs';
import {notificationsPreview,notificationExample} from './notifications-preview.mjs';
import example from '../../web/public/operations/example.cjs';

const send={op:'send',id:'A-shift',version:1,recipient:'A1-01',channel:'sms',outcome:'normal'};
const approval={op:'approve',id:'A-brief',version:1};
const retry=(r,outcome='normal')=>({op:'retry',id:r.id,version:r.version,outcome});
const confirm=r=>({op:'confirm',id:r.id,version:r.version});
const optOut={op:'consent',id:'A1-01',version:1,channel:'sms',enabled:false};
const optIn={...optOut,version:2,enabled:true};

async function http(t) {
  const server=await startOperationsPreview(0);
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const origin='http://127.0.0.1:'+server.address().port;
  const path=origin+'/api/preview/operations/notifications';
  const shift=await (await fetch(origin+'/api/preview/operations')).json();
  assert.deepEqual(shift.notificationActors.map(a=>a.id),['operator-a','admin-a','admin-b']);
  assert.equal(shift.notificationActors.some(a=>'recipients' in a),false);
  return async(input,actor='operator-a',key=randomUUID(),from=origin,lookup)=>{
    const headers={'X-Demo-Actor':actor,origin:from,'Content-Type':'application/json','Idempotency-Key':key};
    if(lookup) headers['X-Demo-Confirmation']=lookup;
    const res=await fetch(path,{headers,method:input?'POST':'GET',
      body:input?JSON.stringify({shiftId:shift.shiftId,...input}):undefined});
    const data=await res.json();
    assert.equal(res.headers.get('cache-control'),'no-store');
    if(from===origin) assert.ok(data.requestId);
    return {status:res.status,...data};
  };
}

test('SEC-042 simulated preferences are admin-only, scoped, versioned and idempotent',async t=>{
  const request=await http(t),key=randomUUID();
  assert.equal((await request(optOut)).status,403);
  assert.equal((await request(optOut,'admin-b')).status,403);
  assert.equal((await request({...optOut,id:'A1-03'},'admin-a')).status,422);
  for(const patch of [{enabled:'false'},{channel:'email'},{source:'user'},{phone:'dummy'}])
    assert.equal((await request({...optOut,...patch},'admin-a')).status,400);
  assert.equal((await request({...optOut,enabled:true},'admin-a')).status,409);
  const saved=await request(optOut,'admin-a',key);
  assert.equal(saved.receipt.state,'OPTED_OUT');
  assert.deepEqual((await request(optOut,'admin-a',key)).receipt,saved.receipt);
  assert.equal((await request(optIn,'admin-a',key)).code,'KEY_CONFLICT');
  assert.equal((await request(optOut,'admin-a')).code,'STALE_REQUEST');
  const {recipients,quota,credit}=await request();
  assert.deepEqual([quota,credit,recipients.length],[25,1200,3]);
  const guard=recipients[0];
  assert.deepEqual(guard.consentVersions,{sms:2,push:1});
  assert.equal(guard.changes.length,1);
  assert.deepEqual(guard.changes[0],{by:'Company admin · A',actor:'admin-a',requestId:saved.receipt.requestId,
    at:saved.receipt.at,channel:'sms',before:true,enabled:false,version:2});
  assert.equal((await request(null,'admin-a')).recipients[3].changes.length,0);
  assert.equal((await request(null,'admin-b')).recipients[0].changes.length,0);
});

test('SEC-042 a renewed opt-in allows fresh sends only and leaves push unaffected',async t=>{
  const request=await http(t);
  const failure=await request({...send,outcome:'outage'});
  await request(optOut,'admin-a');
  assert.equal((await request(retry(failure.receipt))).code,'NO_CONSENT');
  assert.equal((await request(send)).code,'NO_CONSENT');
  assert.equal((await request({...send,channel:'push'})).receipt.state,'SENT');
  await request(optIn,'admin-a');
  assert.equal((await request(retry(failure.receipt))).code,'CONSENT_CHANGED');
  assert.equal((await request(send)).code,'CONSENT_CHANGED');
  assert.equal((await request({...send,consentVersion:1})).code,'CONSENT_CHANGED');
  assert.equal((await request({...send,consentVersion:null})).status,400);
  const current=await request({...send,consentVersion:3});
  assert.deepEqual(current.history.map(r=>r.events.at(-1).consentVersion),[3,1,1]);
  assert.deepEqual([current.credit,current.quota],[1165,23]);
});

test('SEC-042 read-only lookup of a lost acceptance is actor-bound and survives withdrawal',async t=>{
  const request=await http(t),key=randomUUID();
  const recover=(actor,k=key)=>request(null,actor,undefined,undefined,k);
  assert.equal((await recover('operator-a')).status,404);
  assert.equal((await recover('operator-a','bad')).status,400);
  const lost=await request({...send,outcome:'lost'},'operator-a',key);
  assert.equal(lost.status,503);
  await request(optOut,'admin-a');
  for(const actor of ['admin-b','admin-a']) assert.equal((await recover(actor)).status,404);
  const original=await recover('operator-a');
  assert.equal(original.receipt.requestId,lost.requestId);
  assert.equal(original.replay,true);
  const done=await request(confirm(original.receipt));
  assert.equal(done.history[0].state,'RECEIPT_CONFIRMED');
  const again=await recover('operator-a');
  assert.deepEqual(again.receipt,original.receipt);
  assert.deepEqual([again.history[0].events.length,again.credit,again.quota],[4,1165,24]);
});

test('SEC-042 SMS charges once under concurrent replay, and receipt confirmation never resends',async t=>{
  const request=await http(t);
  const key=randomUUID();
  const results=await Promise.all([request(send,'operator-a',key),request(send,'operator-a',key)]);
  assert.deepEqual(results.map(r=>r.replay).sort(),[false,true]);
  const [first,second]=results;
  assert.deepEqual(first.receipt,second.receipt);
  assert.equal(first.provider,'BLOCKED_EXTERNAL');
  assert.equal(first.history.length,1);
  assert.deepEqual([first.credit,first.quota],[1165,24]);
  assert.equal((await request({...send,channel:'push'},'operator-a',key)).code,'KEY_CONFLICT');
  const action=confirm(first.receipt),receiptKey=randomUUID();
  const done=await request(action,'operator-a',receiptKey);
  assert.deepEqual(done.history[0].events.map(x=>x.state),['PREPARED','APPROVED','SENT','RECEIPT_CONFIRMED']);
  assert.equal(done.history[0].events.at(-1).providerRef,first.history[0].providerRef);
  assert.deepEqual((await request(action,'operator-a',receiptKey)).receipt,done.receipt);
  assert.equal((await request(action)).status,409);
  assert.equal((await request(retry(done.receipt))).status,409);
  assert.equal((await request()).credit,1165);
});

test('SEC-042 template approval is admin-only and draft versions cannot be reused',async t=>{
  const request=await http(t);
  const draft={...send,id:approval.id};
  assert.equal((await request(draft)).code,'TEMPLATE_PENDING');
  assert.equal((await request(approval)).status,403);
  const approved=await request(approval,'admin-a');
  assert.equal(approved.receipt.version,2);
  assert.equal(approved.templates[1].approval.actor,'admin-a');
  assert.equal((await request(draft)).code,'STALE_REQUEST');
  assert.equal((await request({...draft,version:2})).receipt.state,'SENT');
});

test('SEC-042 unknown actor, foreign templates, recipients and hidden site records are denied',async t=>{
  const request=await http(t);
  assert.equal((await request(null,'guard-01')).status,403);
  assert.equal((await request(approval,'admin-b')).status,403);
  assert.equal((await request({...send,id:'B-shift'})).status,403);
  assert.equal((await request({...send,recipient:'B4-01'})).status,403);
  assert.equal((await request({...send,recipient:'A2-01'})).status,403);
  const other=await request({...send,recipient:'A2-01'},'admin-a');
  assert.equal((await request(confirm(other.receipt))).status,403);
  assert.equal((await request(confirm(other.receipt),'admin-b')).status,403);
  assert.equal((await request()).history.length,0);
  assert.doesNotMatch(JSON.stringify(await request(null,'admin-b')),/A-shift|A-brief|Northbank|Alder|A2-01/);
});

test('SEC-042 recipient eligibility and channel consent are mandatory, low SMS credit permits free push',async t=>{
  const request=await http(t);
  assert.equal((await request({...send,recipient:'A1-03'})).code,'INVALID_RECIPIENT');
  assert.equal((await request({...send,recipient:'A1-02'})).code,'NO_CONSENT');
  const push=await request({...send,recipient:'A1-02',channel:'push'});
  assert.deepEqual([push.credit,push.quota,push.history.length],[1200,24,1]);
  const b={...send,id:'B-shift',recipient:'B4-01'};
  assert.equal((await request(b,'admin-b')).code,'LOW_CREDIT');
  assert.equal((await request({...b,channel:'push'},'admin-b')).credit,10);
});

test('SEC-042 rejects unknown fields, wrong origin, malformed keys and old shifts',async t=>{
  const request=await http(t);
  for(const fields of [{body:'custom'},{fee:0},{org:'B'},{channel:'email'},{outcome:'live'},{recipient:[]},{version:'1'}])
    assert.equal((await request({...send,...fields})).status,400);
  assert.equal((await request(send,'operator-a','bad')).status,400);
  assert.equal((await request(send,'operator-a',randomUUID(),'https://example.invalid')).status,403);
  assert.equal((await request({...send,shiftId:'old'})).status,409);
  assert.equal((await request()).history.length,0);
});

test('SEC-042 failed attempts preserve evidence, stop at three and never consume credit or quota',async t=>{
  const request=await http(t);
  const first=await request({...send,outcome:'outage'});
  const second=await request(retry(first.receipt,'outage'));
  assert.equal((await request(retry(first.receipt))).status,409);
  const third=await request(retry(second.receipt,'outage'));
  assert.equal((await request(retry(third.receipt))).status,409);
  assert.equal((await request(confirm(third.receipt))).status,409);
  assert.deepEqual([third.credit,third.quota],[1200,25]);
  assert.deepEqual(third.history[0].events.filter(e=>e.state==='FAILED').map(e=>e.attempt),[1,2,3]);
});

test('SEC-042 outage then lost response can be reconciled with the original retry key',async t=>{
  const request=await http(t);
  const first=await request({...send,outcome:'outage'});
  const key=randomUUID(),action=retry(first.receipt,'lost');
  const lost=await request(action,'operator-a',key);
  assert.equal(lost.code,'CONFIRMATION_LOST');
  const recovered=await request(action,'operator-a',key);
  assert.equal(recovered.replay,true);
  assert.equal(recovered.receipt.requestId,lost.requestId);
  assert.equal(recovered.receipt.id,first.receipt.id);
  assert.deepEqual([recovered.credit,recovered.quota,recovered.history.length],[1165,24,1]);
  assert.deepEqual(recovered.history[0].events.map(e=>e.state),['PREPARED','APPROVED','FAILED','SENT']);
});

test('SEC-042 repeat checks cover contract, consent, template, quota, balance and revoked profiles',async()=>{
  const shift={...example(),shiftId:randomUUID()};
  const db=notificationExample(shift);
  const company=db.companies.get('A');
  const run=notificationsPreview(shift,async req=>({input:req.input}),Date.now,db);
  async function post(input,key=randomUUID()) {
    let result;
    await run({method:'POST',headers:{'x-demo-actor':'operator-a','idempotency-key':key},input:{...input,shiftId:shift.shiftId}},
      (status,data)=>{result={status,...data};});
    return result;
  }
  const first=await post({...send,outcome:'outage'});
  const attempt=retry(first.receipt);
  for(const [object,field,value,code] of [[db,'contract',null,'CONTRACT_UNAVAILABLE'],
    [company.recipients[0],'sms',false,'NO_CONSENT'],[company.templates[0],'approved',false,'TEMPLATE_PENDING'],
    [company.templates[0],'version',2,'STALE_REQUEST'],[company,'quota',0,'QUOTA_EXCEEDED'],[company,'credit',0,'LOW_CREDIT']]) {
    const saved=object[field];
    object[field]=value;
    assert.equal((await post(attempt)).code,code);
    object[field]=saved;
  }
  assert.equal(company.audit.length,1);
  const key=randomUUID();
  assert.equal((await post(attempt,key)).credit,1165);
  db.actors[0].revoked=true;
  assert.equal((await post(attempt,key)).status,403);
  assert.equal(company.audit.length,2);
});

test('SEC-042 a lost SMS confirmation survives recovery once and requires matching consent evidence',async()=>{
  const {deliveryRegister}=await import('./delivery-register.mjs');
  const events=[];
  function start() {
    const shift=example();
    shift.shiftId='local';
    return deliveryRegister(shift,req=>({input:req.body}),Date.now,notificationExample(shift),{
      open(org,scope,apply) {
        if(org==='A') for(const e of events) apply(structuredClone(e));
        return async event=>{events.push(structuredClone(event));apply(event);return true;};
      }
    }).notifications;
  }
  const key=randomUUID();
  const call=async(handle,post)=>{
    let result;
    await handle({method:post?'POST':'GET',body:{...send,shiftId:'local',outcome:'lost'},
    headers:{'x-demo-actor':'operator-a','idempotency-key':key,'x-demo-confirmation':key.toUpperCase()}},
      (status,body)=>{result={status,...body};});
    return result;
  };
  assert.equal((await call(start(),true)).code,'CONFIRMATION_LOST');
  const result=await call(start(),false);
  assert.equal(result.replay,true);
  assert.equal(result.credit,1165);
  assert.equal(result.quota,24);
  assert.equal(result.history.length,1);
  events[0].delivery.jobs[0][1].events.at(-1).consent=false;
  assert.throws(start,/Invalid notification history/);
});
