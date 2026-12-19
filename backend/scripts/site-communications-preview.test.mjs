import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {appendFileSync,existsSync,mkdtempSync,rmdirSync,unlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {startAttendanceDemo} from './attendance-demo.mjs';

async function fixture(t,org='A') {
  const dir=mkdtempSync(join(tmpdir(),'sec032-')),path=join(dir,'demo');
  const file=path+'.messages-'+org+'.jsonl';
  const site=org==='A'?1:4,operator='operator-'+org,guard='guard-'+org,supervisor='supervisor-'+org;
  let server,origin,shiftId,now=Date.UTC(2026,11,19,10);
  const close=async()=>{if(server?.listening) await new Promise(resolve=>server.close(resolve));};
  t.after(async()=>{
    await close();
    for(const f of [path,...['A','B'].flatMap(o=>['messages','responses'].map(k=>path+'.'+k+'-'+o+'.jsonl'))])
      if(existsSync(f)) unlinkSync(f);
    rmdirSync(dir);
  });
  async function call(actor=operator,body,route='/communications/'+site,key=body?.commandId) {
    now+=1000;
    const res=await fetch(origin+'/api/preview/operations'+route,{
      method:body?'POST':'GET',headers:{origin,'X-Demo-Actor':actor,'Content-Type':'application/json',
        ...(key?{'Idempotency-Key':key}:{})},body:body?JSON.stringify(body):undefined});
    return {status:res.status,...await res.json()};
  }
  const start=async()=>{
    await close();
    server=await startAttendanceDemo(0,()=>now,'site-communications',path);
    origin='http://127.0.0.1:'+server.address().port;
    const board=await call();
    assert.equal(board.status,200);
    shiftId=board.shiftId;
  };
  await start();
  const command=(fields,rosterVersion=1)=>({shiftId,org,site,commandId:randomUUID(),rosterVersion,...fields});
  const chat=(fields={})=>command({kind:'chat',text:'Training only · gate check',direction:'',recipients:[guard],lost:false,...fields});
  const outcome=(row,target=guard,result='deliver')=>command({kind:'receipt',id:row.id,version:row.version,target,outcome:result});
  const access=(enabled,version)=>command({kind:'access',target:guard,enabled},version);
  return {call,operator,guard,supervisor,chat,outcome,access,start,file};
}

test('SEC-032 ambiguous chat recovers once and stays private until a confirmed delivery',async t=>{
  const {call,operator,guard,supervisor,chat,outcome}=await fixture(t);
  const body=chat({lost:true});
  assert.equal((await call(operator,body)).code,'CONFIRMATION_LOST');
  const recovered=await call(operator,body);
  assert.equal(recovered.replay,true);
  assert.equal(recovered.rows.length,1);
  assert.deepEqual((await call(operator,body)).receipt,recovered.receipt);
  assert.equal((await call(operator,{...body,text:'Changed'})).status,409);
  assert.equal((await call(supervisor,body)).status,409);
  assert.deepEqual((await call(guard)).rows,[]);
  const receipt=outcome(recovered.receipt);
  assert.equal((await call(guard,receipt)).status,403);
  assert.equal((await call(operator,receipt)).status,200);
  assert.deepEqual((await call(supervisor)).rows,[]);
  const [copy]=(await call(guard)).rows;
  assert.deepEqual(copy.events.map(e=>e.state),['Sent','Delivered']);
  assert.ok(copy.events.every(e=>e.requestId && e.actorId===operator && !e.key));
  assert.equal(copy.text,body.text);
  const shared=await call(operator,null,'');
  assert.equal(shared.status,200);
  assert.ok(!JSON.stringify(shared).includes(body.text));
});

test('SEC-032 company and site binding rejects foreign recipients, roles, altered sites and keys',async t=>{
  const {call,operator,chat}=await fixture(t);
  for(const actor of ['guard-B','client-A','operator-01','responder-01-A'])
    assert.equal((await call(actor)).status,403);
  for(const fields of [{org:'B'},{site:4},{recipients:['guard-B']},{recipients:['client-A']}])
    assert.equal((await call(operator,chat(fields))).status,403);
  assert.equal((await call(operator,chat(),undefined,randomUUID())).status,400);
  assert.equal((await call(operator,null,'/communications/4')).status,403);
  assert.equal((await call(operator,null,'/communications/2')).status,403);
  assert.deepEqual((await call()).rows,[]);
});

test('SEC-032 supervisor revocation survives restart and blocks late delivery across restored access',async t=>{
  const {call,operator,guard,supervisor,chat,access,outcome,start}=await fixture(t);
  const prior=chat();
  const first=(await call(operator,prior)).receipt;
  const revoke=access(false,1);
  assert.equal((await call(operator,revoke)).status,403);
  assert.equal((await call(supervisor,revoke)).guardAccess.enabled,false);
  assert.equal((await call(supervisor,revoke)).replay,true);
  assert.equal((await call(guard)).status,403);
  await start();
  assert.equal((await call(guard)).status,403);
  assert.equal((await call(operator,prior)).status,409);
  const restored=await call(supervisor,access(true,2));
  assert.deepEqual(restored.guardAccess.changes.map(c=>c.enabled),[false,true]);
  assert.equal((await call(operator,chat())).status,409);
  const withheld=await call(operator,outcome(first));
  assert.equal(withheld.rows[0].targets[0].state,'Withheld');
  assert.deepEqual((await call(guard)).rows,[]);
  assert.equal((await call(operator,chat({rosterVersion:3}))).status,200);
});

test('SEC-032 B bulletin outcomes are private, recipient specific and terminal under competing updates',async t=>{
  const {call,operator,guard,supervisor,chat,outcome}=await fixture(t,'B');
  const bulletin=chat({kind:'bulletin',recipients:[guard,'operator2-B',supervisor]});
  assert.equal((await call(guard,bulletin)).status,403);
  assert.equal((await call(operator,chat({kind:'bulletin'}))).status,409);
  const sent=await call(operator,bulletin);
  assert.equal(sent.rows[0].targets.length,3);
  const results=await Promise.all([call(operator,outcome(sent.receipt)),call(operator,outcome(sent.receipt))]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  const failure=await call(operator,outcome(results.find(r=>r.status===200).receipt,supervisor,'fail'));
  assert.equal(failure.rows[0].targets.find(t=>t.id===supervisor).state,'Failed');
  assert.equal((await call(operator,outcome(failure.receipt,supervisor))).status,409);
  assert.deepEqual((await call(supervisor)).rows,[]);
  const [copy]=(await call(guard)).rows;
  assert.deepEqual(copy.targets.map(t=>t.id),[guard]);
  assert.equal(copy.events.length,2);
  assert.deepEqual((await call('operator-A',null,'/communications/1')).rows,[]);
});

test('SEC-032 radio records persist with direction, author and audit time, never provider delivery',async t=>{
  const {call,operator,guard,supervisor,chat,start,outcome}=await fixture(t);
  const body=chat({kind:'radio',direction:'Outgoing'});
  const saved=await call(operator,body);
  assert.equal(saved.rows[0].events[0].state,'Recorded');
  assert.equal((await call(operator,outcome(saved.receipt))).status,403);
  assert.equal((await call(operator,body)).replay,true);
  await start();
  assert.deepEqual((await call(guard)).rows,saved.rows);
  assert.deepEqual((await call(supervisor)).rows,saved.rows);
  assert.deepEqual((await call('operator-B',null,'/communications/4')).rows,[]);
  assert.equal((await call(operator,body)).status,409);
  assert.equal((await call(operator,chat())).receipt.id,'MSG-A-002');
});

test('SEC-032 a failed journal append prevents publication and damaged history stops restart',async t=>{
  const {call,operator,chat,start,file}=await fixture(t);
  assert.equal((await call(operator,chat())).status,200);
  appendFileSync(file,'partial');
  const failed=await call(operator,chat());
  assert.equal(failed.status,503);
  assert.equal(failed.code,'AUDIT_UNAVAILABLE');
  assert.equal((await call()).rows.length,1);
  await assert.rejects(start,/communications journal/);
});
