import test from 'node:test';
import assert from 'node:assert/strict';
import {siteClientExample} from './site-client-demo.mjs';
import {startClientPreview} from './client-portal-preview.mjs';

const report='/api/preview/client-reports/';
const north=report+'1/2026-12-07',alder=report+'2/2026-12-07',west=report+'4/2026-12-07';
const book='/events/OB-01-0001',incident='/events/IR-101',file=incident+'/files/F-1';
const minute='/sla/minutes';
async function setup(t,beforeRead) {
  const db=await siteClientExample();
  const server=await startClientPreview(0,{db,clock:()=>Date.parse('2026-12-20T12:00:00Z'),beforeRead});
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  async function get(path,actor='client-a',status=200) {
    const res=await fetch('http://127.0.0.1:'+server.address().port+path,{headers:{'X-Demo-Actor':actor}});
    const text=await res.text();
    assert.equal(res.status,status,path);
    assert.equal(res.headers.get('cache-control'),'no-store');
    assert.ok(res.headers.get('x-request-id'));
    assert.doesNotMatch(text,/PRIVATE_|supervisor|operator-|author|latitude|longitude|\.jpg|INC-10|EV-|guardRate|patrolRate/i);
    if(status===403) {
      assert.deepEqual(JSON.parse(text),{code:'ACCESS_UNAVAILABLE',requestId:res.headers.get('x-request-id')});
      assert.equal(res.headers.get('content-disposition'),null);
    }
    return res.headers.get('content-type').startsWith('application/json')?JSON.parse(text):text;
  }
  return {db,get,deny:(path,actor)=>get(path,actor,403)};
}

test('SEC-040 rechecks the effective terms and reconciles only approved weekly evidence',async t=>{
  const {get}=await setup(t);
  const {report}=await get(north);
  for(const metric of report.metrics) {
    const {evidence}=await get(north+'/sla/'+metric.key);
    assert.deepEqual(evidence.metric,metric);
    assert.equal(evidence.version,2);
    const {rows}=evidence;
    if(metric.key==='coverage') {
      assert.equal(rows.length,7);
      assert.deepEqual(rows.filter(r=>!r.night),[{date:'2026-12-09',day:true,night:false}]);
      assert.equal(rows.reduce((n,r)=>n+r.day+r.night,0),13);
    } else if(metric.key==='patrols') {
      assert.deepEqual(rows.filter(r=>r.completed<r.planned),[{date:'2026-12-11',completed:3,planned:4}]);
      assert.equal(rows.reduce((n,r)=>n+r.completed,0),27);
    } else assert.deepEqual(rows,[{id:'IR-101',at:'2026-12-12T14:10:00+02:00',minutes:7,lateBy:2}]);
  }
  const {evidence}=await get(north.replace('12-07','11-30')+minute);
  assert.equal(evidence.version,1);
  assert.equal(evidence.end,'2026-12-06');
  assert.equal(evidence.rows[0].lateBy,0);
  assert.equal(evidence.metric.met,true);
});

test('SEC-040 occurrence summary is separately approved and corrections withdraw the old summary',async t=>{
  const {get,deny,db}=await setup(t);
  const {event}=await get(north+book);
  assert.equal(event.kind,'Occurrence');
  assert.deepEqual(event.files,[]);
  assert.match(await get(north+'/export'),/OB-01-0001/);
  await deny(north+book+'/files/F-1');
  await deny(north+'/events/OB-01-0002');
  const row=db.events.find(e=>e.id===event.id && e.week==='2026-12-07');
  row.approved=false;
  await deny(north+book);
  row.approved=true;
  db.sources.get(row).entries.push({correctionOf:row.id,text:'PRIVATE_CORRECTION'});
  await deny(north+book);
  assert.doesNotMatch(await get(north+'/export'),/OB-01-0001/);
  assert.equal((await get(north.replace('12-07','11-30')+book)).event.id,event.id);
});

test('SEC-040 witnessed closure alone is insufficient and changed source blocks incident and files',async t=>{
  const {get,deny,db}=await setup(t);
  assert.equal((await get(north+incident)).event.closedAt,'2026-12-12T13:10:00.000Z');
  assert.match(await get(north+file),/confirmed the repair/);
  const row=db.events.find(e=>e.id==='IR-101');
  const {record}=db.sources.get(row);
  row.approved=false;
  await deny(north+incident);
  row.approved=true;
  record.version++;
  for(const path of [incident,file]) await deny(north+path);
  const {evidence}=await get(north+minute);
  assert.deepEqual(evidence.rows,[]);
  assert.equal(evidence.metric.met,null);
  assert.doesNotMatch(await get(north+'/export'),/IR-101/);
});

test('SEC-040 denies mismatched site, revoked profiles, expired contracts and withdrawn publications',async t=>{
  const {get,deny,db}=await setup(t);
  assert.equal((await get(west+minute,'client-b')).evidence.rows[0].id,'IR-401');
  for(const path of [book,incident,file,minute,'/sla/coverage','/sla/patrols']) {
    for(const actor of ['client-b','manager','expired','suspended','invited','revoked']) await deny(north+path,actor);
  }
  await deny(west+minute);
  await deny(west+book,'client-b');
  db.contracts[0].until='2026-12-19';
  await deny(north+minute);
  db.contracts[0].until='2027-12-31';
  db.releases[0].approved=false;
  await deny(north+minute);
  await deny(north+book);
});

test('SEC-040 restricted grants remove measures across list, detail and download',async t=>{
  const {db,get,deny}=await setup(t);
  for(const actor of ['manager','client-a']) {
    assert.deepEqual((await get(alder,actor)).report.kinds,['Patrol']);
    assert.equal((await get(alder+'/sla/coverage',actor)).evidence.rows.length,7);
    await deny(alder+minute,actor);
    await deny(alder+book,actor);
  }
  db.contracts[0].grants=['patrols','incidents','export'];
  await deny(north+minute);
  await deny(north+'/sla/coverage');
  await deny(north+file);
  await deny(north+book);
  assert.equal((await get(north+incident)).event.minutes,undefined);
  assert.doesNotMatch(await get(north+'/export'),/Day covered|acknowledgement|OB-01/);
  await get(north+'/sla/raw','client-a',404);
});

test('SEC-040 malformed or ambiguous week cannot claim compliance or expose detail',async t=>{
  const {db,get,deny}=await setup(t);
  const release=db.releases[0],original=release.shifts;
  release.shifts=original.slice().reverse();
  assert.equal((await get(north+'/sla/coverage')).evidence.rows[0].date,'2026-12-07');
  for(const rows of [original.slice(1),[original[1],...original.slice(1)],
    [{...original[0],date:'2026-12-14'},...original.slice(1)],
    [{...original[0],day:null},...original.slice(1)],[{...original[0],completed:5},...original.slice(1)]]) {
    release.shifts=rows;
    assert.equal((await get(north)).report,undefined);
    await deny(north+'/sla/coverage');
    await deny(north+'/export');
  }
  release.shifts=original;
  db.releases.push({...release});
  await deny(north+incident);
});

test('SEC-040 delayed evidence evaluates current rights after switching clients',async t=>{
  const started=Promise.withResolvers(),resume=Promise.withResolvers();
  const {db,deny,get}=await setup(t,async path=>{
    if(path===north+minute) {started.resolve();await resume.promise;}
  });
  const pending=deny(north+minute);
  await started.promise;
  try {
    db.actors.get('client-a').state='revoked';
    assert.equal((await get(west+minute,'client-b')).evidence.metric.value,'4 min');
  } finally {resume.resolve();}
  await pending;
});
