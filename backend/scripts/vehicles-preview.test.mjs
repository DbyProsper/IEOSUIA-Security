import { it } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { startOperationsPreview } from './operations-preview.mjs';
import example from '../../web/public/operations/example.cjs';

const officer='fleet-01',south='fleet-02',manager='manager-01';
const service={kind:'service',km:49000,due:'2027-05-20',dueKm:59000};
const inspection={kind:'inspect',outcome:'Pass',expiry:'2027-03-20',km:49000,photo:true};
const transfer={kind:'transfer',destination:'south'};
const registration={...service,kind:'register',plate:'DEMO-555',model:'Pool car',licence:'2027-12-15',version:0};

async function fixture(t) {
  let now=Date.parse('2026-12-15T21:59:59Z');
  const shift=example();
  const server=await startOperationsPreview(0,shift,()=>now);
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const origin='http://127.0.0.1:'+server.address().port;
  const root=origin+'/api/preview/operations';
  async function send(actor,body,{branch=actor===south?'south':'north',status=200,key=randomUUID()}={}) {
    const res=await fetch(root+'/vehicles/'+branch,{method:body?'POST':'GET',
      headers:{origin,'X-Demo-Actor':actor,'Content-Type':'application/json','Idempotency-Key':key},
      body:body?JSON.stringify({shiftId:shift.shiftId,plate:'DEMO-101',version:1,...body}):undefined});
    const data=await res.json();
    if (status!==null) assert.equal(res.status,status,data.error);
    if (!res.ok) {assert.equal(data.rows,undefined);assert.equal(data.receipt,undefined);}
    return {...data,status:res.status};
  }
  return {send,shift,tick:()=>now+=1000,general:async()=>(await fetch(root)).text()};
}

it('SEC-037 isolated register, branch and role checks, including direct vehicle requests',async t=>{
  const {send,shift,general}=await fixture(t);
  assert.ok(!(await general()).includes('DEMO-101'));
  assert.equal((await send(officer)).rows.length,4);
  await send(officer,null,{branch:'south',status:403});
  await send('guard-01',null,{status:403});
  await send(officer,{...service,plate:'DEMO-201'},{status:403});
  await send(manager,service,{status:403});
  await send(officer,transfer,{status:403});
  await send(manager,{...transfer,destination:'north'},{status:403});
  shift.fleetActors[0].company='demo-company-b';
  await send(officer,null,{status:403});
});

it('SEC-037 service due by date or mileage, expired documents and SAST rollover',async t=>{
  const {send,tick}=await fixture(t);
  const {rows}=await send(officer);
  assert.equal(rows[0].state,'Service due');
  assert.deepEqual(rows[0].warnings,['Service overdue']);
  assert.equal(rows[1].state,'Off service');
  assert.deepEqual(rows[1].warnings,['Licence expired','Inspection expired']);
  assert.equal(rows[2].state,'Active');
  assert.deepEqual(rows[3].warnings,['Service mileage reached']);
  assert.deepEqual((await send(south)).rows[0].warnings,['Service due today']);
  tick();
  assert.deepEqual((await send(south)).rows[0].warnings,['Service overdue']);
});

it('SEC-037 workshop provenance, monotonic readings and exact service retry',async t=>{
  const {send}=await fixture(t);
  for (const extra of [{km:0},{km:49000.2},{dueKm:49000},{due:'2027-02-29'},{due:'2026-12-15'},
    {by:'Manager'},{source:'Manual'},{at:'Yesterday'},{branch:'south'}])
    await send(officer,{...service,...extra},{status:400});
  await send(officer,{...service,shiftId:'wrong'},{status:409});
  const key=randomUUID();
  const {rows,receipt}=await send(officer,service,{key});
  assert.equal(rows[0].state,'Active');
  assert.equal(receipt.source,'Workshop record');
  assert.equal(receipt.at,'2026-12-15T21:59:59.000Z');
  assert.equal(receipt.actor,officer);
  assert.equal(receipt.km,49000);
  assert.equal(rows[0].history[0].km,48620);
  assert.deepEqual((await send(officer,service,{key})).receipt,receipt);
  await send(officer,{...service,km:49100},{key,status:409});
  await send(officer,service,{status:409});
});

it('SEC-037 one registration across branches, then inspection for activation',async t=>{
  const {send}=await fixture(t);
  const results=await Promise.all([officer,south].map(a=>send(a,registration,{status:null})));
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  const winner=results.find(r=>r.status===200);
  assert.equal(winner.rows.at(-1).state,'New');
  const next=await send(winner.actor,{...inspection,plate:registration.plate});
  assert.equal(next.rows.at(-1).state,'Active');
  assert.equal(next.rows.at(-1).history.length,2);
});

it('SEC-037 failed inspection, sample photo evidence and document renewal',async t=>{
  const {send}=await fixture(t);
  const plate='DEMO-102',reading={...inspection,plate,km:31200};
  await send(officer,{...reading,photo:'upload.jpg'},{status:400});
  await send(officer,{...reading,outcome:'Fail'},{status:400});
  const fail=await send(officer,{...reading,outcome:'Fail',expiry:null});
  assert.equal(fail.receipt.evidence,'SAMPLE-DEMO-102-2');
  assert.deepEqual(fail.rows[1].warnings,['Licence expired','Failed inspection']);
  const renew=await send(officer,{kind:'renew',plate,version:2,licence:'2027-11-01'});
  assert.equal(renew.rows[1].state,'Off service');
  const pass=await send(officer,{...reading,version:3,photo:false});
  assert.equal(pass.rows[1].state,'Active');
  assert.equal(pass.rows[1].history[1].evidence,fail.receipt.evidence);
  assert.equal(pass.receipt.evidence,undefined);
});

it('SEC-037 transfer audit, single assignment and access rechecked on replay',async t=>{
  const {send,shift}=await fixture(t);
  const key=randomUUID(),moveKey=randomUUID();
  await send(officer,inspection,{key});
  const move={...transfer,version:2};
  const result=await send(manager,move,{key:moveKey});
  assert.ok(!result.rows.some(r=>r.plate==='DEMO-101'));
  assert.deepEqual((await send(manager,move,{key:moveKey})).receipt,result.receipt);
  await send(officer,inspection,{key,status:403});
  const row=(await send(manager,null,{branch:'south'})).rows.find(r=>r.plate==='DEMO-101');
  assert.equal(row.plate,'DEMO-101');
  assert.equal(row.history.length,3);
  const audit=row.history.at(-1);
  assert.deepEqual([audit.branch,audit.destination,audit.actor],['north','south',manager]);
  assert.equal((await send(south)).rows.find(r=>r.plate==='DEMO-101').history.length,0);
  shift.fleetActors.find(a=>a.id===manager).branches=['north'];
  await send(manager,move,{key:moveKey,status:403});
});

it('SEC-037 racing maintenance and transfer commit exactly one change',async t=>{
  const {send}=await fixture(t);
  const results=await Promise.all([send(manager,transfer,{status:null}),send(officer,service,{status:null})]);
  assert.equal(results.filter(r=>r.status===200).length,1);
  assert.ok(results.some(r=>[403,409].includes(r.status)));
  const all=[...(await send(manager)).rows,...(await send(manager,null,{branch:'south'})).rows];
  assert.equal(all.filter(r=>r.plate==='DEMO-101').length,1);
  assert.equal(all.find(r=>r.plate==='DEMO-101').version,2);
});

it('SEC-037 maintenance hold persists until cleared and retirement is terminal',async t=>{
  const {send}=await fixture(t);
  const held=await send(manager,{kind:'hold',reason:'Workshop repair'});
  assert.equal(held.rows[0].state,'Off service');
  await send(manager,{kind:'release',version:2},{status:409});
  assert.equal((await send(officer,{...service,version:2})).rows[0].state,'Off service');
  assert.equal((await send(manager,{kind:'release',version:3})).rows[0].state,'Active');
  assert.equal((await send(manager,{kind:'retire',version:4})).rows[0].state,'Retired');
  await send(manager,{...transfer,version:5},{status:409});
  await send(officer,{...inspection,version:5},{status:409});
});
