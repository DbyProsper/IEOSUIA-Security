import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {startOperationsPreview} from './operations-preview.mjs';

const site=m=>m.sites[0];
const cmd=(m,op,values)=>({org:m.org,site:site(m).site,shiftId:m.shiftId,version:site(m).version,op,values});
const save=(m,values={})=>cmd(m,'save',{postId:site(m).posts[0].id,skill:'Patrol',minimum:2,
  from:m.today,until:m.today,days:[0,1,2,3,4,5,6],slot:'night',replaces:null,...values});
const activate=(m,acknowledged=false)=>cmd(m,'activate',{id:site(m).draft.id,acknowledged});
async function fixture(t) {
  let now=Date.parse('2026-12-17T10:00:00Z');
  const server=await startOperationsPreview(0,undefined,()=>now);
  t.after(()=>new Promise(done=>server.close(done)));
  const origin='http://127.0.0.1:'+server.address().port;
  async function call(body=null,actor='ops-A',route='staffing',key=randomUUID()) {
    const res=await fetch(origin+'/api/preview/operations/'+route,{method:body?'POST':'GET',
      headers:{origin,'Content-Type':'application/json','X-Demo-Actor':actor,'Idempotency-Key':key},
      body:body?JSON.stringify(body):undefined});
    assert.equal(res.headers.get('cache-control'),'no-store');
    const data=await res.json();
    assert.ok(data.requestId);
    if(!res.ok && route==='staffing') assert.deepEqual(Object.keys(data).sort(),['code','requestId']);
    return {status:res.status,...data};
  }
  return {start:await call(),call,advance:()=>{now+=86400000;}};
}

test('SEC-014 company, site, post and supervisor scope are enforced on reads and writes',async t=>{
  const {start,call}=await fixture(t);
  const other=await call(null,'ops-B'),viewer='staffing-A-1';
  assert.deepEqual(start.sites.map(r=>r.site),[1,2]);
  assert.deepEqual(other.sites.map(r=>r.site),[4]);
  assert.equal((await call(null,'unknown')).status,403);
  for(const body of [save(other),save(start,{postId:site(other).posts[0].id}),
    save(start,{postId:start.sites[1].posts[0].id}),save(start,{replaces:site(other).effective[0].id})])
    assert.equal((await call(body)).status,403);
  const draft=await call(save(start)),limited=await call(null,viewer);
  assert.deepEqual(limited.sites.map(s=>s.site),[1]);
  assert.equal(site(limited).draft,undefined);
  assert.deepEqual(site(limited).history,[]);
  assert.equal((await call(activate(draft,true),viewer)).status,403);
  assert.equal((await call(activate(draft,true),'ops-B')).status,403);
  assert.deepEqual(site(await call()),site(draft));
});

test('SEC-014 rejects invalid counts, dates, skills, duplicate weekdays and extra fields',async t=>{
  const {start,call}=await fixture(t);
  for(const change of [{minimum:0},{minimum:51},{minimum:1.5},{minimum:'1'},{days:[]},{days:[1,1]},
    {days:[7]},{slot:'constructor'},{skill:'Other'},{from:start.dates[2]},{until:'2026-12-31'},{assigned:[]}])
    assert.equal((await call(save(start,change))).status,400);
  assert.equal((await call(save(start,{days:[4]}))).code,'EMPTY');
  assert.deepEqual(site(await call()),site(start));
  const repeat=await call(save(start,{until:start.dates[7],days:[3]}));
  assert.deepEqual(site(repeat).preview.map(e=>e.date),[start.today,start.dates[7]]);
});

test('SEC-014 midnight is exclusive, next-day expiry blocks overnight, adjacent hours allowed',async t=>{
  const {start,call}=await fixture(t);
  assert.equal(site(start).matrix.length,3);
  assert.equal(site(start).calendar[0].available,2);
  assert.equal(site(start).calendar[1].gap,1);
  const evening=await call(save(start,{slot:'evening'}));
  assert.equal(site(evening).preview[0].available,2);
  assert.equal((await call(activate(evening,true))).code,'OVERLAP');
  const night=await call(save(evening));
  assert.equal(site(night).preview[0].available,1);
  assert.equal(site(night).preview[0].conflict,false);
  assert.match(site(night).matrix[2].checks[start.today].night.join(),/Expires during shift/);
  assert.equal((await call(activate(night))).code,'SHORTAGE');
  const live=await call(activate(night,true));
  assert.equal(live.receipt.shortages[0].gap,1);
  assert.equal(site(live).calendar.find(e=>e.id===live.receipt.after.id).carry.gap,1);
  const early=await call(save(live,{from:start.dates[1],until:start.dates[1],slot:'early'}));
  assert.equal((await call(activate(early,true))).code,'OVERLAP');
});

test('SEC-014 shared guard pool across posts and absent skill remain visible',async t=>{
  const {start,call}=await fixture(t);
  const draft=await call(save(start,{slot:'day',postId:site(start).posts[1].id}));
  const {demand,available,gap,conflict}=site(draft).preview[0];
  assert.deepEqual({demand,available,gap,conflict},{demand:3,available:2,gap:1,conflict:false});
  const live=await call(activate(draft,true));
  assert.equal(site(live).calendar[0].gap,1);
  const missing=await call(save(live,{slot:'day',skill:'Response'}));
  assert.equal(site(missing).preview[0].gap,2);
  assert.equal(site(missing).preview[0].available,0);
});

test('SEC-014 overlap on next morning uses distinct capacity and keeps previous evening clear',async t=>{
  const {start,call}=await fixture(t);
  const night=await call(activate(await call(save(start,{minimum:1}))));
  const early=await call(save(night,{slot:'early',from:start.dates[1],until:start.dates[1],
    postId:site(night).posts[1].id,minimum:1}));
  const live=await call(activate(early,true));
  const row=site(live).calendar.find(e=>e.slot==='night');
  assert.deepEqual(row.first,{gap:0,demand:1});
  assert.deepEqual(row.carry,{gap:1,demand:2});
});

test('SEC-014 revision replaces a whole template and retirement retains prior snapshots',async t=>{
  const {start,call}=await fixture(t),old=site(start).effective[0];
  const draft=await call(save(start,{slot:'day',replaces:old.id}));
  assert.deepEqual(site(draft).effective[0],old);
  assert.equal((await call(cmd(draft,'retire',{id:old.id,reason:'Demo'}))).code,'STATE');
  const live=await call(activate(draft)),id=live.receipt.after.id;
  assert.deepEqual(live.receipt.replaced,old);
  assert.equal(site(live).calendar.filter(e=>e.skill==='Patrol').length,1);
  assert.equal((await call(cmd(live,'retire',{id,reason:' '}))).status,400);
  const end=await call(cmd(live,'retire',{id,reason:'Demo ended'}));
  assert.equal(end.receipt.after.state,'RETIRED');
  assert.deepEqual(site(end).history[1].after,live.receipt.after);
  assert.equal(site(end).calendar.some(e=>e.id===id),false);
});

test('SEC-014 retry, concurrent edits, discard and SAST date turnover',async t=>{
  const {start,call,advance}=await fixture(t),key=randomUUID();
  const body=save(start);
  const write=b=>call(b,'ops-A','staffing',key);
  const draft=await write(body);
  const replay=await write(body);
  assert.equal(replay.replay,true);
  assert.deepEqual(replay.receipt,draft.receipt);
  assert.equal((await write(save(start,{minimum:4}))).code,'KEY_CONFLICT');
  assert.equal((await call(body)).code,'STALE');
  advance();
  assert.equal((await call(activate(draft,true))).code,'STALE');
  const next=await call();
  assert.equal((await call(activate(next,true))).code,'DATES');
  const discarded=await call(cmd(next,'discard',{id:site(next).draft.id}));
  assert.equal(site(discarded).draft,undefined);
  assert.equal(site(discarded).history.length,2);
});

test('SEC-014 employment changes invalidate a draft capacity check',async t=>{
  const {start,call}=await fixture(t);
  const draft=await call(save(start));
  const suspension=await call({op:'suspend',org:'A',shiftId:start.shiftId,id:'A-0001',
    version:1,values:{reason:'Demo'}},'staff-A-hr','staff');
  assert.equal(suspension.status,200);
  assert.equal((await call(activate(draft,true))).code,'STALE');
  assert.equal(site(await call()).preview[0].gap,2);
});

test('SEC-014 approved leave on the following date blocks an overnight requirement',async t=>{
  const {start,call}=await fixture(t);
  const draft=await call(save(start,{minimum:1}));
  const leave=(actor,body)=>call(body,actor,'leave/north');
  const request=({today,shiftId,revision},kind)=>({today,shiftId,revision,kind});
  const guard=await leave('guard-11');
  const from=start.dates[1];
  await leave('guard-11',{...request(guard,'request'),from,to:from});
  assert.equal(site(await call()).preview[0].gap,0);
  const ops=await leave('ops-north');
  const approved=await leave('ops-north',{...request(ops,'approve'),id:ops.rows[0].id,acknowledged:true});
  assert.equal(approved.status,200);
  assert.equal((await call(activate(draft))).code,'STALE');
  const refreshed=site(await call());
  assert.equal(refreshed.preview[0].gap,1);
  assert.equal(refreshed.calendar[0].available,2);
});

test('SEC-014 linked guard post is protected until discard, suspended posts cannot be used',async t=>{
  const {start,call}=await fixture(t);
  const posts=b=>call(b,'ops-A','posts');
  const p=await posts();
  const created=await posts(cmd(p,'post',{buildingId:site(p).buildings[0].id,code:'DEMO',name:'Demo post',instructions:'Sample'}));
  assert.equal(created.status,200);
  const postId=site(created).posts.find(p=>p.code==='DEMO').id;
  assert.equal((await call(save(start,{postId}))).code,'STALE');
  assert.equal((await call(save(await call(),{postId}))).code,'POST_INACTIVE');
  const active=await posts(cmd(created,'postState',{postId,state:'Active'}));
  assert.equal(active.status,200);
  const draft=await call(save(await call(),{postId}));
  assert.equal(draft.status,200);
  const suspend=cmd(active,'postState',{postId,state:'Suspended'});
  assert.equal((await posts(suspend)).code,'IN_USE');
  await call(cmd(draft,'discard',{id:site(draft).draft.id}));
  assert.equal((await posts(suspend)).status,200);
  assert.equal((await call(save(await call(),{postId}))).code,'POST_INACTIVE');
});
