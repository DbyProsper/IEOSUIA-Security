import { it } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { startOperationsPreview } from './operations-preview.mjs';
import { approvedChecklists } from './inspections-preview.mjs';

const supervisor = 'supervisor-01', manager = 'manager-01';
const planned = '2026-12-15', checklist = 'post-v2';
const schedule = {kind:'schedule',planned,checklist};
const pass = {outcome:'Pass',finding:'',fix:''};
const finding = {outcome:'Finding',finding:'Outdated',fix:'Update the log'};
const submit = {kind:'submit',id:'INS-001',version:2,checklist,answers:[pass,finding,pass],evidence:true};
const review = {kind:'review',id:submit.id,version:3,comment:'File correction',due:planned};
const verify = {kind:'verify',id:submit.id,version:4,index:1,comment:'Correction checked'};

async function fixture(t) {
  let now = Date.parse('2026-12-15T21:59:59Z');
  const catalog = approvedChecklists();
  const server = await startOperationsPreview(0,undefined,Date.now,undefined,{catalog,clock:()=>now});
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const origin = 'http://127.0.0.1:'+server.address().port;
  const api = origin+'/api/preview/operations';
  const shift = async ()=>(await fetch(api)).json();
  const {shiftId}=await shift();
  async function request(body,actor=supervisor,site=1,key=randomUUID(),expected=200) {
    const res=await fetch(api+'/inspections/'+site,{method:body?'POST':'GET',
      headers:{origin,'Content-Type':'application/json','X-Demo-Actor':actor,'Idempotency-Key':key},
      body:body?JSON.stringify({shiftId,...body}):undefined});
    const data=await res.json();
    assert.equal(res.status,expected,JSON.stringify(data.error));
    assert.ok(data.requestId);
    if (expected!==200) assert.deepEqual(Object.keys(data).sort(),['error','requestId']);
    return data;
  }
  const start = async ()=>{
    await request(schedule);
    await request({kind:'start',id:submit.id,version:1});
  };
  return {request,start,catalog,shift,advance:()=>{now+=1000;}};
}

it('SEC-034 site, company and role boundaries apply to reads, writes and receipts',async t=>{
  const {request,start,shift}=await fixture(t);
  await start();
  const key=randomUUID();
  await request(submit,supervisor,1,key);
  for(const actor of ['supervisor-02','manager-02','guard-01','unknown']) {
    await request(null,actor,1,undefined,403);
    await request(submit,actor,1,key,403);
  }
  assert.deepEqual((await request(null,manager,4)).rows,[]);
  await request(review,manager,4,undefined,403);
  await request(submit,supervisor,4,key,403);
  await request(review,supervisor,1,undefined,403);
  await request(submit,manager,1,undefined,403);
  assert.equal(JSON.stringify(await shift()).includes('DEMO-PHOTO'),false);
});
it('SEC-034 catalog changes cannot rewrite a scheduled checklist or replace its questions in progress',async t=>{
  const {request,start,catalog}=await fixture(t);
  await start();
  const original=catalog[0].items[0];
  catalog[0].id='post-v3';
  catalog[0].items[0]='New wording';
  await request({...submit,checklist:'post-v3'},supervisor,1,undefined,400);
  const {rows}=await request(submit);
  assert.equal(rows[0].checklist.items[0],original);
  assert.equal(rows[0].score,67);
  await request(schedule,supervisor,1,undefined,400);
});
it('SEC-034 incomplete drafts survive reload, evidence remains attributable and submissions require all checks',async t=>{
  const {request,start}=await fixture(t);
  await start();
  const partial={...submit,answers:[pass,{...pass,outcome:''},pass]};
  for(const bad of [partial,{...submit,evidence:false},{...submit,score:100},{...submit,answers:[pass]},
    {...submit,answers:[pass,pass,{...finding,fix:' '}]},{...submit,evidence:{gps:'external'}}])
    await request(bad,supervisor,1,undefined,400);
  await request({...partial,kind:'save'});
  const [draft]=(await request()).rows;
  assert.equal(draft.score,null);
  assert.deepEqual(draft.answers,partial.answers);
  assert.equal(draft.evidence.actor,supervisor);
  assert.equal(draft.evidence.site,0);
  const [row]=(await request({...submit,version:3,evidence:false})).rows;
  assert.deepEqual(row.evidence,draft.evidence);
  assert.equal(row.state,'Submitted');
  await request({...submit,version:4,kind:'save'},supervisor,1,undefined,409);
});
it('SEC-034 duplicate submit and lost response return one original receipt and score',async t=>{
  const {request,start}=await fixture(t);
  await start();
  const key=randomUUID();
  const [a,b]=await Promise.all([request(submit,supervisor,1,key),request(submit,supervisor,1,key)]);
  assert.deepEqual(a.receipt,b.receipt);
  await request({...submit,answers:[pass,pass,pass]},supervisor,1,key,409);
  await request(submit,supervisor,1,undefined,409);
  await request(review,manager);
  const replay=await request(submit,supervisor,1,key);
  assert.deepEqual(replay.receipt,a.receipt);
  assert.equal(replay.rows[0].history.length,4);
  assert.equal(replay.rows[0].state,'Reviewed');
});
it('SEC-034 actions become overdue at SAST midnight and only manager verification closes all findings',async t=>{
  const {request,start,advance}=await fixture(t);
  await start();
  await request({...submit,answers:[finding,finding,pass]});
  await request({...review,due:'2026-02-29'},manager,1,undefined,400);
  const [r]=(await request(review,manager)).rows;
  assert.equal(r.actions[0].overdue,false);
  advance();
  assert.ok((await request()).rows[0].actions.every(a=>a.overdue));
  await request(verify,supervisor,1,undefined,403);
  const [one]=(await request(verify,manager)).rows;
  assert.equal(one.state,'Reviewed');
  assert.equal(one.actions[1].overdue,false);
  await request({...verify,index:0},manager,1,undefined,409);
  await request({...verify,version:5},manager,1,undefined,409);
  const [done]=(await request({...verify,version:5,index:0},manager)).rows;
  assert.equal(done.state,'Remediated');
  assert.equal(done.score,33);
  assert.equal(done.actions[0].resolution.actor,manager);
  assert.deepEqual(done.answers[0],finding);
});
it('SEC-034 no finding still requires review and creates no corrective work',async t=>{
  const {request,start}=await fixture(t);
  await start();
  const [submitted]=(await request({...submit,answers:[pass,pass,pass]})).rows;
  assert.equal(submitted.score,100);
  assert.equal(submitted.state,'Submitted');
  const [clean]=(await request({...review,due:''},manager)).rows;
  assert.equal(clean.state,'Reviewed');
  assert.deepEqual(clean.actions,[]);
  await request(verify,manager,1,undefined,409);
});
it('SEC-034 reject stale shifts, invalid dates, foreign fields and early starts',async t=>{
  const {request}=await fixture(t);
  await request({...schedule,shiftId:'old'},supervisor,1,undefined,409);
  await request({...schedule,company:'B'},supervisor,1,undefined,400);
  await request({...schedule,planned:'2026-12-14'},supervisor,1,undefined,400);
  const {receipt}=await request({...schedule,planned:'2026-12-16'});
  await request({kind:'start',id:receipt.id,version:1},supervisor,1,undefined,409);
  assert.equal((await request()).rows[0].state,'Scheduled');
});
