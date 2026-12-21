// Explicit opt-in. Only the synthetic check account and schema are used.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {connectPreview,openJournal} from './mariadb-journal.mjs';
import {startDatabaseDemo} from './mariadb-demo.mjs';

const password=readFileSync(0,'utf8').trim();
const db=await connectPreview('check',password);
let server,origin,api,shiftId;
async function restart() {
  if(server) {
    server.close();
    await server.closed;
  }
  server=await startDatabaseDemo('check',password,0);
  origin='http://127.0.0.1:'+server.address().port;
  api=origin+'/api/preview/operations';
  shiftId=(await (await fetch(api)).json()).shiftId;
}
async function call(route,actor,body,key=randomUUID(),expected=200) {
  const response=await fetch(api+'/'+route,{method:body?'POST':'GET',
    headers:{origin,'X-Demo-Actor':actor,'Content-Type':'application/json','Idempotency-Key':key},
    body:body?JSON.stringify({shiftId,org:'B',...body}):undefined});
  const data=await response.json();
  if(expected) assert.equal(response.status,expected,route+' '+data.code);
  if(!response.ok) assert(!data.rows && !data.receipt);
  return {status:response.status,...data};
}
const check=async(name,run)=>{await run();console.log('PASS',name);};
try {
  await restart();
  await check('Single writer and isolated database grants',async()=>{
    await assert.rejects(openJournal('check',password),/state mismatch/);
    await assert.rejects(db.query('SELECT seq FROM sec_preview_dell.preview_events LIMIT 0'),{code:'ER_TABLEACCESS_DENIED_ERROR'});
    await assert.rejects(db.query('UPDATE preview_events SET seq=seq WHERE FALSE'),{code:'ER_TABLEACCESS_DENIED_ERROR'});
    await assert.rejects(db.query('DELETE FROM preview_events WHERE FALSE'),{code:'ER_TABLEACCESS_DENIED_ERROR'});
  });
  await check('Scoped FK, duplicate command and transaction rollback',async()=>{
    const query="SELECT version,digest FROM preview_streams WHERE org='B' AND module_id='vehicle'";
    const [before]=await db.query(query);
    const [seed]=await db.query("SELECT * FROM preview_events WHERE org='B' AND module_id='vehicle' AND seq=1");
    const insert=scope=>db.query('INSERT INTO preview_events (org,module_id,scope_id,seq,digest,command_id,actor_id,request_id,event_utc,payload) VALUES (?,?,?,?,?,?,?,?,?,?)',
      ['B','vehicle',scope,before.version+1,seed.digest,scope==='fleet'?seed.command_id:randomUUID(),
        seed.actor_id,randomUUID(),seed.event_utc,seed.payload]);
    await db.beginTransaction();
    try {
      await db.query("UPDATE preview_streams SET version=version+1 WHERE org='B' AND module_id='vehicle'");
      await assert.rejects(insert('wrong'),{code:'ER_NO_REFERENCED_ROW_2'});
      await assert.rejects(insert('fleet'),{code:'ER_DUP_ENTRY'});
    } finally { await db.rollback(); }
    assert.deepEqual((await db.query(query))[0],before);
  });
  await check('SEC-034 concurrent version checks and lost response after restart',async()=>{
    const inspect=(...args)=>call('inspections/4','staffing-B-4',...args);
    const body={site:3,planned:(await inspect()).today,kind:'schedule',checklist:'post-v2'};
    const key=randomUUID(),created=await inspect(body,key);
    const start={site:3,kind:'start',version:1,id:created.receipt.id};
    const race=await Promise.all([inspect(start,randomUUID(),null),inspect(start,randomUUID(),null)]);
    assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
    await restart();
    const replay=await inspect(body,key);
    assert(replay.replay);
    assert.deepEqual(replay.receipt,created.receipt);
    assert.equal(replay.rows[0].history.length,2);
    await inspect({...body,checklist:'office-v1'},key,409);
    await call('inspections/4','staffing-A-1',null,undefined,403);
  });
  await check('SEC-035 visitor consent, post isolation and replay',async()=>{
    const guest={kind:'expect',gateId:'4-main',alias:'Jamie K',type:'Contractor',reason:'Maintenance',
      vehicle:'Van · DEMO 02',hours:1,consent:true};
    const visit=(...args)=>call('visitors/4-main','guard-B',...args);
    // A repeat run must not register a second open visit for the same guest.
    const [existing]=await db.query("SELECT command_id FROM preview_events WHERE org='B' AND module_id='visitors' AND scope_id='4' AND JSON_VALUE(payload,'$.registration.alias')='Jamie K' AND JSON_VALUE(payload,'$.registration.type')='Contractor' AND JSON_VALUE(payload,'$.event.gateId')='4-main' ORDER BY seq LIMIT 1");
    const key=existing?.command_id??randomUUID();
    await visit({...guest,consent:false},randomUUID(),400);
    const saved=await visit(guest,key);
    await restart();
    assert.deepEqual((await visit(guest,key)).receipt,saved.receipt);
    await visit({...guest,reason:'Meeting'},key,409);
    await call('visitors/4-main','guard-A',null,undefined,403);
  });
  await check('SEC-036 custody replay and signed receipt',async()=>{
    const equipment=(...args)=>call('equipment/4','logistics-B',...args);
    const row=(await equipment()).rows.find(r=>r.serial==='EQ-B-401');
    if(row.state==='Available') {
      const issue={kind:'issue',version:row.version,site:4,serial:row.serial,guard:'roster-B-0001',signed:true};
      const saved=await equipment(issue);
      assert(saved.receipt.signed);
    }
    await restart();
    assert.equal((await equipment()).rows.find(r=>r.serial===row.serial).state,'Issued');
    await call('equipment/4','logistics-A',null,undefined,403);
  });
  const fleet=(...args)=>call('vehicles/north','fleet-B-north',...args);
  const vehicle=async()=> (await fleet()).rows.find(r=>r.plate==='DEMO-303');
  await check('SEC-037 maintenance history and replay',async()=>{
    const row=await vehicle(),key=randomUUID();
    const service={kind:'service',plate:row.plate,version:row.version,km:row.km+1,dueKm:row.km+8000,
      due:new Date(Date.now()+90*86400000).toISOString().slice(0,10),branch:'north'};
    const result=await fleet(service,key);
    await restart();
    assert.deepEqual((await fleet(service,key)).receipt,result.receipt);
    assert.equal((await vehicle()).km,service.km);
  });
  await check('SEC-038 reservation survives restart and releases on cancellation',async()=>{
    const row=await vehicle(),trip=(...args)=>call('trips/north','fleet-B-north',...args);
    const plan={kind:'plan',plate:row.plate,version:row.version,from:0,to:4,branch:'north',consent:false};
    const saved=await trip(plan);
    await restart();
    assert((await vehicle()).reserved);
    await trip(plan,randomUUID(),409);
    await trip({kind:'cancel',id:saved.receipt.id,version:1,branch:'north'});
    await restart();
    assert.equal((await vehicle()).reserved,false);
  });
  async function request(url,actor,{body,key=randomUUID(),headers,expected=200}={}) {
    const response=await fetch(url,{method:body?'POST':'GET',
      headers:{origin:new URL(url).origin,'X-Demo-Actor':actor,'Content-Type':'application/json',
        'Idempotency-Key':key,...headers},body:body?JSON.stringify(body):undefined});
    const data=await response.json();
    assert.equal(response.status,expected,url+' '+data.code);
    return data;
  }
  await check('SEC-039 leave decision and original request survive restart',async()=>{
    const route='leave/north',guard='leave-B-0001',hr='hr-B-north',key=randomUUID();
    const {revision,today}=await call(route,guard);
    const form={branch:'north',today,revision,kind:'request',from:today,to:today};
    const {receipt}=await call(route,guard,form,key);
    const review=await call(route,hr);
    await call(route,hr,{branch:'north',today,revision:review.revision,kind:'deny',id:receipt.id,acknowledged:false});
    await restart();
    const again=await call(route,guard,form,key);
    assert.equal(again.replay,true);
    assert.deepEqual(again.receipt,receipt);
    assert.equal(again.rows.find(r=>r.id===receipt.id).status,'Denied');
  });
  await check('SEC-040 portal reuses a published SLA snapshot only within current access',async()=>{
    const report=actor=>request('http://127.0.0.1:'+server.portalPort+'/api/preview/client-reports/1/2026-12-07',
      actor,{expected:actor==='client-a'?200:403});
    const original=await report('client-a');
    await restart();
    const saved=await report('client-a');
    assert.equal(saved.record.reused,true);
    assert.equal(saved.record.id,original.record.id);
    assert.deepEqual(saved.report,original.report);
    assert.equal((await report('client-b')).report,undefined);
  });
  await check('SEC-041 analytics persists reports but invalidates old export bindings',async()=>{
    const {from,to}=(await (await fetch(api)).json()).analyticsWindow;
    const filters='?site=all&from='+from+'&to='+to;
    const report=(action='',suffix='',expected=200)=>request(origin+'/api/preview/analytics'+action+filters+suffix,
      'manager-north',{expected});
    const first=await report();
    assert(first.records>0);
    assert.equal((await report()).record.id,first.record.id);
    await restart();
    const rows=await db.query("SELECT request_id FROM preview_events WHERE module_id='analytics' AND request_id=?",[first.record.id]);
    assert.equal(rows.length,1);
    await report('/export','&snapshot='+first.snapshot,409);
  });
  await check('SEC-042 consent and actor-bound confirmation survive restart',async()=>{
    const route='notifications',actor='admin-b',id='B4-01',key=randomUUID();
    const target=data=>data.recipients.find(r=>r.id===id);
    const before=target(await call(route,actor));
    const body={op:'consent',id,shiftId,version:before.consentVersions.sms,enabled:!before.sms,channel:'sms'};
    const saved=await request(api+'/'+route,actor,{key,body});
    await restart();
    const headers={'X-Demo-Confirmation':key};
    const after=await request(api+'/'+route,actor,{headers});
    assert.deepEqual(after.receipt,saved.receipt);
    assert.equal(target(after).sms,!before.sms);
    assert.equal(target(after).consentVersions.sms,body.version+1);
    await request(api+'/'+route,'admin-a',{headers,expected:404});
  });
  await check('SEC-042 outbox restart recovers an existing job and blocks new stale commands',async()=>{
    const actor='admin-b',key=randomUUID();
    const before=await call('outbox',actor);
    const body={op:'schedule',id:'B-shift',version:1,recipient:'B4-01',channel:'push',shiftId,
      consentVersion:before.recipients.find(r=>r.id==='B4-01').consentVersions.push,delay:3,scenario:'invalid'};
    const saved=await request(api+'/outbox',actor,{key,body});
    await restart();
    const again=await request(api+'/outbox',actor,{key,body});
    assert.equal(again.replay,true);
    assert.deepEqual(again.receipt,saved.receipt);
    assert.equal(again.jobs.filter(j=>j.id===saved.receipt.id).length,1);
    const rejected=await request(api+'/outbox',actor,{body,expected:409});
    assert.equal(rejected.code,'SHIFT_CHANGED');
    const deadline=Date.now()+10000;
    let job;
    do {
      await new Promise(resolve=>setTimeout(resolve,200));
      job=(await call('outbox',actor)).jobs.find(j=>j.id===saved.receipt.id);
    } while(job.due!==null && Date.now()<deadline);
    assert.equal(job.reason,'INVALID_JOB');
    await restart();
    const latest=await call('outbox',actor);
    assert.equal(latest.quota,before.quota);
    assert.deepEqual(latest.jobs.find(j=>j.id===job.id),job);
  });
  await check('SEC-043 unknown scan replays once against its original exercise',async()=>{
    const route='qr-adapter',actor='guard-B',key=randomUUID();
    const state=await call(route,actor),point=state.points[0];
    const body={op:'scan',point:point.id,version:point.version,id:point.rows[0].id,shiftId:state.shiftId,sample:'unknown'};
    const saved=await request(api+'/'+route,actor,{key,body});
    assert.equal(saved.receipt.outcome,'UNKNOWN');
    await restart();
    const after=await request(api+'/'+route,actor,{key,body});
    assert.equal(after.replay,true);
    assert.deepEqual(after.receipt,saved.receipt);
    // An unsuccessful scan adds evidence without changing credential state.
    assert.equal(after.points[0].version,point.version);
    assert.equal(after.points[0].events.filter(e=>e.requestId===saved.receipt.requestId).length,1);
  });
  await check('Connection loss blocks stale reads and writes without a file fallback',async()=>{
    const prior=await vehicle();
    const [lease]=await db.query('SELECT IS_USED_LOCK(DATABASE()) owner');
    const id=Number(lease.owner);
    assert(Number.isSafeInteger(id) && id>0);
    // The check-only single writer above owns this session.
    await db.query('KILL CONNECTION '+id);
    await fleet(null,undefined,503);
    await fleet({kind:'renew',branch:'north',plate:prior.plate,version:prior.version,licence:'2030-01-01'},randomUUID(),503);
    await restart();
    assert.deepEqual(await vehicle(),prior);
  });
} finally {
  if(server) { server.close(); await server.closed; }
  await db.end();
}
