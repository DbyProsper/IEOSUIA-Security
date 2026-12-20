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
