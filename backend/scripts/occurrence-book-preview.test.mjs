import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createAppKey} from '../../web/public/operations/device-proof.js';
import {fixture} from './patrol-test-fixture.mjs';

const book='occurrence-book/1',briefing=book+'/briefing';
test('SEC-024 site rights apply to every projection, including the client and handover',async t=>{
  const {api,call,base,supervisor}=await fixture(t,'A','book');
  const entry={shiftId:base.shiftId,text:'Local site note'};
  for(const id of ['guard-B','supervisor-B','client-B','supervisor-01','unknown']) {
    for(const route of [book,briefing,book+'/export/all']) {
      const result=await call(null,id,route);
      assert.equal(result.status,403);
      assert.doesNotMatch(JSON.stringify(result),/OB-01|Loading bay/);
    }
    assert.equal((await call(entry,id,book)).status,403);
  }
  assert.equal((await call(null,'client-A',book)).entries.length,3);
  assert.equal((await call(null,'client-A',briefing)).status,403);
  assert.equal((await call(entry,'client-A',book)).status,403);
  assert.equal((await call(entry,supervisor,book)).status,201);
  assert.doesNotMatch(await (await fetch(api)).text(),/OB-01-|Loading bay light|Local site note/);
});

test('SEC-024 guard access requires the bound app and live duty, including for saved retries',async t=>{
  const {call,base,guard,supervisor,clock}=await fixture(t,'B','book');
  const route='occurrence-book/4',key=randomUUID(),entry={shiftId:base.shiftId,text:'Guard report'};
  assert.equal((await call(entry,guard,route,key)).status,201);
  for(const scope of [route,route+'/briefing']) {
    assert.equal((await call(null,guard,scope)).status,200);
    assert.equal((await call(null,guard,scope,randomUUID(),null)).status,403);
    assert.equal((await call(null,guard,scope,randomUUID(),await createAppKey())).status,403);
  }
  assert.equal((await clock('out')).receipt.status,'Accepted');
  for(const scope of [route,route+'/briefing']) assert.equal((await call(null,guard,scope)).code,'DUTY_REQUIRED');
  assert.equal((await call(entry,guard,route,key)).status,403);
  assert.equal((await call(null,supervisor,route)).entries.at(-1).author,'Guard 31 · B');
});

test('SEC-024 revoked handset loses read, write and linked briefing access immediately',async t=>{
  const {call,base,guard,supervisor}=await fixture(t,'A','book');
  const devices=await call(null,supervisor,'devices'),d=devices.rows[0];
  assert.equal((await call({...base,op:'revoke',device:d.device,version:d.version,reason:'Lost',
    staffVersion:devices.owner.version},supervisor,'devices')).status,200);
  for(const route of [book,briefing]) {
    assert.equal((await call(null,guard,route)).status,403);
    assert.equal((await call({shiftId:base.shiftId,text:'Blocked'},guard,route)).status,403);
  }
  assert.equal((await call(null,supervisor,book)).entries.length,3);
});

test('SEC-024 previous shift corrections append now and stay linked through handover resolution',async t=>{
  const {call,base,supervisor,guard}=await fixture(t,'A','book');
  const initial=await call(null,supervisor,book),original=initial.entries[1];
  const entry={shiftId:base.shiftId,correctionOf:original.id,text:'Check the east light.'};
  for(const field of [{at:original.at},{author:'Other'},{period:'previous'},{id:original.id}])
    assert.equal((await call({...entry,...field},guard,book)).status,400);
  const result=await call(entry,guard,book);
  assert.equal(result.status,201);
  assert.deepEqual(result.entries.slice(0,3),initial.entries);
  const correction=result.entries.at(-1);
  assert.equal(correction.period,'current');
  assert.equal(correction.author,'Guard 11 · A');
  const open=await call(null,supervisor,briefing);
  assert.deepEqual(open.items.find(i=>i.id===original.id).history,[original,correction]);
  const resolve={shiftId:base.shiftId,text:'Verified',handoverOf:original.id,handoverState:'Resolved',lastEntry:original.id};
  assert.equal((await call(resolve,supervisor,book)).status,409);
  const final=await call({...resolve,lastEntry:correction.id},supervisor,book);
  assert.equal(final.status,201);
  assert.equal(final.entries.at(-1).period,'current');
  assert.ok(!(await call(null,supervisor,briefing)).items.some(i=>i.id===original.id));
});

test('SEC-024 concurrent writers, delivery retries and clock rollback preserve site sequence',async t=>{
  const {call,base,guard,supervisor,advance}=await fixture(t,'A','book');
  const key=randomUUID(),entry={shiftId:base.shiftId,text:'First note'};
  const results=await Promise.all([call(entry,guard,book,key),call({...entry,text:'Second note'},supervisor,book),call(entry,guard,book,key)]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,201,201]);
  assert.equal(results[0].saved,results[2].saved);
  advance(-10000);
  const {entries}=await call({...entry,text:'Last note'},supervisor,book);
  assert.deepEqual(entries.map(e=>e.id),[1,2,3,4,5,6].map(n=>'OB-01-000'+n));
  assert.deepEqual(entries.map(e=>e.at),entries.map(e=>e.at).sort());
});

test('SEC-024 export exposes only controlled metadata for the requested shift to its supervisor',async t=>{
  const {call,base,guard,supervisor}=await fixture(t,'A','book');
  const {saved}=await call({shiftId:base.shiftId,text:'=PRIVATE("contact")\nMore details',correctionOf:'OB-01-0002'},guard,book);
  for(const [period,count] of [['current',2],['previous',2],['all',4]]) {
    const route=book+'/export/'+period;
    for(const id of [guard,'client-A','supervisor-B']) assert.equal((await call(null,id,route)).status,403);
    const result=await call(null,supervisor,route);
    assert.equal(result.status,200);
    assert.equal(result.rows.length,count);
    assert.doesNotMatch(JSON.stringify(result),/PRIVATE|More details|Loading bay|Guard 11|supervisor-A|handset/);
    for(const row of result.rows) {
      assert.deepEqual(Object.keys(row).sort(),['action','at','id','period','related','role']);
      if(period!=='all') assert.equal(row.period,period);
    }
    if(period!=='previous') assert.equal(result.rows.find(e=>e.id===saved).related,'OB-01-0002');
  }
});
