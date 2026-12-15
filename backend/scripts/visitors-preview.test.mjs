import { it } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { startOperationsPreview } from './operations-preview.mjs';
import example from '../../web/public/operations/example.cjs';

const guard='guard-01',supervisor='supervisor-01';
const expect={kind:'expect',alias:'Alex B',type:'Contractor',reason:'Delivery',vehicle:'Van · DEMO 02',hours:1,consent:true};
const id='VIS-001';
const arrive={kind:'arrive',id,version:1};
const verify={kind:'verify',id,version:2,identityChecked:true};
const admit={kind:'admit',id,version:3,entryConfirmed:true};
const exit={kind:'exit',id,version:4,departureChecked:true};
const deny={kind:'deny',id,version:2,denial:'Identity unconfirmed'};

async function fixture(t) {
  const shift=example();
  let now=Date.parse('2026-12-15T21:30:00Z');
  const server=await startOperationsPreview(0,shift,()=>now);
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const origin='http://127.0.0.1:'+server.address().port;
  const api=origin+'/api/preview/operations';
  async function visit(body,{actor=guard,gate='4-main',key=randomUUID(),status=200,from=origin}={}) {
    const response=await fetch(api+'/visitors/'+gate,{method:body?'POST':'GET',
      headers:{origin:from,'Content-Type':'application/json','Idempotency-Key':key,'X-Demo-Actor':actor},
      body:body?JSON.stringify({shiftId:shift.shiftId,...body}):undefined});
    const data=await response.json();
    assert.equal(response.status,status,JSON.stringify(data.error));
    if (from===origin) assert.ok(data.requestId);
    if (status!==200) assert.equal(data.rows,undefined);
    return data;
  }
  async function setup(...steps) {for (const step of steps) await visit(step);}
  return {visit,setup,advance:()=>{now+=3600000;},shift,general:async()=>(await fetch(api)).json()};
}

it('SEC-035 contractor journey keeps the post, reason, vehicle, operator and ordered history',async t=>{
  const {visit,setup}=await fixture(t);
  await setup(expect,arrive,verify,admit);
  const [r]=(await visit(exit,{actor:supervisor})).rows;
  assert.equal(r.reason,'Delivery');
  assert.equal(r.vehicle,expect.vehicle);
  assert.equal(r.post,'Main gate');
  assert.equal(r.consent,true);
  assert.deepEqual(r.history.map(h=>h.state),['Expected','Arrived','Verified','Admitted','Exited']);
  assert.ok(r.history.every(h=>h.gateId==='4-main' && h.requestId && h.at));
  assert.equal(r.history.at(-1).actor,supervisor);
  assert.equal(r.exitDue,false);
});
it('SEC-035 neither invitation nor arrival proves identity, entry and departure require confirmation',async t=>{
  const {visit,setup}=await fixture(t);
  await visit(expect);
  await visit({...verify,version:1},{status:409});
  await visit(arrive);
  await visit({...admit,version:2},{status:409});
  await visit({...verify,identityChecked:false},{status:400});
  await visit(verify);
  await visit({...admit,entryConfirmed:false},{status:400});
  await setup(admit);
  await visit({...exit,departureChecked:false},{status:400});
  assert.equal((await visit()).rows[0].state,'Admitted');
});
it('SEC-035 expiry at the window boundary blocks arrival, verification and admission',async t=>{
  for(const [steps,next] of [[[expect],arrive],[[expect,arrive],verify],[[expect,arrive,verify],admit]]) {
    const {visit,setup,advance}=await fixture(t);
    await setup(...steps);
    advance();
    await visit(next,{status:409});
    const [row]=(await visit()).rows;
    assert.equal(row.expired,true);
    assert.equal(row.version,steps.length);
    const denied=await visit({...deny,version:row.version,denial:'Visit expired'});
    assert.equal(denied.rows[0].state,'Denied');
  }
});
it('SEC-035 denied visits stay closed, no repeat entry or exit',async t=>{
  const {visit,setup}=await fixture(t);
  await setup(expect,arrive);
  await visit({...deny,denial:'Visit expired'},{status:400});
  await visit(deny);
  for(const step of [arrive,verify,admit,exit]) await visit({...step,version:3},{status:409});
  const [r]=(await visit()).rows;
  assert.equal(r.history.length,3);
  assert.equal(r.denial,deny.denial);
});
it('SEC-035 isolated company, site, post and revoked guard rights, including on retry',async t=>{
  const {visit,shift}=await fixture(t);
  const key=randomUUID();
  await visit(expect,{key});
  for (const actor of ['client-01','manager-02','guard-02','operator-01','unknown']) {
    await visit(null,{actor,status:403});
    await visit(arrive,{actor,status:403});
  }
  for (const gate of ['4-service','5-main']) {
    await visit(null,{gate,status:403});
    assert.deepEqual((await visit(null,{actor:supervisor,gate})).rows,[]);
    const error=await visit(arrive,{actor:supervisor,gate,status:403});
    assert.equal(error.error,(await visit({...arrive,id:'VIS-999'},{actor:supervisor,gate,status:403})).error);
  }
  shift.bookActors.find(a=>a.id===guard).canWrite=false;
  await visit(expect,{key,status:403});
  await visit(null,{status:403});
});
it('SEC-035 no private personnel or real contact fields, no visits in general state',async t=>{
  const {visit,general}=await fixture(t);
  for(const fields of [{phone:'dummy'},{alias:'Unlisted'},{employee:'dummy'},{vehicle:'private'},
    {reason:''},{type:'Guard'},{consent:false},{hours:0},{post:'Other'}])
    await visit({...expect,...fields},{status:400});
  await visit({...expect,shiftId:'stale'},{status:409});
  await visit(expect,{from:'http://invalid.test',status:403});
  const data=await visit(expect);
  assert.equal(JSON.stringify(await general()).includes('Alex B'),false);
  assert.doesNotMatch(JSON.stringify(data),/client-01|personnel|phone|employee|mailbox|idempotency/i);
});
it('SEC-035 concurrent check-in, duplicate active invitation, changed replay and repeated admission',async t=>{
  const {visit,setup}=await fixture(t);
  const key=randomUUID();
  const created=await visit(expect,{key});
  assert.deepEqual((await visit(expect,{key})).receipt,created.receipt);
  await visit({...expect,alias:'Toni D'},{key,status:409});
  await visit(expect,{status:409});
  await setup(arrive,verify);
  const admissionKey=randomUUID();
  const [a,b]=await Promise.all([visit(admit,{key:admissionKey}),visit(admit,{key:admissionKey})]);
  assert.deepEqual(a.receipt,b.receipt);
  await visit(admit,{status:409});
  await visit({...admit,version:4},{status:409});
  assert.equal((await visit()).rows[0].history.length,4);
});
it('SEC-035 overdue guest remains on site, lost exit response replay has one receipt',async t=>{
  const {visit,setup,advance}=await fixture(t);
  await setup(expect,arrive,verify,admit);
  advance();
  const [onSite]=(await visit()).rows;
  assert.equal(onSite.state,'Admitted');
  assert.equal(onSite.exitDue,true);
  await visit(expect,{status:409});
  const key=randomUUID();
  await visit(exit,{key});
  const replay=await visit(exit,{key});
  const [r]=replay.rows;
  assert.equal(replay.receipt.requestId,r.history.at(-1).requestId);
  assert.equal(r.history.length,5);
  assert.equal(r.state,'Exited');
  assert.equal(r.exitDue,false);
  await visit(exit,{status:409});
  await visit({...admit,version:5},{status:409});
});
