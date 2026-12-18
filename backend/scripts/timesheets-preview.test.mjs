import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {startTimesheetsDemo} from './timesheets-demo.mjs';
import {startAttendanceDemo} from './attendance-demo.mjs';
import {reconcileHours,timesheetsPreview} from './timesheets-preview.mjs';

const hr='staff-A-hr',finance='finance-A',route='timesheets',out='payroll-exports',corrections='attendance-exceptions';
async function fixture(t,seed=true) {
  // Sunday night into Monday exercises both service day and week boundaries.
  const server=await (seed?startTimesheetsDemo:startAttendanceDemo)(0,()=>Date.parse('2026-12-21T10:00:00+02:00'));
  t.after(()=>new Promise(done=>server.close(done)));
  const origin='http://127.0.0.1:'+server.address().port,api=origin+'/api/preview/operations';
  const {shiftId}=await (await fetch(api)).json();
  async function send(actor=hr,body=null,path=route,key=randomUUID()) {
    const res=await fetch(api+'/'+path,{method:body?'POST':'GET',headers:{origin,
      'Content-Type':'application/json','Idempotency-Key':key,'X-Demo-Actor':actor},
      body:body?JSON.stringify(body):undefined});
    const data=await res.json();
    assert.equal(res.headers.get('cache-control'),'no-store');
    assert.ok(data.requestId);
    if(!res.ok) assert.deepEqual(Object.keys(data).sort(),['code','requestId']);
    return {status:res.status,...data};
  }
  const current=async()=>(await send()).rows[0];
  const cmd=(r,op,extra={})=>({org:'A',shiftId,id:r.id,version:r.version,op,...extra});
  const review=(r,minutes=45)=>cmd(r,'review',{claims:r.lines.map(l=>({assignment:l.assignment,minutes}))});
  async function approve() {
    const checked=await send(hr,review(await current()));
    assert.equal(checked.rows[0].state,'Reviewed');
    const result=await send(finance,cmd(checked.rows[0],'approve'));
    assert.equal(result.rows[0].state,'Approved');
    return result.rows[0];
  }
  async function amend() {
    const r=(await send(hr,null,corrections)).rows[0];
    const base={org:'A',site:r.site,shiftId,assignment:r.assignment};
    const proposed=await send('supervisor-A',{...base,op:'propose',version:r.version,reason:'Demo amendment',
      in:r.effective.in,out:r.effective.out-60001},corrections);
    const p=proposed.rows[0];
    return ()=>send(hr,{...base,version:p.version,op:'approve',proposal:p.pending.id,reason:'Confirmed'},corrections);
  }
  return {send,current,cmd,review,approve,amend};
}

test('SEC-019 overnight corrected shift belongs to Sunday once and overtime partitions exact hours',async t=>{
  const {current,approve}=await fixture(t);
  const r=await current();
  assert.equal(r.week,'2026-12-14');
  assert.equal(r.lines.length,1);
  assert.equal(r.lines[0].date,'2026-12-20');
  assert.equal(r.lines[0].source.length,2);
  assert.ok(r.lines[0].adjustmentId);
  assert.equal(r.lines[0].number,1);
  const a=await approve();
  assert.deepEqual(a.totals,{scheduledMs:43200000,workedMs:26100000,regularMs:23400000,overtimeMs:2700000});
  assert.equal(a.totals.workedMs,a.totals.regularMs+a.totals.overtimeMs);
  assert.deepEqual(a.history.map(e=>e.actor),[hr,finance]);
});

test('SEC-019 missing attendance blocks review and client cannot supply totals or duplicate overtime',async t=>{
  const missing=await fixture(t,false),row=await missing.current();
  assert.deepEqual(row.issues,['No attendance']);
  assert.equal((await missing.send(hr,missing.review(row,0))).code,'UNRESOLVED');
  const {current,send,review}=await fixture(t);
  const r=await current(),b=review(r);
  for(const n of [-1,1.5,'0',436]) assert.equal((await send(hr,review(r,n))).code,'INVALID_OVERTIME');
  assert.equal((await send(hr,{...b,totals:{workedMs:1}})).status,400);
  assert.equal((await send(hr,{...b,claims:b.claims.concat(b.claims)})).status,400);
  assert.equal((await send(hr,{...b,claims:[{assignment:'foreign',minutes:1}]})).code,'INVALID_OVERTIME');
  assert.equal((await current()).history.length,0);
});

test('SEC-019 scopes reads, reviews, approvals and file access to the correct role and company',async t=>{
  const {send,current,review,cmd,approve}=await fixture(t);
  const r=await current();
  for(const actor of ['guard-A','supervisor-A','owner-A','staff-A-company_admin','other'])
    assert.equal((await send(actor)).status,403);
  assert.equal((await send(finance,review(r))).status,403);
  assert.equal((await send(hr,cmd(r,'approve'))).status,403);
  assert.equal((await send('staff-B-hr',{...review(r),org:'B'})).status,403);
  assert.equal((await send(hr,null,out)).status,403);
  assert.equal((await send(finance,cmd(r,'export'),out)).code,'STATE');
  const a=await approve(),e=(await send(finance,cmd(a,'export'),out)).rows[0];
  assert.equal((await send(hr,cmd(e,'download'),out)).status,403);
  assert.equal((await send('finance-B',cmd(e,'download',{org:'B'}),out)).status,403);
  assert.doesNotMatch(JSON.stringify(await send('finance-B',null,out)),/Guard 11|Northbank|A-0001/);
});

test('SEC-019 rechecks revoked finance privileges on each request',async()=>{
  const actor={id:finance,role:'finance',org:1};
  const handle=timesheetsPreview({shiftId:'fixture'},null,Date.now,[{org:'A',actors:[]}],[actor],()=>[],()=>[]);
  const read=()=>handle({method:'GET',headers:{'x-demo-actor':finance}},status=>status,true);
  assert.equal(await read(),200);
  actor.revoked=true;
  assert.equal(await read(),403);
});

test('SEC-019 Finance can send a review back and a new review must precede approval',async t=>{
  const {send,current,cmd,review}=await fixture(t);
  const r=(await send(hr,review(await current()))).rows[0];
  assert.equal((await send(finance,cmd(r,'return',{reason:' '}))).status,400);
  const draft=(await send(finance,cmd(r,'return',{reason:'Check overtime'}))).rows[0];
  assert.equal(draft.totals.overtimeMs,0);
  assert.equal((await send(finance,cmd(draft,'approve'))).code,'STATE');
  assert.equal((await send(finance,cmd(r,'approve'))).code,'REFRESH');
  assert.equal((await send(hr,review(draft,10))).rows[0].totals.overtimeMs,600000);
});

test('SEC-019 concurrent export retries return one receipt and an identical minimal file',async t=>{
  const {send,cmd,approve}=await fixture(t);
  const a=await approve(),b=cmd(a,'export'),key=randomUUID();
  const run=()=>send(finance,b,out,key);
  const [one,two]=await Promise.all([run(),run()]);
  assert.deepEqual(one.receipt,two.receipt);
  assert.notEqual(one.replay,two.replay);
  const r=one.rows[0];
  assert.equal(r.history.length,3);
  assert.equal((await send(finance,b,out)).code,'REFRESH');
  assert.equal((await send(finance,cmd(r,'export'),out)).code,'STATE');
  assert.equal((await send(finance,cmd(r,'download'),out,key)).code,'KEY_CONFLICT');
  const download=()=>send(finance,cmd(r,'download'),out);
  const {file}=await download(),data=JSON.parse(file);
  assert.equal((await download()).file,file);
  assert.equal(createHash('sha256').update(file).digest('hex'),r.batch.sha256);
  assert.equal(data.batch,one.receipt.id);
  assert.deepEqual(data.totals,a.totals);
  assert.equal(data.rows[0].adjustmentId,r.lines[0].adjustmentId);
  assert.deepEqual(data.rows[0].source,r.lines[0].source);
  assert.doesNotMatch(file,/GPS|reason|guard 11|handset|salary|rate|bank|coordinate/i);
});

test('SEC-019 changes after approval invalidate stale export and amendments link their predecessor',async t=>{
  const {send,cmd,approve,amend,current}=await fixture(t);
  const a=await approve(),apply=await amend();
  assert.equal((await send(finance,cmd(a,'export'),out)).code,'REFRESH');
  assert.equal((await current()).changed,true);
  assert.deepEqual((await current()).issues,['Correction under review']);
  await apply();
  const updated=await approve();
  assert.equal(updated.totals.workedMs,26039999);
  const first=(await send(finance,cmd(updated,'export'),out)).rows[0];
  const applyAgain=await amend();
  await applyAgain();
  assert.equal((await send(finance,cmd(first,'download'),out)).code,'REFRESH');
  const replacement=(await send(finance,cmd(await approve(),'export'),out)).rows[0];
  const {file}=await send(finance,cmd(replacement,'download'),out);
  assert.equal(JSON.parse(file).replaces,first.batch.id);
  assert.notEqual(first.batch.sha256,replacement.batch.sha256);
});

test('SEC-019 reconciliation blocks overlapping, duplicated and unmatched sources',()=>{
  const a={assignment:'1',member:'test',date:'2026-12-20',start:1,end:3};
  const b={...a,assignment:'2',start:2};
  const [r]=reconcileHours([a,a,b],[a,b,{...b,assignment:'3'}]);
  assert.ok(r.issues.includes('Duplicate assignment'));
  assert.ok(r.issues.includes('Overlapping shifts'));
  assert.ok(r.issues.includes('Missing published assignment'));
});
