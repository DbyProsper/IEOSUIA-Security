import { it } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync,readdirSync,unlinkSync,rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startAttendanceDemo } from './attendance-demo.mjs';
import { startOperationsPreview } from './operations-preview.mjs';
import { demoSessions } from './event-stream-preview.mjs';
import { mergeBatch,catchUp } from '../../web/public/operations/event-stream.js';
import example from '../../web/public/operations/example.cjs';

const actor = 'operator-01';
const empty = {rows:[],end:0,cursor:null,older:null};
async function fixture(t,integrated=false) {
  let shift = example();
  const sessions = demoSessions(shift.sites);
  const dir = integrated && mkdtempSync(join(tmpdir(),'sec033-'));
  const server = integrated
    ? await startAttendanceDemo(0,()=>Date.UTC(2026,11,19,10),'site-stream',join(dir,'drills.jsonl'))
    : await startOperationsPreview(0,shift,Date.now,sessions);
  t.after(async () => {
    server.emit('preview-stop');
    await new Promise(resolve => server.close(resolve));
    if (dir) {
      for (const file of readdirSync(dir)) unlinkSync(join(dir,file));
      rmdirSync(dir);
    }
  });
  const origin = 'http://127.0.0.1:' + server.address().port;
  const api = origin + '/api/preview/operations';
  if (integrated) shift = await (await fetch(api)).json();
  const shiftId = shift.shiftId;
  const post = (path,body,session = actor,key = randomUUID()) => fetch(api + path,{
    method:'POST',headers:{origin,'Content-Type':'application/json','X-Demo-Actor':session,'Idempotency-Key':key},
    body:JSON.stringify({shiftId,...body})});
  const sample = (site = '4',session = actor,key) => post('/events/sample',{site},session,key);
  const queue = async (session=actor) => (await fetch(api + '/alerts',{headers:{'X-Demo-Actor':session}})).json();
  function open({session = actor,site = 'all',after = '',shift = shiftId,from = origin} = {}) {
    const url = new URL(api+'/events');
    url.protocol = 'ws:';
    url.search = new URLSearchParams({session,site,after,shift});
    const ws = new WebSocket(url,{headers:{origin:from}});
    const messages = [];
    let receive;
    function push(packet) {
      if (receive) {const resolve = receive;receive = null;resolve(packet);}
      else messages.push(packet);
    }
    ws.onmessage = e => push(JSON.parse(e.data));
    ws.onerror = () => push({type:'error'});
    ws.onclose = e => push({type:'closed',code:e.code});
    async function next(timeoutMs = 2400) {
      if (messages.length) return messages.shift();
      let timeout;
      try {
        return await new Promise((resolve,reject) => {
          receive = resolve;
          timeout = setTimeout(() => reject(new Error('No stream packet')),timeoutMs);
        });
      } finally {clearTimeout(timeout);}
    }
    return {next,close:() => ws.close()};
  }
  return {sessions,open,post,sample,queue,shift,scope:{shiftId,session:actor,company:'A',site:'all',sites:['1','4']}};
}

it('SEC-033 only committed changes publish, reading and replaying never acknowledge or complete alerts',async t => {
  const {open,post,queue} = await fixture(t);
  const before = await queue(), stream = open();
  const initial = await stream.next();
  assert.equal(initial.type,'snapshot');
  assert.equal(initial.rows.length,2);
  assert.equal((await stream.next()).type,'ready');
  assert.deepEqual(await queue(),before);
  const command = {id:'ALT-002',version:1,action:'claim',note:'',target:''};
  const key = randomUUID();
  assert.equal((await post('/alerts',command,actor,key)).status,200);
  assert.equal((await stream.next()).rows[0].title,'Alert claimed');
  assert.equal((await post('/alerts',command,actor,key)).status,200);
  assert.equal((await post('/alerts',command)).status,409);
  await post('/alerts',{...command,version:2,action:'note',note:'Fictional private note'});
  const update = await stream.next();
  assert.equal(update.end,4);
  assert.equal(update.rows[0].title,'Alert note added');
  assert.ok(!JSON.stringify(update).includes('Fictional private note'));
  const resume = open({after:initial.cursor});
  assert.equal((await resume.next()).rows.length,2);
  assert.equal((await resume.next()).type,'ready');
  assert.equal((await queue()).alerts.find(a => a.id === 'ALT-002').state,'Assigned');
});

it('SEC-033 rejects foreign, altered, cross-role and cross-site cursors for replay and pagination',async t => {
  const {open,post,sample} = await fixture(t);
  const a = open({site:'1'});
  const {cursor} = await a.next();
  for (const change of [{session:'manager-02'},{session:'manager-01'},{site:'4'},{after:cursor+'X'}]) {
    const b = open({site:'1',after:cursor,...change});
    assert.deepEqual(await b.next(),{type:'closed',code:4409});
  }
  assert.equal((await post('/events/history',{site:'1',before:cursor},'manager-02')).status,409);
  assert.equal((await sample('2')).status,403);
  assert.equal((await open({site:'2'}).next()).code,4403);
  assert.equal((await open({shift:randomUUID()}).next()).code,4403);
  assert.equal((await open({from:'http://invalid.example'}).next()).type,'error');
});

it('SEC-033 overlapping site numbers and company switches isolate content and sequence counts',async t => {
  const {open,sample,shift} = await fixture(t);
  assert.ok(!JSON.stringify(shift).includes('Hillcrest Plaza'));
  const b = open({session:'manager-02',site:'1'}), a = open({site:'1'});
  const first = await b.next();
  assert.deepEqual(first.sites.map(s => s.name),['Hillcrest Plaza']);
  assert.equal(first.rows[0].siteName,'Hillcrest Plaza');
  assert.equal((await a.next()).rows[0].siteName,'Northbank Exchange');
  await a.next(); await b.next();
  await sample('4');
  await sample('1','manager-02');
  await sample('1');
  assert.equal((await b.next()).rows[0].siteName,'Hillcrest Plaza');
  const change = await a.next();
  assert.equal(change.end,2);
  assert.equal(change.rows[0].siteName,'Northbank Exchange');
  assert.equal((await open({session:'manager-01',site:'2'}).next()).type,'ready');
});

it('SEC-033 revoked session or changed site grant closes an existing socket before publication',async t => {
  const {open,sessions,sample} = await fixture(t);
  for (const revoke of [() => sessions[0].sites.pop(),() => sessions[0].revoked = true]) {
    const stream = open();
    await stream.next(); await stream.next();
    revoke();
    await sample('4','manager-01');
    assert.deepEqual(await stream.next(),{type:'closed',code:4403});
  }
  assert.equal((await open().next()).code,4403);
  assert.equal((await sample()).status,403);
});

it('SEC-033 an idle revoked session closes on heartbeat without an event',async t => {
  const {open,sessions} = await fixture(t);
  const stream = open();
  await stream.next(); await stream.next();
  sessions[0].revoked = true;
  assert.deepEqual(await stream.next(5000),{type:'closed',code:4403});
});

it('SEC-033 reconnect catches up across pages, handles an initially empty site and deduplicates retries',async t => {
  const {open,sample,post,scope} = await fixture(t);
  const filters = {session:'manager-01',site:'3'};
  const s = {...scope,...filters,sites:['3']};
  const first = open(filters);
  let state = mergeBatch(empty,await first.next(),s);
  first.close();
  for (let i=0;i<14;i++) {
    const key = randomUUID();
    const a = await sample('3',filters.session,key);
    const b = await sample('3',filters.session,key);
    assert.deepEqual(await a.json(),await b.json());
  }
  const stream = open({...filters,after:state.cursor});
  for (const size of [6,6,2,0]) {
    const batch = await stream.next();
    assert.equal(batch.rows.length,size);
    state = mergeBatch(state,batch,s);
  }
  assert.equal(state.end,14);
  assert.equal(new Set(state.rows.map(r => r.id)).size,14);
  const fresh = open(filters);
  let page = mergeBatch(empty,await fresh.next(),s);
  page = mergeBatch(page,await fresh.next(),s);
  assert.equal(page.rows.length,6);
  for (let i=0;i<2;i++) {
    const res = await post('/events/history',{site:'3',before:page.older},filters.session);
    assert.equal(res.status,200);
    page = mergeBatch(page,await res.json(),s);
  }
  assert.deepEqual(page,state);
  assert.equal((await open({...filters,after:state.cursor}).next()).type,'ready');
});

it('SEC-033 invalid, out-of-order, repeated or misdirected batches cannot advance the last good position',async t => {
  const {open,sample,scope} = await fixture(t);
  const stream = open();
  const state = mergeBatch(empty,await stream.next(),scope);
  await stream.next();
  await sample(); await sample();
  const first = await stream.next(),second = await stream.next();
  const retained = structuredClone(state);
  for (const bad of [second,{...first,company:'B'},{...first,rows:[{...first.rows[0],seq:22}]},
    {...first,rows:[{...first.rows[0],site:'3'}]},{...first,rows:[{...first.rows[0],id:state.rows[0].id}]}])
    assert.throws(() => mergeBatch(state,bad,scope));
  assert.deepEqual(state,retained);
  const accepted = mergeBatch(state,first,scope);
  assert.throws(() => mergeBatch(accepted,first,scope));
  assert.equal(mergeBatch(accepted,second,scope).end,4);
});

it('SEC-033 response changes publish separately from the alert status',async t => {
  const {post,open,queue} = await fixture(t);
  for (const [version,action] of [[1,'claim'],[2,'acknowledge']])
    await post('/alerts',{id:'ALT-002',action,version,note:'',target:''});
  const stream = open({site:'4'});
  await stream.next(); await stream.next();
  const res = await post('/response-drill',{alertId:'ALT-002',alertVersion:3,version:0,action:'assign',target:'responder-01'});
  assert.equal(res.status,200);
  const [event] = (await stream.next()).rows;
  assert.equal(event.title,'Response requested');
  assert.equal((await queue()).alerts.find(a => a.id === 'ALT-002').state,'Acknowledged');
});

it('SEC-033 site feed inherits operator and manager grants, isolates streams and rejects borrowed positions',async t=>{
  const {open,sample,post,shift} = await fixture(t,true);
  assert.deepEqual(shift.streamProfiles.filter(p=>p.queue).map(p=>p.id),
    shift.alertProfiles.filter(p=>!p.supervisor).map(p=>p.id));
  const a = open({session:'ops-A'}), b = open({session:'operator-B'});
  const first = await a.next(), other = await b.next();
  assert.deepEqual(first.sites.map(s=>s.id),['1','2']);
  assert.deepEqual(other.sites.map(s=>s.id),['4']);
  assert.deepEqual(first.rows.map(r=>r.reference),['ALT-A-001']);
  assert.deepEqual(other.rows.map(r=>r.reference),['ALT-B-001']);
  for (const session of ['operator-A','ops-B','operator-B']) {
    assert.equal((await open({session,after:first.cursor}).next()).code,4409);
    assert.equal((await post('/events/history',{site:'all',before:first.cursor},session)).status,409);
  }
  for (const session of ['supervisor-B','guard-A','operator-01'])
    assert.equal((await open({session}).next()).code,4403);
  assert.equal((await sample('2','operator-A')).status,403);
  assert.equal((await sample('4','ops-A')).status,403);
  assert.equal((await open({session:'ops-A',site:'2'}).next()).end,0);
  await a.next(); await b.next();
  await sample('2','ops-A'); await sample('4','operator2-B');
  for (const [stream,site] of [[a,'2'],[b,'4']]) {
    const update = await stream.next();
    assert.equal(update.rows[0].site,site);
    assert.equal(update.end,2);
  }
});

it('SEC-033 Westgate claim, acknowledgement, note and response replay once without note contents or false closure',async t=>{
  const {open,post,queue} = await fixture(t,true);
  const session = 'operator-B', org = 'B', site = 4, id = 'ALT-B-001';
  const send = (body,commandId=randomUUID(),route='/alerts') =>
    post(route,{org,site,commandId,...body},session,commandId);
  const alert = (version,action,note='')=>({id,version,action,note,target:''});
  const s = open({session});
  const {cursor} = await s.next();
  await s.next();
  const key = randomUUID();
  assert.equal((await send(alert(1,'claim'),key)).status,200);
  const claim = await s.next();
  assert.equal(claim.rows[0].title,'Alert claimed');
  s.close();
  assert.equal((await send(alert(1,'claim'),key)).status,200);
  assert.equal((await send(alert(1,'claim'))).status,409);
  assert.equal((await send(alert(2,'acknowledge'))).status,200);
  assert.equal((await send(alert(3,'note','Private test note'))).status,200);
  const response = {alertId:id,version:0,alertVersion:4,action:'assign',target:'responder-01-B'};
  const request = randomUUID();
  for (let i=0;i<2;i++) assert.equal((await send(response,request,'/response-drill')).status,200);
  const resume = open({session,after:cursor});
  const batch = await resume.next();
  assert.deepEqual(batch.rows.map(r=>r.title),['Alert claimed','Alert acknowledged','Alert note added','Response requested']);
  assert.equal(batch.rows[0].id,claim.rows[0].id);
  assert.equal(batch.rows[3].reference,'RSP-B-001');
  assert.ok(batch.rows.every(r=>r.site==='4' && r.detail===id));
  for (const value of [key,request,'Private test note','responder-01-B']) assert.ok(!JSON.stringify(batch).includes(value));
  assert.equal((await resume.next()).end,5);
  assert.equal((await open({session:'operator-A'}).next()).end,1);
  const current = (await queue(session)).alerts.find(r=>r.id===id);
  assert.equal(current.state,'Acknowledged');
  assert.equal(current.response.active,true);
});

it('SEC-033 interrupted catch-up keeps the displayed position until a complete ordered replay is ready',async t=>{
  const {open,sample,shift,post} = await fixture(t,true);
  const session = 'operator-A', site = '1';
  const begin = catchUp(empty,{company:'A',shiftId:shift.shiftId,site,session,sites:[]});
  const first = open({session,site});
  assert.equal(begin(await first.next()),undefined);
  const {state,scope} = begin(await first.next());
  first.close();
  for(let i=0;i<8;i++) assert.equal((await sample(site,session)).status,200);
  const resume = ()=>open({session,site,after:state.cursor});
  const broken = resume(), page = await broken.next();
  broken.close();
  assert.equal(catchUp(state,scope)(page),undefined);
  assert.equal(state.end,1);
  const second = resume(), again = await second.next(), last = await second.next(), ready = await second.next();
  assert.deepEqual(page,again);
  for(const bad of [last,ready,{...page,sites:[{id:'4'}]},{...page,older:'1.invalid'},
    {...page,rows:[],end:page.start,cursor:state.cursor}])
    assert.throws(()=>catchUp(state,scope)(bad));
  const finish = catchUp(state,scope);
  finish(again); finish(last);
  assert.equal(finish({...ready,sites:[{id:'4'}]}).unavailable,true);
  const complete = finish(ready);
  assert.equal(complete.caught,8);
  assert.equal(new Set(complete.state.rows.map(r=>r.id)).size,9);
  const fresh = await open({session,site}).next();
  const history = await (await post('/events/history',{site,before:fresh.older},session)).json();
  assert.deepEqual([...history.rows,...fresh.rows],complete.state.rows);
});
