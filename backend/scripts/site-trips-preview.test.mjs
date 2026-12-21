import {inconsistentFixture} from './site-journal-test-fixture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {appendFileSync,mkdtempSync,readdirSync,rmdirSync,unlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {startAttendanceDemo} from './attendance-demo.mjs';

const north='fleet-01',south='fleet-02',other='fleet-B-north',manager='ops-A';
const plan={kind:'plan',version:1,from:0,to:1,plate:'DEMO-103',consent:true};
const move={kind:'transfer',plate:plan.plate,version:1,destination:'south'};
const action=(kind,version,id='TR-A-001')=>({id,kind,version});

async function fixture(t) {
  const dir=mkdtempSync(join(tmpdir(),'sec038-')),path=join(dir,'drills.jsonl');
  let server,origin,api,shift,now=Date.parse('2026-12-20T21:59:59Z');
  async function close(){
    if(server?.listening) await new Promise(resolve=>server.close(resolve));
  }
  async function start(){
    await close();
    server=await startAttendanceDemo(0,()=>now,'site-trips',path);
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
  async function call(actor,body=null,{branch=actor===south?'south':'north',resource='trips',key=randomUUID(),status=200}={}) {
    const org=[other,'ops-B','operator-B-north'].includes(actor)?'B':'A';
    const res=await fetch(api+'/'+resource+'/'+branch,{method:body?'POST':'GET',
      headers:{origin,'Content-Type':'application/json','X-Demo-Actor':actor,'Idempotency-Key':key},
      body:body?JSON.stringify({shiftId:shift.shiftId,org,branch,...body}):undefined});
    const data=await res.json();
    if(status) assert.equal(res.status,status,JSON.stringify({actor,branch,code:data.code}));
    if(!res.ok) {
      assert.equal(data.rows,undefined);
      assert.equal(data.receipt,undefined);
    }
    return {...data,status:res.status};
  }
  async function begin(consent=true) {
    await call(north,{...plan,consent});
    return (await call(north,action('start',1))).rows[0];
  }
  return {call,start,begin,journal:path+'.trips-A.jsonl',tick:ms=>now+=ms,damage:()=>appendFileSync(path+'.trips-A.jsonl','partial')};
}

test('SEC-038 branch depots pair only with current scoped site records',async t=>{
  const {call}=await fixture(t);
  for(const [actor,site] of [[north,1],[south,2],[other,4]]) {
    assert.deepEqual((await call(actor)).sites.map(s=>s.id),[0,site]);
  }
  await call(north,{...plan,to:2},{status:403});
  await call(north,{...plan,org:'B'},{status:403});
  await call(north,{...plan,branch:'south'},{status:403});
  await call('operator-A-north',plan,{status:403});
  await call(other,null,{branch:'south',status:403});
  const key=randomUUID();
  await call(north,plan,{key});
  await call(other,action('start',1),{key,status:403});
  assert.equal((await call('operator-A-north')).rows[0].actions.length,0);
  assert.equal((await call('operator-B-north')).rows.length,0);
  assert.equal((await call(south)).rows.length,0);
});

test('SEC-038 delayed delivery retains source identity through two restarts, duplicate and older point',async t=>{
  const {call,start,begin,tick}=await fixture(t);
  assert.equal((await begin()).telemetry.status,'No feed');
  const timeout=await call(north,action('timeout',2));
  await start();
  tick(300000);
  const key=randomUUID(),posted=await call(north,action('retry',3),{key});
  const first=posted.rows[0].telemetry;
  assert.equal(first.status,'Stale');
  assert.equal(first.latest.id,timeout.receipt.eventId);
  assert.equal(first.latest.sourceAt,timeout.receipt.at);
  assert.equal(first.latest.receivedAt,posted.receipt.at);
  assert.equal(posted.receipt.provider,'Atlas simulator');
  await start();
  const replay=await call(north,action('retry',3),{key:key.toUpperCase()});
  assert.equal(replay.replay,true);
  assert.deepEqual(replay.receipt,posted.receipt);
  await call(north,action('import',4),{key,status:409});
  const duplicate=await call(north,action('duplicate',4));
  assert.deepEqual(duplicate.rows[0].telemetry,first);
  assert.equal(duplicate.receipt.outcome,'Duplicate ignored');
  const older=await call(north,action('older',5));
  assert.equal(older.rows[0].telemetry.count,2);
  assert.deepEqual(older.rows[0].telemetry.latest,first.latest);
  assert.equal(older.rows[0].telemetry.status,'Stale');
});

test('SEC-038 invalid and revoked samples cannot move or restore a position',async t=>{
  const {call,start,begin}=await fixture(t);
  await begin();
  await call(north,action('import',2));
  const invalid=await call(north,action('invalid',3));
  assert.equal(invalid.rows[0].telemetry.status,'Last known');
  await call(north,action('revoke',4));
  await start();
  const rejected=await call(north,action('import',5));
  assert.equal(rejected.receipt.outcome,'Device rejected');
  assert.equal(rejected.rows[0].telemetry.latest,null);
  assert.equal(rejected.rows[0].telemetry.count,1);
  assert.equal((await call('operator-A-north')).rows[0].telemetry.status,'Device revoked');
});

test('SEC-038 restored reservations prevent double booking and block transfer until closed',async t=>{
  const {call,start,begin}=await fixture(t);
  assert.equal((await begin(false)).telemetry.status,'Manual only');
  await start();
  await call(north,action('import',2),{status:409});
  await call(north,plan,{status:409});
  await call(manager,move,{resource:'vehicles',status:409});
  const closed=await call(north,action('complete',2));
  assert.equal(closed.rows[0].state,'Completed');
  await call(manager,move,{resource:'vehicles'});
  await start();
  assert.ok((await call(south)).vehicles.some(v=>v.plate===plan.plate && v.available));
  assert.equal((await call(south)).rows.length,0);
  assert.equal((await call(north)).rows[0].state,'Completed');
});

test('SEC-038 identical fictional plates and request keys reserve independently by company',async t=>{
  const {call,start}=await fixture(t),key=randomUUID();
  const plate='DEMO-555';
  for(const actor of [north,other]) {
    await call(actor,{plate,kind:'register',model:'Pool car',version:0,km:10,dueKm:5000,due:'2027-09-01',
      licence:'2027-12-01'},{resource:'vehicles'});
    await call(actor,{plate,kind:'inspect',version:1,outcome:'Pass',photo:false,km:11,expiry:'2027-03-31'},
      {resource:'vehicles'});
    await call(actor,{...plan,plate,version:2,to:actor===north?1:4},{key});
  }
  await start();
  await call(other,action('cancel',1,'TR-B-001'));
  for(const actor of [north,other]) {
    const row=(await call(actor,null,{resource:'vehicles'})).rows.find(v=>v.plate===plate);
    assert.equal(row.reserved,actor===north);
  }
});

test('SEC-038 damaged trip journal prevents publication and startup',async t=>{
  const {call,start,damage,begin}=await fixture(t);
  await begin();
  damage();
  await call(north,action('import',2),{status:503});
  await call(north,action('cancel',2),{status:503});
  const state=await call(north);
  assert.equal(state.rows[0].telemetry.count,0);
  assert.equal(state.rows[0].version,2);
  assert.ok(state.vehicles.find(v=>v.plate===plan.plate).reserved);
  await assert.rejects(start,/Preserve the site trip journal/);
});

test('SEC-038 rejects a telemetry command before trip start',async t=>{
  const {begin,start,journal}=await fixture(t);
  await begin();
  inconsistentFixture(journal,event=>{ event.body.kind='import'; });
  await assert.rejects(start,/Preserve the site trip journal/);
});
