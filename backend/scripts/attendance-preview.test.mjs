import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {startOperationsPreview} from './operations-preview.mjs';
import {startAttendanceDemo} from './attendance-demo.mjs';
import {appProof,createAppKey} from '../../web/public/operations/device-proof.js';

async function fixture(t,hour=10,seed=true) {
  let now=Date.UTC(2026,11,18,hour-2);
  const server=seed?await startAttendanceDemo(0,()=>now):await startOperationsPreview(0,undefined,()=>now);
  t.after(()=>new Promise(done=>server.close(done)));
  const origin='http://127.0.0.1:'+server.address().port,api=origin+'/api/preview/operations';
  const {attendanceActors,shiftId}=await (await fetch(api)).json();
  const pair=await createAppKey();
  async function call(body=null,id='guard-A',route='attendance',key=randomUUID(),signer=pair) {
    const profile=attendanceActors.find(a=>a.id===id);
    const signed=route==='attendance' || (route==='devices' && ['request','activate'].includes(body?.op));
    const proof=profile?.role==='guard' && signed && signer?
      await appProof(shiftId,{...profile,device:body?.device??profile.device},body,key,signer,now):{};
    const res=await fetch(api+'/'+route,{method:body?'POST':'GET',headers:{origin,...proof,
      'X-Demo-Actor':id,'Content-Type':'application/json','Idempotency-Key':key},
      body:body?JSON.stringify(body):undefined});
    const data=await res.json();
    assert.equal(res.headers.get('cache-control'),'no-store');
    if(!res.ok && route==='attendance') assert.deepEqual(Object.keys(data).sort(),['code','requestId']);
    return {status:res.status,...data};
  }
  async function policy(op,id='guard-A') {
    const route='location-policy',m=await call(null,id,route);
    const res=await call({shiftId,site:m.site,version:m.version,op},id,route);
    assert.equal(res.status,200,res.code);
    return res;
  }
  const base={shiftId,site:1,org:'A'};
  if(seed) await policy('allow');
  const start=await call();
  const event=(op='in',sample='gate')=>({...base,op,sample,at:now,device:'Demo handset A',
    assignment:start.assignment.id,number:start.assignment.number,consentId:start.policy.consentId,
    zoneVersion:start.samples[0].zoneVersion});
  const review=target=>({...base,op:'review',target,reason:'Check with site lead'});
  return {call,policy,start,event,review,base,advance:ms=>{now+=ms;}};
}

test('SEC-017 assigned guard clocks in once and out once with separate device and server times',async t=>{
  const {call,event,advance,start}=await fixture(t);
  const body=event(),key=randomUUID();
  advance(9000);
  const [a,b]=await Promise.all([call(body,'guard-A','attendance',key),call(body,'guard-A','attendance',key)]);
  assert.deepEqual(a.receipt,b.receipt);
  assert.notEqual(a.replay,b.replay);
  assert.equal(a.session,start.now);
  assert.equal(a.events[0].received,start.now+9000);
  assert.equal((await call(event())).code,'SESSION_CHANGED');
  assert.equal((await call(event('out'),'guard-A','attendance',key)).code,'KEY_CONFLICT');
  const end=await call(event('out'));
  assert.equal(end.complete,true);
  assert.equal(end.session,undefined);
  assert.equal(end.events.length,2);
  assert.equal((await call(event('out'))).code,'SESSION_CHANGED');
  assert.equal((await call(event())).code,'SESSION_CHANGED');
});

test('SEC-017 no automatic assignment in the ordinary preview',async t=>{
  const {start,call,policy,base}=await fixture(t,10,false);
  assert.equal(start.assignment,undefined);
  await policy('allow');
  const m=await call();
  assert.equal((await call({...base,op:'in',device:'Demo handset A',sample:'gate',at:m.now,
    assignment:randomUUID(),number:1,consentId:m.policy.consentId,zoneVersion:1})).code,'ASSIGNMENT_CHANGED');
});

test('SEC-017 enrolled app proof, scope, current publication and strict payload required',async t=>{
  const {call,event}=await fixture(t);
  const e=event();
  assert.equal((await call(e,'guard-A','attendance',randomUUID(),null)).code,'PROOF_REQUIRED');
  assert.equal((await call(null,'guard-spare-A')).code,'DEVICE_AVAILABLE');
  for(const fields of [{org:'B'},{site:4},{device:'Demo handset B'}]) assert.equal((await call({...e,...fields})).status,403);
  for(const fields of [{number:2},{assignment:randomUUID()}]) assert.equal((await call({...e,...fields})).code,'ASSIGNMENT_CHANGED');
  for(const fields of [{at:null},{at:undefined},{sample:'unknown'},{lat:0},{status:'Accepted'}])
    assert.equal((await call({...e,...fields})).status,400);
  assert.equal((await call(event('out'))).code,'SESSION_CHANGED');
  assert.equal((await call(e)).status,200);
  assert.equal((await call(null,'guard-A','attendance',randomUUID(),await createAppKey())).code,'WRONG_APP');
});

test('SEC-017 synthetic GPS anomalies remain exceptions and never start duty',async t=>{
  const {call,event}=await fixture(t);
  for(const [sample,flag] of [['mock','Suspected spoofing'],['outside','Outside zone'],['poor','Poor accuracy'],
    ['stale','Stale or future time'],['edge','Accuracy overlaps boundary'],['outlier','Possible outlier']]) {
    const m=await call(event('in',sample));
    assert.equal(m.events[0].status,'Exception');
    assert.ok(m.events[0].flags.includes(flag));
    assert.equal(m.session,undefined);
  }
  const m=await call(event());
  assert.equal((await call(event('out','outside'))).session,m.session);
});

test('SEC-017 scoped supervisor appends one reason without sample disclosure or credit',async t=>{
  const {call,event,review}=await fixture(t);
  const original=(await call(event('in','mock'))).events[0],r=review(original.id);
  assert.equal((await call(r)).status,400);
  assert.equal((await call({...r,reason:'  '},'supervisor-A')).status,400);
  assert.equal((await call({...r,org:'B',site:4},'supervisor-B')).status,403);
  assert.deepEqual((await call(null,'supervisor-B')).events,[]);
  const key=randomUUID(),send=()=>call(r,'supervisor-A','attendance',key);
  const m=await send();
  assert.equal(m.events[0].review.reason,r.reason);
  assert.equal(m.policy,undefined);
  assert.deepEqual(m.samples,[]);
  assert.doesNotMatch(JSON.stringify(m),/accuracy|metres|fixAt|sampleId|zoneVersion/);
  assert.equal((await send()).replay,true);
  assert.equal((await call(r,'supervisor-A')).code,'REVIEWED');
  const {review:note,...unchanged}=(await call()).events[0];
  assert.equal(note.actor,'supervisor-A');
  assert.deepEqual(unchanged,original);
  assert.equal(m.session,undefined);
});

test('SEC-017 delayed offline delivery and future device time cannot silently create attendance',async t=>{
  const {call,event,advance}=await fixture(t);
  const queued=event();
  assert.deepEqual((await call()).events,[]);
  advance(120000);
  assert.equal((await call(queued)).events[0].flags[0],'Stale or future time');
  assert.equal((await call({...event(),at:event().at+5000})).receipt.status,'Exception');
  assert.equal((await call()).session,undefined);
});

test('SEC-017 revoked device cannot close an existing session or resubmit on reconnect',async t=>{
  const {call,event,base}=await fixture(t);
  const accepted=await call(event()),pending=event('out');
  const devices=await call(null,'supervisor-A','devices'),d=devices.rows[0];
  const result=await call({...base,op:'revoke',reason:'Fixture lost',device:d.device,version:d.version,
    staffVersion:devices.owner.version},'supervisor-A','devices');
  assert.equal(result.status,200);
  assert.equal((await call(pending)).code,'DEVICE_REVOKED');
  assert.equal((await call()).status,403);
  const m=await call(null,'supervisor-A');
  assert.equal(m.events.length,1);
  assert.equal(m.session,accepted.session);
});

test('SEC-017 consent changes invalidate buffered observations, retirement blocks fresh ones',async t=>{
  const {call,event,policy,base}=await fixture(t);
  const pending=event();
  await policy('withdraw');
  assert.equal((await call(pending)).code,'NO_CONSENT');
  await policy('allow');
  assert.equal((await call(pending)).code,'NO_CONSENT');
  const fresh={...event(),consentId:(await call()).policy.consentId};
  assert.equal((await call({...base,revision:1,op:'retire',values:null},'ops-A','zones')).status,200);
  assert.equal((await call(fresh)).code,'ZONE_CHANGED');
  assert.deepEqual((await call()).events,[]);
});

test('SEC-017 privacy controls capture, audit, expiry and sample disclosure separately from clock history',async t=>{
  const {call,event,policy}=await fixture(t);
  const m=await call(event());
  assert.equal(m.events[0].retained,true);
  const copy=await policy('dsar');
  assert.ok(copy.audit.some(r=>r.op==='attendance'));
  const sample=copy.report.records[0];
  assert.equal(sample.accuracyMeters,5);
  assert.equal(sample.evidence.metres,30);
  assert.equal(sample.evidence.zoneVersion,1);
  assert.doesNotMatch(JSON.stringify(sample),/"lat"|"lng"/);
  await policy('advance','company_admin-A');
  const after=await call();
  assert.equal(after.events[0].retained,false);
  assert.equal(after.events[0].status,'Accepted');
  assert.equal((await policy('dsar')).report.records.length,0);
});

test('SEC-017 overnight carry, shift cutoff, and late receipt are checked at delivery',async t=>{
  const {start,call,event,advance}=await fixture(t,5);
  assert.equal(start.assignment.date,'2026-12-17');
  const queued=event();
  advance(3600000);
  assert.equal((await call(event())).code,'SHIFT_TIME');
  assert.ok((await call(queued)).events[0].flags.includes('Received after shift'));
  assert.equal((await call()).session,undefined);
});

test('SEC-017 activated spare uses its own proof and shares the guard’s single duty session',async t=>{
  const {call,event,base}=await fixture(t,17);
  const spare=await createAppKey(),device='Spare handset A';
  const devices=(body,id='guard-A')=>call(body,id,'devices',randomUUID(),spare);
  const cmd=(m,values)=>({...base,device,version:m.rows[1].version,staffVersion:m.owner.version,...values});
  const requested=await devices(cmd(await devices(),{op:'request',attestation:'pass'}));
  const approved=await devices(cmd(requested,{op:'approve',guardian:'supervisor-A',days:1}),'supervisor-A');
  assert.equal(approved.status,200);
  const m=await devices();
  assert.equal((await devices(cmd(m,{op:'activate',challenge:m.rows[1].challenge}))).status,200);
  const send=op=>call({...event(op),device},'guard-spare-A','attendance',randomUUID(),spare);
  assert.equal((await call(event())).receipt.status,'Accepted');
  assert.equal((await send('in')).code,'SESSION_CHANGED');
  const end=await send('out');
  assert.equal(end.complete,true);
  assert.deepEqual(end.events.map(e=>e.device),[device,'Demo handset A']);
});

const supervisor='supervisor-A',hr='staff-A-hr',hourMs=3600000;
async function correctionFixture(t,sample='outside') {
  const f=await fixture(t),{call,advance,event,base,start}=f;
  await call(event());
  advance(2*hourMs);
  if(sample) await call(event('out',sample));
  const request=(body=null,actor=supervisor,key)=>call(body,actor,'attendance-exceptions',key);
  const row=async(actor=supervisor)=>(await request(null,actor)).rows[0];
  const propose=r=>({...base,op:'propose',assignment:r.assignment,version:r.version,reason:'Gate log checked',
    in:start.now,out:start.now+hourMs});
  const decide=(r,op='approve')=>({...base,op,assignment:r.assignment,version:r.version,
    proposal:r.pending.id,reason:'Compared with register'});
  return {...f,request,row,propose,decide};
}

test('SEC-018 flagged clock-out closes only on approval and keeps the original evidence and note',async t=>{
  const {call,request,row,propose,decide,review,event}=await correctionFixture(t);
  const first=await row();
  assert.equal(first.status,'Open');
  await call(review(first.source[1]),supervisor);
  const raw=await row();
  assert.equal(raw.evidence[1].review.reason,'Check with site lead');
  assert.equal(raw.evidence[1].status,'Exception');
  assert.ok(raw.evidence[1].flags.includes('Outside zone'));
  assert.doesNotMatch(JSON.stringify(raw),/sampleId|accuracy|metres|fixAt|consentId/);
  const pending=(await request(propose(raw))).rows[0];
  assert.equal(pending.status,'Under review');
  assert.equal((await call()).session,raw.original.in);
  assert.equal((await row(hr)).handoff,undefined);
  const final=(await request(decide(pending),hr)).rows[0];
  assert.deepEqual(final.evidence,raw.evidence);
  assert.deepEqual(final.history.map(e=>e.status),['Under review','Approved','Applied']);
  assert.deepEqual(final.history.map(e=>e.actor),[supervisor,hr,hr]);
  for(const e of final.history) {
    assert.deepEqual(e.before,raw.original);
    assert.deepEqual(e.after,final.effective);
    assert.ok(e.reason);
  }
  const guard=await call();
  assert.deepEqual(guard.adjustment,final.effective);
  assert.equal(guard.session,undefined);
  assert.equal(guard.complete,true);
  assert.equal((await call(event('out'))).code,'SESSION_CHANGED');
});

test('SEC-018 retroactive correction replaces the export input once, including after a second correction',async t=>{
  const {row,request,propose,decide,advance}=await correctionFixture(t,'gate');
  advance(48*hourMs);
  const initial=await row(hr);
  assert.equal(initial.handoff.durationMs,2*hourMs);
  assert.equal((await row()).handoff,undefined);
  for(const ms of [hourMs,5400123]) {
    const prior=await row();
    await request({...propose(prior),out:prior.original.in+ms});
    const waiting=await row(hr);
    assert.equal(waiting.handoff,undefined);
    await request(decide(waiting),hr);
    const result=await row(hr);
    assert.deepEqual(result.original,initial.original);
    assert.deepEqual(result.history.at(-1).before,prior.effective);
    assert.equal(result.handoff.durationMs,ms);
    assert.equal(result.handoff.adjustmentId,result.history.at(-1).id);
    assert.deepEqual(result.handoff.source,initial.source);
  }
});

test('SEC-018 foreign supervisor and HR, site tampering, guards and role reversal are denied',async t=>{
  const {row,request,propose,decide}=await correctionFixture(t);
  const body=propose(await row());
  for(const actor of ['supervisor-B','staff-B-hr']) assert.deepEqual((await request(null,actor)).rows,[]);
  for(const actor of ['guard-A','staff-A-company_admin','unknown']) assert.equal((await request(null,actor)).status,403);
  assert.equal((await request(body,hr)).status,403);
  assert.equal((await request({...body,site:4})).status,403);
  assert.equal((await request({...body,org:'B',site:4},'supervisor-B')).status,403);
  await request(body);
  const decision=decide(await row());
  assert.equal((await request(decision,supervisor)).status,403);
  assert.equal((await request({...decision,org:'B',site:4},'staff-B-hr')).status,403);
  assert.equal((await row()).history.length,1);
});

test('SEC-018 duplicate approval and competing decisions cannot apply twice',async t=>{
  const {request,row,propose,decide}=await correctionFixture(t);
  const body=propose(await row()),k=randomUUID();
  await request(body,supervisor,k);
  assert.equal((await request(body,supervisor,k)).replay,true);
  assert.equal((await request({...body,reason:'Other'},supervisor,k)).code,'KEY_CONFLICT');
  const pending=await row(),cmd=decide(pending),key=randomUUID();
  const send=()=>request(cmd,hr,key);
  const [a,b]=await Promise.all([send(),send()]);
  assert.deepEqual(a.receipt,b.receipt);
  assert.notEqual(a.replay,b.replay);
  assert.equal((await request(cmd,hr)).code,'CASE_CHANGED');
  assert.equal((await request(decide(pending,'reject'),hr)).code,'CASE_CHANGED');
  assert.equal((await row()).history.length,3);
});

test('SEC-018 evidence changes block approval, rejection preserves accepted times and allows resubmission',async t=>{
  const {request,row,propose,decide,call,event}=await correctionFixture(t);
  await request(propose(await row()));
  const first=await row();
  await call(event('out'));
  assert.equal((await request(decide(first),hr)).code,'CASE_CHANGED');
  const stale=await row();
  assert.equal(stale.stale,true);
  assert.equal((await request(decide(stale),hr)).code,'EVIDENCE_CHANGED');
  await request(decide(stale,'reject'),hr);
  const rejected=await row();
  assert.equal(rejected.status,'Rejected');
  assert.deepEqual(rejected.effective,rejected.original);
  assert.equal((await request(propose(rejected))).rows[0].status,'Under review');
});

test('SEC-018 missing out needs cutoff, both reasons and a changed interval inside the shift',async t=>{
  const {request,row,propose,decide,advance}=await correctionFixture(t,null);
  const active=await row(),body=propose(active);
  assert.equal((await request(body)).code,'STILL_ACTIVE');
  advance(24*hourMs);
  assert.equal((await row()).missing,true);
  for(const override of [{reason:' '},{reason:'x\nx'},{reason:'x'.repeat(241)},{actor:hr}])
    assert.equal((await request({...body,...override})).status,400);
  for(const override of [{in:active.start-1},{out:active.end+1},{out:body.in},{out:1.5},{in:null}])
    assert.equal((await request({...body,...override})).code,'INVALID_TIMES');
  const pending=(await request(body)).rows[0];
  const cmd=decide(pending);
  assert.equal((await request({...cmd,reason:''},hr)).status,400);
  assert.equal((await request({...cmd,out:active.end},hr)).status,400);
  await request(cmd,hr);
  assert.equal((await request(propose(await row()))).code,'NO_CHANGE');
});
