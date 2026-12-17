import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {startOperationsPreview} from './operations-preview.mjs';

const day=(m,i=1)=>m.sites[0].days[i];
const cmd=(m,op,values={},i=1)=>({org:m.org,shiftId:m.shiftId,site:m.sites[0].site,
  date:day(m,i).date,version:day(m,i).version,op,values});
const assign=(m,guard='A-0001',index=0,i=1)=>cmd(m,'assign',{guard,requirement:day(m,i).requirements[index].id},i);
const publish=(m,reason='Relief required')=>cmd(m,'publish',{reason});
async function fixture(t) {
  let now=Date.parse('2026-12-17T18:00:00Z');
  const server=await startOperationsPreview(0,undefined,()=>now);
  t.after(()=>new Promise(done=>server.close(done)));
  const origin='http://127.0.0.1:'+server.address().port;
  async function call(body=null,actor='ops-A',route='schedule',key=randomUUID()) {
    const res=await fetch(origin+'/api/preview/operations/'+route,{method:body?'POST':'GET',
      headers:{origin,'Content-Type':'application/json','X-Demo-Actor':actor,'Idempotency-Key':key},
      body:body?JSON.stringify(body):undefined});
    const data=await res.json();
    assert.equal(res.headers.get('cache-control'),'no-store');
    if(!res.ok && route==='schedule') assert.deepEqual(Object.keys(data).sort(),['code','requestId']);
    return {status:res.status,...data};
  }
  const start=await call();
  async function template(slot,i=1,post=1,minimum=1) {
    const plan=(body)=>call(body,'ops-A','staffing');
    const m=await plan(),date=m.dates[i],s=m.sites[0];
    const base={shiftId:m.shiftId,site:s.site,org:m.org};
    const draft=await plan({...base,version:s.version,op:'save',values:{slot,skill:'Patrol',minimum,
      postId:s.posts[post].id,from:date,until:date,days:[0,1,2,3,4,5,6],replaces:null}});
    const d=draft.sites[0];
    const live=await plan({...base,version:d.version,op:'activate',values:{id:d.draft.id,
      acknowledged:d.preview.some(e=>e.gap>0)}});
    assert.equal(live.status,200);
    return call();
  }
  return {start,call,template,at:time=>{now=Date.parse(time);}};
}

test('SEC-015 site, role, organization and guard boundaries',async t=>{
  const {call,start}=await fixture(t);
  const north=await call(null,'staffing-A-1'),south=await call(null,'staffing-A-2'),other=await call(null,'ops-B');
  assert.deepEqual(north.sites.map(s=>s.site),[1]);
  assert.deepEqual(other.sites.map(s=>s.site),[4]);
  assert.equal((await call(null,'staff-A-hr')).status,403);
  for(const body of [assign(other,'B-0001'),assign(start,'A-0004'),assign(start,'B-0001'),
    {...assign(start),values:assign(south).values}]) assert.equal((await call(body)).status,403);
  assert.equal((await call(assign(start),'staffing-A-2')).status,403);
  assert.equal((await call(assign(start),'roster-A-0001')).status,403);
  assert.equal((await call({...assign(start),bypass:true})).status,400);
  assert.equal((await call({...assign(start),shiftId:'old'})).code,'SHIFT_CHANGED');
  assert.equal(day(await call()).history.length,0);
});

test('SEC-015 two competing edits, identical retry and changed replay',async t=>{
  const {call,start}=await fixture(t);
  const key=randomUUID(),body=assign(start),send=b=>call(b,'ops-A','schedule',key);
  const [a,b]=await Promise.all([send(body),call(body,'staffing-A-1')]);
  const good=a.status===200?a:b,bad=a.status===200?b:a;
  assert.equal(bad.code,'STALE');
  assert.equal(day(good).history.length,1);
  const retry=await call(body,good.actor,'schedule',good===a?key:randomUUID());
  if(good===a) assert.deepEqual(retry.receipt,good.receipt);
  else assert.equal(retry.code,'STALE');
  assert.equal((await call(assign(good))).code,'DUPLICATE');
  if(good===a) assert.equal((await send(cmd(good,'propose'))).code,'KEY_CONFLICT');
});

test('SEC-015 one position cannot be double-booked even by different eligible guards',async t=>{
  const {call,start,at}=await fixture(t);
  at('2026-12-17T02:00Z');
  const m=await call(assign(start,'A-0001',0,0));
  assert.equal((await call(assign(m,'A-0003',0,0))).code,'POST_FULL');
  assert.equal((await call(assign(m,'A-0002',1,0))).code,'INELIGIBLE');
  assert.equal((await call(assign(m,'A-0001',1,0))).code,'INELIGIBLE');
  assert.equal(day(await call(),0).assignments.length,1);
});

test('SEC-015 concurrent patrol demand cannot use the same guard twice',async t=>{
  const {call,template}=await fixture(t);
  const m=await template('day'),a=await call(assign(m));
  assert.equal(day(a).requirements[2].guards[0].reason,'Overlapping shift');
  assert.equal((await call(assign(a,'A-0001',2))).code,'OVERLAP');
  assert.equal(day(a).missing,2);
});

test('SEC-015 SAST night crosses the UTC boundary, touching allowed, overlapping morning refused',async t=>{
  const {call,template}=await fixture(t);
  await template('night',1,0);
  const m=await template('early',2);
  const a=await call(assign(m));
  const night=await call(assign(a,'A-0001',2));
  const row=day(night).assignments[1];
  assert.equal(new Date(row.start).toISOString(),'2026-12-18T16:00:00.000Z');
  assert.equal(new Date(row.end).toISOString(),'2026-12-19T04:00:00.000Z');
  assert.equal((await call(assign(night,'A-0001',0,2))).code,'OVERLAP');
  const live=await call(publish(await call(cmd(night,'propose'))));
  assert.equal(day(live,2).carry.length,1);
  assert.equal((await call(assign(live,'A-0001',0,2))).code,'OVERLAP');
  assert.equal((await call(assign(live,'A-0001',1,2))).status,200);
});

test('SEC-015 supervisor submits, manager records an exception and guard receives only personal notices',async t=>{
  const {call,start}=await fixture(t),supervisor='staffing-A-1';
  const m=await call(assign(start),supervisor);
  assert.equal((await call(publish(m))).code,'STATE');
  const proposal=await call(cmd(m,'propose'),supervisor);
  assert.equal((await call(publish(proposal),supervisor)).status,403);
  assert.equal((await call(publish(proposal,' '))).code,'GAP_REASON');
  const key=randomUUID(),send=b=>call(b,'ops-A','schedule',key);
  const live=await send(publish(proposal));
  assert.equal(day(live).published.number,1);
  assert.equal(day(live).published.missing,1);
  assert.equal(live.receipt.reason,'Relief required');
  assert.equal(live.receipt.before.state,'Proposed');
  assert.deepEqual((await send(publish(proposal))).receipt,live.receipt);
  assert.equal((await send(publish(proposal,'Other'))).code,'KEY_CONFLICT');
  const guard=await call(null,'roster-A-0001');
  assert.equal(guard.notices.length,1);
  assert.equal(guard.notices[0].shifts[0].post,'Main gate');
  assert.equal(guard.sites,undefined);
  assert.ok(!JSON.stringify(guard).includes('Relief required'));
  assert.deepEqual((await call(null,'roster-A-0002')).notices,[]);
  assert.deepEqual((await call(null,'roster-B-0001')).notices,[]);
});

test('SEC-015 fully covered day, revision preserves prior version and sends withdrawal',async t=>{
  const {call}=await fixture(t);
  const run=b=>call(b,'ops-B');
  let m=await run();
  m=await run(assign(m,'B-0001'));
  m=await run(assign(m,'B-0002',1));
  m=await run(cmd(m,'propose'));
  assert.equal((await run(publish(m))).code,'GAP_REASON');
  m=await run(publish(m,''));
  assert.equal(day(m).published.missing,0);
  const original=day(m).versions[0];
  m=await run(cmd(m,'revise'));
  m=await run(cmd(m,'remove',{assignment:day(m).assignments[0].id}));
  assert.equal(day(m).published.assignments.length,2);
  m=await run(publish(await run(cmd(m,'propose'))));
  assert.equal(day(m).published.number,2);
  assert.deepEqual(day(m).versions[1],original);
  const mine=await call(null,'roster-B-0001');
  assert.deepEqual(mine.notices.map(n=>[n.current,n.shifts.length]),[[true,0],[false,1]]);
});

test('SEC-015 a changed template invalidates even a freshly fetched proposal',async t=>{
  const {call,start,template}=await fixture(t);
  const proposal=await call(cmd(await call(assign(start)),'propose'));
  const updated=await template('night');
  assert.equal((await call(publish(proposal))).code,'STALE');
  assert.equal(day(updated).stale,true);
  assert.equal((await call(publish(updated))).code,'STALE_PROPOSAL');
  assert.equal((await call(cmd(updated,'revise'))).status,200);
});

test('SEC-015 published day feeds leave impact, approval invalidates coverage, absent guard cannot be reassigned',async t=>{
  const {call,start}=await fixture(t);
  const leave=(actor,body)=>call(body,actor,'leave/north');
  const command=({today,shiftId,revision},kind)=>({today,shiftId,revision,kind});
  const guard=await leave('guard-11'),from=day(start).date;
  await leave('guard-11',{...command(guard,'request'),from,to:from});
  const old=await leave('ops-north');
  const live=await call(publish(await call(cmd(await call(assign(start)),'propose'))));
  const approve=m=>leave('ops-north',{...command(m,'approve'),id:m.rows[0].id,acknowledged:true});
  assert.equal((await approve(old)).status,409);
  const current=await leave('ops-north');
  assert.equal(current.rows[0].impact.length,1);
  assert.match(current.shifts.find(s=>s.from===from).site,/Main gate/);
  assert.equal((await approve(current)).status,200);
  assert.equal((await call(cmd(live,'revise'))).code,'STALE');
  const changed=await call();
  assert.equal(day(changed).published.missing,2);
  assert.equal((await call(null,'roster-A-0001')).notices[0].shifts[0].away,true);
  assert.match(day(changed).assignments[0].problem,/Approved leave/);
  const draft=await call(cmd(changed,'revise'));
  assert.equal((await call(cmd(draft,'propose'))).code,'RECHECK');
  const empty=await call(cmd(draft,'remove',{assignment:day(draft).assignments[0].id}));
  assert.equal((await call(assign(empty))).code,'INELIGIBLE');
});

test('SEC-015 refuses begun schedules and derives phase from published SAST times',async t=>{
  const {call,start,at}=await fixture(t);
  assert.equal((await call(assign(start,'A-0001',0,0))).code,'STARTED');
  await call(publish(await call(cmd(await call(assign(start)),'propose'))));
  at('2026-12-18T04:00:00Z');
  const now=await call();
  assert.equal(day(now,0).published.assignments[0].phase,'In progress');
  assert.equal((await call(cmd(now,'revise',{},0))).code,'STARTED');
  at('2026-12-18T16:00:00Z');
  assert.equal(day(await call(),0).published.assignments[0].phase,'Complete');
});
