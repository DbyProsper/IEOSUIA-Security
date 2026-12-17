import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {startOperationsPreview} from './operations-preview.mjs';
import {offlineExample,offlinePreview} from './offline-preview.mjs';
import {staffExample} from './staff-preview.mjs';
import {devicesPreview} from './devices-preview.mjs';
import {appProof,createAppKey} from '../../web/public/operations/device-proof.js';

const start=Date.UTC(2026,11,17,9),guard='guard-A',sup='supervisor-A',admin='staff-A-company_admin';
const spare='guard-spare-A',reviewer='supervisor-spare-A';
const request={op:'request',attestation:'pass'},approve={op:'approve',guardian:sup,days:7};
const item=m=>m.rows.find(r=>r.device==='Spare handset A');
const event=seq=>({id:randomUUID(),seq,at:start,kind:'incident'});

async function fixture(t) {
  let now=start;
  const server=await startOperationsPreview(0,undefined,()=>now);
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const origin='http://127.0.0.1:'+server.address().port,base=origin+'/api/preview/operations';
  const desk=await (await fetch(base)).json(),pair=await createAppKey();
  const {shiftId}=desk;
  const actor=id=>desk.offlineActors.find(a=>a.id===id);
  async function call(id,body=null,options={}) {
    const {route='devices',key=randomUUID(),at=now,nonce,app=pair,sign=true,transform=b=>b}=options;
    const device=route==='offline-sync'?actor(id):{...actor(spare),id};
    const proof=sign && (route==='offline-sync' && device.role==='guard' ||
      ['request','activate'].includes(body?.op))?await appProof(shiftId,device,body,key,app,at,nonce):{};
    const res=await fetch(base+'/'+route,{method:body?'POST':'GET',
      headers:{origin,'X-Demo-Actor':id,'Idempotency-Key':key,'Content-Type':'application/json',...proof},
      body:body?JSON.stringify(transform(body)):undefined});
    const data=await res.json();
    assert.ok(data.requestId);
    if(!res.ok) assert.equal(data.rows,undefined);
    return {status:res.status,...data};
  }
  const cmd=(m,values)=>({shiftId,org:'A',site:1,device:'Spare handset A',version:item(m).version,
    staffVersion:m.owner.version,...values});
  const queue=(id,input,options)=>call(id,input?{shiftId,site:actor(id).site,device:actor(id).device,...input}:null,
    {route:'offline-sync',...options});
  const m=await call(guard);
  async function enroll() {
    const asked=await call(guard,cmd(m,request));
    const reviewed=await call(sup,cmd(asked,approve));
    assert.equal(reviewed.status,200);
    assert.equal(item(reviewed).challenge,undefined);
    return call(guard);
  }
  async function activate() {
    const enrolled=await enroll();
    const active=await call(guard,cmd(enrolled,{op:'activate',challenge:item(enrolled).challenge}));
    assert.equal(item(active).state,'ACTIVE');
    return active;
  }
  return {call,cmd,queue,m,desk,enroll,activate,advance:ms=>{now+=ms;}};
}

test('SEC-013 scoped register, owner, expiry and assigned guardian persist through a signed activation',async t=>{
  const {call,m,desk,cmd,queue,activate}=await fixture(t);
  assert.ok(m.rows.every(r=>r.site===1));
  assert.equal(m.owner.id,'A-0001');
  assert.equal(m.rows[0].expires,start+86400000);
  assert.equal((await call('guard-B')).owner.id,'B-0001');
  assert.equal((await call('staff-A-hr')).status,403);
  assert.equal((await call('supervisor-B',cmd(m,approve))).status,403);
  assert.equal((await call(guard,cmd(m,approve))).status,403);
  assert.equal((await call(sup,cmd(m,request))).status,403);
  assert.equal((await call(guard,{...cmd(m,request),site:4})).status,403);
  assert.equal((await queue(spare,{op:'sync',event:event(1)})).code,'DEVICE_AVAILABLE');
  const active=item(await activate());
  assert.equal(active.guardian,sup);
  assert.equal(active.expires,start+7*86400000);
  assert.equal(active.challenge,undefined);
  assert.deepEqual(active.history.map(r=>r.after),['ACTIVE','ENROLLED','REQUESTED']);
  assert.ok(active.history.every(r=>r.owner===m.owner.id && r.expires>r.at && r.requestId));
  assert.doesNotMatch(JSON.stringify(desk.deviceActors),/challenge|appKey|history/);
});

test('SEC-013 denies missing or compromised attestation and unsigned requests before registration',async t=>{
  const {call,m,cmd}=await fixture(t);
  for(const attestation of ['missing','compromised',null])
    assert.equal((await call(guard,cmd(m,{...request,attestation}))).code,'ATTESTATION');
  assert.equal((await call(guard,cmd(m,{op:'request'}))).status,400);
  assert.equal((await call(guard,cmd(m,request),{sign:false})).code,'PROOF_REQUIRED');
  assert.deepEqual(item(await call(guard)).history,[]);
});

test('SEC-013 duplicate registration and competing approvals cannot replace the original binding',async t=>{
  const {call,m,cmd,queue}=await fixture(t);
  const key=randomUUID(),body=cmd(m,request);
  const [a,b]=await Promise.all([call(guard,body,{key}),call(guard,body,{key})]);
  assert.equal(a.receipt.requestId,b.receipt.requestId);
  assert.notEqual(a.replay,b.replay);
  assert.equal((await call(guard,body,{key,app:await createAppKey()})).code,'KEY_CONFLICT');
  assert.equal((await call(guard,cmd(a,request))).code,'STATE');
  assert.equal((await queue(guard,{op:'sync',event:event(1)})).code,'ALREADY_BOUND');
  assert.equal((await call(sup,cmd(a,{...approve,guardian:'supervisor-B'}))).status,400);
  assert.equal((await call(admin,cmd(a,{...approve,days:0}))).status,400);
  const choices=await Promise.all([call(admin,cmd(a,approve)),call(sup,cmd(a,{op:'reject',reason:'Demo'}))]);
  assert.deepEqual(choices.map(r=>r.status).sort(),[200,409]);
  assert.equal(item(await call(guard)).history.length,2);
});

test('SEC-013 stolen challenge, wrong app key, changed content and used nonce fail',async t=>{
  const {call,cmd,enroll,queue}=await fixture(t);
  const m=await enroll(),challenge=item(m).challenge,nonce=randomUUID();
  const input=cmd(m,{op:'activate',challenge});
  assert.equal((await call(guard,input,{app:await createAppKey()})).code,'WRONG_APP');
  assert.equal((await call(guard,{...input,challenge:randomUUID()})).code,'CHALLENGE');
  assert.equal((await call(guard,input,{transform:b=>({...b,challenge:randomUUID()})})).code,'INVALID_PROOF');
  assert.equal((await queue(spare,{op:'sync',event:event(1)})).code,'DEVICE_ENROLLED');
  assert.equal((await call(guard,input,{nonce})).status,200);
  assert.equal((await call(guard,input,{nonce})).code,'NONCE_USED');
  assert.equal((await call(guard,cmd(await call(guard),{op:'activate',challenge}))).code,'STATE');
});

test('SEC-013 rejects stale and future proofs, altered events and unsigned reads, accepts fresh receipt retry',async t=>{
  const {activate,queue}=await fixture(t);
  await activate();
  const e=event(1),body={op:'sync',event:e},key=e.id,nonce=randomUUID();
  for(const at of [start-60001,start+60001]) assert.equal((await queue(spare,body,{at})).code,'CLOCK_SKEW');
  assert.equal((await queue(spare,body,{sign:false})).code,'PROOF_REQUIRED');
  assert.equal((await queue(spare,body,{transform:b=>({...b,event:{...e,kind:'sos'}})})).code,'INVALID_PROOF');
  const sent=await queue(spare,body,{key,nonce});
  assert.equal(sent.receipt.after,'APPLIED');
  assert.equal((await queue(spare,body,{key,nonce})).code,'NONCE_USED');
  assert.deepEqual((await queue(spare,body,{key})).receipt,sent.receipt);
  assert.equal((await queue(spare,null,{sign:false})).status,403);
  assert.equal((await queue(spare,null,{app:await createAppKey()})).status,403);
  assert.equal((await queue(reviewer)).rows.length,1);
});

test('SEC-013 loss and revocation deny queued uploads and successful replays, keeping supervisor receipts',async t=>{
  const {activate,call,cmd,queue}=await fixture(t);
  const active=await activate(),e=event(1),body={op:'sync',event:e},key=e.id;
  const sent=await queue(spare,body,{key});
  const report={op:'lost',reason:'Misplaced'};
  assert.equal((await call(guard,cmd(active,report))).code,'STALE');
  const lost=await call(guard,cmd(await call(guard),report));
  assert.equal(item(lost).blocked,'LOST');
  assert.equal((await queue(spare,body,{key})).code,'DEVICE_LOST');
  const revoke=cmd(lost,{op:'revoke',reason:'Confirmed'});
  assert.equal((await call(guard,revoke)).status,403);
  const revoked=await call(admin,revoke,{key});
  assert.deepEqual((await call(admin,revoke,{key})).receipt,revoked.receipt);
  assert.equal(item(revoked).history.length,5);
  assert.equal((await queue(spare,body,{key})).code,'DEVICE_REVOKED');
  assert.equal((await queue(spare,{op:'sync',event:event(2)})).code,'DEVICE_REVOKED');
  assert.deepEqual((await queue(spare)).rows,[]);
  assert.deepEqual((await queue(reviewer)).rows,sent.rows);
  assert.equal((await queue(guard)).blocked,null);
});

test('SEC-013 offline supervisor revocation reaches the same register, cannot be undone by activation',async t=>{
  const {activate,queue,call,cmd}=await fixture(t);
  const m=await activate();
  const revoked=await queue(reviewer,{op:'revoke',version:item(m).version});
  const read=await call(guard);
  assert.equal(item(read).state,'REVOKED');
  assert.deepEqual(item(read).history[0],revoked.receipt);
  assert.equal((await call(guard,cmd(read,request))).status,403);
});

test('SEC-013 application deadline and enrollment expiry are enforced at the exact boundary',async t=>{
  const {call,cmd,m,advance,queue}=await fixture(t);
  const a=await call(guard,cmd(m,request));
  advance(600000);
  assert.equal((await call(sup,cmd(a,approve))).code,'STATE');
  const retry=await call(guard,cmd(a,request));
  const rejected=await call(sup,cmd(retry,{op:'reject',reason:'Demo'}));
  assert.equal(item(rejected).bound,false);
  const approved=await call(admin,cmd(await call(guard,cmd(rejected,request)),approve));
  assert.equal(item(approved).state,'ENROLLED');
  const enrolled=await call(guard);
  advance(7*86400000);
  assert.equal((await call(guard,cmd(enrolled,{op:'activate',challenge:item(enrolled).challenge}))).code,'STATE');
  assert.equal((await queue(spare,{op:'sync',event:event(1)})).code,'DEVICE_EXPIRED');
});

test('SEC-013 suspended owner loses access, while loss and revocation remain available',async t=>{
  const {activate,call,cmd,queue}=await fixture(t);
  const m=await activate();
  const staff=await call('staff-A-hr',{shiftId:m.shiftId,org:'A',op:'suspend',id:m.owner.id,
    version:m.owner.version,values:{reason:'Demo'}},{route:'staff'});
  assert.equal(staff.status,200);
  assert.equal((await queue(spare,{op:'sync',event:event(1)})).code,'DEVICE_EMPLOYMENT');
  const paused=await call(sup);
  assert.equal(paused.owner.eligible,false);
  assert.equal((await call(sup,cmd(paused,{op:'revoke',reason:'Demo'}))).status,200);
});

test('SEC-013 rechecks revoked actor after reading the request body',async()=>{
  const groups=offlineExample(start),shift={shiftId:'test'};
  const handle=devicesPreview(shift,async()=>{
    groups[0].actors[0].revoked=true;
    return {input:{}};
  },()=>start,groups,staffExample(start),()=>true);
  assert.equal(await handle({method:'POST',headers:{'x-demo-actor':guard}},status=>status),403);
  assert.equal(groups[2].history.length,0);
  const offline=offlinePreview(shift,null,()=>start,groups);
  assert.equal(await offline({method:'GET',headers:{'x-demo-actor':spare}},status=>status),403);
  groups[0].actors[1].revoked=true;
  assert.equal(await offline({method:'GET',headers:{'x-demo-actor':reviewer}},status=>status),403);
});

test('SEC-013 pre-enrolled fixtures require signatures and bind the first accepted upload',async t=>{
  const {queue,call}=await fixture(t);
  const first={op:'sync',event:event(1)};
  assert.equal((await queue(guard,first,{sign:false})).code,'PROOF_REQUIRED');
  assert.equal((await queue(guard,{op:'sync',event:event(2)},{app:await createAppKey()})).code,'GAP');
  assert.equal((await call(guard)).rows[0].bound,false);
  assert.equal((await queue(guard,first)).receipt.after,'APPLIED');
  assert.equal((await queue(guard,first,{app:await createAppKey()})).code,'WRONG_APP');
  assert.equal((await call(guard)).rows[0].bound,true);
});
