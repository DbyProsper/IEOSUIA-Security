import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {startOperationsPreview} from './operations-preview.mjs';
import {customerExample} from './customers-preview.mjs';
import {portalExample,publication} from './client-portal-preview.mjs';
import {contractsPreview} from './contracts-preview.mjs';
import {termsOn,serviceDate} from './contract-terms.mjs';
import example from '../../web/public/operations/example.cjs';

const manager='crm-A-account_manager',admin='crm-A-company_admin';
const now=Date.parse('2026-12-17T10:00:00Z');
const row=(state,site=1)=>state.records.find(r=>r.site===site);
const change=(state,op,values=null,site=1)=>{
  const {number,revision}=row(state,site);
  return {org:state.org,shiftId:state.shiftId,number,revision,op,values};
};
const amendment=state=>({kind:'Amendment',customerId:row(state).customerId,from:'2026-12-18',until:'2027-12-31',
  guardRate:14990,patrolRate:25500,minutes:3,coverage:95,patrols:98});
async function fixture(t) {
  const server=await startOperationsPreview(0,undefined,()=>now);
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const origin='http://127.0.0.1:'+server.address().port;
  return async (body=null,actor=manager,key=randomUUID(),route='contracts')=>{
    const res=await fetch(origin+'/api/preview/operations/'+route,{method:body?'POST':'GET',headers:{origin,
      'Content-Type':'application/json','X-Demo-Actor':actor,'Idempotency-Key':key},
      body:body?JSON.stringify(body):undefined});
    const data=await res.json();
    assert.equal(res.headers.get('cache-control'),'no-store');
    assert.ok(data.requestId);
    if(!res.ok) assert.deepEqual(Object.keys(data).sort(),['code','requestId']);
    return {status:res.status,...data};
  };
}
async function submit(call,state,values,site=1) {
  const saved=await call(change(state,'save',values,site));
  assert.equal(row(saved,site).draft.state,'Draft');
  const review=await call(change(saved,'submit',null,site));
  assert.equal(row(review,site).draft.state,'Review');
  return review;
}

test('SEC-008 amendment preserves historical versions, incident target and published weeks',async t=>{
  const call=await fixture(t),start=await call(),original=row(start);
  assert.deepEqual(original.reports.map(r=>[r.version,r.metrics.at(-1).target]),[[2,'≤ 5 min'],[1,'≤ 10 min']]);
  const review=await submit(call,start,amendment(start));
  assert.deepEqual(row(review).versions,original.versions);
  const out=await call(change(review,'approve'),admin);
  const {versions,reports,history}=row(out);
  assert.deepEqual(reports,original.reports);
  assert.deepEqual(versions.map(v=>[v.version,v.end,v.minutes,v.guardRate]),
    [[1,'2026-12-06',10,14500],[2,'2026-12-17',5,14500],[3,'2027-12-31',3,14990]]);
  assert.equal(versions[1].until,'2027-12-31');
  assert.equal(history[0].before.submittedBy,manager);
  assert.equal(history[0].actor,admin);
  assert.deepEqual(history[0].approved,out.receipt.approved);
  assert.equal(row(out).draft,null);
});

test('SEC-008 client grants filter terms, rates, reports, proposals and company boundaries',async t=>{
  const call=await fixture(t),start=await call(),review=await submit(call,start,amendment(start));
  const client=await call(null,'client-a'),other=await call(null,'client-b');
  assert.deepEqual(client.records.map(r=>r.site),[1,2]);
  assert.deepEqual(other.records.map(r=>r.site),[4]);
  assert.deepEqual(client.customers,[]);
  assert.doesNotMatch(JSON.stringify(client),/guardRate|patrolRate|draft|history|submittedBy|PRIVATE_|@example|Bay Logistics/);
  assert.doesNotMatch(JSON.stringify(row(client,2)),/minutes|acknowledgement/i);
  assert.doesNotMatch(JSON.stringify(await call(null,'crm-B-account_manager')),/SVC-201|Acacia Properties/);
  for(const who of ['client-a',manager,'crm-B-company_admin','revoked']) {
    assert.equal((await call(change(review,'approve'),who)).code,'UNAVAILABLE');
  }
  const foreign=await call(null,'crm-B-company_admin');
  assert.equal((await call({...change(review,'approve'),org:foreign.org},foreign.actor)).status,403);
  assert.equal((await call(change(review,'discard'))).code,'TRANSITION');
  assert.equal((await call(change(review,'save',amendment(start)))).code,'TRANSITION');
});

test('SEC-008 return, revise, approve and replay preserve one trace and reject stale actions',async t=>{
  const call=await fixture(t),start=await call(),terms=amendment(start);
  const review=await submit(call,start,terms);
  const returned=await call(change(review,'return'),admin);
  assert.equal(row(returned).draft.state,'Draft');
  const revised=await submit(call,returned,{...terms,minutes:4});
  const cmd=change(revised,'approve'),key=randomUUID();
  const [first,second]=await Promise.all([call(cmd,admin,key),call(cmd,admin,key)]);
  assert.deepEqual(first.receipt,second.receipt);
  assert.notEqual(first.replay,second.replay);
  assert.equal(row(second).history.length,6);
  assert.equal(row(second).versions.at(-1).minutes,4);
  assert.equal((await call(cmd,admin)).code,'STALE');
  assert.equal((await call({...cmd,op:'return'},admin,key)).code,'KEY_CONFLICT');
  assert.equal((await call({...cmd,shiftId:randomUUID()},admin,key)).code,'SHIFT_CHANGED');
});

test('SEC-008 invalid periods, expired amendments, rates and wrong customers are refused',async t=>{
  const call=await fixture(t),state=await call(),terms=amendment(state);
  for(const [changes,code] of [
    [{from:'2026-12-17'},'DATES'],[{from:'2027-02-29'},'DATES'],[{until:'2026-12-19'},'AMEND_DATES'],
    [{kind:'Renewal'},'OVERLAP'],[{kind:'Termination',until:'2027-01-01'},'END_DATES'],
    [{guardRate:0},'LIMITS'],[{patrolRate:0.5},'LIMITS'],[{coverage:101},'LIMITS'],[{minutes:0},'LIMITS'],
    [{customerId:state.customers[1].id},'UNAVAILABLE'],[{version:3},'INVALID_COMMAND']
  ]) assert.equal((await call(change(state,'save',{...terms,...changes}))).code,code);
  assert.equal((await call(change(state,'save',terms,3))).code,'AMEND_DATES');
  assert.equal(row(await call()).history.length,0);
});

test('SEC-008 new contract enters the matching customer directory only on approval',async t=>{
  const call=await fixture(t),state=await call(),terms={...amendment(state),kind:'New'};
  const owners=async()=> (await call(null,manager,randomUUID(),'customers')).customers
    .filter(c=>c.sites.some(s=>s.number==='SVC-206')).map(c=>c.id);
  assert.equal((await call(change(state,'save',{...terms,customerId:state.customers[2].id},6))).code,'CUSTOMER_CHANGED');
  const review=await submit(call,state,terms,6);
  assert.deepEqual(await owners(),[]);
  assert.deepEqual(row(review,6).versions,[]);
  const out=await call(change(review,'approve',null,6),admin);
  assert.equal(row(out,6).versions[0].version,1);
  assert.deepEqual(await owners(),[terms.customerId]);
  assert.equal(row(await call(null,'client-a'),6),undefined);
});

test('SEC-008 expired renewal preserves the gap and early termination ends after the last SAST day',async t=>{
  const call=await fixture(t),state=await call(),terms={...amendment(state),kind:'Renewal'};
  const review=await submit(call,state,terms,3);
  const renewed=await call(change(review,'approve',null,3),admin);
  assert.equal(row(renewed,3).versions[1].end,'2026-12-14');
  assert.equal(row(await call(null,'client-a'),3),undefined);
  const end=await submit(call,renewed,{...terms,kind:'Termination',from:'2026-12-19',until:'2026-12-24'},3);
  const out=await call(change(end,'approve',null,3),admin);
  const c={state:'approved',from:'2026-01-01',until:'2026-12-24',versions:row(out,3).versions};
  assert.equal(termsOn(c,'2026-12-16'),undefined);
  assert.equal(termsOn(c,'2026-12-18').version,3);
  assert.equal(termsOn(c,serviceDate(Date.parse('2026-12-24T21:59:59Z'))).version,4);
  assert.equal(termsOn(c,serviceDate(Date.parse('2026-12-24T22:00:00Z'))),undefined);
});

test('SEC-008 approval checks fresh scope, current customer and day before applying a pending draft',async()=>{
  const directory=customerExample(),db=portalExample(),shift={...example(),shiftId:randomUUID(),customerActors:[]};
  let time=now;
  const handler=contractsPreview(shift,async req=>({input:req.body}),()=>time,db,directory);
  const call=(body=null,id=manager)=>handler({method:body?'POST':'GET',body,
    headers:{'x-demo-actor':id,'idempotency-key':randomUUID()}},(status,data)=>structuredClone({status,...data}));
  const state=await call(),review=await submit(call,state,amendment(state)),cmd=change(review,'approve');
  const reviewer=directory[0].actors[1],owner=directory[0].rows[0];
  reviewer.revoked=true;
  assert.equal((await call(cmd,admin)).status,403);
  reviewer.revoked=false;
  time+=86400000;
  assert.equal((await call(cmd,admin)).code,'DATES');
  time=now;
  owner.version++;
  assert.equal((await call(cmd,admin)).code,'CUSTOMER_CHANGED');
  const returned=await call(change(review,'return'),admin);
  assert.equal(row(await call(change(returned,'discard'))).draft,null);
  assert.equal(db.contracts[0].versions.length,2);
});

test('SEC-008 a pending incident keeps the SLA on its occurrence date across a midweek change',()=>{
  const db=portalExample(),c=db.contracts[0],opened='2026-12-09';
  const agreed=termsOn(c,opened);
  c.versions.push({from:'2026-12-10',version:3,minutes:2});
  assert.deepEqual(termsOn(c,opened).minutes,agreed.minutes);
  assert.equal(termsOn(c,'2026-12-10').minutes,2);
  assert.equal(publication(db,c,'2026-12-07'),undefined);
  c.state='draft';
  assert.equal(termsOn(c,opened),undefined);
});
