import { it } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { startOperationsPreview } from './operations-preview.mjs';
import { demoSessions } from './event-stream-preview.mjs';
import { mergeBatch } from '../../web/public/operations/event-stream.js';
import example from '../../web/public/operations/example.cjs';

const actor = 'operator-01';
const empty = {rows:[],end:0,cursor:null,older:null};
async function fixture(t) {
  const shift = example(), sessions = demoSessions(shift.sites);
  const server = await startOperationsPreview(0,shift,Date.now,sessions);
  t.after(() => new Promise(resolve => {server.emit('preview-stop');server.close(resolve);}));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const api = origin + '/api/preview/operations';
  const shiftId = shift.shiftId;
  const post = (path,body,session = actor,key = randomUUID()) => fetch(api + path,{
    method:'POST',headers:{origin,'Content-Type':'application/json','X-Demo-Actor':session,'Idempotency-Key':key},
    body:JSON.stringify({shiftId,...body})});
  const sample = (site = '4',session = actor,key) => post('/events/sample',{site},session,key);
  const queue = async () => (await fetch(api + '/alerts',{headers:{'X-Demo-Actor':actor}})).json();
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
