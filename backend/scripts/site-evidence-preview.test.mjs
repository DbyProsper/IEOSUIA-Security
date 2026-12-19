import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {fixture} from './patrol-test-fixture.mjs';

async function setup(t) {
  const f=await fixture(t,'A','custody'),{base,call,supervisor}=f;
  async function step(op,row,extra={}) {
    const commandId=randomUUID();
    const r=await call({...base,commandId,id:row?.id??'',version:row?.version??0,op,
      ...(op==='report'?{category:'Door alarm',severity:'Medium'}:{}),...(op==='evidence'?{}:{note:'Drill'}),...extra},
      op==='close'?supervisor:'operator-A','site-incidents',commandId);
    assert.equal(r.status,200,op);
    return r.cases.find(c=>c.id===r.receipt.id);
  }
  const row=await step('report'),path='site-incidents/'+row.id+'/evidence';
  const send=(body,person=supervisor,url=path)=>call(body,person,url,body?.commandId);
  const command=(op,file,extra={})=>({...base,version:row.version,commandId:randomUUID(),op,
    file:file?.id??'',fileVersion:file?.version??0,...extra});
  const attach=(sample='gate',person)=>send(command('attach',null,{sample}),person);
  const run=(op,data,extra,person)=>send(command(op,data.files[0],extra),person);
  return {...f,row,path,step,send,command,attach,run};
}
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');

test('SEC-027 sample has verifiable bytes, append-only custody and no public file payload',async t=>{
  const {attach,run,send,api,path}=await setup(t);
  const a=await attach(),file=a.files[0];
  assert.equal(file.state,'Accepted');
  assert.equal(file.events.length,4);
  assert.equal(file.events[0].actor,'Supervisor · A');
  const opened=await run('preview',a,{},'auditor-A'),bytes=Buffer.from(opened.content.base64,'base64');
  assert.equal(bytes.length,file.bytes);
  assert.equal(bytes.subarray(1,4).toString(),'PNG');
  assert.equal(hash(bytes),file.sha256);
  const events=(await send()).files[0].events;
  assert.deepEqual(events.slice(0,4),file.events);
  assert.equal(events[4].actor,'Auditor · A');
  for(const [i,{hash:actual,...event}] of events.entries()) {
    assert.equal(event.prev,i?events[i-1].hash:null);
    assert.equal(actual,hash(JSON.stringify(event)));
    assert.equal(event.sequence,i+1);
  }
  assert.doesNotMatch(JSON.stringify(await send()),/base64|ciphertext|ticket/);
  assert.ok(!(await (await fetch(api)).text()).includes(file.sha256));
  assert.equal((await send(null,'supervisor-A',path+'?download=1')).status,404);
});

test('SEC-027 quarantined samples, forged metadata and prohibited roles cannot issue content',async t=>{
  const {attach,send,run,command,step,call,path,guard,supervisor}=await setup(t);
  const blocked=await attach('quarantine',guard);
  assert.equal(blocked.files[0].state,'Quarantined');
  for(const op of ['preview','prepare']) assert.equal((await run(op,blocked)).status,403);
  assert.equal((await run('preview',await run('hold',blocked,{reason:'Training hold'}))).status,403);
  for(const actor of ['operator-A','supervisor-B','client-A','auditor-B']) {
    const r=await send(null,actor);assert.equal(r.status,403);assert.equal(r.files,undefined);
  }
  assert.equal((await attach('gate','auditor-A')).status,403);
  assert.equal((await attach('unknown')).status,400);
  for(const extra of [{sha256:'altered'},{state:'Accepted'},{text:'sample'},{actor:guard}])
    assert.equal((await send(command('attach',null,{sample:'gate',...extra}))).status,400);
  const accepted=await attach('timeline');
  for(const actor of ['auditor-A',guard]) {
    assert.equal((await run('prepare',accepted,{},actor)).status,403);
    assert.equal((await run('hold',accepted,{reason:'Drill'},actor)).status,403);
  }
  assert.equal((await call(null,guard,path,randomUUID(),null)).status,403);
  const second=await step('report');
  assert.equal((await send(command('preview',accepted.files[0]),supervisor,'site-incidents/'+second.id+'/evidence')).status,403);
});

test('SEC-027 grant is scoped, single-use, revocable before issue and expires at 60 seconds',async t=>{
  const {attach,run,command,send,advance}=await setup(t);
  let d=await run('prepare',await attach('summary'));
  const first=d.ticket;
  assert.ok(first);
  assert.equal((await run('download',d,{ticket:first},'auditor-A')).status,403);
  assert.equal((await run('download',d,{ticket:first},'supervisor-B')).status,403);
  assert.equal((await run('download',d,{ticket:'invalid'})).status,403);
  assert.ok(!JSON.stringify(await send()).includes(first));
  d=await run('revoke',d);
  assert.equal((await run('download',d,{ticket:first})).status,403);
  d=await run('prepare',d);
  advance(60000);
  assert.equal((await run('download',d,{ticket:d.ticket})).status,403);
  d=await run('prepare',d);
  const cmd=command('download',d.files[0],{ticket:d.ticket});
  const released=await send(cmd);
  assert.equal(hash(Buffer.from(released.content.base64,'base64')),d.files[0].sha256);
  const replay=await send(cmd);
  assert.equal(replay.replay,true);assert.equal(replay.content,undefined);
  assert.equal((await run('download',released,{ticket:d.ticket})).status,403);
  assert.equal(replay.files[0].events.filter(e=>e.action==='Download issued').length,1);
});

test('SEC-027 competing holds, stale incident, lost receipt and guard duty changes',async t=>{
  const {guard,send,command,step,row,clock}=await setup(t);
  const body=command('attach',null,{sample:'gate'});
  const [a,b]=await Promise.all([send(body,guard),send(body,guard)]);
  assert.deepEqual(a.receipt,b.receipt);
  assert.equal((await send({...body,sample:'timeline'},guard)).status,409);
  assert.equal((await send()).files.length,1);
  const hold=command('hold',a.files[0],{reason:'Drill'});
  const pair=await Promise.all([send(hold),send({...hold,commandId:randomUUID()})]);
  assert.deepEqual(pair.map(x=>x.status).sort(),[200,409]);
  await clock('out');
  assert.equal((await send(body,guard)).code,'DUTY_REQUIRED');
  await step('triage',row);
  assert.equal((await send({...body,commandId:randomUUID()})).status,409);
});

test('SEC-027 investigation snapshot joins gallery, hold survives closure and expiry, release restricts access',async t=>{
  const {attach,step,send,command,row,advance}=await setup(t);
  const original=await attach();
  let r=await step('triage',row);
  r=await step('assign',r,{target:'operator-A'});
  r=await step('investigate',r);
  r=await step('evidence',r);
  assert.ok(r.evidence.id);assert.equal(r.evidence.text,undefined);
  assert.equal(r.fileCount,2);
  r=await step('resolve',r);
  r=await step('close',r,{witnessed:true});
  const act=(op,file,extra)=>send(command(op,file,{version:r.version,...extra}));
  const gallery=await send();
  assert.equal(gallery.files[0].sha256,r.evidence.sha256);
  assert.equal((await act('attach',null,{sample:'gate'})).status,403);
  const held=await act('hold',original.files[0],{reason:'Demo review'});
  assert.equal(held.files[1].hold,true);
  advance(30*86400000);
  const expired=await send();
  assert.equal(expired.files[0].expired,true);
  assert.equal((await act('preview',expired.files[0])).status,403);
  const open=await act('preview',expired.files[1]);
  assert.ok(open.content);
  const released=await act('release',open.files[1],{reason:'Demo complete'});
  assert.equal(released.files[1].expired,true);
  assert.equal((await act('preview',released.files[1])).status,403);
  assert.equal(released.files[1].events.at(-1).action,'Hold released');
});
