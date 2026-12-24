// Explicit opt-in. Only the synthetic check account and schema are used.
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {connectPreview,openJournal} from './mariadb-journal.mjs';
import {startDatabaseDemo} from './mariadb-demo.mjs';
import {timesheetsPreview} from './timesheets-preview.mjs';
import {signInPreview} from './preview-login-helper.mjs';
import {appProof,createAppKey} from '../../web/public/operations/device-proof.js';

const {password,vault}=JSON.parse(readFileSync(0,'utf8'));
const db=await connectPreview('check',password);
let server,origin,api,shiftId,cookie;
function authenticated(url,options={}) {
  return fetch(url,{...options,headers:{...options.headers,cookie}});
}
async function restart() {
  if(server) {
    server.close();
    await server.closed;
  }
  server=await startDatabaseDemo('check',password,0,vault);
  origin='http://127.0.0.1:'+server.address().port;
  api=origin+'/api/preview/operations';
  assert.equal((await fetch(api)).status,401);
  cookie=await signInPreview(origin);
  shiftId=(await (await authenticated(api)).json()).shiftId;
}
async function call(route,actor,body,key=randomUUID(),expected=200) {
  const response=await authenticated(api+'/'+route,{method:body?'POST':'GET',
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
    const id=created.receipt.id;
    const manage=(...args)=>call('inspections/4','ops-B',...args);
    const step=(actor,kind,version,extra={},expected=200)=>actor({site:3,id,kind,version,...extra},randomUUID(),expected);
    const pass={outcome:'Pass',finding:'',fix:''};
    const answers=[{outcome:'Finding',finding:'Register incomplete',fix:'Record handover'},pass,pass];
    await step(inspect,'submit',2,{checklist:body.checklist,answers,evidence:true});
    const submitted=(await manage()).rows.find(r=>r.id===id);
    assert.equal(submitted.score,67);
    assert.equal(submitted.evidence.actor,'staffing-B-4');
    await step(manage,'review',3,{due:submitted.planned,comment:'Check register'});
    const fix={index:0,comment:'Entry confirmed'};
    await step(manage,'verify',4,fix,409);
    await step(inspect,'report',4,fix);
    const complete=(await step(manage,'verify',5,fix)).rows.find(r=>r.id===id);
    assert.equal(complete.state,'Remediated');
    await restart();
    assert.deepEqual((await inspect()).rows.find(r=>r.id===id),complete);
    assert.deepEqual((await inspect(body,key.toUpperCase())).receipt,created.receipt);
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
    const entry=await visit({...guest,alias:'Robin M'});
    const id=entry.receipt.id;
    const step=(kind,version,extra={},key=randomUUID(),status=200)=>
      visit({kind,gateId:'4-main',id,version,...extra},key,status);
    await step('arrive',1);
    await step('verify',2,{identityChecked:true});
    await step('admit',3,{entryConfirmed:true});
    await restart();
    const row=data=>data.rows.find(r=>r.id===id);
    assert.equal(row(await visit()).state,'Admitted');
    const exitKey=randomUUID();
    const exit=await step('exit',4,{departureChecked:true},exitKey);
    await restart();
    const replay=await step('exit',4,{departureChecked:true},exitKey.toUpperCase());
    assert.deepEqual(replay.receipt,exit.receipt);
    assert.equal(row(replay).alias,'Guest hidden');
    assert.equal(row(replay).vehicle,null);
    const full=row(await call('visitors/4-main','staffing-B-4'));
    assert.deepEqual([full.alias,full.reason,full.post,full.state],['Robin M','Maintenance','Main gate','Exited']);
    assert.deepEqual(full.history.map(e=>e.kind),['expect','arrive','verify','admit','exit']);
    assert.ok(full.history[2].identityChecked && full.history[3].entryConfirmed && full.history[4].departureChecked);
  });
  await check('SEC-036 custody replay and signed receipt',async()=>{
    const equipment=(...args)=>call('equipment/4','logistics-B',...args);
    const {rows}=await equipment();
    const row=rows.find(r=>r.state==='Issued') ??
      rows.find(r=>['Available','Returned'].includes(r.state) && r.version<=94);
    const base={site:4,serial:row.serial,signed:true},guard='roster-B-0001';
    const issue={...base,kind:'issue',guard,version:row.version};
    if(row.state!=='Issued') assert.ok((await equipment(issue)).receipt.signed);
    await restart();
    const item=data=>data.rows.find(r=>r.serial===row.serial);
    const issued=item(await equipment());
    assert.equal(issued.state,'Issued');
    const version=issued.version;
    await equipment({...issue,version},randomUUID(),409);
    const sign=(body,status=200)=>call('equipment/4',guard,{...base,...body},randomUUID(),status);
    await sign({version,kind:'accept'});
    await sign({version:version+1,kind:'return',condition:'Good',signed:false},400);
    await sign({version:version+1,kind:'return',condition:'Good'});
    await restart();
    assert.equal(item(await equipment()).state,'Return pending');
    const receive={...base,kind:'receive',condition:'Good',version:version+2};
    const key=randomUUID(),saved=await equipment(receive,key);
    await restart();
    const replay=await equipment(receive,key.toUpperCase());
    assert.deepEqual(replay.receipt,saved.receipt);
    assert.equal(item(replay).state,'Returned');
    const history=item(replay).history.slice(-4);
    assert.deepEqual(history.map(e=>e.kind),['issue','accept','return','receive']);
    assert.ok(history.every(e=>e.loan===issued.loan && e.signed && Number.isFinite(Date.parse(e.at))));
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
    assert.deepEqual((await fleet(service,key.toUpperCase())).receipt,result.receipt);
    const inspected={kind:'inspect',plate:row.plate,branch:'north',km:service.km,photo:true,
      version:result.receipt.version,outcome:'Fail',expiry:null};
    await fleet({...inspected,km:row.km},randomUUID(),400);
    const failed=await fleet(inspected);
    await restart();
    const stopped=await vehicle();
    assert.equal(stopped.state,'Off service');
    assert.equal(stopped.history.at(-1).evidence,'SAMPLE-B-'+row.plate+'-'+failed.receipt.version);
    await call('vehicles/north','fleet-02',null,undefined,403);
    const passed=await fleet({...inspected,version:stopped.version,outcome:'Pass',expiry:service.due});
    await restart();
    const active=await vehicle();
    assert.equal(active.state,'Active');
    assert.deepEqual([active.km,active.due,active.dueKm,active.expiry],
      [service.km,service.due,service.dueKm,service.due]);
    assert.deepEqual(active.history.slice(-3),[result.receipt,failed.receipt,passed.receipt]);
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

    const started=await trip({...plan,consent:true});
    const id=started.receipt.id;
    const action=(kind,version,key)=>trip({kind,id,version,branch:'north'},key);
    const telemetry=data=>data.rows.find(t=>t.id===id).telemetry;
    await action('start',1);
    const delayed=await action('timeout',2);
    await restart();
    assert.equal(telemetry(await trip()).health,'Timed out');
    const key=randomUUID(),retry=await action('retry',3,key);
    const point=telemetry(retry).latest;
    assert.equal(retry.receipt.provider,'Atlas simulator');
    assert.equal(point.id,delayed.receipt.eventId);
    assert.equal(point.sourceAt,delayed.receipt.at);
    assert.equal(point.receivedAt,retry.receipt.at);
    await restart();
    assert.deepEqual((await action('retry',3,key.toUpperCase())).receipt,retry.receipt);
    const duplicate=await action('duplicate',4);
    assert.equal(duplicate.receipt.outcome,'Duplicate ignored');
    assert.equal(telemetry(duplicate).count,1);
    await action('older',5);
    await action('complete',6);
    await restart();
    const archive=telemetry(await trip());
    assert.deepEqual(archive.latest,point);
    assert.equal(archive.count,2);
    assert.equal(archive.status,'Archived');
    assert.equal((await vehicle()).reserved,false);
  });
  async function request(url,actor,{body,key=randomUUID(),headers,expected=200}={}) {
    const response=await authenticated(url,{method:body?'POST':'GET',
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
    const again=await call(route,guard,form,key.toUpperCase());
    assert.equal(again.replay,true);
    assert.deepEqual(again.receipt,receipt);
    const row=again.rows.find(r=>r.id===receipt.id);
    assert.equal(row.status,'Denied');
    assert.deepEqual(row.history.map(h=>h.after),['Requested','Denied']);
    assert.ok(row.history.every(h=>!('impact' in h) && !('actor' in h)));
    await call(route,guard,{...form,to:again.dates.at(-1)},key,409);
    await call(route,'hr-B-south',undefined,undefined,403);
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
    const detail='http://127.0.0.1:'+server.portalPort+'/api/preview/client-reports/1/2026-12-07/sla/coverage';
    const headers={'X-Demo-Report':saved.record.id};
    const {evidence}=await request(detail,'client-a',{headers});
    assert.equal(evidence.rows.length,7);
    assert.deepEqual(evidence.metric,saved.report.metrics.find(m=>m.key==='coverage'));
    await request(detail,'client-b',{headers,expected:403});
    await request(detail,'client-a',{headers:{'X-Demo-Report':randomUUID()},expected:409});
  });
  await check('SEC-041 analytics persists reports but invalidates old export bindings',async()=>{
    const {from,to}=(await (await authenticated(api)).json()).analyticsWindow;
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
    const current=await report();
    assert.equal(current.records,[current.selected,current.previous].flatMap(period=>
      Object.values(period.totals)).reduce((n,m)=>n+m.records,0));
    const file=await report('/export','&snapshot='+current.snapshot);
    assert.equal(file.records,current.records);
    assert.equal(file.csv.trimEnd().split('\r\n').length,current.records+1);
    await request(origin+'/api/preview/analytics'+filters.replace('site=all','site=4'),'manager-north',{expected:403});
  });
  await check('SEC-042 consent and actor-bound confirmation survive restart',async()=>{
    const route='notifications',actor='admin-b',id='B4-01',key=randomUUID();
    const target=data=>data.recipients.find(r=>r.id===id);
    const before=target(await call(route,actor));
    const body={op:'consent',id,shiftId,version:before.consentVersions.sms,enabled:!before.sms,channel:'sms'};
    const saved=await request(api+'/'+route,actor,{key,body});
    await restart();
    const headers={'X-Demo-Confirmation':key.toUpperCase()};
    const after=await request(api+'/'+route,actor,{headers});
    assert.deepEqual(after.receipt,saved.receipt);
    assert.equal(target(after).sms,!before.sms);
    assert.equal(target(after).consentVersions.sms,body.version+1);
    await request(api+'/'+route,'admin-a',{headers,expected:404});
    // Check schemas retain history across runs. Reuse the first acceptance to preserve quota.
    const existing=after.history.find(j=>j.id.startsWith('NT-') && j.channel==='push' && j.recipient===id);
    if(existing) {
      assert.equal(existing.attempts,1);
      assert.equal(existing.charged,0);
      assert.equal(existing.state,'SENT');
      return;
    }
    const push={op:'send',id:'B-shift',version:1,recipient:id,channel:'push',outcome:'lost',shiftId};
    const ticket=randomUUID();
    const lost=await request(api+'/'+route,actor,{body:push,key:ticket,expected:503});
    assert.equal(lost.code,'CONFIRMATION_LOST');
    const recovered=await request(api+'/'+route,actor,{headers:{'X-Demo-Confirmation':ticket}});
    assert.equal(recovered.quota,after.quota-1);
    assert.equal(recovered.credit,after.credit);
    const duplicate=await request(api+'/'+route,actor,{body:push,key:ticket.toUpperCase()});
    assert.deepEqual(duplicate.receipt,recovered.receipt);
    assert.equal(duplicate.quota,recovered.quota);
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
    const after=await request(api+'/'+route,actor,{key:key.toUpperCase(),body});
    assert.equal(after.replay,true);
    assert.deepEqual(after.receipt,saved.receipt);
    await request(api+'/'+route,actor,{key,body:{...body,sample:'current'},expected:409});
    await request(api+'/'+route,'guard-A',{key,body,expected:403});
    // An unsuccessful scan adds evidence without changing credential state.
    assert.equal(after.points[0].version,point.version);
    assert.equal(after.points[0].events.filter(e=>e.requestId===saved.receipt.requestId).length,1);
  });
  await check('SEC-044 lost invoice lookup restores one source and receipt',async()=>{
    const billing=(actor,options)=>request(api+'/billing-integration',actor,options);
    const initial=await billing('owner-B');
    let charge=initial.charges.find(c=>c.eligible);
    assert(charge);
    const {id}=charge;
    const apply=async(op,extra={})=>{
      const result=await billing(op==='approve'?'owner-B':'finance-B',
        {body:{shiftId,id,version:charge.version,op,...extra}});
      charge=result.charges.find(c=>c.id===id);
    };
    if(!charge.approved) await apply('approve');
    if(charge.state==='DRAFT') await apply('send',{sample:'lost'});
    await restart();
    if(charge.state==='SENT') await apply('lookup');
    if(charge.state==='CONFIRMED') await apply('reconcile');
    const saved=(await billing('finance-B')).charges.find(c=>c.id===id);
    assert.equal(saved.state,'RECONCILED');
    assert.equal(saved.receipt.amount,saved.source.total);
    const sends=saved.events.filter(e=>e.op==='send');
    assert.equal(sends.length,1);
    const [stored]=await db.query("SELECT payload FROM preview_events WHERE org='B' AND module_id='billing' AND request_id=?",[sends[0].requestId]);
    const {commandId,key,fingerprint}=JSON.parse(stored.payload);
    const [originalShift,chargeId,version,op,sample]=JSON.parse(fingerprint);
    const attempt={key:(commandId??key).toUpperCase(),body:{shiftId:originalShift,id:chargeId,version,op,sample}};
    const retry=await billing('finance-B',attempt);
    assert.equal(retry.replay,true);
    assert.deepEqual(retry.receipt,sends[0]);
    assert.deepEqual(retry.charges.find(c=>c.id===id),saved);
    await billing('finance-B',{...attempt,body:{...attempt.body,sample:'outage'},expected:409});
    await billing('finance-A',{...attempt,expected:403});
    assert(!(await billing('finance-A')).charges.some(c=>c.id===id));
  });
  await check('SEC-045 only verified callbacks change access and repeats cannot extend terms',async()=>{
    const sub=(actor,options)=>request(api+'/subscriptions',actor,options);
    let account=await sub('owner-B');
    const apply=async(op,extra={})=>{
      account=await sub(op==='simulate'?'admin-B':'owner-B',
        {body:{id:account.id,shiftId,version:account.version,op,...extra}});
    };
    if(!account.terms.length) {
      if(!account.intent) await apply('propose',{plan:'core'});
      if(account.intent.state==='PROPOSED') await apply('authorize');
      if(account.intent.state==='AUTHORIZED') await apply('checkout');
      if(!account.intent.returned) await apply('return');
      await apply('simulate',{sample:'forged'});
      assert.equal(account.access,'INACTIVE');
      await apply('simulate',{sample:'paid'});
      assert.equal(account.access,'ACTIVE');
    }
    const {terms,callback}=account;
    const event=account.events.find(e=>e.outcome==='VERIFIED');
    const [stored]=await db.query("SELECT payload FROM preview_events WHERE org='B' AND module_id='subscriptions' AND request_id=?",[event.requestId]);
    const {command,fingerprint}=JSON.parse(stored.payload);
    const [id,originalShift,op,version,sample]=JSON.parse(fingerprint);
    const attempt={key:command.split('/')[1].toUpperCase(),body:{id,shiftId:originalShift,op,version,sample}};
    await restart();
    const retry=await sub('admin-B',attempt);
    assert.equal(retry.replay,true);
    assert.deepEqual(retry.receipt,event);
    assert.deepEqual(retry.terms,terms);
    await sub('admin-B',{...attempt,body:{...attempt.body,sample:'pending'},expected:409});
    await sub('admin-A',{...attempt,expected:403});
    await apply('simulate',{sample:'duplicate'});
    assert.equal(account.receipt.outcome,'DUPLICATE');
    assert.deepEqual(account.terms,terms);
    assert.deepEqual(account.callback,callback);
  });
  await check('SEC-046 outage and original geocode age survive replay',async()=>{
    const maps=options=>request(api+'/maps','operator-B',options);
    const site=(await maps()).sites[0],key=randomUUID();
    const current=await maps({body:{shiftId,id:site.id,version:site.version,sample:'current'}});
    const body={shiftId,id:site.id,version:current.sites[0].version,sample:'outage'};
    const saved=await maps({body,key});
    await restart();
    const replay=await maps({body,key:key.toUpperCase()});
    await maps({body:{...body,sample:'current'},key,expected:409});
    await request(api+'/maps','operator-A',{body,key,expected:403});
    assert(replay.replay);
    assert.deepEqual(replay.receipt,saved.receipt);
    assert.deepEqual(replay.sites[0].site,current.sites[0].site);
    assert.equal(replay.sites[0].fix,null);
    assert.equal(replay.sites[0].reason,'OFFLINE');
    await maps({body,expected:409});
  });
  await check('SEC-047 handset proof, single delivery and original conflict decision persist',async()=>{
    const sync=(actor,options)=>request(api+'/offline-sync',actor,options);
    const actor={id:'guard-B',org:'B',device:'Demo handset B',site:4};
    const pair=await createAppKey(),review=()=>sync('supervisor-B');
    const before=await review();
    if(!before.rows.length) {
      const event={id:randomUUID(),seq:1,at:Date.now(),kind:'clock'};
      const send=async()=>{
        const body={shiftId,device:actor.device,site:4,op:'sync',event};
        const headers=await appProof(shiftId,actor,body,event.id,pair);
        return sync(actor.id,{body,headers,key:event.id});
      };
      const saved=await send();
      await restart();
      const replay=await send();
      assert(replay.replay);
      assert.deepEqual(replay.receipt,saved.receipt);
    }
    const model=await review(),first=model.rows[0];
    assert.equal(first.receipt.reason,'MISSING_EVIDENCE');
    if(!first.review) await sync('supervisor-B',{body:{shiftId,device:actor.device,site:4,
      version:model.version,op:'resolve',target:first.event.id,decision:'retain'}});
    await restart();
    const after=await review();
    assert.deepEqual(after.delivery,{through:1,applied:0,open:0,retained:1,excluded:0});
    assert.deepEqual(after.rows[0].receipt,first.receipt);
    assert.deepEqual(after.rows[0].event,first.event);
    const decision=after.rows[0].review;
    const [stored]=await db.query("SELECT payload FROM preview_events WHERE org='B' AND module_id='offline' AND request_id=?",[decision.requestId]);
    const key=JSON.parse(stored.payload).command.split('/').at(-1).toUpperCase();
    const body={shiftId,device:actor.device,site:4,version:decision.version-1,op:'resolve',target:first.event.id,decision:'retain'};
    const retry=await sync('supervisor-B',{key,body});
    assert.equal(retry.replay,true);
    assert.deepEqual(retry.receipt,decision);
    await sync('supervisor-B',{key,body:{...body,decision:'exclude'},expected:409});
    await sync('supervisor-A',{key,body,expected:403});
    const headers=await appProof(shiftId,actor,null,null,await createAppKey());
    if(after.blocked==='EXPIRED') {
      // An expired preview handset receives status only, even with a proof.
      assert(after.expires<=Date.now());
      const status=await sync(actor.id,{headers});
      assert.equal(status.blocked,'EXPIRED');
      assert.deepEqual(status.rows,[]);
      assert.equal(status.delivery,null);
      const event={id:randomUUID(),seq:2,at:Date.now(),kind:'clock'};
      const upload={shiftId,device:actor.device,site:4,op:'sync',event};
      const denied=await sync(actor.id,{body:upload,key:event.id,expected:403});
      assert.equal(denied.code,'DEVICE_EXPIRED');
    } else {
      assert.equal((await sync(actor.id,{headers,expected:403})).code,'WRONG_APP');
    }
  });
  await check('SEC-048 withdrawal, one-time disclosure and removal without sample copies',async()=>{
    const policy=(actor,options)=>request(api+'/location-policy',actor,options);
    let g=await policy('guard-B');
    const apply=async(actor,op)=>{g=await policy(actor,{body:{shiftId,site:4,version:g.version,op}});};
    if(g.consent==='ended') await apply('company_admin-B','assign');
    if(g.consent!=='allowed') await apply('guard-B','allow');
    await apply('guard-B','sample');
    await apply('guard-B','withdraw');
    const deadline=g.nextExpiry;
    await restart();
    g=await policy('guard-B');
    assert.equal(g.consent,'withdrawn');
    assert.equal(g.nextExpiry,deadline);
    const body={shiftId,site:4,version:g.version,op:'export',purpose:'duty-compliance'},key=randomUUID();
    const saved=await policy('auditor-B',{body,key});
    const sample=saved.report.records[0].id;
    const replay=await policy('auditor-B',{body,key:key.toUpperCase()});
    assert.deepEqual(replay.receipt,saved.receipt);
    await policy('auditor-A',{body,key,expected:403});
    await policy('auditor-B',{body:{...body,version:body.version+1},key,expected:409});
    assert(replay.replay && replay.report===null);
    await apply('company_admin-B','advance');
    await restart();
    g=await policy('guard-B');
    assert.equal(g.count,0);
    assert(g.audit.some(e=>e.op==='purge'));
    assert(g.access.some(e=>e.requestId===saved.requestId));
    assert.equal((await db.query("SELECT org FROM preview_location_samples WHERE org='B'")).length,0);
    const logs=await db.query("SELECT payload FROM preview_events WHERE module_id='privacy'");
    assert(!logs.some(e=>e.payload.includes(sample) || /"records":|"report":|"accuracyMeters":/.test(e.payload)));
  });
  await check('SEC-049 original dry run survives a new shift without reusing stale approval',async()=>{
    const rules=(options,actor='sla-B-0')=>request(api+'/automation-rules',actor,options);
    const g=await rules(),key=randomUUID();
    const body={op:'simulate',trigger:'incident',minutes:10,cooldown:15,override:'manager',
      owner:'sla-B-1',shiftId,version:g.version,site:g.site};
    await rules({body:{...body,owner:'sla-A-1'},expected:403});
    const saved=await rules({body,key});
    await restart();
    const replay=await rules({body,key:key.toUpperCase()});
    await rules({body:{...body,minutes:15},key,expected:409});
    await rules({body,key,expected:403},'sla-A-0');
    assert(replay.replay);
    assert.deepEqual(replay.receipt,saved.receipt);
    const rule=replay.rules.at(-1);
    assert.deepEqual(rule.dryRun,saved.rules.at(-1).dryRun);
    assert(!(await rules({},'sla-A-0')).rules.some(r=>r.dryRun.requestId===rule.dryRun.requestId));
    await rules({body:{op:'review',trigger:'incident',revision:rule.revision,version:replay.version,
      shiftId,site:g.site},expected:409});
  });
  await check('SEC-050 failed restore evidence survives restart with release held',async()=>{
    const drill=(options,org='B')=>request(api+'/readiness','readiness-'+org+'-engineering',options);
    const g=await drill(),key=randomUUID(),body={op:'run',site:g.site,version:g.version,shiftId,scenario:'damaged'};
    const saved=await drill({body,key});
    const run=saved.runs.at(-1);
    assert.equal(run.state,'failed');
    assert(run.checks.some(c=>c.id==='restore' && !c.ok));
    await restart();
    const replay=await drill({body,key:key.toUpperCase()});
    assert.deepEqual(replay.receipt,saved.receipt);
    await drill({body,key,expected:403},'A');
    assert(replay.replay);
    assert.equal(replay.release,'HOLD');
    assert.deepEqual(replay.runs.at(-1),run);
    assert(!(await drill({},'A')).runs.some(r=>r.id===run.id));
    await drill({body:{...body,scenario:'standard'},key,expected:409});
  });
  await check('SEC-005 settings, audit and safe flags persist only for the selected company',async()=>{
    const settings=(opts,actor='settings-B-company_owner')=>request(api+'/settings',actor,opts);
    const g=await settings(),key=randomUUID(),other=await settings({},'settings-A-company_admin');
    const body={shiftId,org:'B',version:g.version,values:{...g.values,notices:!g.values.notices}};
    await settings({body:{...body,values:{...body.values,csv:!body.values.csv}},expected:403},'settings-B-company_admin');
    const second=await signInPreview(origin);
    assert.notEqual(second,cookie);
    const saved=await settings({body,key});
    const shared=await request(api+'/settings','settings-B-company_owner',{headers:{cookie:second}});
    assert.deepEqual(shared.values,body.values);
    assert.deepEqual(shared.history[0],saved.receipt);
    await restart();
    const replay=await settings({body,key});
    assert(replay.replay);
    assert.deepEqual(replay.history[0],saved.receipt);
    assert.deepEqual(replay.values,body.values);
    assert.equal(replay.flags.notices,body.values.notices);
    for(const f of ['tracking','dispatch','externalMessaging']) assert.equal(replay.flags[f],false);
    assert.deepEqual((await settings({},'settings-A-company_admin')).values,other.values);
    await settings({body:{...body,shiftId},expected:409});
  });
  await check('SEC-007 contact identity, consent and eligibility survive restart',async()=>{
    const crm=(opts,org='B')=>request(api+'/customers','crm-'+org+'-account_manager',opts);
    const row=(await crm()).customers.find(c=>c.reference==='BL-102'),link=row.contacts[0];
    const key=randomUUID(),body={op:'editContact',org:'B',shiftId,customerId:row.id,version:row.version,
      values:{name:link.name,contactId:link.id,role:link.role,consent:link.eligible?'Withdrawn':'Granted'}};
    await crm({body:{...body,org:'A'},expected:403},'A');
    const saved=await crm({body,key});
    await request(api+'/customers','crm-B-company_admin',{body,key,expected:409}).then(
      failure=>assert.equal(failure.code,'STALE'));
    await restart();
    const replay=await crm({body,key});
    assert(replay.replay);
    assert.deepEqual(replay.history[0],saved.receipt);
    const updated=replay.customers.find(c=>c.id===row.id).contacts.find(c=>c.id===link.id);
    assert.equal(updated.eligible,!link.eligible);
    assert.equal(updated.consent,body.values.consent);
    assert.equal(updated.version,link.version+1);
    assert(!(await crm({},'A')).customers.some(c=>c.id===row.id));
    await crm({body:{...body,shiftId},expected:409});
  });
  await check('SEC-008 dated versions, separate approver and customer link survive restart',async()=>{
    const terms=(opts,actor='crm-B-account_manager')=>request(api+'/contracts',actor,opts);
    const admin='crm-B-company_admin',g=await terms(),r=g.records.find(item=>item.number==='SVC-204');
    const last=r.versions.at(-1);
    const plus=days=>new Date(Date.parse(last.until)+days*86400000).toISOString().slice(0,10);
    const values={kind:'Renewal',customerId:r.customerId,from:plus(1),until:plus(30),
      coverage:96,patrols:94,minutes:8,guardRate:14500,patrolRate:26000};
    const body={org:'B',number:r.number,shiftId,revision:r.revision,op:'save',values};
    await terms({body:{...body,values:{...values,from:last.until}},expected:409});
    await terms({body});
    const submit={...body,op:'submit',values:null,revision:r.revision+1};
    await terms({body:submit});
    await restart();
    const key=randomUUID(),approve={...submit,op:'approve',revision:r.revision+2,shiftId};
    await terms({body:approve,expected:403});
    const saved=await terms({body:approve,key},admin);
    const wrongShift=await terms({body:{...approve,shiftId:randomUUID()},key,expected:409},admin);
    assert.equal(wrongShift.code,'SHIFT_CHANGED');
    await restart();
    const replay=await terms({body:approve,key},admin);
    assert(replay.replay);
    const current=replay.records.find(item=>item.number===r.number);
    assert.deepEqual(current.history[0],saved.receipt);
    assert.equal(current.customerId,r.customerId);
    assert.deepEqual(current.versions.slice(0,-1),r.versions);
    assert.equal(current.versions.at(-1).from,values.from);
    assert.equal(current.versions.at(-1).minutes,8);
    assert(!JSON.stringify(await terms({},'client-b')).includes('guardRate'));
  });
  await check('SEC-009 post links, assignment protection and site scope survive restart',async()=>{
    const posts=(opts,actor='ops-B')=>request(api+'/posts',actor,opts);
    const site=(await posts()).sites.find(s=>s.site===4);
    const common={org:'B',site:4,shiftId,version:site.version};
    const move={...common,op:'move',values:{postId:site.posts[0].id,buildingId:site.buildings[1].id}};
    assert.equal((await posts({body:move,expected:409})).code,'IN_USE');
    const key=randomUUID(),body={...common,op:'post',values:{name:'Test entrance',code:'T-'+site.version,
      buildingId:site.buildings[0].id,instructions:'Demo only'}};
    await posts({body,expected:403},'ops-A');
    const saved=await posts({body,key});
    const admin='crm-B-company_admin',directory=await posts({},admin);
    const owner=directory.customers[0],name='Demo annex '+directory.sites.length;
    const created=await posts({body:{op:'site',org:'B',site:0,shiftId,version:0,
      values:{name,area:'East',customerId:owner.id,customerVersion:owner.version}}},admin);
    await restart();
    const restored=await posts({},admin);
    assert.equal(restored.sites.find(s=>s.site===created.receipt.site).name,name);
    const recovered=await posts({body,key});
    assert(recovered.replay);
    assert(!recovered.sites.some(s=>s.site===created.receipt.site));
    assert.deepEqual(recovered.receipt,saved.receipt);
    assert.deepEqual(recovered.sites[0].posts,saved.sites[0].posts);
    await posts({body:{...body,shiftId},expected:409});
  });
  await check('SEC-010 geofence geometry and outside flags persist across restart',async()=>{
    const zones=opts=>request(api+'/zones','ops-B',opts);
    const r=(await zones()).sites[0],key=randomUUID();
    const base={site:r.site,org:'B',revision:r.revision,shiftId};
    await zones({body:{...base,op:'save',values:{...r.anchor,radius:0}},expected:400});
    const body={...base,op:'check',values:{sample:'far'}};
    const saved=await zones({body,key});
    assert.equal(saved.receipt.check.outside,true);
    await restart();
    const recovered=await zones({body,key});
    assert(recovered.replay);
    assert.deepEqual(recovered.receipt,saved.receipt);
    assert.deepEqual(recovered.sites[0].history[0],saved.receipt);
    await zones({body,expected:409});
  });
  await check('SEC-011 unique staff identity and termination deny new access after restart',async()=>{
    const staff=opts=>request(api+'/staff','staff-B-hr',opts);
    const values={person:'DEMO-'+(400+(await staff()).rows.length),name:'Test guard',branch:'North',
      contract:'Relief',qualification:'Patrol',documents:true};
    const create={op:'create',org:'B',shiftId,id:null,version:0,values};
    const {id}=(await staff({body:create})).receipt;
    const base={org:'B',id,values:{reason:'Demo transition'},shiftId};
    await staff({body:{...base,op:'activate',version:1}});
    const key=randomUUID(),body={...base,op:'terminate',version:2};
    const saved=await staff({body,key});
    await restart();
    const restored=await staff({body,key});
    assert(restored.replay);
    assert.deepEqual(restored.receipt,saved.receipt);
    assert.equal((await staff({body:{...create,shiftId},expected:409})).code,'DUPLICATE_PERSON');
    for(const op of ['device','shift']) {
      const decision=await staff({body:{...base,shiftId,version:3,op,values:null}});
      assert.equal(decision.receipt.decision,'Blocked');
    }
  });
  await check('SEC-012 expiry alerts, evidence reviews and dates survive restart',async()=>{
    const certs=(opts,actor='staff-B-hr')=>request(api+'/certifications',actor,opts);
    const m=await certs(),r=m.rows[0],training=r.items.find(i=>i.type==='training');
    assert.equal(training.state,'Expired');
    assert(training.alert);
    const item=r.items.find(i=>i.type==='licence');
    const base={id:r.id,org:'B',shiftId,staffVersion:r.staffVersion,version:r.version,today:m.today};
    const submit={...base,op:'submit',values:{type:item.type,...item.sample}};
    await certs({body:submit});
    await restart();
    const next=(await certs()).rows[0];
    assert.deepEqual(next.items.find(i=>i.type==='training').alert,training.alert);
    const key=randomUUID(),reviewer='review-B-North';
    const body={...base,shiftId,version:next.version,op:'verify',
      values:{type:item.type,source:item.sample.source,reason:'Synthetic review'}};
    await certs({body,expected:403});
    const verified=await certs({body,key},reviewer);
    await restart();
    const restored=await certs({body,key},reviewer);
    assert(restored.replay);
    assert.deepEqual(restored.receipt,verified.receipt);
    assert.equal(restored.rows[0].items.find(i=>i.type==='licence').current.source,item.sample.source);
  });
  await check('SEC-013 handset owner, expiry and revocation survive restart and prevent uploads',async()=>{
    const read=(options,id='supervisor-B')=>request(api+'/devices',id,options);
    const model=await read(),device='Spare handset B',site=4;
    const spare=m=>m.rows.find(d=>d.device===device);
    const primary=m=>m.rows.find(d=>d.device==='Demo handset B');
    const initial=spare(model);
    const actor={org:'B',site,device,id:'guard-B'};
    const command=(d,op)=>({op,device,site,org:'B',version:d.version,shiftId,staffVersion:model.owner.version});
    if(initial.state==='AVAILABLE') {
      const pair=await createAppKey(),key=randomUUID();
      const body={...command(initial,'request'),attestation:'pass'};
      const headers=await appProof(shiftId,actor,body,key,pair);
      const requested=spare(await read({body,key,headers},actor.id));
      const approve={...command(requested,'approve'),guardian:'supervisor-B',days:7};
      const enrolled=spare(await read({body:approve}));
      await restart();
      const restored=spare(await read());
      assert.equal(restored.expires,enrolled.expires);
      assert.equal(restored.state,'ENROLLED');
      const guarded=spare(await read({},actor.id)),activateKey=randomUUID();
      const activate={...command(guarded,'activate'),challenge:guarded.challenge};
      const proof=await appProof(shiftId,actor,activate,activateKey,pair);
      const active=spare(await read({body:activate,key:activateKey,headers:proof},actor.id));
      assert.equal(active.state,'ACTIVE');
      await read({body:{...command(active,'revoke'),reason:'Demo withdrawal'}});
    }
    const revoked=spare(await read());
    await restart();
    const after=await read();
    assert.equal(primary(after).expires,primary(model).expires);
    assert.equal(revoked.state,'REVOKED');
    assert.deepEqual(spare(after),revoked);
    assert(revoked.history.length>=4 && revoked.history.every(e=>e.owner===model.owner.id && e.expires));
    const event={id:randomUUID(),seq:1,at:Date.now(),kind:'clock'};
    const denied=await request(api+'/offline-sync','guard-spare-B',{expected:403,
      body:{op:'sync',event,site,device,shiftId},key:event.id});
    assert.equal(denied.code,'DEVICE_REVOKED');
  });
  await check('SEC-014 retains a shortage draft and its original receipt across restart',async()=>{
    const read=(...args)=>call('staffing','ops-B',...args);
    const model=await read(),s=model.sites[0],key=randomUUID();
    const body={site:s.site,version:s.version,op:'save',values:{replaces:null,postId:s.posts[0].id,slot:'early',
      minimum:20,skill:'Response',from:model.today,until:model.dates[2],days:[0,1,2,3,4,5,6]}};
    const saved=await read(body,key);
    assert(saved.sites[0].preview.some(e=>e.gap>0));
    await restart();
    const recovered=await read(body,key);
    assert(recovered.replay);
    assert.deepEqual(recovered.receipt,saved.receipt);
    assert.deepEqual(recovered.sites[0].draft,saved.receipt.after);
    await call('staffing','ops-A',body,key,403);
    await read({site:s.site,version:recovered.sites[0].version,op:'discard',values:{id:saved.receipt.after.id}});
  });
  await check('SEC-015 restores drafts, refuses duplicate bookings and retains publication IDs',async()=>{
    const read=(...args)=>call('schedule','ops-B',...args);
    const s=(await read()).sites[0],d=s.days.slice(2).find(d=>d.state==='Draft' && !d.assignments.length &&
      d.requirements.some(r=>r.guards.some(g=>!g.reason)));
    assert(d);
    const r=d.requirements.find(r=>r.guards.some(g=>!g.reason));
    const key=randomUUID(),body={site:s.site,date:d.date,op:'assign',version:d.version,
      values:{requirement:r.id,guard:r.guards.find(g=>!g.reason).id}};
    const saved=await read(body,key);
    await restart();
    const restored=await read(body,key);
    assert(restored.replay);
    assert.deepEqual(restored.receipt,saved.receipt);
    const site=restored.sites[0],day=site.days.find(row=>row.date===d.date);
    assert.deepEqual(site.days[1].published,s.days[1].published);
    assert.equal((await read({...body,version:day.version},randomUUID(),409)).code,'DUPLICATE');
    await read({...body,op:'remove',version:day.version,values:{assignment:day.assignments[0].id}});
  });
  await check('SEC-016 retains separate cover decisions and publishes the replacement atomically',async()=>{
    const manager='ops-A',guard='roster-A-0001';
    const scoped=(route,actor,body,...args)=>call(route,actor,body?{...body,org:'A'}:null,...args);
    const swaps=(...args)=>scoped('shift-swaps',...args);
    const schedule=body=>scoped('schedule',manager,body);
    const find=async()=>(await swaps(guard)).offers.find(o=>o.choices.some(x=>!x.problem));
    let offer=await find();
    if(!offer){
      const s=(await schedule()).sites[0];
      const canCover=r=>['A-0001','A-0003'].every(id=>r.guards.some(g=>g.id===id && !g.reason));
      let day=s.days.slice(2).find(d=>d.state==='Draft' && !d.assignments.length && d.requirements.some(canCover));
      assert(day);
      const edit=async(op,values)=>{
        const model=await schedule({site:s.site,date:day.date,op,version:day.version,values});
        day=model.sites[0].days.find(d=>d.date===day.date);
      };
      await edit('assign',{requirement:day.requirements.find(canCover).id,guard:'A-0001'});
      await edit('propose',{});
      await edit('publish',{reason:day.missing?'Demo gap retained':''});
      offer=await find();
    }
    assert(offer);
    const pending=await swaps(guard,{op:'request',id:offer.original.id,version:offer.version,
      target:offer.choices.find(x=>!x.problem).id,reason:'Synthetic cover check'});
    await restart();
    const id=pending.receipt.id,key=randomUUID();
    const row=(await swaps(manager)).requests.find(r=>r.id===id);
    const body={op:'approve',id,version:row.version,target:'',reason:'Cover verified'};
    await swaps(guard,body,key,403);
    const saved=await swaps(manager,body,key);
    await restart();
    const again=await swaps(manager,body,key);
    assert(again.replay);
    assert.deepEqual(again.receipt,saved.receipt);
    const site=(await schedule()).sites.find(s=>s.site===offer.site);
    const published=site.days.find(d=>d.date===offer.date).published;
    assert.equal(published.number,offer.number+1);
    assert(!published.assignments.some(a=>a.id===offer.original.id));
    const applied=again.requests.find(r=>r.id===id);
    await swaps(manager,{...body,op:'restore',version:applied.version,reason:'Restore integration fixture'});
  });
  await check('SEC-017 restores supervisor evidence and pairs clock samples with retention audits',async()=>{
    const history=async()=>(await call('attendance','supervisor-A')).events;
    const events=await history();
    const journal=await db.query("SELECT request_id,payload FROM preview_events WHERE module_id='attendance' AND org='A'");
    const policy=await db.query("SELECT request_id FROM preview_events WHERE module_id='privacy' AND org='A'");
    const clocks=journal.map(row=>JSON.parse(row.payload)).filter(e=>e.kind==='clock');
    assert.equal(events.length,clocks.length);
    for(const clock of clocks){
      assert(policy.some(e=>e.request_id===clock.requestId));
      assert(!/"(lat|lng|metres|accuracy|evidence)"/.test(JSON.stringify(clock)));
      assert(events.some(e=>e.id===clock.record.id && !e.sampleId));
    }
    await restart();
    assert.deepEqual(await history(),events);
    await call('attendance','supervisor-B',{op:'review',site:4,target:events[0]?.id??randomUUID(),reason:'Unknown event'},randomUUID(),403);
  });
  await check('SEC-018 restores scoped correction history separately from original evidence',async()=>{
    const cases=async actor=>(await call('attendance-exceptions',actor)).rows;
    const before=await cases('staff-A-hr');
    const foreign=await cases('staff-B-hr');
    assert(!foreign.some(b=>before.some(a=>a.assignment===b.assignment)));
    await restart();
    assert.deepEqual(await cases('staff-A-hr'),before);
    for(const row of before){
      assert.deepEqual(row.source,row.evidence.map(e=>e.id));
      for(const [index,e] of row.history.entries()) if(e.status==='Applied'){
        assert.equal(row.history[index-1].id,e.approval);
        assert.notEqual(row.history[index-2].actor,e.actor);
      }
    }
    await call('attendance-exceptions','supervisor-A',{op:'approve'},randomUUID(),403);
  });
  await check('SEC-019 reconciled hours, approval and exact export survive database reopen',async()=>{
    // Unique test-only source outside the published planner's member namespace.
    server.close();
    await server.closed;
    server=null;
    const org='B',member='test-'+randomUUID(),hr='staff-B-hr',finance='finance-B';
    const start=Date.parse('2026-12-20T12:00Z'),end=start+7200000;
    const row={org,member,assignment:randomUUID(),date:'2026-12-20',number:1,start,end,site:4};
    const attendance={...row,version:1,handoff:{...row,version:1,in:start,out:end,durationMs:end-start}};
    async function run(task) {
      const store=await openJournal('check',password);
      try {
        const handle=timesheetsPreview({shiftId},r=>({input:r.body}),Date.now,
          [{org,actors:[{org,id:hr,role:'hr'}]}],[{org:2,id:finance,role:'finance'}],()=>[row],()=>[attendance],store);
        await task(async(actor,body,key=randomUUID())=>{
          let data;
          await handle({headers:{'x-demo-actor':actor,'idempotency-key':key},method:body?'POST':'GET',body},
            (status,d)=>{assert.equal(status,200,d.code);data=JSON.parse(JSON.stringify(d));},['export','download'].includes(body?.op));
          return data;
        });
      } finally { await store.close(); }
    }
    const cmd=(m,op)=>({shiftId,org,op,id:m.rows[0].id,version:m.rows[0].version});
    let exported,key=randomUUID(),body;
    await run(async send=>{
      const review=await send(hr,{...cmd(await send(hr),'review'),claims:[{assignment:row.assignment,minutes:15}]});
      const approval=await send(finance,cmd(review,'approve'));
      body=cmd(approval,'export');
      exported=await send(finance,body,key);
    });
    await run(async send=>{
      const receipt=await send(finance,body,key);
      assert.equal(receipt.replay,true);
      assert.deepEqual(receipt.rows,exported.rows);
      const file=JSON.parse((await send(finance,cmd(receipt,'download'))).file);
      assert.equal(file.totals.regularMs,6300000);
      assert.equal(file.totals.overtimeMs,900000);
      assert.equal(file.rows[0].assignment,row.assignment);
    });
    await restart();
    await call('payroll-exports',hr,null,undefined,403);
  });
  await check('SEC-020 route version and ordered checkpoint identities persist',async()=>{
    const list=async()=>(await call('patrol-routes','ops-B')).sites.flatMap(s=>s.routes);
    const r=(await list()).find(x=>x.patrol);
    const version=r.versions.find(v=>v.state==='Effective');
    const body={site:r.site,route:r.id,revision:r.revision,op:'save',values:{
      name:'Circuit '+randomUUID(),points:version.points.slice().reverse()}};
    const key=randomUUID();
    const saved=await call('patrol-routes','ops-B',body,key);
    await restart();
    const replay=await call('patrol-routes','ops-B',body,key);
    assert(replay.replay);
    assert.deepEqual(saved.receipt,replay.receipt);
    const after=(await list()).find(x=>x.id===r.id);
    assert.deepEqual(after.versions.at(-1).points,body.values.points);
    assert.deepEqual(after.versions[0],r.versions[0]);
    assert.equal(after.run.version,r.run.version);
    await call('patrol-routes','ops-B',{...body,op:'discard',revision:after.revision,values:{}});
  });
  await check('SEC-021 scoped scan evidence and checkpoint credit survive replay',async()=>{
    const read=()=>call('checkpoint-scans','supervisor-A');
    const before=await read();
    const credits=before.events.filter(e=>e.status==='Recorded').reverse();
    assert.equal(credits.length,before.completed);
    for(const [i,e] of credits.entries()) {
      assert.equal(e.number,i+1);
      assert.equal(e.checkpoint,before.execution.points[i].id);
      assert.equal(e.device,before.device);
      assert(e.actor && e.assignment && e.clockIn && e.at && e.outcome==='VALID');
    }
    assert(!(await call('checkpoint-scans','supervisor-B')).events.some(e=>e.org==='A'));
    await restart();
    assert.deepEqual((await read()).events,before.events);
  });
  await check('SEC-022 original deadlines, missed stops and timeline survive restart',async()=>{
    const runs=()=>call('patrol-runs','supervisor-A');
    const deadlines=async()=>(await (await authenticated(api)).json()).patrols.map(p=>[p.id,p.dueAt]);
    const prior=await runs(),due=await deadlines();
    assert(Number.isSafeInteger(due[0][1]));
    await restart();
    assert.deepEqual(await deadlines(),due);
    assert.deepEqual((await runs()).execution,prior.execution);
    assert.deepEqual(prior.execution.points.filter(p=>p.state==='Missed').map(p=>p.id),prior.execution.changes[1]?.missed??[]);
    await call('patrol-runs','supervisor-A',{op:'start'},undefined,403);
  });
  await check('SEC-023 threshold, inbox dedupe, acknowledgement and handover persist',async()=>{
    const supervisor='sla-A-0',first='sla-A-1',second='sla-A-2';
    const read=(actor=supervisor,opts)=>request(api+'/automation-rules',actor,opts);
    const current=m=>m.cases.find(c=>c.attempts);
    let m=await read();
    const send=async(actor,op,values={})=>{
      const body={op,site:m.site,shiftId,source:current(m).source,version:m.version,...values};
      m=await read(actor,{body});
    };
    for(let i=0;i<2 && ['watching','overdue'].includes(current(m).state);i++)
      await send(supervisor,'jump');
    if(current(m).state==='escalated') await send(current(m).owner,'ack');
    assert.equal(current(m).state,'acknowledged');
    const from=current(m).owner,to=from===first?second:first;
    const attempts=current(m).attempts.filter(a=>a.kind===current(m).kind);
    assert.equal(attempts.length,1);
    assert(attempts[0].at>=current(m).due);
    if(!current(m).offer) await send(from,'offer',{owner:to,reason:'Test duty change'});
    const pending=current(m);
    await restart();
    m=await read();
    assert.deepEqual(current(m),pending);
    assert.equal(current(m).owner,from);
    await send(to,'accept');
    const accepted=current(m);
    assert.equal(accepted.owner,to);
    assert.equal(accepted.ack.reason,pending.offer.requestId);
    await restart();
    const restored=await read();
    assert.deepEqual(current(restored),accepted);
    assert.deepEqual(restored.patrolHistory,m.patrolHistory);
  });
  const response=(route,actor,body,expected=200,key=body?.commandId)=>
    request(api+'/'+route,actor,{body,key,expected});
  const siteBook='occurrence-book/1',supervisor='supervisor-A';
  await check('SEC-024 corrections keep the original, author, site and time',async()=>{
    const body={shiftId,text:'Check demo loading bay',handoverState:'Open'},key=randomUUID();
    const first=await response(siteBook,supervisor,body,201,key);
    const last=await response(siteBook,supervisor,{shiftId,text:'Demo bay two',correctionOf:first.saved},201);
    assert.equal((await response(siteBook,supervisor,body,200,key)).saved,first.saved);
    await restart();
    assert.deepEqual((await response(siteBook,'client-A')).entries,last.entries);
    await response(siteBook,'supervisor-B',null,403);
    await response(siteBook,'client-A',{shiftId,text:'Not allowed'},403);
    await response(siteBook,supervisor,body,409,key);
  });
  await check('SEC-025 signed delay and open occurrence survive restart',async()=>{
    const route=siteBook+'/briefing';
    const model=await response(route,supervisor);
    const {version,digest,people,site}=model;
    const guard=people.find(p=>p.role==='guard');
    const delay={shiftId,commandId:randomUUID(),actor:supervisor,version,digest,site,
      step:'unavailable',target:guard.id,reason:'Demo relief needed'};
    const prior=model.delays.at(-1);
    const saved=prior?.version===version?{receipt:prior}:await response(route,supervisor,delay);
    await response(route,supervisor,{...delay,version:saved.receipt.version,commandId:randomUUID()},409);
    if(model.assignment) {
      const sign=(actor,step,v,extra={})=>response(route,actor,{shiftId,site,actor,step,digest,
        version:v,commandId:randomUUID(),reviewed:true,checked:model.items.map(i=>i.id),
        sos:model.items.filter(i=>i.sos).map(i=>i.id),...extra});
      const outgoing=await sign(supervisor,'outgoing',saved.receipt.version,{target:'relief-A',note:'Check bay two'});
      const signed=await sign('relief-A','incoming',outgoing.version);
      await restart();
      const record=(await response(route,supervisor)).records.at(-1);
      assert.deepEqual(record,signed.records.at(-1));
      assert.equal(record.incoming.actor,'relief-A');
      assert.equal(record.outgoing.actor,supervisor);
    }
    await restart();
    const restored=await response(route,'relief-A');
    assert.deepEqual(restored.delays.at(-1),saved.receipt);
    assert(restored.items.some(i=>i.history?.at(-1)?.text==='Demo bay two'));
    await response(route,'relief-B',null,403);
  });
  let caseRow,attachment;
  const casesRoute='site-incidents',operator='operator-A';
  const stepCase=async(op,extra={},expected=200)=>{
    const body={shiftId,commandId:randomUUID(),org:'A',site:1,id:caseRow?.id??'',version:caseRow?.version??0,
      op,...(op==='evidence'?{}:{note:'Demo '+op}),...extra};
    const m=await response(casesRoute,operator,body,expected);
    if(expected===200) caseRow=m.cases.find(r=>r.id===m.receipt.id);
  };
  await check('SEC-026 assignments and attributable severity changes survive restart',async()=>{
    await stepCase('report',{category:'Lighting issue',severity:'Medium'});
    await stepCase('assign',{target:operator},403);
    await stepCase('triage');
    await stepCase('severity',{severity:'High'});
    await stepCase('assign',{target:operator});
    await stepCase('investigate');
    await stepCase('evidence');
    await restart();
    const restored=(await response(casesRoute,operator)).cases.find(r=>r.id===caseRow.id);
    assert.deepEqual(restored,caseRow);
    assert.equal(restored.assignee,operator);
    assert.equal(restored.history.length,6);
    assert(!(await response(casesRoute,'operator-B')).cases.some(r=>r.id===caseRow.id));
    assert((await response(siteBook+'/briefing',supervisor)).items.some(i=>i.id===caseRow.id));
  });
  const evidenceRoute=()=>casesRoute+'/'+caseRow.id+'/evidence';
  await check('SEC-027 ciphertext, access history and hold persist without restoring grants',async()=>{
    const send=(op,file,extra={},expected=200)=>response(evidenceRoute(),supervisor,
      {op,shiftId,org:'A',site:1,version:caseRow.version,commandId:randomUUID(),
        file:file?.id??'',fileVersion:file?.version??0,...extra},expected);
    const bad=(await send('attach',null,{sample:'quarantine'})).files[0];
    assert.equal(bad.state,'Quarantined');
    await send('preview',bad,{},403);
    const attached=await send('attach',null,{sample:'summary'});
    const held=await send('hold',attached.files[0],{reason:'Demo case review'});
    const pending=await send('prepare',held.files[0]);
    assert(pending.ticket);
    await restart();
    const restored=await response(evidenceRoute(),supervisor);
    attachment=restored.files[0];
    assert.equal(attachment.pending,null);
    assert(attachment.hold);
    assert.deepEqual(attachment.events,pending.files[0].events);
    await send('download',attachment,{ticket:pending.ticket},403);
    const preview=await send('preview',attachment);
    assert.equal(createHash('sha256').update(Buffer.from(preview.content.base64,'base64')).digest('hex'),attachment.sha256);
    await response(evidenceRoute(),'supervisor-B',null,403);
  });
  await check('SEC-028 verified actions retain prior evidence on audited reopen',async()=>{
    const manager='manager-A',route='site-investigations';
    let version=0;
    const step=async(op,extra,person=supervisor)=>{
      const model=await response(route,person,{shiftId,org:'A',site:1,id:caseRow.id,
        caseVersion:caseRow.version,version:version++,commandId:randomUUID(),op,...extra});
      return model.cases.find(r=>r.id===caseRow.id);
    };
    await step('assign',{target:supervisor},manager);
    const added=await step('add',{owner:supervisor,due:new Date(Date.now()+86400000*7).toISOString().slice(0,10),note:'Confirm repair'});
    const task=added.tasks[0].id;
    await step('complete',{task,file:attachment.id,note:'Checked repair'});
    await step('submit',{note:'Reviewed repair',witness:false,consent:false});
    await step('verify',{confirmed:true},manager);
    await step('reopen',{note:'Recheck after dark'},manager);
    const saved=await step('reopenTask',{task,note:'Check again'});
    await restart();
    const restored=(await response(route,manager)).cases.find(r=>r.id===caseRow.id);
    assert.deepEqual(restored,saved);
    assert.equal(restored.history.at(-1).previous.evidence.id,attachment.id);
    const file=(await response(evidenceRoute(),supervisor)).files.find(f=>f.id===attachment.id);
    assert.equal(file.events.at(-1).action,'Linked to '+task);
  });
  await check('SEC-029 SOS requires guard authority and retains scoped history on restart',async()=>{
    const route='sos-drill',model=await response(route,operator);
    assert.equal(model.org,'A');
    await response(route,operator,{shiftId,commandId:randomUUID(),op:'raise',version:0,id:'',
      site:1,org:'A',clockIn:randomUUID(),createdAt:model.now},403);
    await restart();
    assert.deepEqual((await response(route,operator)).drill,model.drill);
    assert.equal((await response(route,'operator-B')).org,'B');
  });
  let alarm;
  const owner='operator2-A';
  const alertAction=async(action,actor,note='',target='',expected=200)=>{
    const body={shiftId,org:'A',site:1,commandId:randomUUID(),id:alarm.id,version:alarm.version,action,note,target};
    const m=await response('alerts',actor,body,expected);
    if(expected===200) alarm=m.alerts.find(a=>a.id===body.id);
    return body;
  };
  await check('SEC-030 contested claim, reassignment and fresh acknowledgement survive restart',async()=>{
    await stepCase('escalate');
    const find=async()=>(await response('alerts',operator)).alerts.find(a=>a.source===caseRow.id);
    alarm=await find();
    const claim=await alertAction('claim',operator);
    await response('alerts',owner,{...claim,commandId:randomUUID()},409);
    await alertAction('acknowledge',operator);
    await alertAction('reassign',supervisor,'Shift change',owner);
    assert.equal(alarm.acknowledgedAt,null);
    await alertAction('acknowledge',operator,'','',403);
    await alertAction('acknowledge',owner);
    await restart();
    assert.deepEqual(await find(),alarm);
    assert(!(await response('alerts','operator-B')).alerts.some(a=>a.id===alarm.id));
  });
  await check('SEC-031 dispatch resumes en route and prevents premature alert closure',async()=>{
    const route='response-drill',responder='responder-01-A';
    const row=m=>m.rows.find(r=>r.id===alarm.id);
    let version=0;
    const send=async(action,actor,target='')=>row(await response(route,actor,{shiftId,org:'A',site:1,
      commandId:randomUUID(),alertId:alarm.id,alertVersion:alarm.version,version:version++,action,target}));
    await send('assign',owner,responder);
    await alertAction('resolve',owner,'Too early','',409);
    await send('accept',responder);
    const departed=await send('depart',responder);
    await restart();
    assert.deepEqual(row(await response(route,responder)).history,departed.history);
    await send('arrive',responder);
    const resolved=await send('resolve',responder);
    await restart();
    const history=row(await response(route,owner)).history;
    assert.deepEqual(history,resolved.history);
    assert.deepEqual(history.map(e=>e.state),['REQUESTED','ACCEPTED','EN_ROUTE','ON_SCENE','RESOLVED']);
    await alertAction('resolve',owner,'Demo completed');
  });
  await check('SEC-032 access changes withhold pending deliveries and preserve the radio log',async()=>{
    const route='communications/1';
    const read=actor=>response(route,actor);
    const {guardAccess,rosterVersion}=await read(supervisor);
    const target=guardAccess.guard;
    let revision=rosterVersion;
    const form=extra=>({shiftId,org:'A',site:1,commandId:randomUUID(),rosterVersion:revision,...extra});
    const access=async enabled=>{
      revision=(await response(route,supervisor,form({kind:'access',target,enabled}))).rosterVersion;
    };
    if(!guardAccess.enabled) await access(true);
    const message=form({kind:'chat',text:'Demo gate',recipients:[target],direction:'',lost:true});
    await response(route,operator,message,503);
    const replay=await response(route,operator,message);
    assert(replay.replay);
    const {id,version}=replay.receipt;
    await access(false);
    await restart();
    await response(route,target,null,403);
    await access(true);
    const receipt=await response(route,operator,form({kind:'receipt',id,version,target,outcome:'deliver'}));
    assert.equal(receipt.rows.find(r=>r.id===id).targets[0].state,'Withheld');
    const radio=await response(route,operator,form({kind:'radio',text:'Demo exchange',recipients:[target],
      direction:'Incoming',lost:false}));
    await restart();
    const inbox=await read(target);
    assert(!inbox.rows.some(r=>r.id===id));
    assert.deepEqual(inbox.rows.find(r=>r.id===radio.receipt.id),radio.rows.find(r=>r.id===radio.receipt.id));
    await response(route,'operator-B',null,403);
  });
  await check('SEC-033 feed sample keeps its identity and receipt after restart',async()=>{
    const route='events/sample',key=randomUUID();
    const sample=(actor,expected=200)=>response(route,actor,{shiftId,site:'1'},expected,key);
    const first=await sample(operator);
    assert(first.id && first.requestId);
    await sample('operator-B',403);
    await sample(owner,409);
    await restart();
    assert.deepEqual(await sample(operator),first);
  });
  await check('SEC-026/049 desk triage, escalation and acknowledgement survive restart',async()=>{
    const read=(actor='sla-A-0',opts)=>request(api+'/automation-rules',actor,opts);
    let state=await read();
    const action=async(op,fields={},actor='sla-A-0')=>{
      state=await read(actor,{body:{op,site:state.site,version:state.version,shiftId,...fields}});
    };
    const rule=()=>state.rules.find(r=>r.trigger==='incident' && r.state==='active');
    if(!rule()) {
      await action('simulate',{trigger:'incident',minutes:5,cooldown:15,owner:'sla-A-1',override:'manager'});
      const revision=state.rules.at(-1).revision;
      await action('review',{trigger:'incident',revision});
      await action('activate',{trigger:'incident',revision,replace:null});
    }
    const report=async()=>{
      caseRow=null;
      await stepCase('report',{category:'Lighting issue',severity:'Medium'});
      state=await read();
      const c=state.cases.find(c=>c.source===caseRow.id);
      assert.equal(c.state,'watching');
      assert.equal(c.due-c.sourceAt,rule().minutes*60000);
      assert(!JSON.stringify(c).includes('Demo report'));
      return c.source;
    };
    const early=await report();
    await stepCase('triage');
    const source=await report();
    const current=()=>state.cases.find(c=>c.source===source);
    assert.equal(state.cases.find(c=>c.source===early).state,'satisfied');
    await action('reroute',{source,owner:'sla-A-2',reason:'Coverage change'});
    for(let i=0;i<4 && current().state==='watching';i++) await action('advance');
    assert.equal(current().state,'escalated');
    await stepCase('triage');
    await action('replay',{source});
    assert.equal(current().reminders,0);
    const before=current();
    await restart();
    state=await read();
    assert.deepEqual(current(),before);
    const briefing=()=>response(siteBook+'/briefing',supervisor);
    const pending=await briefing();
    const overview=()=>response('site-overview',operator);
    const home=await overview();
    assert(home.cases.some(c=>c.id===source && c.state==='Triaged'));
    assert(!JSON.stringify(home).includes('Demo report'));
    assert(home.obligations.some(c=>c.id==='SLA-'+source));
    const other=await response('site-overview','operator-B');
    assert(!JSON.stringify(other).includes(source));
    await response('site-overview',supervisor,null,403);
    await response('site-overview',operator,{op:'change'},405);
    assert(!pending.items.some(i=>/^INC-\d{3}$/.test(i.id)));
    assert.equal(pending.items.find(i=>i.id==='SLA-'+source).assignee,'Operator 2 · A');
    assert(!(await read('sla-B-0')).cases.some(c=>c.source===source));
    await action('ack',{source},'sla-A-2');
    const ack=current();
    await restart();
    state=await read();
    assert.equal(ack.state,'acknowledged');
    assert.deepEqual(current(),ack);
    const after=await briefing();
    assert.notEqual(after.digest,pending.digest);
    assert(!(await overview()).obligations.some(c=>c.id==='SLA-'+source));
    assert(!after.items.some(i=>i.id==='SLA-'+source));
    assert(after.items.some(i=>i.id===source && i.state==='Triaged'));
    assert.equal(state.cases.filter(c=>c.source===source).length,1);
  });
  await check('Connection loss blocks stale reads and writes without a file fallback',async()=>{
    const prior=await vehicle();
    const [lease]=await db.query('SELECT IS_USED_LOCK(DATABASE()) owner');
    const id=Number(lease.owner);
    assert(Number.isSafeInteger(id) && id>0);
    // The check-only single writer above owns this session.
    await db.query('KILL CONNECTION '+id);
    await fleet(null,undefined,503);
    for(const [route,actor] of [['billing-integration','owner-B'],['subscriptions','owner-B'],
      ['maps','operator-B'],['offline-sync','supervisor-B'],['location-policy','guard-B'],
      ['automation-rules','sla-B-0'],['readiness','readiness-B-engineering'],['settings','settings-B-company_owner'],
      ['customers','crm-B-account_manager'],['contracts','crm-B-account_manager'],['posts','ops-B'],
      ['zones','ops-B'],['staff','staff-B-hr'],['certifications','staff-B-hr'],['staffing','ops-B'],['schedule','ops-B'],['shift-swaps','ops-B'],['attendance','supervisor-A'],['attendance-exceptions','supervisor-A'],['timesheets','staff-B-hr'],['payroll-exports','finance-B'],['patrol-routes','ops-B'],['checkpoint-scans','supervisor-A'],['patrol-runs','supervisor-A'],['occurrence-book/1','supervisor-A'],['occurrence-book/1/briefing','supervisor-A'],['site-incidents','operator-A'],['site-overview','operator-A'],[evidenceRoute(),supervisor],['site-investigations','manager-A'],['sos-drill',operator],['alerts',operator],['response-drill',operator],['communications/1',operator],['events/history',operator],['events/sample',operator],['inspections/4','staffing-B-4'],['visitors/4-main','guard-B'],['equipment/4','logistics-B'],['vehicles/north','fleet-B-north'],['trips/north','fleet-B-north'],['leave/north','hr-B-north'],['notifications','admin-b'],['outbox','admin-b'],['qr-adapter','guard-B'],['devices','supervisor-B']])
      await request(api+'/'+route,actor,{expected:503});
    await fleet({kind:'renew',branch:'north',plate:prior.plate,version:prior.version,licence:'2030-01-01'},randomUUID(),503);
    await restart();
    assert.deepEqual(await vehicle(),prior);
  });
} finally {
  if(server) { server.close(); await server.closed; }
  await db.end();
}
