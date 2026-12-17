import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {startOperationsPreview} from './operations-preview.mjs';
import {siteDetails} from '../../web/public/operations/posts.js';

const admin='crm-A-company_admin',account='crm-A-account_manager';
const row=(model,site=1)=>model.sites.find(s=>s.site===site);
const cmd=(m,op,values,site=1)=>({org:m.org,shiftId:m.shiftId,site,version:site?row(m,site).version:0,op,values});
const siteRequest=m=>cmd(m,'site',{name:'Demo Park',area:'East',customerId:m.customers[0].id,customerVersion:m.customers[0].version},0);
const draft=(s,code='east-01')=>({buildingId:s.buildings[0].id,code,name:'East lobby',instructions:'Use <register> for visitors'});
async function fixture(t) {
  let now=Date.parse('2026-12-17T10:00:00Z');
  const server=await startOperationsPreview(0,undefined,()=>now);
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const origin='http://127.0.0.1:'+server.address().port;
  async function call(body=null,actor=admin,route='posts',key=randomUUID()) {
    const res=await fetch(origin+'/api/preview/operations/'+route,{method:body?'POST':'GET',
      headers:{origin,'Content-Type':'application/json','X-Demo-Actor':actor,'Idempotency-Key':key},
      body:body?JSON.stringify(body):undefined});
    assert.equal(res.headers.get('cache-control'),'no-store');
    const data=await res.json();
    assert.ok(data.requestId);
    if(!res.ok) assert.deepEqual(Object.keys(data).sort(),['code','requestId']);
    return {status:res.status,...data};
  }
  return {call,start:await call(),advance:()=>{now+=86400000;}};
}

test('SEC-009 company and assigned-site boundaries cover reads, writes and customer selection',async t=>{
  const {call,start}=await fixture(t);
  const other=await call(null,'crm-B-company_admin'),limited=await call(null,'ops-A');
  assert.deepEqual(other.sites.map(s=>s.site),[4]);
  assert.deepEqual(limited.sites.map(s=>s.site),[1,2]);
  assert.deepEqual(limited.customers,[]);
  for(const id of [account,'client-a','unknown']) assert.equal((await call(null,id)).status,403);
  for(const body of [siteRequest(start),cmd(start,'building',{name:'East'},3),cmd(start,'siteState',{state:'Suspended'})])
    assert.equal((await call(body,'ops-A')).status,403);
  const create=siteRequest(start);
  create.values.customerId=other.customers[0].id;
  assert.equal((await call(create)).status,403);
  assert.equal((await call({...cmd(other,'building',{name:'West'},4),org:'A'})).status,403);
  assert.equal((await call(cmd(start,'post',draft(row(start,2))))).status,403);
  assert.equal((await call(cmd(start,'move',{postId:row(start,2).posts[0].id,buildingId:row(start).buildings[0].id}))).status,403);
  assert.deepEqual((await call()).sites,start.sites);
});

test('SEC-009 active shift, patrol and entrance references block moves and suspension',async t=>{
  const {call,start}=await fixture(t),s=row(start);
  assert.deepEqual(s.posts[0].refs,['6 guards on duty','North perimeter · In progress','Visitor access point']);
  assert.deepEqual(s.posts[1].refs,['Visitor access point']);
  for(const p of s.posts) {
    const buildingId=s.buildings.find(b=>b.id!==p.buildingId).id;
    assert.equal((await call(cmd(start,'move',{postId:p.id,buildingId}))).code,'IN_USE');
    assert.equal((await call(cmd(start,'postState',{postId:p.id,state:'Suspended'}))).code,'IN_USE');
  }
  assert.equal((await call(cmd(start,'siteState',{state:'Suspended'}))).code,'IN_USE');
  assert.equal((await call(cmd(start,'siteState',{state:'Archived'}))).code,'TRANSITION');
  assert.deepEqual(row(await call()),s);
});

test('SEC-009 post lifecycle and same-site moves preserve original snapshots and reject duplicate codes',async t=>{
  const {call,start}=await fixture(t);
  const act=body=>call(body,'ops-A');
  let m=await act(cmd(start,'building',{name:'East wing'}));
  const buildingId=m.receipt.after.id;
  m=await act(cmd(m,'post',draft(row(m))));
  const postId=m.receipt.after.id;
  assert.equal(m.receipt.after.code,'EAST-01');
  assert.equal((await act(cmd(m,'post',draft(row(m),'East-01')))).code,'DUPLICATE');
  assert.equal((await act(cmd(m,'move',{postId,buildingId:row(m,2).buildings[0].id}))).status,403);
  m=await act(cmd(m,'move',{postId,buildingId}));
  assert.equal(m.receipt.before.buildingId,row(start).buildings[0].id);
  for(const state of ['Active','Suspended','Active','Suspended','Archived']) {
    m=await act(cmd(m,'postState',{postId,state}));
    assert.equal(m.receipt.after.state,state);
  }
  const history=row(await call()).history;
  assert.deepEqual(history.map(h=>h.version),[9,8,7,6,5,4,3,2]);
  assert.ok(history.every(h=>h.actor==='ops-A'));
  assert.equal(history.at(-2).after.state,'Draft');
  assert.equal(history.at(-2).after.buildingId,row(start).buildings[0].id);
  assert.equal((await act(cmd(m,'move',{postId,buildingId}))).code,'ARCHIVED');
});

test('SEC-009 stale writes, shift mismatch, replay and key reuse',async t=>{
  const {call,start}=await fixture(t),key=randomUUID(),body=cmd(start,'post',draft(row(start)));
  const first=await call(body,admin,'posts',key);
  const replay=await call(body,admin,'posts',key);
  assert.ok(replay.replay);
  assert.deepEqual(replay.receipt,first.receipt);
  assert.equal((await call(body)).code,'STALE');
  assert.equal((await call({...body,shiftId:'old'})).code,'SHIFT_CHANGED');
  body.values.code='WEST';
  assert.equal((await call(body,admin,'posts',key)).code,'KEY_CONFLICT');
  assert.equal(row(await call()).history.length,1);
});

test('SEC-009 contact consent and current customer or contract status govern activation',async t=>{
  const {call,start}=await fixture(t);
  assert.deepEqual(row(start).contacts,[{name:'Nandi Demo',role:'Escalation'}]);
  for(const site of [3,6,1]) {
    const m=await call(cmd(start,'post',draft(row(start,site)),site));
    if(site===1) {
      const owner=start.customers[0];
      const out=await call({org:'A',shiftId:start.shiftId,op:'update',customerId:owner.id,version:owner.version,
        values:{name:owner.name,stage:'Inactive'}},account,'customers');
      assert.equal(out.status,200);
      assert.deepEqual(row(await call()).contacts,[]);
      assert.equal((await call(siteRequest(start))).code,'CUSTOMER_CHANGED');
    }
    assert.equal((await call(cmd(m,'postState',{postId:m.receipt.after.id,state:'Active'},site))).code,'COVERAGE');
  }
});

test('SEC-009 new site shares SEC-008 draft, approval and future effective date',async t=>{
  const {call,start,advance}=await fixture(t);
  let m=await call(siteRequest(start));
  const site=m.receipt.site,number=row(m,site).number;
  assert.equal(row(m,site).shiftSite,false);
  assert.equal((await call(siteRequest(start))).code,'DUPLICATE');
  const values={kind:'New',customerId:m.customers[0].id,from:'2026-12-18',until:'2027-12-01',
    minutes:5,patrols:98,coverage:94,guardRate:17000,patrolRate:12000};
  const contract=(op,revision,terms=null)=>call({op,org:m.org,shiftId:m.shiftId,number,revision,values:terms},
    op==='approve'?admin:account,'contracts');
  assert.equal((await contract('save',1,values)).status,200);
  assert.equal((await call(cmd(m,'siteState',{state:'Archived'},site))).code,'IN_USE');
  assert.equal((await contract('submit',2)).status,200);
  assert.equal((await contract('approve',3)).status,200);
  assert.equal((await call(cmd(m,'siteState',{state:'Active'},site))).code,'COVERAGE');
  advance();
  m=await call(cmd(m,'siteState',{state:'Active'},site));
  assert.equal(row(m,site).covered,true);
  m=await call(cmd(m,'building',{name:'West'},site));
  m=await call(cmd(m,'post',draft(row(m,site)),site));
  const postId=m.receipt.after.id;
  m=await call(cmd(m,'postState',{state:'Active',postId},site));
  assert.equal((await call(cmd(m,'siteState',{state:'Suspended'},site))).code,'IN_USE');
  m=await call(cmd(m,'postState',{state:'Suspended',postId},site));
  m=await call(cmd(m,'postState',{state:'Archived',postId},site));
  m=await call(cmd(m,'siteState',{state:'Suspended'},site));
  assert.equal((await call(cmd(m,'siteState',{state:'Archived'},site))).code,'IN_USE');
  assert.equal((await call(cmd(m,'siteState',{state:'Active'},site))).status,200);
});

test('SEC-009 archived site rejects new posts and contracts and preserves its history',async t=>{
  const {call,start}=await fixture(t);
  let m=await call(siteRequest(start));
  const site=m.receipt.site,number=row(m,site).number;
  m=await call(cmd(m,'building',{name:'South'},site));
  m=await call(cmd(m,'post',draft(row(m,site)),site));
  assert.equal((await call(cmd(m,'siteState',{state:'Archived'},site))).code,'IN_USE');
  m=await call(cmd(m,'postState',{postId:m.receipt.after.id,state:'Archived'},site));
  m=await call(cmd(m,'siteState',{state:'Archived'},site));
  assert.equal((await call(cmd(m,'building',{name:'New'},site))).code,'ARCHIVED');
  const r=(await call(null,account,'contracts')).records.find(r=>r.number===number);
  assert.ok(r.archived);
  const values={kind:'New',customerId:r.customerId,from:'2026-12-18',until:'2027-12-31',
    minutes:3,coverage:95,patrols:80,guardRate:15000,patrolRate:17000};
  assert.equal((await call({op:'save',org:m.org,shiftId:m.shiftId,number,revision:r.revision,values},account,'contracts')).code,'SITE_ARCHIVED');
  assert.equal(row(await call(),site).history.length,5);
});

test('SEC-009 invalid fields fail closed and rendered instructions are escaped',async t=>{
  const {call,start}=await fixture(t);
  for(const values of [{link:'main'},{code:'!'},{name:'<tag>'},{instructions:' '},{instructions:'x'.repeat(181)}])
    assert.equal((await call(cmd(start,'post',{...draft(row(start)),...values}))).status,400);
  const m=await call(cmd(start,'post',draft(row(start))));
  const html=siteDetails(row(m),true,str=>str.replaceAll('<','&lt;').replaceAll('>','&gt;'));
  assert.match(html,/Use &lt;register&gt; for visitors/);
  assert.match(html,/href="#contracts\/SVC-201"/);
  assert.equal(html.match(/data-action="move"/g).length,1);
  assert.doesNotMatch(siteDetails(row(start),false,String),/data-action="move"|#contracts|#customers/);
});
