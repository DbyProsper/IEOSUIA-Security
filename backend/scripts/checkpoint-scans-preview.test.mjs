import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture} from './patrol-test-fixture.mjs';
import {createAppKey} from '../../web/public/operations/device-proof.js';

test('SEC-021 QR and NFC advance the original route once per recorded stop, with matching audit IDs',async t=>{
  const {call,start,scan,supervisor,api}=await fixture(t);
  assert.equal(start.point.label,'Service gate');
  const manual=await fetch(api+'/patrols/PAT-001/checkpoints/5',{method:'POST',headers:{origin:new URL(api).origin}});
  assert.equal(manual.status,409);
  const qr=await call(scan());
  assert.equal(qr.receipt.status,'Recorded');
  assert.equal(qr.receipt.member,start.session.member);
  assert.equal(qr.receipt.assignment,start.session.assignment);
  assert.equal(qr.receipt.checkpoint,start.point.id);
  assert.equal(qr.receipt.device,start.device);
  assert.equal(qr.receipt.at,qr.receipt.received);
  assert.equal(qr.completed,5);
  const end=await call(scan(qr,'current','NFC'));
  assert.equal(end.state,'Complete');
  assert.equal(end.capture,undefined);
  const review=await call(null,supervisor);
  assert.equal(review.capture,undefined);
  assert.deepEqual(review.events.map(e=>e.method),['NFC','QR']);
  const run=(await call(null,'ops-A','patrol-routes')).sites[0].routes[0].run;
  assert.deepEqual(run.events.map(e=>e.scanId),[qr.receipt.id,end.receipt.id]);
  assert.equal((await fetch(api)).status,200);
  assert.ok(!JSON.stringify(await (await fetch(api)).json()).includes(qr.receipt.id));
});

test('SEC-021 copied, off-site, wrong route, previous shift, expired and unavailable reads give no credit',async t=>{
  const {call,scan}=await fixture(t);
  for(const [sample,reason] of Object.entries({copy:'REPLAY',site:'WRONG_SITE',route:'WRONG_ROUTE',
    shift:'WRONG_SHIFT',expired:'EXPIRED',outage:'UNAVAILABLE'})) {
    const result=await call(scan(await call(),sample));
    assert.equal(result.receipt.outcome,reason);
    assert.equal(result.completed,4);
  }
  assert.equal((await call(scan(await call()))).completed,5);
});

test('SEC-021 lost response redelivery returns the original receipt, copied ticket and changed command fail',async t=>{
  const {call,scan,guard}=await fixture(t);
  const b=scan(),key=randomUUID(),send=()=>call(b,guard,undefined,key);
  const [a,c]=await Promise.all([send(),send()]);
  assert.deepEqual(a.receipt,c.receipt);
  assert.notEqual(a.replay,c.replay);
  assert.equal((await call({...b,method:'NFC'},guard,undefined,key)).code,'KEY_CONFLICT');
  const replay=await call(b);
  assert.equal(replay.receipt.outcome,'REPLAY');
  assert.equal(replay.completed,5);
});

test('SEC-021 late offline deliveries are retained as rejected, never credited to the next stop',async t=>{
  const {call,scan,advance}=await fixture(t);
  const older=scan(),stale=scan(await call());
  advance(121000);
  assert.equal((await call(stale)).receipt.outcome,'STALE');
  const current=await call(scan(await call()));
  const late=await call(older);
  assert.equal(late.receipt.outcome,'OUT_OF_ORDER');
  assert.equal(late.receipt.at,older.at);
  assert.equal(late.completed,current.completed);
  assert.equal(late.events.filter(e=>e.status==='Recorded').length,1);
});

test('SEC-021 one site and company, signed handset, current duty and guard-only recording',async t=>{
  const {call,scan,supervisor,guard,clock}=await fixture(t);
  const b=scan();
  for(const delta of [{org:'B'},{site:4},{route:randomUUID()},{patrol:'PAT-002'},{point:randomUUID()},{device:'Demo handset B'}])
    assert.equal((await call({...b,...delta})).status,403);
  assert.equal((await call({...b,assignment:randomUUID()})).code,'DUTY_CHANGED');
  assert.equal((await call({...b,shiftId:randomUUID()})).code,'SHIFT_CHANGED');
  assert.equal((await call(b,supervisor)).status,403);
  assert.equal((await call(b,guard,undefined,undefined,null)).code,'PROOF_REQUIRED');
  assert.equal((await call(b,guard,undefined,undefined,await createAppKey())).code,'WRONG_APP');
  assert.equal((await call(null,'supervisor-B')).events.length,0);
  assert.equal((await clock('out')).receipt.status,'Accepted');
  assert.equal((await call(b)).code,'DUTY_CHANGED');
  assert.equal((await call()).completed,4);
});

test('SEC-021 live enrollment and QR revocation are rechecked after capture',async t=>{
  const {call,scan,base,supervisor}=await fixture(t);
  const p=(await call(null,'admin-A','qr-adapter')).points.find(x=>x.id==='PAT-001-5');
  const revoked=await call({shiftId:base.shiftId,op:'revoke',point:p.id,version:p.version,id:p.rows[0].id,
    reason:'Damaged'},'admin-A','qr-adapter');
  assert.equal(revoked.status,200);
  const read=await call(scan());
  assert.equal(read.receipt.outcome,'REVOKED');
  const pending=scan(read,'current','NFC');
  const devices=await call(null,supervisor,'devices'),d=devices.rows[0];
  assert.equal((await call({...base,op:'revoke',device:d.device,version:d.version,reason:'Lost',
    staffVersion:devices.owner.version},supervisor,'devices')).status,200);
  assert.equal((await call(pending)).code,'DEVICE_REVOKED');
  assert.equal((await call(null,supervisor)).completed,4);
});

test('SEC-021 QR remains available on an NFC-incapable handset',async t=>{
  const {call,start,scan}=await fixture(t,'B');
  assert.equal(start.nfc,false);
  assert.equal((await call(scan(start,'current','NFC'))).code,'NO_NFC');
  assert.equal((await call(scan())).completed,3);
  assert.equal((await call(null,'supervisor-A')).events.length,0);
});
