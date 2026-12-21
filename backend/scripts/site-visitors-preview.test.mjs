import {inconsistentFixture} from './site-journal-test-fixture.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {appendFileSync,mkdtempSync,readFileSync,readdirSync,rmdirSync,unlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {startAttendanceDemo} from './attendance-demo.mjs';

const guard='guard-A',supervisor='staffing-A-1';
const registration={kind:'expect',alias:'Jamie K',type:'Contractor',reason:'Maintenance',
  vehicle:'Van · DEMO 02',hours:1,consent:true};
const arrive={kind:'arrive',version:1};
const verify={kind:'verify',version:2,identityChecked:true};
const enter={kind:'admit',version:3,entryConfirmed:true};
const depart={kind:'exit',version:4,departureChecked:true};

async function fixture(t) {
  const dir=mkdtempSync(join(tmpdir(),'sec035-')),path=join(dir,'drills.jsonl');
  let server,origin,api,shift,now=Date.parse('2026-12-20T12:00:00Z');
  async function close() {
    if(server?.listening) await new Promise(resolve=>server.close(resolve));
  }
  async function start() {
    await close();
    server=await startAttendanceDemo(0,()=>now,'site-visitors',path);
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
  async function call(body=null,{actor=guard,gate='1-main',status=200,key=randomUUID(),route='visitors/'+gate}={}) {
    const org=gate.startsWith('4-')?'B':'A';
    const response=await fetch(api+'/'+route,{method:body?'POST':'GET',headers:{
      origin,'Content-Type':'application/json','X-Demo-Actor':actor,'Idempotency-Key':key},
      body:body?JSON.stringify({shiftId:shift.shiftId,...(route==='staff'?{}:{org,gateId:gate}),...body}):undefined});
    const data=await response.json();
    assert.equal(response.status,status,data.error??data.code);
    assert.ok(data.requestId);
    if(route==='staff') return data;
    if(status!==200) {
      assert.deepEqual(Object.keys(data).sort(),['code','error','requestId']);
      return data;
    }
    assert.equal(data.actor,actor);
    assert.equal(data.org,org);
    assert.equal(data.gate.id,gate);
    assert.ok(data.rows.every(r=>r.gateId===gate && r.company===org && r.site===Number(gate[0])-1));
    if(body) assert.equal(data.receipt.key,key);
    return data;
  }
  async function prepare(...steps) {
    const {receipt:{id}}=await call(registration);
    for(const step of steps) await call({id,...step});
    return id;
  }
  return {call,prepare,start,shift,advance:()=>{now+=3600000;},journal:path+'.visitors-A-1.jsonl',
    general:async()=>(await fetch(api)).json()};
}

test('SEC-035 current post and company bindings protect both the register and transitions',async t=>{
  const {call,prepare,shift,general}=await fixture(t);
  assert.deepEqual(shift.visitorActors.map(p=>p.id).sort(),[guard,'guard-B',supervisor,'staffing-A-2','staffing-B-4'].sort());
  const id=await prepare();
  for(const actor of ['client-A','ops-A','staff-A-hr','guard-B','guard-01','staffing-A-2']) {
    await call(null,{actor,status:403});
    await call({...arrive,id},{actor,status:403});
  }
  await call(null,{gate:'1-service',status:403});
  await call({...registration,org:'B'},{status:403});
  await call({...registration,gateId:'1-service'},{status:403});
  for(const options of [{actor:supervisor,gate:'1-service'},{actor:'guard-B',gate:'4-main'},
    {actor:'staffing-A-2',gate:'2-main'}]) {
    assert.deepEqual((await call(null,options)).rows,[]);
    const foreign=await call({...arrive,id},{...options,status:403});
    const unknown=await call({...arrive,id:'VIS-unknown'},{...options,status:403});
    assert.equal(foreign.error,unknown.error);
  }
  await call(registration,{actor:supervisor,gate:'1-service',status:409});
  await call(registration,{actor:'guard-B',gate:'4-main'});
  await call({...registration,alias:'Alex B'},{actor:supervisor,gate:'1-service'});
  assert.equal((await call()).rows.length,1);
  assert.ok(!JSON.stringify(await general()).includes(id));
});

test('SEC-035 suspended guard loses access even on replay, supervisor retains the post history',async t=>{
  const {call}=await fixture(t);
  const key=randomUUID();
  await call(registration,{key});
  await call({org:'A',op:'suspend',id:'A-0001',version:1,values:{reason:'Demo change'}},
    {actor:'staff-A-hr',route:'staff'});
  await call(null,{status:403});
  await call(registration,{key,status:403});
  assert.equal((await call(null,{actor:supervisor})).rows[0].alias,registration.alias);
});

test('SEC-035 expired visit cannot enter after restart, denial closes it with limited guard details',async t=>{
  const {call,prepare,advance,start}=await fixture(t);
  const id=await prepare(arrive,verify);
  advance();
  await start();
  assert.equal((await call()).rows[0].expired,true);
  await call({id,...enter},{status:409});
  const {rows:[r]}=await call({kind:'deny',id,version:3,denial:'Visit expired'});
  assert.equal(r.state,'Denied');
  assert.equal(r.vehicle,null);
  assert.ok(!JSON.stringify(r).includes('Jamie K'));
  await call({...enter,id,version:4},{status:409});
  const {rows:[full]}=await call(null,{actor:supervisor});
  assert.equal(full.alias,registration.alias);
  assert.equal(full.history.at(-1).denial,'Visit expired');
});

test('SEC-035 concurrent admission and lost exit response recover once, even across server restarts',async t=>{
  const {call,prepare,advance,start,shift,journal}=await fixture(t);
  const id=await prepare(arrive,verify),key=randomUUID();
  const [a,b]=await Promise.all([call({id,...enter},{key}),call({id,...enter},{key})]);
  assert.deepEqual(a.receipt,b.receipt);
  assert.notEqual(a.replay,b.replay);
  advance();
  await start();
  const [guest]=(await call()).rows;
  assert.equal(guest.exitDue,true);
  await call(registration,{status:409});
  await call({id,...enter},{status:409});
  await call({id,...depart,departureChecked:false},{status:400});
  const exitKey=randomUUID();
  const exit=await call({id,...depart},{key:exitKey});
  await start();
  await call({id,...depart,shiftId:shift.shiftId},{status:409,key:exitKey});
  const retry=await call({id,...depart},{key:exitKey});
  assert.equal(retry.replay,true);
  assert.deepEqual(retry.receipt,exit.receipt);
  await call({id,...depart},{key:exitKey,actor:supervisor,status:409});
  await call({id,...depart,version:5},{key:exitKey,status:409});
  const [closed]=retry.rows;
  assert.equal(closed.state,'Exited');
  assert.equal(closed.exitDue,false);
  assert.equal(closed.history[2].identityChecked,true);
  assert.equal(closed.history[3].entryConfirmed,true);
  assert.equal(closed.history[4].departureChecked,true);
  assert.equal(closed.reason,'Maintenance');
  assert.equal(closed.post,'Main gate');
  assert.deepEqual(closed.history.map(e=>e.kind),['expect','arrive','verify','admit','exit']);
  assert.equal(readFileSync(journal,'utf8').trim().split('\n').length,5);
  assert.notEqual((await call(registration)).receipt.id,id);
});

test('SEC-035 controlled fields only, corrupt journal stops publication and restart',async t=>{
  const {call,prepare,start,journal}=await fixture(t);
  for(const fields of [{consent:false},{type:'Employee'},{phone:'dummy'},{clientPersonnel:'dummy'},
    {vehicle:'real'},{alias:'Free text'},{hours:24}]) await call({...registration,...fields},{status:400});
  const id=await prepare();
  assert.doesNotMatch(readFileSync(journal,'utf8'),/dummy|clientPersonnel|phone|email/);
  appendFileSync(journal,'incomplete');
  await call({...arrive,id},{status:503});
  assert.equal((await call()).rows[0].state,'Expected');
  await assert.rejects(start,/Preserve the site visitors journal/);
});

test('SEC-035 rejects additional guest fields on restore',async t=>{
  const {prepare,start,journal}=await fixture(t);
  await prepare();
  inconsistentFixture(journal,event=>{ event.registration.phone='dummy'; });
  await assert.rejects(start,/Preserve the site visitors journal/);
});
