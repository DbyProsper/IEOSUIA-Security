import {inconsistentFixture} from './site-journal-test-fixture.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {appendFileSync,mkdtempSync,readFileSync,readdirSync,rmdirSync,unlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {startAttendanceDemo} from './attendance-demo.mjs';

const planned='2026-12-20',checklist='post-v2';
const schedule={kind:'schedule',planned,checklist};
const pass={outcome:'Pass',finding:'',fix:''};
const issue={outcome:'Finding',finding:'Missing entry',fix:'Update the duty register'};
const checks={checklist,answers:[issue,pass,pass],evidence:true};
const review={kind:'review',version:3,comment:'Please complete the entry',due:planned};
const report={kind:'report',version:4,comment:'Entry added',index:0};
const verify={kind:'verify',version:5,comment:'Checked the updated register',index:0};
const north='staffing-A-1',south='staffing-A-2',west='staffing-B-4';

async function setup(t) {
  const dir=mkdtempSync(join(tmpdir(),'sec034-')),path=join(dir,'drills.jsonl');
  let now=Date.parse(planned+'T12:00:00Z'),server,api,origin,shift;
  const close=async()=>{
    if(server?.listening) await new Promise(resolve=>server.close(resolve));
  };
  async function start() {
    await close();
    server=await startAttendanceDemo(0,()=>now,'site-inspections',path);
    origin='http://127.0.0.1:'+server.address().port;
    api=origin+'/api/preview/operations';
    shift=await (await fetch(api)).json();
  }
  t.after(async()=>{
    await close();
    for(const f of readdirSync(dir)) unlinkSync(join(dir,f));
    rmdirSync(dir);
  });
  await start();
  async function call(body=null,actor=north,number=1,expected=200,key=randomUUID()) {
    const site=number-1,org=number===4?'B':'A';
    const res=await fetch(api+'/inspections/'+number,{
      method:body?'POST':'GET',headers:{origin,'X-Demo-Actor':actor,'Content-Type':'application/json','Idempotency-Key':key},
      body:body?JSON.stringify({shiftId:shift.shiftId,org,site,...body}):undefined});
    const result=await res.json();
    assert.equal(res.status,expected,result.error);
    assert.ok(result.requestId);
    if(expected!==200) {
      assert.deepEqual(Object.keys(result).sort(),['code','error','requestId']);
      return result;
    }
    assert.equal(result.org,org);
    assert.equal(result.site,site);
    assert.equal(result.actor,actor);
    if(body && result.replay) assert.equal(result.receipt.key.toLowerCase(),key.toLowerCase());
    else if(body) assert.equal(result.receipt.key,key);
    assert.ok(result.rows.every(r=>r.company===org && r.site===site));
    return result;
  }
  async function begin(actor=north,number=1) {
    const {receipt:{id}}=await call(schedule,actor,number);
    await call({kind:'start',id,version:1},actor,number);
    return id;
  }
  return {call,start,begin,shift,journal:path+'.inspections-A-1.jsonl',advance:()=>{now+=86400000;}};
}

test('SEC-034 staffing grants isolate the three sites and bind every command and receipt',async t=>{
  const {call,begin,shift}=await setup(t);
  assert.deepEqual(shift.inspectionActors.map(a=>a.id).sort(),[north,south,west,'ops-A','ops-B'].sort());
  const id=await begin();
  for(const actor of [west,south,'supervisor-01','ops-B','guard-A','operator-A']) {
    await call(null,actor,1,403);
    await call(schedule,actor,1,403);
  }
  await call({...schedule,org:'B'},north,1,403);
  await call({...schedule,site:3},north,1,403);
  await call({kind:'submit',id,version:2,...checks},south,2,403);
  await call({kind:'submit',id,version:2,...checks},west,4,403);
  await call({kind:'submit',id,version:2,...checks},'ops-A',1,403);
  const key=randomUUID();
  const {receipt}=await call(schedule,west,4,200,key);
  assert.equal(receipt.id,'INS-B-4-001');
  await call(schedule,north,1,409,key);
  assert.equal((await call(null,'ops-A',2)).rows.length,0);
  assert.equal((await call(null,'ops-B',4)).rows.length,1);
});

test('SEC-034 saved draft and attributed evidence survive restart, stale shifts and changed checklists fail',async t=>{
  const {call,start,begin,shift}=await setup(t);
  const id=await begin(west,4);
  const save={kind:'save',id,...checks,version:2,answers:[issue,pass,{...pass,outcome:''}]};
  const {rows:[draft]}=await call(save,west,4);
  assert.equal(draft.evidence.actor,west);
  assert.equal(draft.evidence.company,'B');
  assert.equal(draft.evidence.site,3);
  assert.ok(draft.evidence.photo.includes(id) && draft.evidence.gps.includes(id));
  await start();
  assert.deepEqual((await call(null,west,4)).rows,[draft]);
  const submit={kind:'submit',id,...checks,version:3,evidence:false};
  await call({...submit,shiftId:shift.shiftId},west,4,409);
  await call({...submit,checklist:'office-v1'},west,4,400);
  await call({...submit,score:100},west,4,400);
  const {rows:[submitted]}=await call(submit,west,4);
  assert.equal(submitted.score,67);
  assert.deepEqual(submitted.evidence,draft.evidence);
  assert.equal((await call()).rows.length,0);
});

test('SEC-034 concurrent duplicate submission restores one receipt and one score across restarts',async t=>{
  const {call,start,begin,journal}=await setup(t);
  const id=await begin(),key=randomUUID().toUpperCase(),body={kind:'submit',id,...checks,version:2};
  const [a,b]=await Promise.all([call(body,north,1,200,key),call(body,north,1,200,key)]);
  assert.deepEqual(a.receipt,b.receipt);
  assert.notEqual(a.replay,b.replay);
  await start();
  const replay=await call(body,north,1,200,key.toLowerCase());
  assert.ok(replay.replay);
  assert.deepEqual(replay.receipt,a.receipt);
  await call({...body,answers:[pass,pass,pass]},north,1,409,key);
  await call(body,north,1,409);
  assert.equal(readFileSync(journal,'utf8').trim().split('\n').length,3);
});

test('SEC-034 separate fix reporting and verification preserve overdue actions and original scores',async t=>{
  const {call,start,begin,advance}=await setup(t);
  const id=await begin();
  await call({kind:'submit',id,...checks,version:2,answers:[issue,issue,pass]});
  await call({id,...review},north,1,403);
  await call({id,...review},'ops-A');
  await call({id,...verify,version:4},'ops-A',1,409);
  await call({id,...report},'ops-A',1,403);
  await call({id,...report});
  await call({id,...report,version:5},north,1,409);
  await call({id,...verify},north,1,403);
  advance();
  await start();
  const [r]=(await call()).rows;
  assert.equal(r.actions[0].report.actor,north);
  assert.ok(r.actions.every(a=>a.overdue));
  const [partial]=(await call({id,...verify},'ops-A')).rows;
  assert.equal(partial.state,'Reviewed');
  assert.equal(partial.actions[0].resolution.actor,'ops-A');
  assert.equal(partial.actions[0].overdue,false);
  assert.equal(partial.actions[1].overdue,true);
  await call({id,...report,version:6,index:1});
  const [closed]=(await call({id,...verify,version:7,index:1},'ops-A')).rows;
  assert.equal(closed.state,'Remediated');
  assert.equal(closed.score,33);
  assert.deepEqual(closed.history.map(h=>h.kind),['schedule','start','submit','review','report','verify','report','verify']);
  await start();
  assert.deepEqual((await call()).rows,[closed]);
});

test('SEC-034 a changed journal prevents publication and incomplete history refuses restart',async t=>{
  const {call,start,begin,journal}=await setup(t);
  const id=await begin();
  appendFileSync(journal,'partial');
  await call({kind:'submit',id,...checks,version:2},north,1,503);
  const {rows:[row]}=await call();
  assert.equal(row.state,'In progress');
  assert.equal(row.score,null);
  assert.equal(row.history.length,2);
  await assert.rejects(start,/Preserve the site inspections journal/);
});

test('SEC-034 rejects a score inconsistent with the original answers',async t=>{
  const {call,start,begin,journal}=await setup(t);
  const id=await begin();
  await call({kind:'submit',id,...checks,version:2});
  inconsistentFixture(journal,event=>{ event.record.score=100; });
  await assert.rejects(start,/Preserve the site inspections journal/);
});
