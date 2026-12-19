import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,readFileSync,appendFileSync,unlinkSync,rmdirSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {startAttendanceDemo} from './attendance-demo.mjs';

async function setup(t,org='A') {
  const dir=mkdtempSync(join(tmpdir(),'sec031-')),path=join(dir,'sos.jsonl');
  const journal=path+'.responses-'+org+'.jsonl';
  let server,origin,now=Date.UTC(2026,11,19,10);
  const close=async()=>{if(server?.listening) await new Promise(resolve=>server.close(resolve));};
  const start=async()=>{
    await close();
    server=await startAttendanceDemo(0,()=>now,'site-responses',path);
    origin='http://127.0.0.1:'+server.address().port;
  };
  t.after(async()=>{
    await close();
    for(const file of [path,...['A','B'].map(o=>path+'.responses-'+o+'.jsonl')]) if(existsSync(file)) unlinkSync(file);
    rmdirSync(dir);
  });
  await start();
  const one='operator-'+org,two='operator2-'+org,supervisor='supervisor-'+org;
  const first='responder-01-'+org,other='responder-03-'+org;
  async function call(body=null,actor=one,route='response-drill',key=body?.commandId) {
    const response=await fetch(origin+'/api/preview/operations'+(route?'/'+route:''),{
      method:body?'POST':'GET',headers:{origin,'X-Demo-Actor':actor,'Content-Type':'application/json',
        ...(key?{'Idempotency-Key':key}:{})},body:body?JSON.stringify(body):undefined});
    return {status:response.status,...await response.json()};
  }
  const queue=async()=> (await call(null,one,'alerts')).alerts;
  const {shiftId,site}=await call(null,one,'alerts');
  const base={shiftId,org,site};
  const alert=(row,action,actor=one,note='',target='')=>call({...base,id:row.id,version:row.version,
    action,note,target,commandId:randomUUID()},actor,'alerts');
  const acknowledge=async row=>{
    const claimed=await alert(row,'claim');
    const ack=await alert(claimed.alerts.find(a=>a.id===row.id),'acknowledge');
    assert.equal(ack.status,200);
    return (await call()).rows.find(r=>r.id===row.id);
  };
  const command=(row,action='assign',target=action==='assign'?first:'')=>({...base,commandId:randomUUID(),
    alertId:row.id,alertVersion:row.alertVersion,version:row.version,action,target});
  const step=async(row,action,actor=first,target)=>{
    now+=1000;
    const r=await call(command(row,action,target),actor);
    assert.equal(r.status,200,action+' '+r.code);
    return r.rows.find(a=>a.id===row.id);
  };
  const briefing=()=>call(null,supervisor,'occurrence-book/'+site+'/briefing');
  return {one,two,supervisor,first,other,call,queue,alert,acknowledge,command,step,base,briefing,start,journal};
}

test('SEC-031 site assignment races, retry binding and region eligibility',async t=>{
  const {one,two,first,other,supervisor,call,queue,acknowledge,command,journal}=await setup(t);
  const row=await acknowledge((await queue())[0]);
  assert.deepEqual(row.candidates,[first,other]);
  for(const target of ['responder-02-A','responder-04-A','responder-01-B',supervisor])
    assert.equal((await call(command(row,'assign',target))).status,403);
  for(const actor of [two,supervisor,first]) assert.equal((await call(command(row),actor)).status,403);
  const b=command(row);
  assert.equal((await call(b,one,'response-drill',randomUUID())).status,400);
  assert.equal((await call({...b,site:4})).status,403);
  const attempts=await Promise.all([call(b),call(command(row))]);
  assert.deepEqual(attempts.map(a=>a.status).sort(),[200,409]);
  const win=attempts.find(a=>a.status===200);
  const retry=await call({...b,commandId:win.receipt.key});
  assert.equal(retry.replay,true);
  assert.deepEqual(retry.receipt,win.receipt);
  assert.equal((await call({...b,commandId:win.receipt.key,target:other})).status,409);
  assert.equal(readFileSync(journal,'utf8').trim().split('\n').length,1);
});

test('SEC-031 B tracks an ordered response, rejects late cancellation, keeps alert closure separate and archives on restart',async t=>{
  const {first,one,other,supervisor,call,queue,alert,acknowledge,command,step,briefing,start}=await setup(t,'B');
  const ready=await acknowledge((await queue())[0]);
  let r=await step(ready,'assign',one);
  assert.equal(r.eta,null);
  assert.equal(r.etaSource,'Delayed sample ignored');
  assert.equal((await call(command(r,'depart'),first)).status,409);
  assert.equal((await alert((await queue())[0],'resolve',one,'Training')).status,409);
  const before=await briefing();
  for(const action of ['accept','depart','arrive']) r=await step(r,action);
  assert.equal(r.state,'ON_SCENE');
  assert.equal((await call(command(r,'cancel'),supervisor)).status,409);
  assert.equal((await call(command(r,'cancel'),one)).status,409);
  const after=await briefing();
  assert.notEqual(after.digest,before.digest);
  assert.match(after.items.find(a=>a.id===ready.id).response,/Responder 01 · B · on scene/);
  const done=await step(r,'resolve');
  assert.deepEqual(done.history.map(e=>e.state),['REQUESTED','ACCEPTED','EN_ROUTE','ON_SCENE','RESOLVED']);
  assert.equal(new Set(done.history.map(e=>e.at)).size,5);
  const a=(await queue())[0];
  assert.equal(a.state,'Acknowledged');
  assert.equal(a.response.active,false);
  assert.equal((await alert(a,'resolve',one,'Training')).status,200);
  await start();
  const fresh=await call();
  assert.equal(fresh.rows.length,0);
  assert.equal(fresh.archive.length,1);
  assert.deepEqual(fresh.archive[0].history.map(e=>e.at),done.history.map(e=>e.at));
  assert.equal((await call(null,other)).archive.length,0);
  assert.equal((await call(null,'supervisor-A')).archive.length,0);
  assert.equal((await call(command(ready))).status,409);
});

test('SEC-031 foreign roles, other responders and shared snapshots cannot read site dispatches',async t=>{
  const {one,call,queue,acknowledge,step,command,other}=await setup(t);
  const r=await step(await acknowledge((await queue())[0]),'assign',one);
  for(const id of ['guard-A','responder-02-A','responder-04-A','operator-01','responder-01-C']) {
    const denied=await call(null,id);
    assert.equal(denied.status,403);
    assert.deepEqual(Object.keys(denied).sort(),['code','requestId','status']);
  }
  for(const actor of [other,'operator-B','responder-01-B']) {
    assert.deepEqual((await call(null,actor)).rows,[]);
    assert.equal((await call(command(r,'accept'),actor)).status,403);
  }
  assert.equal((await call({...command(r,'accept'),org:'B',site:4},'responder-01-B')).status,403);
  const shared=await call(null,one,'');
  assert.equal(shared.status,200);
  assert.ok(!JSON.stringify(shared).includes(r.history[0].reference));
});

test('SEC-031 transfer removes old owner authority, cancellation frees team and replacement filters history',async t=>{
  const {one,two,supervisor,other,call,queue,alert,acknowledge,step,command,start}=await setup(t);
  const r=await step(await acknowledge((await queue())[0]),'assign',one);
  const transfer=await alert((await queue())[0],'reassign',supervisor,'Demo relief',two);
  assert.equal(transfer.status,200);
  assert.equal((await call(command(r,'cancel'))).status,409);
  const current=(await call()).rows[0];
  assert.equal((await call(command(current,'cancel'))).status,403);
  const cancelled=await step(current,'cancel',supervisor);
  assert.equal(cancelled.state,'CANCELLED');
  await alert((await queue())[0],'acknowledge',two);
  const second=await step((await call(null,two)).rows[0],'assign',two,other);
  assert.notEqual(second.history[0].reference,second.history[2].reference);
  assert.equal((await call(null,other)).rows[0].history.length,1);
  await start();
  assert.equal((await call(null,supervisor)).archive.length,2);
  assert.equal((await call(null,other)).archive.length,1);
});

test('SEC-031 same responder cannot cover two simultaneous site alerts',async t=>{
  const {call,queue,acknowledge,command,base}=await setup(t);
  const reader=await acknowledge((await queue())[0]);
  const report={...base,commandId:randomUUID(),op:'report',id:'',version:0,category:'Door alarm',severity:'Critical',note:'Fictional details'};
  await call(report,undefined,'site-incidents');
  const emergency=await acknowledge((await queue())[0]);
  const results=await Promise.all([call(command(reader)),call(command(emergency))]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  assert.equal((await call()).rows.find(r=>!r.active).candidates.length,1);
  assert.ok(!JSON.stringify(await call()).includes(report.note));
});

test('SEC-031 unavailable journal blocks publication and a partial file stops recovery',async t=>{
  const {call,queue,acknowledge,command,journal,start}=await setup(t);
  const row=await acknowledge((await queue())[0]);
  appendFileSync(journal,'truncated');
  assert.equal((await call(command(row))).status,503);
  assert.equal((await queue())[0].response,undefined);
  assert.deepEqual((await call()).rows[0].history,[]);
  await assert.rejects(start,/Response history unavailable/);
});
