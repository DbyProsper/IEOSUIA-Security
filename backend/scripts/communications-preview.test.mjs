import { it } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import example from '../../web/public/operations/example.cjs';
import { startOperationsPreview } from './operations-preview.mjs';

const desk = 'operator-01', guard = 'guard-01', supervisor = 'supervisor-01';
const chat = {kind:'chat',text:'Demo log ready',recipients:[guard],direction:'',lost:false};
const bulletin = {...chat,kind:'bulletin',recipients:[guard,supervisor]};
const radio = {...chat,kind:'radio',direction:'Incoming'};
const receipt = ({id,version},target = guard,outcome = 'deliver') => ({kind:'receipt',id,version,target,outcome});

async function fixture(t) {
  const shift = example();
  const server = await startOperationsPreview(0,shift);
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const api = origin + '/api/preview/operations';
  const get = (actor,site = 4) => fetch(api + '/communications/' + site,{headers:{'X-Demo-Actor':actor}});
  const read = async (actor,site) => {
    const res = await get(actor,site);
    assert.equal(res.status,200);
    return (await res.json()).rows;
  };
  const post = (actor,body,key = randomUUID(),site = 4,from = origin) =>
    fetch(api + '/communications/' + site,{method:'POST',headers:{origin:from,'X-Demo-Actor':actor,
      'Content-Type':'application/json','Idempotency-Key':key},body:JSON.stringify({shiftId:shift.shiftId,...body})});
  const save = async (...args) => {
    const res = await post(...args);
    assert.equal(res.status,200);
    return (await res.json()).receipt;
  };
  return {api,shift,get,read,post,save};
}

it('SEC-032 unreceived chat stays private until an explicit simulated receipt',async t => {
  const {save,read,api,post} = await fixture(t);
  const sent = await save(desk,chat);
  assert.equal((await read(desk))[0].targets[0].state,'Sent');
  assert.deepEqual(await read(guard),[]);
  assert.deepEqual(await read(supervisor),[]);
  assert.ok(!(await (await fetch(api)).text()).includes(chat.text));
  assert.equal((await post(guard,receipt(sent))).status,403);
  assert.equal((await post(supervisor,receipt(sent))).status,403);
  await save(desk,receipt(sent));
  const [copy] = await read(guard);
  assert.equal(copy.text,chat.text);
  assert.deepEqual(copy.events.map(e => [e.state,e.source]),[['Sent','Operator 01'],['Delivered','Demo provider']]);
  assert.ok(copy.events.every(e => Number.isFinite(Date.parse(e.at))));
  assert.ok(copy.events.every(e => !Object.hasOwn(e,'key')));
  assert.deepEqual(await read(supervisor),[]);
});

it('SEC-032 ambiguous submission reconciles once with a bound request ID',async t => {
  const {post,save,read} = await fixture(t);
  const key = randomUUID(), body = {...chat,lost:true};
  assert.equal((await post(desk,body,key)).status,503);
  const first = await save(desk,body,key);
  assert.deepEqual(await save(desk,body,key),first);
  assert.equal((await post(desk,{...body,text:'Changed'},key)).status,409);
  assert.equal((await post(supervisor,body,key)).status,409);
  assert.equal((await post(desk,body,key,5)).status,409);
  assert.equal((await read(desk)).length,1);
  assert.deepEqual(await read(guard),[]);
});

it('SEC-032 rejects another company at the same site index, wrong site, cross-origin requests and stale shifts',async t => {
  const {api,get,post,read} = await fixture(t);
  const other = await fixture(t);
  assert.ok(!(await (await fetch(api)).text()).includes('company-b-guard'));
  assert.deepEqual((await (await get(desk)).json()).peers.map(p => p.id).sort(),[guard,supervisor]);
  for (const actor of ['company-b-guard','guard-02','client-01']) {
    assert.equal((await get(actor)).status,403);
    assert.equal((await post(actor,chat)).status,403);
    assert.equal((await post(desk,{...chat,recipients:[actor]})).status,403);
  }
  assert.equal((await post(desk,{...chat,shiftId:other.shift.shiftId})).status,409);
  assert.equal((await post(desk,chat,randomUUID(),4,'https://invalid.example')).status,403);
  assert.deepEqual(await read(desk),[]);
  await other.save(desk,radio);
  assert.deepEqual(await read(desk),[]);
});

it('SEC-032 delivery after revocation is withheld, including after access returns',async t => {
  const {get,post,read,save,shift} = await fixture(t);
  const sent = await save(desk,chat);
  const sites = shift.bookActors.find(p => p.id === guard).sites;
  sites.splice(0);
  assert.equal((await get(guard)).status,403);
  assert.equal((await post(desk,chat)).status,403);
  await save(desk,receipt(sent));
  const [row] = await read(desk);
  assert.equal(row.targets[0].state,'Withheld');
  assert.equal(row.events.at(-1).outcome,'deliver');
  sites.push(3);
  assert.deepEqual(await read(guard),[]);
  assert.equal((await post(desk,receipt(row))).status,409);
});

it('SEC-032 site bulletins use the complete current audience with independent delivery outcomes',async t => {
  const {post,save,read} = await fixture(t);
  assert.equal((await post(guard,{...bulletin,recipients:[desk,supervisor]})).status,403);
  assert.equal((await post(desk,{...bulletin,recipients:[guard]})).status,409);
  const sent = await save(desk,bulletin);
  const failed = await save(desk,receipt(sent,guard,'fail'));
  assert.equal((await post(desk,receipt(sent,supervisor))).status,409);
  await save(desk,receipt(failed,supervisor));
  assert.deepEqual((await read(desk))[0].targets.map(t => t.state),['Failed','Delivered']);
  const [copy] = await read(supervisor);
  assert.equal(copy.targets.length,1);
  assert.equal(copy.events.length,2);
  assert.ok(!JSON.stringify(copy).includes(guard));
  assert.deepEqual(await read(guard),[]);
});

it('SEC-032 concurrent provider outcomes are terminal and retry keeps its first receipt',async t => {
  const {post,save,read} = await fixture(t);
  const sent = await save(desk,chat);
  const keys = [randomUUID(),randomUUID()];
  const commands = [receipt(sent),receipt(sent,guard,'fail')];
  const race = await Promise.all(commands.map((c,i) => post(desk,c,keys[i])));
  assert.deepEqual(race.map(r => r.status).sort(),[200,409]);
  const i = race.findIndex(r => r.ok);
  assert.deepEqual(await save(desk,commands[i],keys[i]),(await race[i].json()).receipt);
  assert.equal((await read(desk))[0].events.length,2);
});

it('SEC-032 radio exchanges are recorded once, site-scoped and cannot be marked delivered',async t => {
  const {post,save,read} = await fixture(t);
  const key = randomUUID();
  const recorded = await save(desk,radio,key);
  assert.deepEqual(await save(desk,radio,key),recorded);
  assert.equal((await post(desk,receipt(recorded))).status,403);
  assert.equal((await read(guard))[0].events[0].state,'Recorded');
  assert.equal((await read(supervisor))[0].direction,'Incoming');
  assert.deepEqual(await read(desk,5),[]);
  for (const extra of [{text:' '},{state:'Delivered'},{text:'a'.repeat(501)},{direction:'unknown'},{lost:true}])
    assert.equal((await post(desk,{...radio,...extra})).status,400);
  assert.equal((await read(desk)).length,1);
});
