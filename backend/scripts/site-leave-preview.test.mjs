import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {startLeaveDemo} from './site-leave-demo.mjs';

const a='ops-A-north',b='ops-B-north',guard='leave-B-0001';
const apply=(from,to=from)=>({kind:'request',from,to});
const approve=(id,acknowledged=true)=>({kind:'approve',id,acknowledged});
const command=({org,branch,revision,shiftId,today},fields)=>({org,branch,revision,shiftId,today,...fields});

async function exercise(t) {
  let now=Date.parse('2026-12-20T12:00:00Z');
  const server=await startLeaveDemo(0,()=>now);
  t.after(()=>{server.emit('preview-stop');return new Promise(resolve=>server.close(resolve));});
  const origin='http://127.0.0.1:'+server.address().port;
  async function call(actor,body,status=200,route='leave/north',key=randomUUID()) {
    const res=await fetch(origin+'/api/preview/operations/'+route,{method:body?'POST':'GET',
      headers:{origin,'X-Demo-Actor':actor,'Content-Type':'application/json','Idempotency-Key':key},
      body:JSON.stringify(body)});
    const result=await res.json();
    assert.equal(res.status,status,result.code??result.error);
    assert.ok(result.requestId);
    if(status!==200) for(const k of ['shifts','rows','receipt','names']) assert.equal(result[k],undefined);
    return result;
  }
  const step=async(actor,fields,status)=>call(actor,command(await call(actor),fields),status);
  return {call,step,time:value=>now=Date.parse(value)};
}

test('SEC-039 two approvals keep both SEC-015 assignments, retain impact and replay one receipt',async t=>{
  const {call}=await exercise(t);
  const before=await call(a);
  assert.equal(before.shifts.length,1);
  const {id,impact}=before.rows[0];
  assert.deepEqual([impact[0].before,impact[0].after,impact[0].required],[1,0,2]);
  await call(a,command(before,approve(id,false)),400);
  const key=randomUUID(),send=()=>call(a,command(before,approve(id)),200,'leave/north',key);
  const result=await send(),again=await send();
  assert.equal(again.replay,true);
  assert.deepEqual(result.receipt,again.receipt);
  assert.deepEqual(again.rows[0].history[1].impact,impact);
  assert.equal(again.rows[0].history.length,2);
  assert.deepEqual(result.shifts[0].assigned,['A-0001','A-0003']);
  assert.deepEqual(result.shifts[0].absent,result.shifts[0].assigned);
  const published=(await call('ops-A',undefined,200,'schedule')).sites[0].days[1].published;
  assert.equal(published.missing,2);
  assert.ok(published.assignments.every(r=>r.problem==='Approved leave'));
  await call('hr-A-north',command(before,{kind:'deny',id,acknowledged:false}),409);
});

test('SEC-039 actor, branch, company and private guard views are separate',async t=>{
  const {call}=await exercise(t);
  const own=await call('leave-A-0003');
  assert.equal(own.rows.length,1);
  assert.deepEqual(Object.keys(own.names),['A-0003']);
  assert.equal(own.shifts[0].assigned,undefined);
  assert.equal(own.shifts[0].blocked,undefined);
  assert.equal(own.rows[0].impact,undefined);
  await call('leave-A-0003',command(own,approve(own.rows[0].id)),403);
  await call(a,undefined,403,'leave/south');
  const south=await call('ops-A-south',undefined,200,'leave/south');
  assert.deepEqual(south.shifts,[]);
  const other=await call(b);
  assert.deepEqual(other.rows,[]);
  assert.ok(other.shifts.every(s=>s.site.includes('Westgate')));
  await call(b,command(other,approve(own.rows[0].id)),403);
  await call(guard,command(other,{...apply(other.today),org:'A'}),403);
  await call(guard,command(other,{...apply(other.today),branch:'south'}),403);
});

test('SEC-039 Company B leave affects its own published requirement and guard inbox only',async t=>{
  const {call,step}=await exercise(t);
  const prior=await call(a),from=prior.dates[8];
  const request=await step(guard,apply(from));
  const decision=await step('hr-B-north',approve(request.receipt.id));
  assert.deepEqual(decision.shifts.flatMap(s=>s.absent),['B-0001']);
  assert.equal(decision.receipt.impact[0].after,0);
  assert.equal((await call(b)).revision,decision.revision);
  const inbox=await call('roster-B-0001',undefined,200,'schedule');
  assert.equal(inbox.notices[0].shifts[0].away,true);
  assert.equal((await call(a)).revision,prior.revision);
});

test('SEC-039 republishing while a leave decision is open requires fresh review',async t=>{
  const {call,step}=await exercise(t);
  const date=(await call(b)).dates[8];
  const request=await step(guard,apply(date));
  const prior=await call(b);
  let schedule=await call('ops-B',undefined,200,'schedule');
  async function edit(op,values={}) {
    const {site,days}=schedule.sites[0];
    schedule=await call('ops-B',{org:'B',site,version:days[1].version,date,shiftId:schedule.shiftId,op,values},200,'schedule');
  }
  await edit('revise');
  await edit('remove',{assignment:schedule.sites[0].days[1].assignments.find(r=>r.guard==='B-0001').id});
  assert.equal((await call(b)).rows[0].impact.length,1);
  await edit('propose');
  await edit('publish',{reason:'Training gap'});
  await call(b,command(prior,approve(request.receipt.id)),409);
  const fresh=await call(b);
  assert.deepEqual(fresh.rows[0].impact,[]);
  assert.ok(fresh.shifts.some(s=>s.number===2 && !s.assigned.length && s.required===1));
  await step(b,approve(request.receipt.id,false));
});

test('SEC-039 retroactive decisions require review and overlapping dates stay reserved until denied',async t=>{
  const {call,step}=await exercise(t);
  const {dates,today}=await call(guard);
  const first=await step(guard,apply(dates[5],dates[6]));
  await step(guard,apply(dates[6],today),409);
  await step(b,approve(first.receipt.id,false),400);
  await step(b,{kind:'deny',id:first.receipt.id,acknowledged:false});
  const again=await step(guard,apply(dates[6]));
  const done=await step(b,approve(again.receipt.id));
  assert.equal(done.rows[0].status,'Completed');
  assert.equal(done.receipt.retroactive,true);
  assert.deepEqual(done.receipt.impact,[]);
});

test('SEC-039 SAST midnight invalidates the review and approved leave becomes active then completed',async t=>{
  const {call,time}=await exercise(t);
  const review=await call(a);
  time('2026-12-20T22:00:00Z');
  await call(a,command(review,approve(review.rows[0].id)),409);
  assert.equal((await call(a)).rows[1].status,'Active');
  time('2026-12-21T22:00:00Z');
  const past=await call(a);
  assert.equal(past.rows[1].status,'Completed');
  assert.equal(past.rows[0].impact[0].after,0);
});

test('SEC-039 leave on the second day flags an overnight publication without deleting the shift',async t=>{
  const {call,step}=await exercise(t);
  const staffing=await call('ops-B',undefined,200,'staffing');
  const date=staffing.dates[2],s=staffing.sites[0];
  const base={shiftId:staffing.shiftId,site:s.site,org:'B'};
  const saved=await call('ops-B',{...base,version:s.version,op:'save',values:{
    postId:s.posts[0].id,from:date,until:date,days:[0,1,2,3,4,5,6],minimum:1,
    skill:'Patrol',slot:'night',replaces:null}},200,'staffing');
  const draft=saved.sites[0];
  await call('ops-B',{...base,version:draft.version,op:'activate',values:{
    id:draft.draft.id,acknowledged:draft.preview.some(r=>r.gap)}},200,'staffing');
  let schedule=await call('ops-B',undefined,200,'schedule');
  const day=()=>schedule.sites[0].days[2];
  const edit=async(op,values)=>{
    schedule=await call('ops-B',{...base,date,version:day().version,op,values},200,'schedule');
  };
  await edit('assign',{guard:'B-0001',requirement:day().requirements.find(r=>r.slot==='night').id});
  await edit('propose',{});
  await edit('publish',{reason:'Night shift exercise'});
  const request=await step(guard,apply(staffing.dates[3]));
  const result=await step(b,approve(request.receipt.id));
  assert.equal(result.receipt.impact.length,1);
  const [impact]=result.receipt.impact;
  assert.deepEqual([impact.from,impact.to,impact.after],[date,staffing.dates[3],0]);
  assert.deepEqual(result.shifts.find(r=>r.id===impact.shift).assigned,['B-0001']);
});

test('SEC-039 suspension blocks self-service and approval and keeps the open post visible',async t=>{
  const {call,step}=await exercise(t);
  const prior=await call(a),id=prior.rows[0].id;
  await call('staff-A-hr',{org:'A',shiftId:prior.shiftId,id:'A-0003',version:1,op:'suspend',
    values:{reason:'Local test'}},200,'staff');
  await call('leave-A-0003',undefined,403);
  await call(a,command(prior,approve(id)),409);
  await step(a,approve(id),409);
  const result=await call(a);
  assert.deepEqual(result.shifts[0].absent,['A-0001','A-0003']);
  assert.equal(result.rows[0].impact[0].before,0);
  assert.equal(result.rows[0].impact[0].after,0);
});

test('SEC-039 recovered approvals require the original staffing acknowledgement',async()=>{
  const {leavePreview}=await import('./leave-preview.mjs');
  const at='2026-12-20T12:00:00Z',from=at.slice(0,10);
  const row={company:'demo-company-b',branch:'north',guard:'B-0001',from,to:from,id:'LV-B-N001'};
  const groups=[{org:'B',rows:[{id:row.guard,name:'Guard 31',branch:'North',state:'Active'}]}];
  const replay=acknowledged=>leavePreview({},null,()=>Date.parse(at),null,null,groups,{
    open(org,scope,publish) {
      if(org!=='B') return;
      const append=(status,details)=>publish({key:randomUUID(),at,row:{...row,status},
        receipt:{org,at,branch:'north',id:row.id,guard:row.guard,requestId:randomUUID(),retroactive:false,after:status,...details}});
      append('Requested',{actor:guard,kind:'request',before:null});
      append('Approved',{actor:b,kind:'approve',before:'Requested',acknowledged,
        impact:[{shift:'shift-1',from,to:from,before:2,after:1,required:2}]});
    }
  });
  assert.throws(()=>replay(false),/Invalid leave history/);
  const restored=replay(true);
  restored.finishPlanning();
  assert.equal(restored.onLeave({org:'B',branch:'North',id:row.guard},from,from),true);
});
