import test from 'node:test';
import assert from 'node:assert/strict';
import {portalExample,startClientPreview} from './client-portal-preview.mjs';

const menu='/api/preview/client-portal';
const path='/api/preview/client-reports/';
const site=path+'1/2026-12-07', old=path+'1/2026-11-30';
const event=site+'/events/IR-101', file=event+'/files/F-1';
async function setup(t,beforeRead,storage) {
  const db=portalExample();
  let now=Date.parse('2026-12-16T12:00:00Z');
  const server=await startClientPreview(0,{db,clock:()=>now,beforeRead,storage});
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const url='http://127.0.0.1:'+server.address().port;
  async function get(resource,actor='client-a',method='GET') {
    const res=await fetch(url+resource,{headers:actor?{'X-Demo-Actor':actor}:{},method});
    assert.equal(res.headers.get('cache-control'),'no-store');
    assert.ok(res.headers.get('x-request-id'));
    const body=await res.text();
    assert.doesNotMatch(body,/PRIVATE_|guard|latitude|longitude|\.jpg/i);
    return {body,status:res.status,attachment:res.headers.get('content-disposition')};
  }
  async function data(...args) {
    const result=await get(...args);
    assert.equal(result.status,200);
    return JSON.parse(result.body);
  }
  async function denied(...args) {
    const res=await get(...args);
    assert.equal(res.status,403);
    assert.equal(res.attachment,null);
    const {code,requestId,...rest}=JSON.parse(res.body);
    assert.ok(requestId);
    assert.equal(code,'ACCESS_UNAVAILABLE');
    assert.deepEqual(rest,{});
  }
  return {db,data,get,denied,at:value=>now=Date.parse(value)};
}
test('SEC-040 scopes contracted sites, manager links and active actors',async t=>{
  const {data,denied}=await setup(t);
  assert.deepEqual((await data(menu)).sites.map(s=>s.site),[1,2]);
  assert.deepEqual((await data(menu,'client-b')).sites.map(s=>s.site),[4]);
  assert.deepEqual((await data(menu,'manager')).sites.map(s=>s.site),[2]);
  assert.deepEqual((await data(menu,'expired')).sites,[]);
  for(const actor of ['invited','suspended','revoked','unknown','', 'toString']) {
    await denied(menu,actor);
    await denied(site,actor);
  }
  await denied(site,'manager');
});
test('SEC-040 foreign sites, same-company clients and mismatched events stay unavailable',async t=>{
  const {db,denied,data}=await setup(t);
  db.actors.get('client-a').sites.push(4,5);
  const other=path+'4/2026-12-07/events/IR-401';
  assert.equal((await data(other,'client-b')).event.title,'Warehouse lighting restored');
  for(const url of [other,other+'/files/F-1',site+'/events/IR-401',path+'5/2026-12-07',path+'4/2026-12-07/export']) await denied(url);
  for(const url of [site,event,file,site+'/export']) await denied(url,'client-b');
});
test('SEC-040 approved evidence only, including attachment and parent checks',async t=>{
  const {get,data,denied,db}=await setup(t);
  assert.deepEqual((await data(event)).event.files,['F-1']);
  assert.equal((await data(site)).report.events.length,2);
  const receipt=await get(file);
  assert.match(receipt.attachment,/attachment/);
  assert.match(receipt.body,/confirmed the repair/);
  await denied(event+'/files/F-2');
  await denied(site+'/events/IR-900');
  await denied(site+'/events/PR-102/files/F-1');
  db.events[0].approved=false;
  await denied(file);
  assert.equal((await data(site)).report.metrics[2].met,null);
  assert.doesNotMatch((await get(site+'/export')).body,/IR-101/);
});
test('SEC-040 historical SLA targets, coverage gaps and scoped report download',async t=>{
  const {data,get}=await setup(t);
  const report=(await data(site)).report;
  assert.deepEqual(report.metrics.map(m=>m.value),['92.9%','96.4%','7 min']);
  assert.deepEqual(report.metrics.map(m=>m.met),[false,true,false]);
  assert.deepEqual((await data(old)).report.metrics.map(m=>m.met),[true,true,true]);
  assert.equal(report.shifts.filter(s=>!s.night).length,1);
  const result=await get(old+'/export');
  assert.match(result.attachment,/2026-11-30/);
  assert.match(result.body,/SLA v1/);
  assert.match(result.body,/IR-101/);
  assert.doesNotMatch(result.body,/IR-401|Westgate|2026-12-07|Alder/);
});
test('SEC-040 restricted evidence grants and unpublished reporting weeks',async t=>{
  const {data,denied,db}=await setup(t);
  const alder=path+'2/2026-12-07';
  const {report}=await data(alder,'manager');
  assert.equal(report.metrics.length,2);
  assert.deepEqual(report.events.map(e=>e.kind),['Patrol']);
  assert.equal(report.exportable,false);
  await denied(alder+'/export');
  await denied(alder+'/events/IR-201');
  assert.equal((await data(path+'2/2026-11-30')).report,undefined);
  db.releases[0].approved=false;
  assert.equal((await data(site)).report,undefined);
  await denied(event);
  await denied(file);
  await denied(site+'/export');
});
test('SEC-040 inclusive SAST expiry and future contract deny every subsequent read',async t=>{
  const {at,db,denied,data}=await setup(t);
  db.contracts[0].until='2026-12-16';
  at('2026-12-16T21:59:59.999Z');
  assert.equal((await data(site)).site,1);
  at('2026-12-16T22:00:00Z');
  for(const url of [site,event,file,site+'/export']) await denied(url);
  db.contracts[0].until='2027-12-31';
  db.contracts[0].from='2027-01-01';
  await denied(site);
});
test('SEC-040 delayed report checks current rights after actor context switch',async t=>{
  const start=Promise.withResolvers(),wait=Promise.withResolvers();
  const {db,denied,data}=await setup(t,async url=>{if(url===site) {start.resolve();await wait.promise;}});
  const pending=denied(site);
  await start.promise;
  try {
    db.actors.get('client-a').client='B';
    assert.equal((await data(path+'4/2026-12-07','client-b')).client,'B');
  } finally {wait.resolve();}
  await pending;
});
test('SEC-040 client origin does not serve operations, unapproved filters or write routes',async t=>{
  const {get}=await setup(t);
  for(const url of ['/api/preview/operations','/example.cjs',site+'?site=4',file+'/raw','/workspace.js']) {
    assert.equal((await get(url)).status,404);
  }
  assert.equal((await get(site,'client-a','POST')).status,405);
});
test('SEC-040 failed read returns a safe correlated error',async t=>{
  const {get}=await setup(t,()=>{throw new Error('PRIVATE_FAILURE');});
  const response=await get(site);
  assert.equal(response.status,503);
  assert.equal(JSON.parse(response.body).code,'PREVIEW_UNAVAILABLE');
});

test('SEC-040 portal withholds a committed report if the client loses access during save',async t=>{
  let committed=false;
  const {db,denied}=await setup(t,null,{
    run:(_req,_error,serve)=>serve(),
    open:(_org,_scope,publish)=>async event=>{
      publish(event);
      committed=true;
      db.actors.get('client-a').sites=[];
      return true;
    }
  });
  await denied(site);
  assert.equal(committed,true);
});
