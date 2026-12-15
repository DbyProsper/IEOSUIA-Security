import { it } from 'node:test';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { startOperationsPreview } from './operations-preview.mjs';
import example from '../../web/public/operations/example.cjs';

const manager='ops-north',hr='hr-north',one='guard-11',two='guard-12';
const request=(from='2026-12-17',to=from)=>({kind:'request',from,to});
const approve=(id,acknowledged=true)=>({kind:'approve',id,acknowledged});
const deny=id=>({kind:'deny',id,acknowledged:false});

async function setup(t) {
  let now=Date.parse('2026-12-16T09:00:00Z');
  const shift=example();
  const server=await startOperationsPreview(0,shift,()=>now);
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const origin='http://127.0.0.1:'+server.address().port;
  const api=origin+'/api/preview/operations';
  let revision=0;
  function body(fields) {
    return {revision,shiftId:shift.shiftId,today:new Date(now+7200000).toISOString().slice(0,10),...fields};
  }
  async function send(actor,fields,expected=200,branch='north',key=randomUUID()) {
    const res=await fetch(api+'/leave/'+branch,{method:fields?'POST':'GET',
      headers:{origin,'Content-Type':'application/json','X-Demo-Actor':actor,'Idempotency-Key':key},
      body:fields?JSON.stringify(body(fields)):undefined});
    const data=await res.json();
    assert.ok(data.requestId);
    if (expected!==null) assert.equal(res.status,expected,data.error);
    if (res.ok && branch==='north') revision=data.revision;
    if (!res.ok) {
      assert.equal(data.rows,undefined);
      assert.equal(data.shifts,undefined);
      assert.equal(data.receipt,undefined);
    }
    return {...data,http:res.status};
  }
  return {send,body,shift,time:iso=>now=Date.parse(iso),general:async()=>(await fetch(api)).text()};
}

it('SEC-039 two approvals expose an uncovered shift without changing published assignments',async t=>{
  const {send}=await setup(t);
  const a=await send(one,request());
  const b=await send(two,request());
  const work=d=>d.shifts.find(s=>s.from==='2026-12-17');
  const planned=work(await send(manager));
  assert.deepEqual(planned.absent,[]);
  await send(manager,approve(a.receipt.id,false),400);
  const first=await send(manager,approve(a.receipt.id));
  assert.deepEqual(work(first).absent,['Guard 11']);
  const impact=first.rows.find(r=>r.id===b.receipt.id).impact;
  assert.deepEqual(impact,[{shift:planned.id,before:1,after:0,required:2}]);
  const last=await send(hr,approve(b.receipt.id));
  assert.deepEqual(last.receipt.impact,impact);
  assert.deepEqual(work(last).assigned,planned.assigned);
  assert.deepEqual(work(await send(manager)).absent,planned.assigned);
  assert.equal(last.rows[0].history[1].actor,hr);
  assert.equal(last.rows[0].history[1].acknowledged,true);
});

it('SEC-039 active and completed leave follow inclusive SAST days with stable approval history',async t=>{
  const {send,time}=await setup(t);
  const id=(await send(one,request())).receipt.id;
  const decision=await send(hr,approve(id));
  assert.equal(decision.rows[0].status,'Approved');
  time('2026-12-16T22:00:00Z');
  assert.equal((await send(one)).rows[0].status,'Active');
  time('2026-12-17T22:00:00Z');
  const past=await send(manager);
  assert.equal(past.rows[0].status,'Completed');
  assert.deepEqual(past.rows[0].history,decision.rows[0].history);
  assert.equal(past.shifts.filter(s=>s.absent.length).length,1);
});

it('SEC-039 retroactive requests require review even without a shift and retain the actual decision time',async t=>{
  const {send}=await setup(t);
  const back=await send(one,request('2026-12-14'));
  assert.ok(back.receipt.retroactive);
  await send(manager,approve(back.receipt.id,false),400);
  const decision=await send(manager,approve(back.receipt.id));
  assert.equal(decision.receipt.at,'2026-12-16T09:00:00.000Z');
  assert.equal(decision.rows[0].status,'Completed');
  assert.deepEqual(decision.receipt.impact,[]);
  const other=await send(two,request('2026-12-15'));
  const past=await send(hr,approve(other.receipt.id));
  assert.equal(past.shifts.find(s=>s.from==='2026-12-15').absent[0],'Guard 12');
});

it('SEC-039 shared endpoints overlap, adjacent days do not, and denial frees the dates',async t=>{
  const {send}=await setup(t);
  const a=await send(one,request('2026-12-17','2026-12-19'));
  await send(one,request('2026-12-19','2026-12-20'),409);
  await send(one,request('2026-12-16','2026-12-21'),409);
  await send(one,request('2026-12-20'));
  const d=await send(manager,deny(a.receipt.id));
  assert.equal(d.rows[1].status,'Denied');
  assert.ok(d.shifts.every(s=>!s.absent.length));
  const b=await send(one,request());
  await send(hr,approve(b.receipt.id));
  await send(one,request(),409);
  await send(hr,deny(b.receipt.id),409);
});

it('SEC-039 overnight conflicts use both dates and count each absent guard once',async t=>{
  const {send}=await setup(t);
  const a=await send('guard-13',request());
  const d=await send(manager,approve(a.receipt.id));
  assert.equal(d.receipt.impact[0].after,0);
  const b=await send('guard-13',request('2026-12-16'));
  const second=await send(hr,approve(b.receipt.id));
  assert.equal(second.receipt.impact[0].after,0);
  assert.deepEqual(second.shifts.find(s=>s.from==='2026-12-16').absent,['Guard 13']);
});

it('SEC-039 scope is checked for guards, reviewers, branches and revoked company access',async t=>{
  const {send,shift,general}=await setup(t);
  const key=randomUUID();
  const a=await send(one,request(),200,'north',key);
  const id=a.receipt.id;
  await send(one,approve(id),403);
  await send(manager,request(),403);
  await send(one,{...request(),guard:'Guard 12'},400);
  await send('ops-south',approve(id),403,'south');
  await send(hr,null,403,'south');
  await send('fleet-01',null,403);
  assert.equal((await send(two)).rows.length,0);
  assert.equal((await send('ops-south',null,200,'south')).rows.length,0);
  assert.equal((await general()).includes(id),false);
  await send(manager,approve(id));
  const own=await send(one);
  assert.equal(own.rows[0].history[1].impact,undefined);
  assert.ok(own.shifts.every(s=>!s.assigned && !s.absent));
  shift.leaveActors.find(a=>a.id===one).company='demo-company-b';
  await send(one,{...request(),revision:0},403,'north',key);
  shift.leaveActors=shift.leaveActors.filter(a=>a.id!==manager);
  await send(manager,null,403);
});

it('SEC-039 concurrent decisions cannot use the same staffing snapshot twice',async t=>{
  const {send,body}=await setup(t);
  const a=await send(one,request());
  const b=await send(two,request());
  const results=await Promise.all([send(manager,body(approve(a.receipt.id)),null),send(hr,body(approve(b.receipt.id)),null)]);
  assert.deepEqual(results.map(r=>r.http).sort(),[200,409]);
  const after=await send(manager);
  assert.equal(after.rows.find(r=>r.status==='Requested').impact[0].before,1);
});

it('SEC-039 lost response replay returns original decision and current status without duplication',async t=>{
  const {send,body}=await setup(t);
  const key=randomUUID(),payload=body(request());
  const a=await send(one,payload,200,'north',key);
  await send(manager,approve(a.receipt.id));
  const replay=await send(one,payload,200,'north',key);
  assert.deepEqual(replay.receipt,a.receipt);
  assert.equal(replay.rows.length,1);
  assert.equal(replay.rows[0].status,'Approved');
  assert.equal(replay.rows[0].history.length,2);
  await send(one,{...payload,to:'2026-12-20'},409,'north',key);
  await send(two,payload,409,'north',key);
});

it('SEC-039 rejects invalid ranges, fields, stale shifts and a review left open across midnight',async t=>{
  const {send,time}=await setup(t);
  for (const invalid of [request('2026-12-32'),request('2026-12-17','2026-12-16'),request('2025-12-01'),
    {...request(),reason:'private'}]) await send(one,invalid,400);
  await send(one,{...request(),shiftId:'wrong'},409);
  const id=(await send(one,request('2026-12-16'))).receipt.id;
  time('2026-12-16T22:00:00Z');
  await send(hr,{...approve(id,false),today:'2026-12-16'},409);
  await send(hr,approve(id,false),400);
  await send(hr,approve(id));
});
