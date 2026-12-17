import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture,day,cmd,assign,publish} from './roster-test-fixture.mjs';

const manager='ops-A',supervisor='staffing-A-1',guard='roster-A-0001',relief='roster-A-0003';
const command=(m,op='request',target=op==='request'?'A-0003':'')=>{
  const row=op==='request'?m.offers[0]:m.requests[0];
  return {org:m.org,shiftId:m.shiftId,id:op==='request'?row.original.id:row.id,
    version:row.version,op,target,reason:'Demo cover'};
};
async function setup(t,renew=true) {
  const {call,start,at,template}=await fixture(t);
  const swaps=(actor=manager,b,key)=>call(b,actor,'shift-swaps',key);
  async function credential(op) {
    const actor=op==='verify'?'review-A-North':'staff-A-hr';
    const cert=b=>call(b,actor,'certifications');
    const {org,shiftId,today,rows}=await cert();
    const {id,version,staffVersion,items}=rows.find(r=>r.id==='A-0003');
    const {type,pending,current,sample}=items.find(i=>i.type==='training');
    const values=op==='submit'?{type,...sample}:{type,source:(pending??current).source,reason:'Demo check'};
    assert.equal((await cert({org,shiftId,today,id,version,staffVersion,op,values})).status,200);
  }
  if(renew) {await credential('submit');await credential('verify');}
  const m=await call();
  const live=await call(publish(await call(cmd(await call(assign(m)),'propose'))));
  assert.equal(day(live).published.number,1);
  const request=async (actor=guard)=>swaps(actor,command(await swaps(actor)));
  const decide=async op=>swaps(manager,command(await swaps(),op));
  async function leave(n) {
    const route='leave/north',actor='guard-'+n,from=day(start).date;
    const base=({today,shiftId,revision})=>({today,shiftId,revision});
    const g=await call(null,actor,route);
    assert.equal((await call({...base(g),kind:'request',from,to:from},actor,route)).status,200);
    const ops=await call(null,'ops-north',route);
    const acknowledged=ops.rows[0].impact.length>0;
    assert.equal((await call({...base(ops),kind:'approve',id:ops.rows[0].id,acknowledged},'ops-north',route)).status,200);
  }
  return {swaps,call,request,decide,at,credential,live,leave,template};
}

test('SEC-016 request holds the original, approval replaces one guard, retaining history, notices and leave links',async t=>{
  const {swaps,call,live,request,decide}=await setup(t);
  const pending=await request();
  assert.equal(pending.requests[0].state,'Requested');
  assert.deepEqual(day(await call()).published,day(live).published);
  const m=await swaps(),r=m.requests[0];
  assert.deepEqual([r.before.required,r.before.covered,r.after.covered],[2,1,1]);
  assert.deepEqual(r.after.gaps,r.before.gaps);
  const applied=await decide('approve');
  assert.deepEqual(applied.requests[0].history.map(h=>h.after),['Requested','Approved','Applied']);
  const d=day(await call()),a=d.published.assignments;
  assert.equal(a.length,1);
  assert.equal(a[0].name,'Guard 13');
  assert.notEqual(a[0].id,r.original.id);
  assert.equal(a[0].requirement,day(live).assignments[0].requirement);
  assert.deepEqual(d.versions[1],day(live).versions[0]);
  assert.equal(d.history[0].swapId,r.id);
  assert.equal(d.published.reason,'Relief required');
  assert.equal((await call(null,guard)).notices[0].shifts.length,0);
  assert.equal((await call(null,relief)).notices[0].shifts[0].post,'Main gate');
  const leave=await call(null,'ops-north','leave/north');
  assert.deepEqual(leave.shifts.find(s=>s.from===d.date).assigned,['Guard 13']);
});

test('SEC-016 foreign actors, wrong sites, self-approval and unscoped commands are refused',async t=>{
  const {swaps,request}=await setup(t);
  const mine=await swaps(guard),body=command(mine);
  for(const actor of [relief,'ops-B','staffing-A-2',manager,'staff-A-hr','unknown'])
    assert.equal((await swaps(actor,body)).status,403);
  assert.equal((await swaps(guard,{...body,target:'B-0001'})).status,403);
  assert.equal((await swaps(guard,{...body,target:'A-0001'})).status,403);
  assert.equal((await swaps(guard,{...body,reason:' '})).status,400);
  assert.equal((await swaps(guard,{...body,approve:true})).status,400);
  assert.equal((await swaps(guard,{...body,shiftId:'past'})).code,'SHIFT_CHANGED');
  const pending=await request(supervisor);
  for(const actor of [supervisor,guard,'ops-B','staffing-A-2'])
    assert.equal((await swaps(actor,command(pending,'approve'))).status,403);
  assert.equal((await swaps(guard,command(pending,'cancel'))).status,403);
  for(const actor of [relief,'ops-B','staffing-A-2']) assert.deepEqual((await swaps(actor)).requests,[]);
  assert.ok(!JSON.stringify(await swaps(guard)).includes('Service gate'));
});

test('SEC-016 concurrent approvals commit once and replay returns the original receipt',async t=>{
  const {swaps,call,request}=await setup(t);
  const key=randomUUID(),body=command(await request(),'approve');
  const run=k=>swaps(manager,body,k);
  const keys=[key,randomUUID()],pair=await Promise.all(keys.map(run));
  const winner=pair.findIndex(r=>r.status===200);
  assert.ok(winner>=0);
  assert.equal(pair[1-winner].code,'STALE');
  assert.deepEqual((await run(keys[winner])).receipt,pair[winner].receipt);
  assert.equal((await swaps(manager,{...body,reason:'Changed'},keys[winner])).code,'KEY_CONFLICT');
  assert.equal(day(await call()).versions.length,2);
});

test('SEC-016 cancellation and approval race commits exactly one outcome',async t=>{
  const {request,swaps,call}=await setup(t);
  const original=await request();
  const [cancel,approve]=await Promise.all([swaps(guard,command(original,'cancel')),
    swaps(manager,command(original,'approve'))]);
  assert.deepEqual([cancel.status,approve.status].sort(),[200,409]);
  const committed=approve.status===200;
  const result=day(await call());
  assert.equal(result.versions.length,committed?2:1);
  assert.equal(result.assignments.length,1);
  assert.equal(result.assignments[0].guard,committed?'A-0003':'A-0001');
  assert.equal((await swaps()).requests[0].state,committed?'Applied':'Cancelled');
});

test('SEC-016 suspended demo guard loses access even on identical request replay',async t=>{
  const {swaps,call}=await setup(t);
  const key=randomUUID(),body=command(await swaps(guard));
  assert.equal((await swaps(guard,body,key)).status,200);
  assert.equal((await swaps(guard,body,key)).replay,true);
  const hr=b=>call(b,'staff-A-hr','staff');
  const {shiftId,org,rows}=await hr(),{id,version}=rows[0];
  assert.equal((await hr({shiftId,org,id,version,op:'suspend',values:{reason:'Demo suspension'}})).status,200);
  assert.equal((await swaps(guard)).status,403);
  assert.equal((await swaps(guard,body,key)).status,403);
  assert.equal((await swaps()).requests.length,1);
});

test('SEC-016 last-minute withdrawal invalidates approval without removing coverage',async t=>{
  const {at,request,swaps,call,live}=await setup(t);
  const m=await request();
  at('2026-12-18T03:59:59Z');
  const fresh=await swaps();
  assert.equal((await swaps(guard,command(await swaps(guard),'cancel'))).receipt.state,'Cancelled');
  assert.equal((await swaps(manager,command(fresh,'approve'))).code,'STALE');
  assert.deepEqual(day(await call(),0).versions,day(live).versions);
  assert.equal(m.requests[0].state,'Requested');
});

test('SEC-016 certified coverage expires and revoked evidence blocks approval on refresh',async t=>{
  const {swaps}=await setup(t,false);
  assert.deepEqual((await swaps(guard)).offers[0].choices,[]);
  assert.match((await swaps(supervisor)).offers[0].choices.find(g=>g.name==='Guard 13').problem,/Expired/);
  assert.equal((await swaps(supervisor,command(await swaps(supervisor)))).code,'INELIGIBLE');
  const other=await setup(t);
  const old=await other.request();
  await other.credential('revoke');
  assert.equal((await other.swaps(manager,command(old,'approve'))).code,'STALE');
  assert.equal((await other.decide('approve')).code,'INELIGIBLE');
  assert.equal((await other.decide('deny')).receipt.state,'Denied');
  assert.equal(day(await other.call()).versions.length,1);
});

test('SEC-016 manager cancellation restores original only while eligible, preserving all versions',async t=>{
  const {request,decide,call,swaps,leave}=await setup(t);
  await request();
  await decide('approve');
  assert.equal((await swaps(guard,command(await swaps(),'restore'))).status,403);
  assert.equal((await decide('restore')).receipt.state,'Cancelled');
  assert.deepEqual(day(await call()).versions.map(v=>v.assignments[0].guard),['A-0001','A-0003','A-0001']);
  await request();
  await decide('approve');
  await leave(11);
  assert.equal((await decide('restore')).code,'INELIGIBLE');
  assert.equal(day(await call()).assignments[0].name,'Guard 13');
});

test('SEC-016 new leave prevents replacement and a new publication supersedes old requests',async t=>{
  const {call,request,decide,leave,swaps}=await setup(t);
  await request();
  await leave(13);
  assert.equal((await decide('approve')).code,'INELIGIBLE');
  const draft=await call(cmd(await call(),'revise'));
  assert.equal((await decide('approve')).code,'INELIGIBLE');
  const updated=await call(publish(await call(cmd(draft,'propose'))));
  assert.equal(day(updated).published.number,2);
  assert.equal((await swaps()).requests[0].state,'Superseded');
  assert.equal((await decide('approve')).code,'STATE');
});

test('SEC-016 changed staffing and start cutoff prevent stale transfers',async t=>{
  const {template,request,decide,at,swaps,call}=await setup(t);
  await request();
  await template('night');
  assert.equal((await decide('approve')).code,'INELIGIBLE');
  at('2026-12-18T04:00:00Z');
  assert.equal((await swaps()).requests[0].state,'Expired');
  assert.equal((await decide('approve')).code,'STATE');
  assert.equal(day(await call(),0).versions.length,1);
});

test('SEC-016 relief for an absent guard recovers their position without hiding an existing gap',async t=>{
  const {request,decide,leave,swaps,call}=await setup(t);
  await request();
  await leave(11);
  const [r]=(await swaps()).requests;
  assert.equal(r.before.covered,0);
  assert.equal(r.after.covered,1);
  assert.equal((await decide('approve')).status,200);
  assert.equal(day(await call()).published.missing,1);
  assert.equal((await decide('restore')).code,'INELIGIBLE');
});

test('SEC-016 overlapping guard cannot replace a colleague at a second post',async t=>{
  const {template,call,swaps}=await setup(t);
  const draft=await call(cmd(await template('day'),'revise'));
  const filled=await call(assign(draft,'A-0003',2));
  const proposed=await call(cmd(filled,'propose'));
  assert.equal((await call(publish(proposed))).status,200);
  const candidates=await swaps(supervisor);
  assert.equal(candidates.offers[0].choices.find(c=>c.id==='A-0003').problem,'Overlapping shift');
  assert.equal((await swaps(supervisor,command(candidates))).code,'INELIGIBLE');
  assert.deepEqual((await swaps(guard)).offers[0].choices,[]);
  assert.equal(day(await call()).versions.length,2);
});
