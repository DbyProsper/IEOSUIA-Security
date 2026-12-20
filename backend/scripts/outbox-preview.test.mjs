import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import example from '../../web/public/operations/example.cjs';
import {startOperationsPreview} from './operations-preview.mjs';
import {notificationExample,notificationsPreview} from './notifications-preview.mjs';
import {outboxPreview} from './outbox-preview.mjs';

const schedule={op:'schedule',id:'A-shift',version:1,recipient:'A1-01',channel:'sms',delay:3,scenario:'normal'};
const replay=j=>({op:'replay',id:j.id,version:j.version});
function fixture() {
  const shift={...example(),shiftId:randomUUID()};
  const db=notificationExample(shift);
  let now=100000;
  const box=outboxPreview(shift,async r=>({input:r.body}),()=>now,db);
  const notifications=notificationsPreview(shift,async r=>({input:r.body}),()=>now,db);
  const call=async(body,actor='operator-a',key=randomUUID(),handle=box.handle)=>{
    const req={method:body?'POST':'GET',headers:{'x-demo-actor':actor,'idempotency-key':key},body:{shiftId:shift.shiftId,...body}};
    return handle(req,(status,data)=>structuredClone({status,...data}));
  };
  const advance=ms=>{now+=ms;box.tick();box.tick();};
  const job=async()=> (await call()).jobs[0];
  const consent=(enabled,version)=>call({op:'consent',id:schedule.recipient,channel:'sms',enabled,version},
    'admin-a',randomUUID(),notifications);
  return {db,company:db.companies.get('A'),call,advance,job,consent};
}

test('SEC-006/042 withdrawal stops a queued SMS and renewal cannot revive an older retry',async()=>{
  const {call,consent,advance,company}=fixture();
  await call({...schedule,scenario:'transient'});
  advance(3000);
  await call(schedule);
  await call({...schedule,channel:'push'});
  assert.equal((await consent(false,1)).status,200);
  advance(3000);
  assert.equal((await consent(true,2)).status,200);
  advance(1000);
  assert.deepEqual((await call()).jobs.map(j=>[j.reason,j.attempts]),
    [['ACCEPTED',1],['NO_CONSENT',0],['CONSENT_CHANGED',1]]);
  assert.equal((await call(schedule)).code,'CONSENT_CHANGED');
  assert.equal((await call({...schedule,consentVersion:'3'})).status,400);
  await call({...schedule,consentVersion:3});
  advance(3000);
  assert.deepEqual([...company.jobs.values()].map(j=>j.consentVersion),[1,3]);
  assert.deepEqual([company.credit,company.quota],[1165,23]);
});

test('SEC-006/042 replay blocks on changed consent but accepted work reconciles without resending',async()=>{
  const {call,consent,advance,company,job}=fixture();
  await call({...schedule,scenario:'outage'});
  advance(3000);advance(4000);advance(8000);
  const exhausted=await job();
  await call({...schedule,scenario:'interrupt'});
  advance(3000);
  await consent(false,1);
  await consent(true,2);
  advance(5000);
  const [recovered,blocked]=(await call(null,'admin-a')).jobs;
  assert.equal(recovered.reason,'RECOVERED');
  assert.equal(blocked.canReplay,false);
  assert.equal(blocked.replayBlock,'CONSENT_CHANGED');
  assert.equal((await call(replay(exhausted),'admin-a')).code,'CONSENT_CHANGED');
  assert.deepEqual([company.jobs.size,company.credit,company.quota],[1,1165,24]);
});

test('SEC-006 HTTP scheduling is deduplicated and the background timer posts one SEC-042 acceptance',async t=>{
  let now=Date.now();
  const server=await startOperationsPreview(0,undefined,()=>now);
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const origin='http://127.0.0.1:'+server.address().port,base=origin+'/api/preview/operations/';
  const headers={origin,'X-Demo-Actor':'operator-a','Idempotency-Key':randomUUID(),'Content-Type':'application/json'};
  async function request(path,body) {
    const res=await fetch(base+path,{method:body?'POST':'GET',headers,body:JSON.stringify(body)});
    assert.equal(res.headers.get('cache-control'),'no-store');
    const data=await res.json();
    assert.ok(data.requestId);
    return {status:res.status,...data};
  }
  const {shiftId}=await request('outbox');
  const body={...schedule,shiftId};
  const pair=await Promise.all([request('outbox',body),request('outbox',body)]);
  assert.deepEqual(pair.map(r=>r.replay).sort(),[false,true]);
  assert.deepEqual(pair[0].receipt,pair[1].receipt);
  assert.equal((await request('outbox',{...body,delay:15})).code,'KEY_CONFLICT');
  assert.equal((await request('notifications')).history.length,0);
  now+=3000;
  for(let i=0;i<30 && !(await request('notifications')).history.length;i++) {
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  const result=await request('outbox',body),job=result.jobs[0];
  assert.deepEqual(result.receipt,pair[0].receipt);
  assert.deepEqual([job.state,result.jobs.length,result.credit,result.quota],['SUCCEEDED',1,1165,24]);
  const {history}=await request('notifications');
  assert.equal(history.length,1);
  assert.equal(history[0].id,job.id);
  assert.equal(history[0].providerRef,job.providerRef);
  assert.equal(history[0].events.at(-1).requestId,job.events[1].requestId);
});

test('SEC-006 delayed job backs off after outage, repeated ticks do not duplicate work',async()=>{
  const {call,job,advance,company}=fixture();
  await call({...schedule,scenario:'transient'});
  advance(2999);
  assert.equal((await job()).state,'PENDING');
  advance(1);
  assert.equal((await job()).due,107000);
  advance(3999);
  assert.equal(company.jobs.size,0);
  advance(1);
  assert.deepEqual((await job()).events.map(e=>e.state),['PENDING','CLAIMED','RETRY','CLAIMED','SUCCEEDED']);
  assert.equal(company.credit,1165);
  assert.equal(company.jobs.get((await job()).id).outboxAttempts,2);
});

test('SEC-006 dead letters require an admin and a current version for a single audited replay',async()=>{
  const {call,job,advance,company}=fixture();
  await call({...schedule,scenario:'outage'});
  advance(3000);advance(4000);
  assert.equal((await job()).due,115000);
  advance(8000);
  const dead=await job(),cmd=replay(dead);
  assert.equal(dead.state,'DEAD_LETTER');
  assert.equal(dead.canReplay,false);
  assert.equal(company.jobs.size,0);
  assert.equal((await call(cmd)).status,403);
  assert.equal((await call({...cmd,version:1},'admin-a')).code,'STALE');
  const key=randomUUID(),approved=await call(cmd,'admin-a',key);
  assert.equal(approved.jobs[0].events.at(-1).actor,'admin-a');
  advance(0);
  const recovered=await call(cmd,'admin-a',key);
  assert.equal(recovered.replay,true);
  assert.equal(recovered.jobs[0].id,dead.id);
  assert.equal(recovered.jobs[0].attempts,4);
  assert.equal(company.jobs.get(dead.id).outboxAttempts,4);
  assert.equal(recovered.jobs[0].state,'SUCCEEDED');
  assert.equal((await call(replay(await job()),'admin-a')).code,'REPLAY_BLOCKED');
  assert.equal(company.credit,1165);
});

test('SEC-006 approved replay rechecks the admin before processing',async()=>{
  const {call,job,advance,company,db}=fixture();
  await call({...schedule,scenario:'outage'});
  advance(3000);advance(4000);advance(8000);
  const cmd=replay(await job());
  const results=await Promise.all([call(cmd,'admin-a'),call(cmd,'admin-a')]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  db.actors[1].revoked=true;
  advance(0);
  assert.equal((await job()).reason,'ACCESS_CHANGED');
  assert.equal(company.jobs.size,0);
  assert.equal(company.credit,1200);
});

test('SEC-006 interrupted acceptance reconciles by ID even after expiry without another charge',async()=>{
  const {call,advance,job,company}=fixture();
  await call({...schedule,scenario:'interrupt'});
  advance(3000);
  const j=await job();
  assert.equal(j.reason,'INTERRUPTED');
  const ref=company.jobs.get(j.id).providerRef;
  advance(300000);
  assert.equal((await job()).providerRef,ref);
  assert.equal((await job()).reason,'RECOVERED');
  assert.deepEqual([company.credit,company.quota,company.jobs.size],[1165,24,1]);
});

test('SEC-006 wrong company, hidden sites, revoked profiles and foreign replay receive no job data',async()=>{
  const {call,db,advance}=fixture();
  const key=randomUUID();
  const body={...schedule,recipient:'A2-01',scenario:'outage'};
  assert.equal((await call(body)).status,403);
  const saved=await call(body,'admin-a',key);
  advance(3000);advance(4000);advance(8000);
  const cmd=replay((await call(null,'admin-a')).jobs[0]);
  for(const actor of ['operator-a','admin-b']) {
    assert.deepEqual((await call(null,actor)).jobs,[]);
    const denied=await call(cmd,actor);
    assert.deepEqual(Object.keys(denied).sort(),['code','requestId','status']);
    assert.equal(denied.status,403);
  }
  assert.equal(saved.jobs.length,1);
  db.actors[1].revoked=true;
  assert.equal((await call(body,'admin-a',key)).status,403);
  assert.equal((await call(null,'admin-a')).status,403);
});

test('SEC-006 poison message and expired job stop before acceptance, healthy work continues',async()=>{
  const {call,advance,company}=fixture();
  await call({...schedule,scenario:'invalid'});
  await call(schedule);
  await call({...schedule,delay:60});
  advance(3000);advance(300000);
  const rows=(await call(null,'admin-a')).jobs;
  assert.deepEqual(rows.map(j=>j.reason),['EXPIRED','ACCEPTED','INVALID_JOB']);
  assert.equal((await call(replay(rows[2]),'admin-a')).code,'REPLAY_BLOCKED');
  assert.equal(company.jobs.size,1);
});

test('SEC-006 rechecks site, template, consent, quota, provider and credit when due',async()=>{
  for(const [change,reason] of [
    [(c,d)=>d.actors[0].sites=[],'ACCESS_CHANGED'],[c=>c.templates[0].version++,'SOURCE_CHANGED'],
    [c=>c.recipients[0].sms=false,'NO_CONSENT'],[c=>c.quota=0,'QUOTA_EXCEEDED'],
    [(c,d)=>d.contract=null,'CONTRACT_UNAVAILABLE'],[c=>c.credit=0,'LOW_CREDIT']
  ]) {
    const {call,advance,company,db}=fixture();
    await call(schedule);
    change(company,db);
    advance(3000);
    assert.equal((await call(null,'admin-a')).jobs[0].reason,reason);
    assert.equal(company.jobs.size,0);
  }
});

test('SEC-006 refuses arbitrary payloads, pending templates, invalid targets and stale commands',async()=>{
  const {call}=fixture();
  for(const patch of [{delay:-1},{scenario:'live'},{message:'text'},{channel:'email'},{org:'B'},{version:'1'}])
    assert.equal((await call({...schedule,...patch})).status,400);
  assert.equal((await call(schedule,'operator-a','invalid')).status,400);
  for(const [patch,code] of [[{id:'A-brief'},'TEMPLATE_PENDING'],[{version:0},'STALE'],
    [{recipient:'A1-02'},'NO_CONSENT'],[{recipient:'A1-03'},'INVALID_RECIPIENT'],[{shiftId:'old'},'SHIFT_CHANGED']])
    assert.equal((await call({...schedule,...patch})).code,code);
  assert.equal((await call()).jobs.length,0);
});
