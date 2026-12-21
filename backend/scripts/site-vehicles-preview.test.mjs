import {inconsistentFixture} from './site-journal-test-fixture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {appendFileSync,mkdtempSync,readdirSync,rmdirSync,unlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {startAttendanceDemo} from './attendance-demo.mjs';

const north='fleet-01',south='fleet-02',other='fleet-B-north',manager='ops-A';
const service={kind:'service',km:49000,due:'2027-04-01',dueKm:55000};
const registration={...service,kind:'register',model:'Pool car',plate:'DEMO-555',version:0,licence:'2027-10-01'};
const inspection={kind:'inspect',km:49000,photo:true,outcome:'Pass',expiry:'2027-02-28'};
const transfer={kind:'transfer',destination:'south'};

async function fixture(t) {
  const dir=mkdtempSync(join(tmpdir(),'sec037-')),path=join(dir,'drills.jsonl');
  let server,origin,api,shift,now=Date.parse('2026-12-20T21:59:59Z');
  async function close(){
    if(server?.listening) await new Promise(resolve=>server.close(resolve));
  }
  async function start(){
    await close();
    server=await startAttendanceDemo(0,()=>now,'site-vehicles',path);
    origin='http://127.0.0.1:'+server.address().port;
    api=origin+'/api/preview/operations';
    shift=await (await fetch(api)).json();
  }
  t.after(async()=>{
    await close();
    for(const file of readdirSync(dir)) unlinkSync(join(dir,file));
    rmdirSync(dir);
  });
  await start();
  async function call(actor,body=null,{branch=actor===south?'south':'north',key=randomUUID(),status=200}={}) {
    const org=[other,'ops-B'].includes(actor)?'B':'A';
    const res=await fetch(api+'/vehicles/'+branch,{method:body?'POST':'GET',
      headers:{origin,'Content-Type':'application/json','X-Demo-Actor':actor,'Idempotency-Key':key},
      body:body?JSON.stringify({shiftId:shift.shiftId,org,branch,plate:'DEMO-101',version:1,...body}):undefined});
    const data=await res.json();
    if(status) assert.equal(res.status,status,JSON.stringify({actor,branch,code:data.code}));
    if(!res.ok) {
      assert.equal(data.rows,undefined);
      assert.equal(data.receipt,undefined);
    }
    return {...data,status:res.status};
  }
  return {call,start,shift,journal:path+'.fleet-A.jsonl',rollover:()=>now+=1000,damage:()=>appendFileSync(path+'.fleet-A.jsonl','partial')};
}

test('SEC-037 site fleet checks the organisation, branch and manager authority',async t=>{
  const {call,shift}=await fixture(t);
  assert.equal(shift.tripActors.some(a=>a.org==='B'),false);
  assert.equal((await call(north)).rows.length,4);
  const b=await call(other);
  assert.ok(b.rows.length && b.rows.every(r=>r.company==='demo-company-b' && r.plate.startsWith('DEMO-3')));
  await call(other,service,{status:403});
  await call('ops-B',null,{branch:'south',status:403});
  await call(north,{...service,org:'B'},{status:403});
  await call(north,{...service,branch:'south'},{status:403});
  await call(north,transfer,{status:403});
  await call(manager,service,{status:403});
});

test('SEC-037 one assignment per company across competing branches',async t=>{
  const {call,start}=await fixture(t);
  const results=await Promise.all([north,south].map(actor=>call(actor,registration,{status:null})));
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  await call(other,registration);
  await start();
  const matches=async actor=>(await call(actor)).rows.filter(r=>r.plate===registration.plate);
  assert.equal((await matches(north)).length+(await matches(south)).length,1);
  assert.equal((await matches(other))[0].state,'New');
});

test('SEC-037 original service limits survive restart at SAST midnight',async t=>{
  const {call,start,rollover}=await fixture(t);
  const before=(await call(south)).rows[0];
  assert.ok(before.warnings.includes('Service due today'));
  rollover();
  await start();
  const after=(await call(south)).rows[0];
  assert.equal(after.due,before.due);
  assert.ok(after.warnings.includes('Service overdue'));
  assert.ok((await call(north)).rows[3].warnings.includes('Service mileage reached'));
});

test('SEC-037 failed inspection, evidence and workshop readings survive exact retry and restart',async t=>{
  const {call,start}=await fixture(t),key=randomUUID();
  const failed=await call(north,{...inspection,outcome:'Fail',expiry:null});
  assert.equal(failed.rows[0].state,'Off service');
  await call(north,{...service,version:2,km:48999},{status:400});
  const posted=await call(north,{...service,version:2},{key});
  await start();
  const retried=await call(north,{...service,version:2},{key:key.toUpperCase()});
  assert.equal(retried.replay,true);
  assert.deepEqual(retried.receipt,posted.receipt);
  await call(north,{...service,version:2,km:49001},{key,status:409});
  const row=(await call(north,{...inspection,version:3})).rows[0];
  assert.equal(row.state,'Active');
  assert.equal(row.history.length,4);
  assert.equal(row.history[1].evidence,'SAMPLE-A-DEMO-101-2');
  assert.equal(row.history[2].source,'Workshop record');
  assert.equal(row.history[2].actor,north);
});

test('SEC-037 transfer preserves manager audit and revokes former branch receipt access',async t=>{
  const {call,start}=await fixture(t),key=randomUUID(),move=randomUUID();
  await call(north,service,{key});
  const sent=await call(manager,{...transfer,version:2},{key:move});
  await start();
  await call(north,service,{key,status:403});
  const retry=await call(manager,{...transfer,version:2},{key:move});
  assert.deepEqual(retry.receipt,sent.receipt);
  assert.equal(retry.rows.some(r=>r.plate==='DEMO-101'),false);
  const audit=(await call(manager,null,{branch:'south'})).rows.find(r=>r.plate==='DEMO-101').history;
  assert.equal(audit.length,3);
  assert.deepEqual(audit.at(-1),sent.receipt);
  assert.deepEqual((await call(south)).rows.find(r=>r.plate==='DEMO-101').history,[]);
});

test('SEC-037 damaged journal blocks publication and restart',async t=>{
  const {call,damage,start}=await fixture(t);
  damage();
  await call(north,service,{status:503});
  assert.equal((await call(north)).rows[0].version,1);
  await assert.rejects(start,/Preserve the site vehicle journal/);
});

test('SEC-037 rejects a service limit below the recorded mileage',async t=>{
  const {call,start,journal}=await fixture(t);
  await call(north,service);
  inconsistentFixture(journal,event=>{ event.receipt.dueKm=100; });
  await assert.rejects(start,/Preserve the site vehicle journal/);
});
