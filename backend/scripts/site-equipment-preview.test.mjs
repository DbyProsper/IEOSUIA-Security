import {inconsistentFixture} from './site-journal-test-fixture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {appendFileSync,mkdtempSync,readdirSync,rmdirSync,unlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {startAttendanceDemo} from './attendance-demo.mjs';

const logistics='logistics-A',guard='roster-A-0001',other='roster-A-0002',supervisor='staffing-A-1';
const issue={kind:'issue',version:0,guard},accept={kind:'accept',version:1};
const handback={kind:'return',version:2,condition:'Good'};
const receive={kind:'receive',version:3,condition:'Good'};
async function fixture(t) {
  const dir=mkdtempSync(join(tmpdir(),'sec036-')),path=join(dir,'drills.jsonl');
  let server,origin,api,shift,now=Date.parse('2026-12-20T12:00:00Z');
  async function close(){
    if(server?.listening) await new Promise(resolve=>server.close(resolve));
  }
  async function start(){
    await close();
    server=await startAttendanceDemo(0,()=>now,'site-equipment',path);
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
  async function call(actor,body=null,{site=1,key=randomUUID(),status=200,staff=false}={}) {
    now+=1000;
    const org=site===4?'B':'A';
    const response=await fetch(api+(staff?'/staff':'/equipment/'+site),{method:body?'POST':'GET',
      headers:{origin,'Content-Type':'application/json','X-Demo-Actor':actor,'Idempotency-Key':key},
      body:body?JSON.stringify({shiftId:shift.shiftId,org,...(staff?{}:{site,signed:true,serial:'EQ-'+org+'-'+site+'01'}),...body}):undefined});
    const data=await response.json();
    if(status!==null) assert.equal(response.status,status,data.error??data.code);
    assert.ok(data.requestId);
    if(!response.ok) assert.deepEqual(Object.keys(data).sort(),['code','error','requestId']);
    else if(!staff) {
      assert.equal(data.actor,actor);
      assert.equal(data.org,org);
      assert.equal(data.site,site-1);
      assert.ok(data.rows.every(r=>r.company===org && r.site===site-1));
      if(body) assert.equal(data.receipt.kind,body.kind);
    }
    return {...data,status:response.status};
  }
  async function loan(){await call(logistics,issue);await call(guard,accept);}
  return {start,call,loan,shift,journal:path+'.equipment-A-1.jsonl',general:async()=>(await fetch(api)).json()};
}

test('SEC-036 issue is exclusive across competing requests, restart and a lost response',async t=>{
  const {start,call,shift,general}=await fixture(t);
  const attempts=[guard,other].map(id=>({key:randomUUID(),body:{...issue,guard:id}}));
  const results=await Promise.all(attempts.map(a=>call(logistics,a.body,{key:a.key,status:null})));
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  const i=results.findIndex(r=>r.status===200),{key,body}=attempts[i];
  await start();
  await call(logistics,{...body,shiftId:shift.shiftId},{key,status:409});
  const replay=await call(logistics,body,{key});
  assert.equal(replay.replay,true);
  assert.deepEqual(replay.receipt,results[i].receipt);
  assert.equal(replay.rows[0].holder.id,body.guard);
  assert.equal(replay.rows[0].history.length,1);
  await call(logistics,{...issue,version:1},{status:409});
  await call(logistics,attempts[1-i].body,{key,status:409});
  assert.ok(!JSON.stringify(await general()).includes('EQ-A-101'));
});

test('SEC-036 site, company, staff eligibility and current signing rights are enforced',async t=>{
  const {call}=await fixture(t);
  const [radio]=(await call(logistics)).rows;
  assert.deepEqual(radio.actions[0].options.map(g=>g.label),['Guard 11','Guard 12','Guard 13']);
  for(const actor of ['logistics-B','logistics-01','ops-A','staffing-A-2','roster-A-0004','roster-A-0007','client-A']) {
    await call(actor,null,{status:403});
    await call(actor,issue,{status:403});
  }
  await call(logistics,null,{site:3,status:403});
  for(const extra of [{site:2},{org:'B'},{serial:'EQ-B-401'},{serial:'EQ-A-201'}])
    await call(logistics,{...issue,...extra},{status:403});
  for(const extra of [{guard:'roster-A-0004'},{guard:'roster-B-0001'},{signed:false},{at:'now'},{name:'Another item'}])
    await call(logistics,{...issue,...extra},{status:400});
  await call('logistics-B',{...issue,guard:'roster-B-0001'},{site:4});
  await call(logistics,{...issue,guard:'roster-A-0004'},{site:2});
  await call(logistics,issue);
  const key=randomUUID();
  await call(guard,accept,{key});
  await call('staff-A-hr',{op:'suspend',id:'A-0001',version:1,values:{reason:'Demo change'}},{staff:true});
  await call(guard,null,{status:403});
  await call(guard,accept,{key,status:403});
  await call(logistics,{...issue,serial:'EQ-A-102'},{status:400});
  assert.equal((await call(supervisor)).rows[0].state,'On loan');
});

test('SEC-036 damage, loss and later recovery retain signed dates and block issue until recovery',async t=>{
  const {loan,call,start}=await fixture(t);
  await loan();
  await call(guard,{kind:'damage',version:2,reason:'Cracked casing'});
  await call(guard,{...handback,version:3},{status:400});
  await call(guard,{kind:'loss',version:3,reason:'Missing during shift'});
  await start();
  await call(logistics,{...issue,version:4},{status:409});
  await call(logistics,{kind:'recover',version:4,condition:'Good'});
  await start();
  const key=randomUUID();
  const [r]=(await call(logistics,{...issue,version:5,guard:other},{key})).rows;
  await start();
  const replay=await call(logistics,{...issue,version:5,guard:other},{key:key.toUpperCase()});
  assert.equal(replay.replay,true);
  assert.deepEqual(replay.rows[0].history,r.history);
  assert.equal(r.loan,2);
  assert.deepEqual(r.history.map(e=>e.kind),['issue','accept','damage','loss','recover','issue']);
  assert.equal(r.history[2].reason,'Cracked casing');
  assert.equal(r.history[3].reason,'Missing during shift');
  assert.ok(r.history.every((h,i,a)=>h.signed && h.requestId && h.version===i+1 &&
    Date.parse(h.at) && (!i || Date.parse(a[i-1].at)<Date.parse(h.at))));
  assert.deepEqual((await call(guard)).rows,[]);
  assert.equal((await call(other)).rows[0].history.length,1);
});

test('SEC-036 damaged return dispute preserves both signatures and the supervisor decision',async t=>{
  const {loan,call,start}=await fixture(t);
  await loan();
  await call(guard,handback);
  await start();
  const inspected=await call(logistics,{...receive,condition:'Damaged'});
  assert.equal(inspected.receipt.state,'Disputed');
  const resolve={kind:'resolve',condition:'Damaged',version:4};
  await call(logistics,resolve,{status:403});
  await call(logistics,{...issue,version:4},{status:409});
  await start();
  await call(supervisor,resolve);
  await start();
  const [row]=(await call(logistics)).rows;
  assert.deepEqual(row.history.slice(2).map(h=>[h.actor,h.condition]),[[guard,'Good'],[logistics,'Damaged'],[supervisor,'Damaged']]);
  assert.equal(row.state,'Damaged');
  await call(logistics,{...issue,version:5},{status:409});
});

test('SEC-036 a return retry preserves the original receipt and cannot reveal a prior loan to a guard',async t=>{
  const {loan,call,start}=await fixture(t);
  await loan();
  const key=randomUUID(),first=await call(guard,handback,{key});
  await call(logistics,receive);
  await start();
  const replay=await call(guard,handback,{key});
  assert.deepEqual(replay.receipt,first.receipt);
  assert.equal(replay.rows[0].state,'Returned');
  await call(logistics,{...issue,version:4});
  await call(guard,handback,{key,status:403});
  assert.equal((await call(guard)).rows[0].history.length,1);
});

test('SEC-036 damage to the journal stops new custody receipts and blocks restart',async t=>{
  const {start,call,journal}=await fixture(t);
  await call(logistics,issue);
  appendFileSync(journal,'partial');
  await call(guard,accept,{status:503});
  assert.equal((await call(logistics)).rows[0].state,'Issued');
  await assert.rejects(start,/Preserve the site equipment journal/);
});

test('SEC-036 rejects a holder from another company on restore',async t=>{
  const {call,start,journal}=await fixture(t);
  await call(logistics,issue);
  inconsistentFixture(journal,event=>{ event.event.holder.id='roster-B-0001'; });
  await assert.rejects(start,/Preserve the site equipment journal/);
});
