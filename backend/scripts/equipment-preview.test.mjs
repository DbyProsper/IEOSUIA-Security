import { it } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { startOperationsPreview } from './operations-preview.mjs';
import example from '../../web/public/operations/example.cjs';

const admin='logistics-01',guard='guard-01',other='relief-4',supervisor='supervisor-01';
const issue={kind:'issue',version:0,guard};
const accept={kind:'accept',version:1};
const handback={kind:'return',version:2,condition:'Good'};
const inspect={kind:'receive',version:3,condition:'Good'};
const loss={kind:'loss',version:2,reason:'Missing at shift end'};

async function fixture(t) {
  const shift=example();
  let now=Date.parse('2026-12-15T20:15:00Z');
  const server=await startOperationsPreview(0,shift,()=>now+=1000);
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const origin='http://127.0.0.1:'+server.address().port;
  const api=origin+'/api/preview/operations';
  async function send(actor,body,{site=4,key=randomUUID(),status=200,from=origin}={}) {
    const res=await fetch(api+'/equipment/'+site,{method:body?'POST':'GET',
      headers:{origin:from,'Content-Type':'application/json','Idempotency-Key':key,'X-Demo-Actor':actor},
      body:body?JSON.stringify({shiftId:shift.shiftId,serial:'EQ-401',signed:true,...body}):undefined});
    const data=await res.json();
    if (status!==null) assert.equal(res.status,status,JSON.stringify(data.error));
    if (from===origin) assert.ok(data.requestId);
    if (!res.ok) {assert.equal(data.rows,undefined);assert.equal(data.receipt,undefined);}
    return {...data,status:res.status};
  }
  async function loan() {await send(admin,issue);await send(guard,accept);}
  return {send,loan,shift,general:async()=>(await fetch(api)).json()};
}

it('SEC-036 simultaneous issue to two guards leaves one signed receipt and one holder',async t=>{
  const {send}=await fixture(t);
  const results=await Promise.all([guard,other].map(id=>send(admin,{...issue,guard:id},{status:null})));
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  const [row]=(await send(admin)).rows;
  assert.equal(row.holder.id,results[0].status===200?guard:other);
  assert.equal(row.history.length,1);
  await send(admin,{...issue,version:1},{status:409});
});
it('SEC-036 signature, permitted fields and correct actor are mandatory throughout custody',async t=>{
  const {send}=await fixture(t);
  for (const extra of [{signed:false},{signed:'true'},{at:'now'},{guard:'guard-02'},{guard:supervisor},{name:'New equipment'}])
    await send(admin,{...issue,...extra},{status:400});
  await send(supervisor,issue,{status:403});
  await send(admin,issue);
  await send(admin,accept,{status:403});
  await send(other,accept,{status:403});
  await send(guard,{...accept,signed:false},{status:400});
  await send(guard,accept);
  await send(guard,{...handback,signed:false},{status:400});
  await send(guard,handback);
  await send(admin,{...inspect,signed:false},{status:400});
  await send(admin,{...issue,version:3},{status:409});
  const [row]=(await send(admin,inspect)).rows;
  assert.equal(row.state,'Returned');
  assert.deepEqual(row.history.map(h=>h.actor),[admin,guard,guard,admin]);
  assert.ok(row.history.every((h,i,a)=>h.signed && h.serial===row.serial && h.site===3 && h.requestId &&
    h.version===i+1 && Date.parse(h.at) && (!i||a[i-1].at<h.at)));
});
it('SEC-036 reissue preserves earlier receipts and limits guards to their own loan',async t=>{
  const {send,loan}=await fixture(t);
  await loan();
  await send(guard,handback);
  await send(admin,inspect);
  const [row]=(await send(admin,{...issue,version:4,guard:other})).rows;
  assert.equal(row.loan,2);
  assert.equal(row.history.length,5);
  assert.equal(row.history[0].holder.id,guard);
  assert.deepEqual((await send(guard)).rows,[]);
  const [mine]=(await send(other)).rows;
  assert.equal(mine.history.length,1);
  assert.equal(mine.history[0].holder.id,other);
});
it('SEC-036 a lost item stays unavailable until dated recovery and condition check',async t=>{
  const {send,loan}=await fixture(t);
  await loan();
  await send(guard,loss);
  await send(admin,{...issue,version:3},{status:409});
  const recover={kind:'recover',version:3,condition:'Good'};
  await send(guard,recover,{status:403});
  const [row]=(await send(admin,recover)).rows;
  assert.equal(row.state,'Returned');
  assert.equal(row.history.at(-2).reason,loss.reason);
  assert.ok(row.history.at(-2).at<row.history.at(-1).at);
  await send(admin,{...recover,version:4},{status:409});
  await send(admin,{...issue,version:4});
});
it('SEC-036 disputed return freezes issue and preserves both reports and the supervisor finding',async t=>{
  const {send,loan}=await fixture(t);
  await loan();
  await send(guard,handback);
  const disputed=await send(admin,{...inspect,condition:'Damaged'});
  assert.equal(disputed.receipt.state,'Disputed');
  await send(admin,{...issue,version:4},{status:409});
  const resolve={kind:'resolve',version:4,condition:'Damaged'};
  await send(admin,resolve,{status:403});
  const [row]=(await send(supervisor,resolve)).rows;
  assert.deepEqual(row.history.slice(2).map(e=>e.condition),['Good','Damaged','Damaged']);
  assert.equal(row.state,'Damaged');
  assert.equal(row.history.at(-1).actor,supervisor);
  await send(admin,{...issue,version:5},{status:409});
});
it('SEC-036 damage in custody requires a damaged declaration and a matching inspection or review',async t=>{
  const {send,loan}=await fixture(t);
  await loan();
  await send(guard,{kind:'damage',version:2,reason:'Missing part'});
  await send(guard,{...handback,version:3},{status:400});
  await send(guard,{...handback,version:3,condition:'Damaged'});
  const [row]=(await send(admin,{...inspect,version:4,condition:'Damaged'})).rows;
  assert.equal(row.state,'Damaged');
  assert.equal(row.history[2].reason,'Missing part');
});
it('SEC-036 company, site, serial and current permissions limit reads and writes',async t=>{
  const {send,shift,general}=await fixture(t);
  for (const actor of ['logistics-02','guard-02','client-01','unknown']) {
    await send(actor,null,{status:403});
    await send(actor,issue,{status:403});
  }
  await send(admin,issue,{site:5,status:403});
  await send(admin,{...issue,serial:'EQ-999'},{status:403});
  await send(admin,issue,{from:'http://example.invalid',status:403});
  await send(admin,issue);
  const key=randomUUID();
  await send(guard,accept,{key});
  shift.bookActors.find(a=>a.id===guard).canWrite=false;
  await send(guard,accept,{key,status:403});
  assert.ok(!JSON.stringify(await general()).includes('EQ-401'));
});
it('SEC-036 lost return response can replay once without changing custody or duplicating history',async t=>{
  const {send,loan}=await fixture(t);
  await loan();
  const key=randomUUID();
  const first=await send(guard,handback,{key});
  await send(admin,inspect);
  const replay=await send(guard,handback,{key});
  assert.deepEqual(replay.receipt,first.receipt);
  assert.equal(replay.rows[0].history.length,4);
  assert.equal(replay.rows[0].state,'Returned');
  await send(guard,{...handback,condition:'Damaged'},{key,status:409});
  await send(guard,{...handback,shiftId:randomUUID()},{key,status:409});
  await send(admin,{...issue,version:4},{key,status:409});
});
