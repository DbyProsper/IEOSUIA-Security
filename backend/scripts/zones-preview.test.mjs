import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {startOperationsPreview} from './operations-preview.mjs';
import {operationsManagers} from './posts-preview.mjs';
import {checkZone,zonesPreview} from './zones-preview.mjs';

const now=Date.UTC(2026,11,17,10);
const supervisor='zone-supervisor-A';
const command=(m,op,values=null)=>({op,values,org:m.org,shiftId:m.shiftId,site:m.sites[0].site,revision:m.sites[0].revision});
const save=(m,radius=180)=>command(m,'save',{...m.sites[0].anchor,radius});
const check=(m,sample='far')=>command(m,'check',{sample});

async function fixture(t) {
  const server=await startOperationsPreview(0,undefined,()=>now);
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const origin='http://127.0.0.1:'+server.address().port;
  async function call(body=null,actor='ops-A',route='zones',key=randomUUID()) {
    const res=await fetch(origin+'/api/preview/operations/'+route,{method:body?'POST':'GET',
      headers:{origin,'Content-Type':'application/json','X-Demo-Actor':actor,'Idempotency-Key':key},
      body:body?JSON.stringify(body):undefined});
    assert.equal(res.headers.get('cache-control'),'no-store');
    const data=await res.json();
    assert.ok(data.requestId);
    if(!res.ok) assert.deepEqual(Object.keys(data).sort(),['code','requestId']);
    return {status:res.status,...data};
  }
  return {call,start:await call()};
}

test('SEC-010 reads and changes require the assigned site, company and role',async t=>{
  const {call,start}=await fixture(t);
  assert.deepEqual(start.sites.map(s=>s.site),[1,2]);
  assert.deepEqual((await call(null,'ops-B')).sites.map(s=>s.site),[4]);
  assert.equal((await call(null,'crm-A-company_admin')).status,403);
  assert.equal((await call({...check(start),site:3})).status,403);
  assert.equal((await call({...check(start),org:'B'})).status,403);
  assert.equal((await call(check(start),'zone-supervisor-B')).status,403);
  assert.equal((await call(save(start),supervisor)).status,403);
  assert.equal((await call(command(start,'verify'))).status,403);
  assert.deepEqual((await call()).sites,start.sites);
});

test('SEC-010 validates numeric geometry, distance from site and sample inputs before writing',async t=>{
  const {call,start}=await fixture(t);
  const values=save(start).values;
  for(const change of [{lat:91},{lng:-181},{lat:null},{lng:'28.042'},{lat:values.lat+0.002},
    {radius:0},{radius:9},{radius:301},{radius:10.5},{radius:'100'},{accuracy:2}]) {
    assert.equal((await call(command(start,'save',{...values,...change}))).code,'GEOMETRY');
  }
  for(const v of [{sample:'far',lat:0},{sample:'constructor'},{sample:['near']},null]) {
    assert.equal((await call(command(start,'check',v))).code,'INVALID_COMMAND');
  }
  assert.deepEqual((await call()).sites,start.sites);
  let m=await call(save(start,10));
  assert.equal(m.sites[0].draft.radius,10);
  m=await call(save(m,300));
  assert.equal(m.sites[0].draft.radius,300);
  assert.equal((await call(command(m,'discard'))).sites[0].draft,null);
});

test('SEC-010 outside flags survive uncertainty, and suspect samples cannot pass silently',async t=>{
  const {call,start}=await fixture(t);
  let m=start;
  for(const [sample,metres,outcome,reason] of [
    ['near',35,'Inside zone'],['edge',100,'Uncertain','Accuracy overlaps boundary'],
    ['far',160,'Outside zone'],['stale',35,'Uncertain','Stale or future time'],
    ['poor',35,'Uncertain','Poor accuracy'],['outlier',2500,'Outside zone','Possible outlier']]) {
    m=await call(check(m,sample),supervisor);
    const c=m.receipt.check;
    assert.equal(c.metres,metres);
    assert.equal(c.outcome,outcome);
    assert.equal(c.outside,metres>100);
    if(reason) assert.ok(c.reasons.includes(reason));
    assert.deepEqual(m.sites[0].history[0],m.receipt);
  }
  assert.equal(m.sites[1].history.length,0);
});

test('SEC-010 distance calculations handle longitude wrap, reading quality and clock edges',()=>{
  const z={lat:0,lng:179.9995,radius:110};
  const r={lat:0,lng:-179.9995,accuracy:5,at:now};
  const result=checkZone(z,r,now);
  assert.equal(result.metres,111.19);
  assert.equal(result.outside,true);
  assert.deepEqual(result.reasons,['Accuracy overlaps boundary']);
  for(const at of [now+1,now-120000]) {
    assert.equal(checkZone(z,{...r,lng:z.lng,at},now).outcome,'Uncertain');
  }
  for(const change of [{accuracy:0},{accuracy:NaN},{lat:Infinity},{at:'now'}]) {
    assert.equal(checkZone(z,{...r,...change},now),null);
  }
});

test('SEC-010 verified publication preserves prior decisions and retirement stops checks',async t=>{
  const {call,start}=await fixture(t);
  let m=await call(save(start));
  assert.equal((await call(command(m,'publish'))).code,'TRANSITION');
  assert.equal((await call(command(m,'retire'))).code,'TRANSITION');
  m=await call(command(m,'verify'),supervisor);
  assert.equal(m.sites[0].draft.verifiedBy,supervisor);
  assert.equal((await call(save(m))).code,'TRANSITION');
  assert.equal((await call(command(m,'publish'),supervisor)).status,403);
  m=await call(check(m));
  const prior=m.receipt;
  assert.equal(prior.check.outside,true);
  m=await call(command(m,'publish'));
  assert.equal(m.receipt.retired.state,'Retired');
  assert.equal(m.receipt.retired.version,1);
  assert.equal(m.sites[0].draft,null);
  m=await call(check(m));
  assert.equal(m.receipt.check.version,2);
  assert.equal(m.receipt.check.outcome,'Inside zone');
  assert.deepEqual(m.sites[0].history[2],prior);
  m=await call(command(m,'retire'));
  assert.equal(m.sites[0].active,null);
  assert.equal((await call(check(m))).code,'NO_ZONE');
  assert.equal((await call(save(m))).sites[0].draft.version,3);
});

test('SEC-010 exact replay, key conflicts and stale clients cannot duplicate history',async t=>{
  const {call,start}=await fixture(t);
  const key=randomUUID(),send=body=>call(body,'ops-A','zones',key);
  const first=await send(check(start));
  const retry=await send(check(start));
  assert.equal(retry.replay,true);
  assert.deepEqual(first.receipt,retry.receipt);
  assert.equal((await send(check(start,'near'))).code,'KEY_CONFLICT');
  assert.equal((await call(save(start))).code,'STALE');
  assert.equal((await call({...save(first),shiftId:'old'})).code,'SHIFT_CHANGED');
  assert.equal((await call()).sites[0].history.length,1);
});

test('SEC-010 map outages preserve evaluation while withdrawn consent blocks reads, replay and edits',async t=>{
  const {call,start}=await fixture(t);
  const maps=(version,sample)=>call({shiftId:start.shiftId,id:1,version,sample},'operator-A','maps');
  assert.equal(start.sites[0].mapAvailable,true);
  assert.equal((await maps(1,'outage')).status,200);
  const key=randomUUID(),send=()=>call(check(start),'ops-A','zones',key);
  const checked=await send();
  assert.equal(checked.sites[0].mapAvailable,false);
  assert.equal(checked.receipt.check.outside,true);
  assert.equal((await maps(2,'withdraw')).status,200);
  assert.equal((await send()).status,403);
  assert.equal((await call(save(checked))).status,403);
  const hidden=(await call(null,supervisor)).sites[0];
  assert.equal(hidden.consent,false);
  assert.deepEqual(Object.keys(hidden).sort(),['consent','name','revision','site']);
  assert.equal((await maps(3,'restore')).status,200);
  assert.deepEqual((await call()).sites[0].history,[checked.receipt]);
});

test('SEC-010 rechecks duty, revocation and site state on every request',async()=>{
  const managers=operationsManagers(),register=[{site:1,org:'A',name:'Demo'}];
  const handler=zonesPreview({shiftId:'demo'},null,()=>now,register,managers,
    {rows:[{id:1,org:'A',consent:true}]});
  const read=()=>handler({method:'GET',headers:{'x-demo-actor':'ops-A'}},(status,data)=>({status,...data}));
  assert.equal((await read()).sites.length,1);
  managers[0].onDuty=false;
  assert.equal((await read()).status,403);
  managers[0].onDuty=true;
  managers[0].revoked=true;
  assert.equal((await read()).status,403);
  managers[0].revoked=false;
  register[0].archived=true;
  assert.deepEqual((await read()).sites,[]);
});
