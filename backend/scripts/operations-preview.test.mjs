import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { after, before, it } from 'node:test';
import { startOperationsPreview } from './operations-preview.mjs';
import example from '../../web/public/operations/example.cjs';

const {captureFollowUps, openFollowUps, validFollowUpCapture, compareFollowUps} = example;
const capture = shift => captureFollowUps(shift.shiftId, shift.incidents, shift.sites);

let server, base;
const api = '/api/preview/operations';
before(async () => {
  server = await startOperationsPreview(0);
  base = 'http://127.0.0.1:' + server.address().port;
});
after(() => new Promise(resolve => server.close(resolve)));

function logIncident(key, input, origin = base) {
  return fetch(base + api + '/incidents', {
    method: 'POST', headers: { origin, 'Content-Type': 'application/json', 'Idempotency-Key': key },
    body: JSON.stringify(input),
  });
}

it('serves the dashboard and its same-origin API and assets', async () => {
  const html = await (await fetch(base + '/operations/index.html')).text();
  assert.ok(html.includes('name="operations-api" content="' + api + '"'));
  for (const asset of ['workspace.css', 'workspace.js', 'evidence.js', 'investigations.js', 'follow-up-report.js', 'sos.js', 'sos.css', 'alerts.js', 'alerts.css', 'responses.js', 'responses.css', 'communications.js', 'communications.css', 'event-stream.js', 'event-stream.css', 'example.cjs']) {
    assert.equal((await fetch(base + '/operations/' + asset)).status, 200);
  }
  const shift = await (await fetch(base + api)).json();
  assert.deepEqual([shift.sites.length, shift.incidents.length, shift.patrols.length], [6, 3, 4]);
  assert.equal(shift.sites.reduce((sum, site) => sum + site.guards, 0), 24);
});

it('acknowledges an open incident exactly once in effect and retains it on reload', async () => {
  const url = base + api + '/incidents/INC-001/acknowledge';
  const post = () => fetch(url, { method: 'POST', headers: { origin: base } });
  const before = await (await fetch(base + api)).json();
  assert.equal(before.incidents[0].state, 'Open');
  const expected = structuredClone(before);
  expected.incidents[0].state = 'Acknowledged';
  const first = await (await post()).json();
  const history = first.incidents[0].history;
  assert.equal(history.length, 1);
  assert.equal(history[0].state, 'Acknowledged');
  assert.ok(Number.isFinite(Date.parse(history[0].at)));
  expected.incidents[0].history = history;
  assert.deepEqual(first, expected);
  assert.deepEqual(await (await post()).json(), expected);
  assert.deepEqual(await (await fetch(base + api)).json(), expected);
});

it('requires acknowledgement before resolution and preserves one history entry per change across reads', async () => {
  const fixture = await startOperationsPreview(0);
  try {
    const origin = 'http://127.0.0.1:' + fixture.address().port;
    const read = async () => (await fetch(origin + api)).json();
    const post = action => fetch(origin + api + '/incidents/INC-001/' + action,
      { method: 'POST', headers: { origin } });
    const original = await read();
    assert.equal((await post('resolve')).status, 409);
    assert.deepEqual(await read(), original);
    assert.equal((await post('acknowledge')).status, 200);
    const responses = await Promise.all([post('resolve'), post('resolve')]);
    for (const response of responses) assert.equal(response.status, 200);
    const shift = await read();
    assert.equal(shift.incidents[0].state, 'Resolved');
    assert.deepEqual(shift.incidents[0].history.map(e => e.state), ['Acknowledged','Resolved']);
    assert.deepEqual(shift.incidents.slice(1), original.incidents.slice(1));
    assert.equal((await post('acknowledge')).status, 409);
    assert.deepEqual(await read(), shift);
  } finally {
    await new Promise(resolve => fixture.close(resolve));
  }
});

it('rejects unrecognized incidents, invalid transitions and cross-origin changes', async () => {
  const original = await (await fetch(base + api)).json();
  for (const [id, origin, status] of [
    ['INC-999', base, 404], ['INC-002', base, 409], ['INC-001', 'http://elsewhere.invalid', 403],
  ]) {
    const response = await fetch(base + api + '/incidents/' + id + '/acknowledge',
      {method: 'POST', headers: {origin}});
    assert.equal(response.status, status);
  }
  assert.deepEqual(await (await fetch(base + api)).json(), original);
});

it('logs a single incident across concurrent submissions and supports the full incident lifecycle', async () => {
  const key = randomUUID();
  const input = { site: 0, name: 'Equipment fault', priority: 'High' };
  const initial = await (await fetch(base + api)).json();
  const responses = await Promise.all([logIncident(key, input), logIncident(key, input)]);
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 201]);
  const shift = await responses[0].json();
  const [incident, ...rest] = shift.incidents;
  assert.equal(incident.loggedBy, 'Operations desk (demo)');
  assert.deepEqual(rest, initial.incidents);
  assert.equal(incident.id, shift.createdIncidentId);
  assert.deepEqual([incident.state, incident.name, incident.site, incident.priority], ['Open', input.name, 0, 'High']);
  assert.match(incident.time, /^\d{2}:\d{2}$/);
  assert.ok(Date.parse(incident.loggedAt) >= Date.parse(initial.incidents[0].loggedAt));
  assert.equal((await logIncident(key, { ...input, priority: 'Low' })).status, 409);
  for (const action of ['acknowledge', 'resolve']) {
    const response = await fetch(base + api + '/incidents/' + incident.id + '/' + action, { method: 'POST', headers: {origin: base} });
    assert.equal(response.status, 200);
  }
  const refreshed = await (await fetch(base + api)).json();
  assert.equal(refreshed.incidents.length, initial.incidents.length + 1);
  assert.equal(refreshed.incidents[0].state, 'Resolved');
  assert.deepEqual(refreshed.incidents[0].history.map(row => row.state), ['Acknowledged', 'Resolved']);
});

it('rejects invalid incident forms without adding records', async () => {
  const original = await (await fetch(base + api)).json();
  const input = { site: 0, name: 'Lighting issue', priority: 'Medium' };
  for (const invalid of [{site: -1}, {name: 'Unknown type'}, {priority: 'Unknown'}]) {
    assert.equal((await logIncident(randomUUID(), { ...input, ...invalid })).status, 400);
  }
  assert.equal((await logIncident('', input)).status, 400);
  assert.equal((await logIncident(randomUUID(), input, 'http://elsewhere.invalid')).status, 403);
  assert.deepEqual(await (await fetch(base + api)).json(), original);
});

it('records one priority change per revision and preserves the original intake on replay', async () => {
  const key = randomUUID();
  const input = { site: 2, name: 'Door alarm', priority: 'Medium' };
  const initial = await (await logIncident(key, input)).json();
  const route = base + api + '/incidents/' + initial.createdIncidentId + '/';
  const change = { shiftId: initial.shiftId, version: 0, priority: 'High', reason: 'New information' };
  const post = body => fetch(route + 'priority', {
    method: 'POST', headers: { origin: base, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const responses = await Promise.all([post(change), post(change)]);
  for (const response of responses) assert.equal(response.status, 200);
  const saved = await responses[0].json();
  const [incident, ...others] = saved.incidents;
  assert.deepEqual(others, initial.incidents.slice(1));
  assert.equal(incident.state, 'Open');
  assert.equal(incident.priority, 'High');
  assert.equal(incident.history.length, 1);
  const [{at, ...details}] = incident.history;
  assert.ok(Number.isFinite(Date.parse(at)));
  assert.deepEqual(details, {kind: 'priority', from: 'Medium', to: 'High', reason: change.reason, actor:'Operations desk (demo)'});
  assert.equal((await post({...change, priority: 'Low'})).status, 409);
  assert.equal((await post({...change, reason: 'Impact reassessed'})).status, 409);
  assert.equal((await logIncident(key, input)).status, 200);
  assert.equal((await logIncident(key, {...input, priority: 'High'})).status, 409);
  for (const action of ['acknowledge', 'resolve']) {
    assert.equal((await fetch(route + action, { method: 'POST', headers: { origin: base } })).status, 200);
  }
  assert.equal((await post({...change, version: 3, priority: 'Low'})).status, 409);
  const current = await (await fetch(base + api)).json();
  assert.deepEqual(current.incidents[0].history.map(e => e.kind ?? e.state), ['priority', 'Acknowledged', 'Resolved']);
  assert.deepEqual(await (await post(change)).json(), current);
});

it('rejects invalid, unchanged, stale and cross-origin priority requests without mutating the shift', async () => {
  const initial = await (await fetch(base + api)).json();
  const change = { shiftId: initial.shiftId, version: 0, priority: 'High', reason: 'Impact reassessed' };
  const post = (body, origin = base) => fetch(base + api + '/incidents/INC-002/priority', {
    method: 'POST', headers: { origin, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  for (const invalid of [{priority: 'Urgent'}, {reason: ''}, {reason: 'Unknown'}, {version: -1}]) {
    assert.equal((await post({...change, ...invalid})).status, 400);
  }
  for (const stale of [{priority: 'Medium'}, {version: 1}, {shiftId: randomUUID()}]) {
    assert.equal((await post({...change, ...stale})).status, 409);
  }
  assert.equal((await post(change, 'http://elsewhere.invalid')).status, 403);
  assert.deepEqual(await (await fetch(base + api)).json(), initial);
});

async function alertFixture(t) {
  const {origin,guard,raise,post,advance,read} = await drillFixture(t);
  const a = 'operator-01', b = 'operator-02', supervisor = 'supervisor-01';
  const url = origin + api + '/alerts';
  const get = (actor = a) => fetch(url,{headers:{'X-Demo-Actor':actor}});
  const queue = async () => (await get()).json();
  const {shiftId} = await queue();
  const write = (actor,version,action,note = '',target = '',key = randomUUID(),extra = {}) =>
    fetch(url,{method:'POST',headers:{origin,'Content-Type':'application/json','X-Demo-Actor':actor,'Idempotency-Key':key},
      body:JSON.stringify({shiftId,id:'ALT-001',version,action,note,target,...extra})});
  const row = async () => (await queue()).alerts.find(r => r.id === 'ALT-001');
  return {a,b,supervisor,get,queue,write,row,origin,guard,raise,post,advance,read};
}

async function responseFixture(t) {
  const alerts = await alertFixture(t);
  const {origin,a,queue,write} = alerts;
  const url = origin + api + '/response-drill';
  const {shiftId} = await queue();
  const getDrill = (actor = a) => fetch(url,{headers:{'X-Demo-Actor':actor}});
  const board = async actor => (await getDrill(actor)).json();
  const command = (actor,version,action,target = '',key = randomUUID(),extra = {}) =>
    fetch(url,{method:'POST',headers:{origin,'Content-Type':'application/json','X-Demo-Actor':actor,'Idempotency-Key':key},
      body:JSON.stringify({shiftId,alertId:'ALT-001',alertVersion:3,version,action,target,...extra})});
  assert.deepEqual((await board()).rows,[]);
  assert.equal((await write(a,1,'claim')).status,200);
  assert.equal((await command(a,0,'assign','responder-01',randomUUID(),{alertVersion:2})).status,409);
  assert.equal((await write(a,2,'acknowledge')).status,200);
  return {...alerts,getDrill,board,command,r:'responder-01'};
}

it('SEC-031 duplicate requests share a receipt and racing assignments have one winner', async t => {
  const {a,r,command,board} = await responseFixture(t);
  const key = randomUUID();
  const request = () => command(a,0,'assign',r,key);
  const first = await Promise.all([request(),request()]);
  assert.deepEqual(first.map(p => p.status),[200,200]);
  const replies = await Promise.all(first.map(p => p.json()));
  assert.deepEqual(replies[0].receipt,replies[1].receipt);
  assert.equal((await command(a,0,'assign','responder-03',key)).status,409);
  assert.equal((await command(a,0,'assign',r)).status,409);
  assert.equal((await command(r,1,'accept')).status,200);
  const replay = await (await request()).json();
  assert.deepEqual(replay.receipt,replies[0].receipt);
  assert.equal(replay.rows[0].history.length,2);
  assert.equal((await command(a,2,'cancel')).status,200);
  const race = await Promise.all([command(a,3,'assign',r),command(a,3,'assign','responder-03')]);
  assert.deepEqual(race.map(p => p.status).sort(),[200,409]);
  assert.deepEqual((await board()).rows[0].history.map(e => e.reference),['RSP-001','RSP-001','RSP-001','RSP-002']);
});

it('SEC-031 rejects wrong region, revoked and unauthorized actors and untrusted ETA fields', async t => {
  const {a,b,supervisor,r,getDrill,board,command} = await responseFixture(t);
  assert.deepEqual((await board()).rows[0].candidates,[r,'responder-03']);
  for (const target of ['responder-02','responder-04','other-company']) {
    assert.equal((await command(a,0,'assign',target)).status,403);
  }
  for (const actor of [supervisor,b,r,'responder-04']) {
    assert.equal((await command(actor,0,'assign',r)).status,403);
  }
  assert.equal((await getDrill('responder-04')).status,403);
  assert.equal((await command(a,0,'assign',r,randomUUID(),{eta:5})).status,400);
  assert.equal((await command(a,0,'assign',r,randomUUID(),{shiftId:'old'})).status,409);
  assert.equal((await board()).rows[0].version,0);
});

it('SEC-031 ignores delayed location, limits responder visibility and prevents double booking', async t => {
  const {a,r,write,board,command} = await responseFixture(t);
  for (const [version,action] of [[1,'claim'],[2,'acknowledge']])
    assert.equal((await write(a,version,action,'','',randomUUID(),{id:'ALT-002'})).status,200);
  assert.equal((await command(a,0,'assign',r)).status,200);
  assert.equal((await command(a,0,'assign',r,randomUUID(),{alertId:'ALT-002'})).status,409);
  assert.deepEqual((await board('responder-03')).rows,[]);
  const {rows} = await board(r);
  assert.equal(rows.length,1);
  assert.equal(rows[0].eta,null);
  assert.equal(rows[0].etaSource,'Delayed sample ignored');
  assert.equal((await command('responder-03',1,'accept')).status,403);
  assert.equal((await command('responder-04',1,'accept')).status,403);
});

it('SEC-031 requires ordered timestamps, prevents active alert closure and denies cancellation on scene', async t => {
  const {a,r,supervisor,write,row,command,board} = await responseFixture(t);
  assert.equal((await command(a,0,'assign',r)).status,200);
  assert.equal((await write(a,3,'resolve','Test')).status,409);
  assert.equal((await command(r,1,'arrive')).status,409);
  assert.equal((await command(a,1,'accept')).status,403);
  for (const [v,action] of [[1,'accept'],[2,'depart'],[3,'arrive']])
    assert.equal((await command(r,v,action)).status,200);
  assert.equal((await command(supervisor,4,'cancel')).status,409);
  assert.equal((await command(a,4,'cancel')).status,409);
  assert.equal((await command(r,4,'resolve')).status,200);
  const {history} = (await board()).rows[0];
  assert.deepEqual(history.map(e => e.state),['REQUESTED','ACCEPTED','EN_ROUTE','ON_SCENE','RESOLVED']);
  assert.ok(history.every((e,i) => Number.isFinite(Date.parse(e.at)) && (!i || e.at >= history[i-1].at)));
  assert.equal((await row()).state,'Acknowledged');
  assert.equal((await write(a,3,'resolve','Test')).status,200);
  assert.equal((await write(supervisor,4,'reopen','Test')).status,200);
  assert.equal((await write(a,5,'claim')).status,200);
  assert.equal((await write(a,6,'acknowledge')).status,200);
  assert.equal((await command(a,5,'assign',r,randomUUID(),{alertVersion:7})).status,200);
});

it('SEC-031 checks current owner and alert version after reassignment and retains cancelled history', async t => {
  const {a,b,r,write,command,board,supervisor} = await responseFixture(t);
  assert.equal((await command(a,0,'assign',r)).status,200);
  assert.equal((await write(supervisor,3,'reassign','Test',b)).status,200);
  assert.equal((await command(a,1,'cancel')).status,409);
  const change = actor => command(actor,1,'cancel','',randomUUID(),{alertVersion:4});
  assert.equal((await change(a)).status,403);
  assert.equal((await change(b)).status,409);
  assert.equal((await change(supervisor)).status,200);
  assert.equal((await write(b,4,'acknowledge')).status,200);
  assert.equal((await command(b,2,'assign','responder-03',randomUUID(),{alertVersion:5})).status,200);
  assert.deepEqual((await board(r)).rows,[]);
  assert.equal((await board('responder-03')).rows[0].history.length,1);
  assert.equal((await board(b)).rows[0].history.length,3);
});

it('SEC-030 one operator wins a claim and only one resolution can commit', async t => {
  const {a,b,write,row} = await alertFixture(t);
  const race = await Promise.all([write(a,1,'claim'),write(b,1,'claim')]);
  assert.deepEqual(race.map(r => r.status).sort(),[200,409]);
  const {owner} = await row();
  assert.equal(owner,race[0].ok ? a : b);
  assert.equal((await write(owner,2,'resolve','Too early')).status,409);
  assert.equal((await write(owner,2,'acknowledge')).status,200);
  assert.equal((await write(owner === a ? b : a,3,'resolve','Wrong owner')).status,403);
  const close = await Promise.all(['First','Second'].map(reason => write(owner,3,'resolve',reason)));
  assert.deepEqual(close.map(r => r.status).sort(),[200,409]);
  const final = await row();
  assert.equal(final.state,'Resolved');
  assert.deepEqual(final.history.map(e => e.action),['new','claim','acknowledge','resolve']);
  assert.equal(final.history.at(-1).note,close[0].ok ? 'First' : 'Second');
});

it('SEC-030 offline owner loses control on reassignment and audit preserves prior timestamps', async t => {
  const {a,b,supervisor,write,row,origin} = await alertFixture(t);
  await write(a,1,'claim');
  await write(a,2,'acknowledge');
  await write(a,3,'escalate','Review required');
  const offline = await row();
  const key = randomUUID();
  const move = () => write(supervisor,4,'reassign','Lost connection',b,key);
  const {receipt} = await (await move()).json();
  assert.equal((await write(a,4,'resolve','Stale tab')).status,409);
  assert.equal((await write(a,5,'note','Stale owner')).status,403);
  assert.equal((await write(b,5,'resolve','Too soon')).status,409);
  const reassigned = await row();
  assert.equal(reassigned.acknowledgedAt,null);
  assert.equal(reassigned.escalatedAt,offline.escalatedAt);
  assert.deepEqual(reassigned.history[4].from,offline.history[3].to);
  assert.equal(reassigned.history[4].to.owner,b);
  assert.equal((await write(b,5,'acknowledge')).status,200);
  assert.equal((await write(b,6,'note','Private queue note')).status,200);
  assert.deepEqual((await (await move()).json()).receipt,receipt);
  assert.equal((await write(supervisor,4,'reassign','Different reason',b,key)).status,409);
  assert.equal((await write(a,4,'reassign','Lost connection',b,key)).status,409);
  const latest = await row();
  assert.equal(latest.version,7);
  assert.equal(latest.state,'Escalated');
  assert.deepEqual(latest.history.slice(0,4),offline.history);
  const shared = await (await fetch(origin + api)).json();
  assert.equal(shared.handover.alerts[0].assignee,'Operator 02');
  assert.equal(JSON.stringify(shared).includes('Private queue note'),false);
  const briefing = await (await fetch(origin + api + '/occurrence-book/1/briefing',{
    headers:{'X-Demo-Actor':supervisor},
  })).json();
  assert.equal(briefing.items[0].assignee,'Operator 02');
  assert.equal(briefing.items[0].state,'Escalated');
  assert.equal(JSON.stringify(briefing).includes('Private queue note'),false);
});

it('SEC-030 reopening requires a supervisor and preserves the closed cycle and its receipt', async t => {
  const {a,b,supervisor,write,row} = await alertFixture(t);
  await write(a,1,'claim');
  await write(a,2,'acknowledge');
  const key = randomUUID();
  const close = () => write(a,3,'resolve','Issue addressed','',key);
  const {receipt} = await (await close()).json();
  const closed = await row();
  assert.equal((await write(a,4,'reopen','Check again')).status,403);
  assert.equal((await write(supervisor,4,'reopen',' ')).status,400);
  assert.equal((await write(supervisor,4,'reopen','Check again')).status,200);
  const open = await row();
  assert.deepEqual([open.owner,open.acknowledgedAt,open.state],[null,null,'New']);
  assert.deepEqual(open.history.slice(0,4),closed.history);
  assert.equal((await write(b,5,'claim')).status,200);
  assert.deepEqual((await (await close()).json()).receipt,receipt);
  assert.equal((await row()).owner,b);
});

it('SEC-030 denies foreign operator, guard, spoofed actor, stale shift and invalid commands', async t => {
  const {a,supervisor,write,row,get} = await alertFixture(t);
  for (const other of ['company-b-operator','guard-01','unknown']) {
    const res = await get(other);
    assert.equal(res.status,403);
    assert.deepEqual(Object.keys(await res.json()),['error']);
    assert.equal((await write(other,1,'claim')).status,403);
  }
  assert.equal((await write(supervisor,1,'claim')).status,403);
  for (const [extra,status] of [[{actor:a},400],[{shiftId:randomUUID()},409],[{id:'ALT-999'},403],[{version:0},400]]) {
    assert.equal((await write(a,1,'claim','','',randomUUID(),extra)).status,status);
  }
  assert.equal((await row()).version,1);
});

it('SEC-030 ranks escalated drills first and deduplicates incident intake across retries', async t => {
  const {queue,origin,guard,raise,post,advance,read} = await alertFixture(t);
  const key = randomUUID();
  const log = () => fetch(origin + api + '/incidents',{
    method:'POST',headers:{origin,'Idempotency-Key':key,'Content-Type':'application/json'},
    body:JSON.stringify({name:'Access query',site:0,priority:'Low'}),
  });
  assert.equal((await log()).status,201);
  assert.equal((await log()).status,200);
  assert.equal((await post(guard,raise)).status,200);
  advance(31000);
  await read();
  await read();
  const {alerts} = await queue();
  assert.deepEqual(alerts.map(a => a.priority),['Critical','High','Medium','Low']);
  assert.deepEqual(alerts.map(a => a.source),['SOS-001','INC-001','Patrol','INC-004']);
  const briefing = async site => (await fetch(origin + api + '/occurrence-book/' + site + '/briefing',{
    headers:{'X-Demo-Actor':'supervisor-01'},
  })).json();
  const west = await briefing(4), north = await briefing(1);
  assert.deepEqual(west.items.filter(r => r.id.startsWith('ALT-')).map(r => r.id),[alerts[0].id]);
  assert.deepEqual(north.items.filter(r => r.id.startsWith('ALT-')).map(r => r.id),['ALT-001']);
});

async function drillFixture(t) {
  let now = Date.parse('2026-12-14T10:00:00Z');
  const server = await startOperationsPreview(0,example(),() => now);
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const url = origin + api + '/sos-drill';
  const guard = 'guard-01', operator = 'operator-01', supervisor = 'supervisor-01';
  const get = (actor = guard) => fetch(url,{headers:{'X-Demo-Actor':actor}});
  const read = async () => (await get()).json();
  const initial = await read();
  const post = (actor,body,key = randomUUID(),source = origin) => fetch(url,{
    method:'POST', headers:{origin:source,'X-Demo-Actor':actor,'Idempotency-Key':key,'Content-Type':'application/json'},
    body:JSON.stringify({shiftId:initial.shiftId,...body}),
  });
  const raise = {id:'',version:0,action:'raise',value:initial.now};
  const act = (action,version,value = '') => ({id:'SOS-001',version,action,value});
  return {origin,guard,operator,supervisor,read,post,get,raise,act,advance:ms => { now += ms; }};
}

it('SEC-029 deduplicates guard taps and binds a lost-response retry to its original receipt', async t => {
  const {guard,post,read,raise} = await drillFixture(t);
  const key = randomUUID();
  const pair = await Promise.all([post(guard,raise,key),post(guard,raise,key)]);
  for (const res of pair) assert.equal((await res.json()).receiptId,'SOS-001');
  assert.equal((await post(guard,raise)).status,409);
  assert.equal((await post(guard,{...raise,value:'2026-12-14T09:59:59.000Z'},key)).status,409);
  const {drill} = await read();
  assert.equal(drill.events.length,1);
  assert.equal(drill.state,'Received');
});

it('SEC-029 separates offline creation from receipt and escalates once without an operator', async t => {
  const {guard,supervisor,operator,post,read,raise,advance,act} = await drillFixture(t);
  advance(60000);
  assert.equal((await read()).drill,null);
  const {drill} = await (await post(guard,raise)).json();
  assert.equal(drill.createdAt,raise.value);
  assert.equal(Date.parse(drill.receivedAt) - Date.parse(drill.createdAt),60000);
  advance(29999);
  assert.equal((await read()).drill.state,'Received');
  advance(1);
  assert.equal((await post(operator,act('acknowledge',1))).status,409);
  const expired = (await read()).drill;
  assert.equal(expired.escalatedAt,drill.deadline);
  assert.equal(expired.events.at(-1).reason,'Acknowledgement overdue');
  assert.equal((await post(supervisor,act('resolve',2,'Drill completed'))).status,409);
  advance(90000);
  assert.equal((await post(operator,act('acknowledge',2))).status,200);
  const late = (await read()).drill;
  assert.equal(late.state,'Escalated');
  assert.equal(late.escalatedAt,expired.escalatedAt);
  assert.deepEqual(late.events.map(e => e.action),['raise','escalate','acknowledge']);
  assert.equal((await post(supervisor,act('resolve',3,'Drill completed'))).status,200);
});

it('SEC-029 distinguishes acknowledgement, escalation and explicit accidental activation closure', async t => {
  const {guard,supervisor,operator,post,read,raise,advance,act} = await drillFixture(t);
  const key = randomUUID();
  await post(guard,raise,key);
  assert.equal((await post(operator,act('escalate',1))).status,409);
  const ack = await Promise.all([post(operator,act('acknowledge',1)),post(operator,act('acknowledge',1))]);
  assert.deepEqual(ack.map(r => r.status).sort(),[200,409]);
  advance(40000);
  assert.equal((await read()).drill.state,'Acknowledged');
  assert.equal((await post(supervisor,act('resolve',2,'Drill completed'))).status,409);
  assert.equal((await post(operator,act('escalate',2))).status,200);
  assert.equal((await post(supervisor,act('resolve',3))).status,400);
  const outcome = 'Accidental activation confirmed';
  assert.equal((await post(supervisor,act('resolve',3,outcome))).status,200);
  const closed = (await read()).drill;
  assert.equal(closed.outcome,outcome);
  assert.equal(closed.state,'Resolved');
  assert.equal((await post(guard,raise)).status,409);
  await post(guard,act('raise',4,(await read()).now));
  const retry = await (await post(guard,raise,key)).json();
  assert.equal(retry.receiptId,'SOS-001');
  assert.equal(retry.drill.id,'SOS-002');
  assert.deepEqual(retry.previous,[closed]);
});

it('SEC-029 denies out-of-scope demo accounts, forged fields and cross-shift commands', async t => {
  const {guard,operator,supervisor,read,get,post,raise,act} = await drillFixture(t);
  for (const role of ['guard-02','client-01','supervisor-02','unknown']) {
    assert.equal((await get(role)).status,403);
    assert.equal((await post(role,raise)).status,403);
  }
  assert.equal((await post(operator,raise)).status,403);
  assert.equal((await post(guard,{...raise,shiftId:randomUUID()})).status,409);
  assert.equal((await post(guard,raise,randomUUID(),'http://elsewhere.invalid')).status,403);
  for (const change of [{site:2},{value:'invalid'},{value:'2026-12-16T00:00:00.000Z'},{action:'dispatch'}])
    assert.equal((await post(guard,{...raise,...change})).status,400);
  assert.equal((await read()).drill,null);
  await post(guard,raise);
  assert.equal((await post(supervisor,act('acknowledge',1))).status,403);
  assert.equal((await post(guard,act('resolve',1,'Drill completed'))).status,403);
  assert.equal((await read()).drill.version,1);
});

async function reviewFixture(t) {
  const fixture = await startOperationsPreview(0);
  t.after(() => new Promise(resolve => fixture.close(resolve)));
  const base = 'http://127.0.0.1:' + fixture.address().port;
  const read = async () => (await fetch(base + api)).json();
  const initial = await read();
  const post = (id, action, change = {}, origin = base) => fetch(base + api + '/incidents/' + id + '/' + action, {
    method: 'POST', headers: {origin, 'Content-Type': 'application/json'},
    body: JSON.stringify({shiftId: initial.shiftId, version: 0, ...change}),
  });
  const sign = (command, origin = base) => fetch(base + api + '/handovers/acknowledge', {
    method:'POST', headers:{origin, 'Content-Type':'application/json'}, body:JSON.stringify(command),
  });
  return {base, read, initial, post, sign};
}

async function investigationFixture(t) {
  const fixture = await reviewFixture(t);
  const {base,initial,post} = fixture;
  const id = 'INC-001', manager = 'manager-01', supervisor = 'supervisor-01';
  const request = (actor,body,key = randomUUID(),origin = base) =>
    fetch(base + api + '/incidents/' + id + '/investigation',{
      method:body ? 'POST' : 'GET',
      headers:{origin,'Content-Type':'application/json','Idempotency-Key':key,'X-Demo-Actor':actor},
      body:body && JSON.stringify({shiftId:initial.shiftId,...body}),
    });
  const assign = {operation:'assign',version:0,caseVersion:0,value:supervisor};
  const submit = {operation:'submit',version:1,caseVersion:2,value:'Demo repair checked'};
  const verify = {operation:'verify',version:2,caseVersion:2,value:'verified'};
  const task = {title:'Check repair',owner:'Site supervisor',due:'2026-12-14'};
  const action = (op,version,fields) => post(id,'follow-ups/FU-1/' + op,{version,...fields});
  const add = () => post(id,'follow-ups',task);
  const close = () => action('close',1,{evidence:'Demo inspection log'});
  async function prepare() {
    assert.equal((await request(manager,assign)).status,200);
    assert.equal((await add()).status,200);
    assert.equal((await close()).status,200);
    assert.equal((await request(supervisor,submit)).status,200);
  }
  const history = async () => (await (await request(manager)).json()).investigationDetail.events;
  const report = (actor = manager,method = 'GET') => fetch(base + api + '/investigations/report',
    {method,headers:{origin:base,'X-Demo-Actor':actor}});
  return {...fixture,request,manager,supervisor,assign,submit,verify,add,action,close,prepare,history,report};
}

it('SEC-028 report scopes action history to assigned supervisors and omits conclusions', async t => {
  const {report,prepare,supervisor,submit,post,read,manager} = await investigationFixture(t);
  await prepare();
  await post('INC-003','follow-ups',{title:'Other action',owner:'Operations desk',due:'2026-12-10'});
  const before = await read();
  for (const role of ['unknown','guard-01','auditor-01','']) assert.equal((await report(role)).status,403);
  assert.equal((await report(manager,'POST')).status,405);
  assert.deepEqual((await (await report('supervisor-02')).json()).rows,[]);
  const response = await report(supervisor);
  assert.equal(response.headers.get('cache-control'),'no-store');
  const mine = await response.json();
  assert.equal(mine.actor,supervisor);
  assert.equal(mine.shiftId,before.shiftId);
  assert.deepEqual(mine.rows.map(r => [r.id,r.status,r.investigationState,r.investigator]),
    [['INC-001','Closed','Awaiting review','Supervisor 01']]);
  assert.equal(mine.rows[0].trail.at(-1).evidence,'Demo inspection log');
  assert.ok(!JSON.stringify(mine).includes(submit.value));
  const all = await (await report()).json();
  assert.deepEqual(all.rows.map(r => [r.id,r.actionId]),[['INC-003','FU-1'],['INC-001','FU-1']]);
  assert.deepEqual(await read(),before);
});

it('SEC-028 report keeps one current action with each closure and reopening in order', async t => {
  const {report,add,close,action} = await investigationFixture(t);
  await add();
  await close();
  await action('reopen',2,{reason:'Repeat check'});
  const reopened = await (await report()).json();
  assert.equal(reopened.rows.length,1);
  const row = reopened.rows[0];
  assert.notEqual(row.status,'Closed');
  assert.deepEqual(row.trail.map(e => e.operation),['create','close','reopen']);
  assert.equal(row.trail[1].evidence,'Demo inspection log');
  assert.equal(row.trail[2].reason,'Repeat check');
  assert.ok(row.trail.every(e => e.actor === 'Operations desk (demo)' && Number.isFinite(Date.parse(e.at))));
  await action('close',3,{evidence:'Second check'});
  const latest = (await (await report()).json()).rows[0];
  assert.equal(latest.status,'Closed');
  assert.deepEqual(latest.trail.slice(0,3),row.trail);
  assert.equal(latest.trail.at(-1).evidence,'Second check');
});

it('SEC-028 report orders open actions by SAST deadline even on resolved incidents', async t => {
  const {report,post} = await investigationFixture(t);
  const date = offset => new Date(Date.now() + 7200000 + offset * 86400000).toISOString().slice(0,10);
  const task = {owner:'Maintenance lead',title:'Check repair'};
  await post('INC-002','complete-review',{outcome:'Issue addressed'});
  await post('INC-001','follow-ups',{...task,due:date(1)});
  await post('INC-003','follow-ups',{...task,due:date(0)});
  await post('INC-002','follow-ups',{...task,version:1,due:date(-1)});
  const {rows} = await (await report()).json();
  assert.deepEqual(rows.map(r => [r.id,r.status]),[['INC-002','Overdue'],['INC-003','Due today'],['INC-001','Upcoming']]);
  assert.equal(rows[0].incidentState,'Resolved');
  assert.equal(rows[0].site,'Central Arcade');
  assert.equal(rows[0].investigator,'Unassigned');
});

it('SEC-028 restricts conclusions to the manager and investigator and separates verification', async t => {
  const {request,manager,supervisor,submit,verify,prepare,read} = await investigationFixture(t);
  await prepare();
  for (const role of ['guard-01','client-01','auditor-01','unknown']) {
    assert.equal((await request(role)).status,403);
    assert.equal((await request(role,verify)).status,403);
  }
  const other = await (await request('supervisor-02')).json();
  assert.equal(other.investigationDetail.events,null);
  assert.ok(!JSON.stringify(other).includes(submit.value));
  assert.ok(!JSON.stringify(await read()).includes(submit.value));
  assert.equal((await request('supervisor-02',submit)).status,403);
  assert.equal((await request(manager,submit)).status,403);
  assert.equal((await request(supervisor,verify)).status,403);
  assert.equal((await request(manager,{...verify,value:'no'})).status,400);
  assert.equal((await request(manager,verify)).status,200);
  const row = (await read()).incidents[0];
  assert.equal(row.state,'Open');
  assert.deepEqual(row.investigation,{version:3,state:'Closed',ownerId:supervisor});
});

it('SEC-028 requires closed actions with evidence and guards changes from all follow-up routes', async t => {
  const {request,manager,supervisor,assign,submit,verify,add,action,close,post} = await investigationFixture(t);
  await request(manager,assign);
  assert.equal((await request(supervisor,{...submit,caseVersion:0})).status,409);
  await add();
  assert.equal((await request(supervisor,{...submit,caseVersion:1})).status,409);
  assert.equal((await action('close',1,{evidence:' '})).status,400);
  await close();
  assert.equal((await request(supervisor,{...submit,value:'  '})).status,400);
  assert.equal((await request(supervisor,submit)).status,200);
  const extra = () => post('INC-001','follow-ups',{version:2,title:'Extra',owner:'Site supervisor',due:'2026-12-14'});
  assert.equal((await extra()).status,409);
  assert.equal((await action('reopen',2,{reason:'Check'})).status,409);
  assert.equal((await request(manager,verify)).status,200);
  assert.equal((await extra()).status,409);
  assert.equal((await close()).status,200); // A late replay only acknowledges the existing event.
});

it('SEC-028 rejects stale verification and records a return and revised conclusion', async t => {
  const {request,manager,supervisor,prepare,post,submit,verify,history} = await investigationFixture(t);
  await prepare();
  await post('INC-001','acknowledge');
  assert.equal((await request(manager,verify)).status,409);
  assert.equal((await request(manager,{...verify,caseVersion:3})).status,409);
  const sendBack = {...verify,operation:'return',caseVersion:3,value:'Account for change'};
  assert.equal((await request(manager,sendBack)).status,200);
  assert.equal((await request(supervisor,{...submit,version:3,caseVersion:3,value:'Checked again'})).status,200);
  assert.equal((await request(manager,{...verify,version:4,caseVersion:3})).status,200);
  const events = await history();
  assert.deepEqual(events.map(e => e.operation),['assign','submit','return','submit','verify']);
  assert.equal(events[2].reason,sendBack.value);
  assert.equal(events[1].conclusion,submit.value);
});

it('SEC-028 audits reopening once and keeps the reviewed actions after a second closure', async t => {
  const {request,manager,supervisor,prepare,verify,action,history,submit} = await investigationFixture(t);
  await prepare();
  await request(manager,verify);
  const before = await history();
  const key = randomUUID(), reopen = {...verify,version:3,operation:'reopen',value:'New information'};
  assert.equal((await request(manager,{...reopen,value:' '})).status,400);
  const pair = await Promise.all([request(manager,reopen,key),request(manager,reopen,key)]);
  assert.deepEqual(pair.map(r => r.status),[200,200]);
  assert.equal((await request(manager,{...reopen,value:'Changed'},key)).status,409);
  assert.equal((await action('reopen',2,{reason:'Another check'})).status,200);
  assert.equal((await action('close',3,{evidence:'Updated inspection log'})).status,200);
  assert.equal((await request(supervisor,{...submit,version:4,caseVersion:4})).status,200);
  const events = await history();
  assert.deepEqual(events.slice(0,3),before);
  assert.deepEqual([events.length,events[3].actor,events[3].reason,events[3].from,events[3].state],
    [5,'Operations manager',reopen.value,'Closed','Reopened']);
  assert.ok(Number.isFinite(Date.parse(events[3].at)));
  assert.equal(events[1].actions[0].evidence,'Demo inspection log');
  assert.equal(events[4].actions[0].evidence,'Updated inspection log');
});

it('SEC-028 rejects invalid commands and serializes competing assignments', async t => {
  const {request,manager,assign,history} = await investigationFixture(t);
  for (const changes of [{actor:manager},{version:-1},{operation:'erase'},{value:'guard-01'}]) {
    assert.equal((await request(manager,{...assign,...changes})).status,400);
  }
  assert.equal((await request(manager,assign,'bad')).status,400);
  assert.equal((await request(manager,assign,randomUUID(),'https://example.invalid')).status,403);
  assert.equal((await request(manager,{...assign,shiftId:randomUUID()})).status,409);
  const pair = await Promise.all([request(manager,assign),request(manager,{...assign,value:'supervisor-02'})]);
  assert.deepEqual(pair.map(r => r.status).sort(),[200,409]);
  assert.equal((await history()).length,1);
});

async function evidenceFixture(t) {
  const fixture = await reviewFixture(t);
  const {base, initial} = fixture;
  const request = (actor, path = '', body, key = randomUUID(), id = 'INC-001', origin = base) =>
    fetch(base + api + '/incidents/' + id + '/evidence' + path, {
      method:body ? 'POST' : 'GET',
      headers:{origin,'Content-Type':'application/json','Idempotency-Key':key,
        ...(actor && {'X-Demo-Actor':actor})},
      body:body && JSON.stringify({shiftId:initial.shiftId,...body}),
    });
  return {...fixture,request,input:{sample:'summary',version:0}};
}

it('SEC-027 keeps snapshots separate and verifies the bytes issued for preview and download', async t => {
  const {request, input, initial, read} = await evidenceFixture(t);
  const response = await request('guard-01','',input);
  assert.equal(response.status,201);
  const {saved,files:[file]} = await response.json();
  assert.equal(file.id,saved);
  assert.equal(file.state,'Accepted');
  assert.equal(file.text,undefined);
  assert.equal(file.events[0].actor,'Guard 01');
  const preview = await (await request('auditor-01','/' + saved + '/preview',{})).json();
  const download = await (await request('supervisor-01','/' + saved + '/download',{})).json();
  assert.deepEqual(preview.content,download.content);
  assert.match(preview.content.text,/INC-001/);
  assert.equal(Buffer.byteLength(download.content.text),file.bytes);
  assert.equal(createHash('sha256').update(download.content.text).digest('hex'),file.sha256);
  const listing = await (await request('supervisor-01')).json();
  assert.equal(listing.content,undefined);
  assert.equal(listing.files[0].text,undefined);
  assert.deepEqual(listing.files[0].events.slice(0,3),file.events);
  assert.deepEqual(listing.files[0].events.slice(3).map(e => [e.label,e.actor]),
    [['Preview issued','Auditor 01'],['Download issued','Supervisor 01']]);
  assert.deepEqual(await read(),initial);
});

it('SEC-027 limits evidence access to the case, site and demo role', async t => {
  const {request,input} = await evidenceFixture(t);
  await request('supervisor-01','',input);
  for (const actor of [null,'guard-02','client-01','unknown']) {
    assert.equal((await request(actor)).status,403);
    assert.equal((await request(actor,'',input)).status,403);
    assert.equal((await request(actor,'/EV-001/preview',{})).status,403);
  }
  for (const actor of ['guard-01','auditor-01']) {
    assert.equal((await request(actor,'/EV-001/download',{})).status,403);
  }
  assert.equal((await request('auditor-01','',input)).status,403);
  assert.equal((await request('supervisor-01','/EV-001/preview',{},randomUUID(),'INC-002')).status,403);
  assert.deepEqual((await (await request('guard-02','',undefined,randomUUID(),'INC-002')).json()).files,[]);
  assert.equal((await request('supervisor-01','/EV-001/download')).status,405);
  assert.equal((await (await request('guard-01')).json()).files[0].events.length,3);
});

it('SEC-027 quarantine exposes metadata and custody only, even to supervisors', async t => {
  const {request,input} = await evidenceFixture(t);
  const blocked = await (await request('supervisor-01','',{...input,sample:'quarantine'})).json();
  assert.equal(blocked.files[0].state,'Quarantined');
  assert.equal(blocked.files[0].events.at(-1).label,'Demo scan · Quarantined');
  assert.ok(!JSON.stringify(blocked).includes('Harmless test fixture'));
  for (const verb of ['preview','download']) {
    const response = await request('supervisor-01','/' + blocked.saved + '/' + verb,{});
    assert.equal(response.status,403);
    assert.deepEqual(await response.json(),{error:'Evidence unavailable'});
  }
  assert.deepEqual((await (await request('auditor-01')).json()).files,blocked.files);
});

it('SEC-027 preserves earlier snapshots and rejects stale captures after an incident update', async t => {
  const {request,input,post} = await evidenceFixture(t);
  const submit = body => request('guard-01','',body);
  const first = await (await submit(input)).json();
  assert.equal((await post('INC-001','acknowledge')).status,200);
  assert.equal((await submit(input)).status,409);
  const next = await (await submit({version:1,sample:'timeline'})).json();
  assert.deepEqual(next.files[1],first.files[0]);
  const inspect = async id => (await (await request('guard-01','/' + id + '/preview',{})).json()).content.text;
  assert.match(await inspect(first.saved),/Status Open/);
  assert.match(await inspect(next.saved),/Acknowledged/);
});

it('SEC-027 validates commands and records concurrent retries once per operation', async t => {
  const {request,input} = await evidenceFixture(t);
  const actor = 'supervisor-01', key = randomUUID(), accessKey = randomUUID();
  for (const fields of [{text:'extra'},{sha256:'extra'},{actor:'extra'},{sample:'other'},{version:-1}]) {
    assert.equal((await request(actor,'',{...input,...fields})).status,400);
  }
  assert.equal((await request(actor,'',input,'bad')).status,400);
  assert.equal((await request(actor,'',{...input,shiftId:'old'})).status,409);
  assert.equal((await request(actor,'',input,key,'INC-001','https://invalid.example')).status,403);
  const pair = await Promise.all([request(actor,'',input,key),request(actor,'',input,key)]);
  assert.deepEqual(pair.map(r => r.status).sort(),[200,201]);
  assert.equal((await request(actor,'',{...input,sample:'timeline'},key)).status,409);
  assert.equal((await request('guard-01','',input,key)).status,409);
  assert.equal((await request(actor,'/EV-001/preview',{text:'extra'})).status,400);
  const preview = () => request(actor,'/EV-001/preview',{},accessKey);
  assert.equal((await preview()).status,200);
  assert.equal((await request(actor,'/EV-001/download',{},accessKey)).status,409);
  assert.equal((await request(actor,'/EV-001/download',{})).status,200);
  const {files} = await (await preview()).json();
  assert.equal(files.length,1);
  assert.equal(files[0].events.length,5);
  assert.equal(files[0].events.at(-1).label,'Download issued');
});

async function bookFixture(t) {
  const {base, read, initial} = await reviewFixture(t);
  const request = (actor, site, input, key = randomUUID(), method = input ? 'POST' : 'GET', origin = base) =>
    fetch(base + api + '/occurrence-book/' + site, {
      method, headers:{origin, 'Content-Type':'application/json', 'Idempotency-Key':key,
        ...(actor ? {'X-Demo-Actor':actor} : {})},
      body:input && JSON.stringify({shiftId:initial.shiftId, ...input}),
    });
  const entries = async (actor = 'guard-01', site = 4) => (await (await request(actor,site)).json()).entries;
  const briefing = (actor, site, command) => fetch(base + api + '/occurrence-book/' + site + '/briefing', {
    method:command ? 'POST' : 'GET', headers:{origin:base,'X-Demo-Actor':actor,'Content-Type':'application/json'},
    body:command && JSON.stringify(command),
  });
  return {request, entries, read, initial, briefing};
}

function siteAck({shiftId,site,items}, actor, step, version) {
  const digest = createHash('sha256').update(JSON.stringify({site,items})).digest('hex');
  return {shiftId,site,actor,step,version,digest,reviewed:true,commandId:randomUUID()};
}

it('SEC-025 site receipts carry only unresolved occurrences alongside local incidents and retain the originals', async t => {
  const {request, briefing, initial, read, entries} = await bookFixture(t);
  await request('guard-01',4,{text:'Routine entry'});
  await request('guard-01',4,{text:'Check demo delivery',handoverState:'Open'});
  await request('guard-02',5,{text:'Central only',handoverState:'Open'});
  const book = await entries();
  const start = await (await briefing('guard-01',4)).json();
  assert.deepEqual(start.items.map(row => row.id),['INC-001','INC-003','OB-04-0002']);
  assert.deepEqual(start.items.at(-1).history,[book[1]]);
  const outgoing = {...siteAck(start,'Guard 01','outgoing',0),note:'Westgate only'};
  assert.equal((await briefing('guard-01',4,outgoing)).status,200);
  const incoming = siteAck(start,'Supervisor 01','incoming',1);
  const results = await Promise.all([briefing('supervisor-01',4,incoming),briefing('supervisor-01',4,incoming)]);
  assert.deepEqual(results.map(row => row.status),[200,200]);
  const complete = await (await briefing('guard-01',4)).json();
  assert.equal(complete.records.length,1);
  const [record] = complete.records;
  assert.deepEqual(record.items,start.items);
  assert.equal(record.incoming.digest,record.outgoing.digest);
  assert.equal(record.note,outgoing.note);
  assert.equal((await briefing('guard-01',4,{...outgoing,note:'changed'})).status,409);
  assert.deepEqual(await entries(),book);
  assert.deepEqual(await read(),initial);
  const central = await (await briefing('supervisor-01',5)).json();
  assert.deepEqual(central.records,[]);
  assert.deepEqual(central.items.map(row => row.id),['INC-002','OB-05-0001']);
});

it('SEC-025 site acknowledgment rejects wrong site, client, mismatched signer and same outgoing and incoming person', async t => {
  const {briefing} = await bookFixture(t);
  const start = await (await briefing('guard-01',4)).json();
  const outgoing = siteAck(start,'Guard 01','outgoing',0);
  for (const actor of ['guard-02','client-01','unknown']) {
    assert.equal((await briefing(actor,4)).status,403);
    assert.equal((await briefing(actor,4,outgoing)).status,403);
  }
  assert.equal((await briefing('supervisor-01',4,outgoing)).status,403);
  assert.equal((await briefing('guard-01',4,{...outgoing,site:4})).status,403);
  assert.equal((await briefing('guard-01',4,outgoing)).status,200);
  assert.equal((await briefing('guard-01',4,siteAck(start,'Guard 01','incoming',1))).status,409);
  const north = await (await briefing('supervisor-01',1)).json();
  assert.deepEqual(north.items.map(row => row.id),['ALT-001']);
  assert.equal((await briefing('supervisor-01',1,siteAck(north,'Supervisor 01','outgoing',0))).status,200);
  assert.equal((await briefing('supervisor-02',1,siteAck(north,'Supervisor 02','incoming',1))).status,200);
  assert.deepEqual((await (await briefing('supervisor-02',1)).json()).records[0].items,north.items);
});

it('SEC-025 corrections invalidate pending acknowledgments without rewriting the signed snapshot', async t => {
  const {request,briefing} = await bookFixture(t);
  const get = async () => (await briefing('guard-01',4)).json();
  const {saved} = await (await request('guard-01',4,{text:'Original',handoverState:'Open'})).json();
  const start = await get();
  await briefing('guard-01',4,siteAck(start,'Guard 01','outgoing',0));
  const before = await get();
  await request('guard-01',4,{text:'New information',correctionOf:saved});
  const updated = await get();
  for (const version of [before,updated]) {
    assert.equal((await briefing('supervisor-01',4,siteAck(version,'Supervisor 01','incoming',1))).status,409);
  }
  assert.equal((await briefing('guard-01',4,siteAck(updated,'Guard 01','outgoing',1))).status,200);
  assert.equal((await briefing('supervisor-01',4,siteAck(updated,'Supervisor 01','incoming',2))).status,200);
  const [first,second] = (await get()).records;
  assert.deepEqual(first,before.records[0]);
  assert.equal(first.items.at(-1).history.length,1);
  assert.equal(second.items.at(-1).history.length,2);
  assert.equal(second.incoming.actor,'Supervisor 01');
});

it('SEC-025 handover notes append once, reject stale resolution and preserve completed receipts after resolution', async t => {
  const {request,entries,briefing} = await bookFixture(t);
  const get = async () => (await briefing('guard-01',4)).json();
  const {saved} = await (await request('guard-01',4,{text:'Routine'})).json();
  const note = {handoverOf:saved,handoverState:'Open',lastEntry:saved,text:'Needs attention'};
  const key = randomUUID();
  assert.equal((await request('guard-01',4,note,key)).status,201);
  assert.equal((await request('guard-01',4,note,key)).status,200);
  assert.equal((await request('guard-01',4,{...note,handoverState:'Resolved'},key)).status,409);
  assert.equal((await request('supervisor-01',5,note)).status,404);
  const start = await get();
  await briefing('guard-01',4,siteAck(start,'Guard 01','outgoing',0));
  await briefing('supervisor-01',4,siteAck(start,'Supervisor 01','incoming',1));
  const completed = await get();
  const resolve = {...note,text:'Resolved',handoverState:'Resolved'};
  assert.equal((await request('guard-01',4,resolve)).status,409);
  resolve.lastEntry = (await entries()).at(-1).id;
  const writes = await Promise.all([request('guard-01',4,resolve),request('supervisor-01',4,resolve)]);
  assert.deepEqual(writes.map(row => row.status).sort(),[201,409]);
  const after = await get();
  assert.deepEqual(after.records,completed.records);
  assert.equal(after.records[0].incoming.actor,'Supervisor 01');
  assert.deepEqual(after.items.map(row => row.id),['INC-001','INC-003']);
  assert.deepEqual((await entries()).map(row => row.text),['Routine','Needs attention','Resolved']);
});

it('SEC-024 attributes sequential entries and appends a linked correction without changing the original', async t => {
  const {request, entries, read, initial} = await bookFixture(t);
  const start = Date.now();
  const response = await request('guard-01',4,{text:'  Demo register collected  '});
  assert.equal(response.status,201);
  const {saved,entries:[original]} = await response.json();
  assert.equal(saved,'OB-04-0001');
  assert.equal(original.author,'Guard 01');
  assert.equal(original.text,'Demo register collected');
  assert.ok(Date.parse(original.at) >= start && Date.parse(original.at) <= Date.now());
  assert.equal((await request('supervisor-01',4,{text:'Register delivered',correctionOf:saved})).status,201);
  const rows = await entries('client-01');
  assert.equal(rows.length,2);
  assert.deepEqual(rows[0],original);
  assert.deepEqual([rows[1].id,rows[1].author,rows[1].correctionOf],['OB-04-0002','Supervisor 01',saved]);
  assert.ok(Date.parse(rows[1].at) >= Date.parse(original.at));
  assert.deepEqual(await read(),initial);
});

it('SEC-024 confines reads, writes and correction targets to the selected demo profile and site', async t => {
  const {request,entries} = await bookFixture(t);
  const input = {text:'Westgate only'};
  const {saved} = await (await request('guard-01',4,input)).json();
  for (const [actor,site] of [[null,4],['unknown',4],['guard-02',4],['guard-01',5],['client-01',5],['supervisor-01',7]]) {
    for (const change of [undefined,input]) {
      const denied = await request(actor,site,change);
      assert.equal(denied.status,403);
      assert.deepEqual(await denied.json(),{error:'Site unavailable'});
    }
  }
  assert.equal((await request('client-01',4,input)).status,403);
  assert.equal((await request('supervisor-01',5,{...input,correctionOf:saved})).status,404);
  assert.deepEqual(await entries('guard-02',5),[]);
  assert.equal((await entries()).length,1);
});

it('SEC-024 rejects backdating, spoofed fields, invalid content, stale shifts, edits and deletes', async t => {
  const {request,entries} = await bookFixture(t);
  const input = {text:'Sample'};
  await request('guard-01',4,input);
  const original = await entries();
  for (const change of [{at:'2020-01-01'}, {author:'Supervisor 01'}, {site:5}, {id:'OB-04-0001'},
    {text:'   '},{text:'x'.repeat(1001)},{correctionOf:12}]) {
    assert.equal((await request('guard-01',4,{...input,...change})).status,400);
  }
  assert.equal((await request('guard-01',4,input,'bad-key')).status,400);
  assert.equal((await request('guard-01',4,{...input,shiftId:randomUUID()})).status,409);
  assert.equal((await request('guard-01',4,input,undefined,'POST','http://example.invalid')).status,403);
  for (const method of ['PUT','PATCH','DELETE']) {
    assert.equal((await request('guard-01',4,input,undefined,method)).status,405);
  }
  assert.deepEqual(await entries(),original);
});

it('SEC-024 serializes simultaneous writers and binds replays to the original site, author and details', async t => {
  const {request,entries} = await bookFixture(t);
  const key = randomUUID();
  const input = {text:'Shift started'};
  const write = () => request('supervisor-01',4,input,key);
  const responses = await Promise.all([write(),request('guard-01',4,{text:'Desk ready'}),write()]);
  assert.deepEqual(responses.map(row => row.status).sort(),[200,201,201]);
  assert.equal((await responses[0].json()).saved,(await responses[2].json()).saved);
  assert.equal((await request('guard-01',4,input,key)).status,409);
  assert.equal((await request('supervisor-01',5,input,key)).status,409);
  assert.equal((await request('supervisor-01',4,{text:'Changed'},key)).status,409);
  assert.equal((await request('supervisor-01',4,{...input,correctionOf:'OB-04-0001'},key)).status,409);
  assert.deepEqual((await entries()).map(row => row.id),['OB-04-0001','OB-04-0002']);
});

function acknowledgment(shift, step, version, actor) {
  const items = example.briefingItems(shift.incidents, shift.handover.alerts, shift.sites);
  const digest = createHash('sha256').update(JSON.stringify(items)).digest('hex');
  return {step, version, actor, reviewed:true, digest, shiftId:shift.shiftId, commandId:randomUUID()};
}

it('SEC-025 transfers the open register to a different incoming actor, preserving originals and receipts', async t => {
  const {initial, read, post, sign} = await reviewFixture(t);
  await post('INC-002','complete-review',{outcome:'Issue addressed'});
  const shift = await read();
  const outgoing = {...acknowledgment(shift,'outgoing',0,'Guard 01'), note:'Review the reader'};
  assert.equal((await sign(outgoing)).status,200);
  const pending = await read();
  assert.equal(pending.handover.records[0].incoming, undefined);
  const incoming = acknowledgment(shift,'incoming',1,'Supervisor 01');
  assert.equal((await sign(incoming)).status,200);
  const completed = await read();
  const [receipt] = completed.handover.records;
  assert.deepEqual(receipt.items.map(row => row.id), ['INC-001','INC-003','ALT-001']);
  assert.equal(receipt.note, outgoing.note);
  assert.deepEqual(receipt.outgoing, pending.handover.records[0].outgoing);
  assert.deepEqual([receipt.outgoing.actor,receipt.incoming.actor], ['Guard 01','Supervisor 01']);
  assert.ok(Date.parse(receipt.incoming.at) >= Date.parse(receipt.outgoing.at));
  assert.deepEqual(completed.incidents, shift.incidents);
  assert.deepEqual(completed.handover.alerts, initial.handover.alerts);
  assert.equal((await sign(acknowledgment(shift,'outgoing',2,'Guard 02'))).status,200);
  assert.deepEqual((await read()).handover.records[0],receipt);
});

it('SEC-025 rejects unknown, unreviewed, same-person, wrong-shift and out-of-order acknowledgments', async t => {
  const {initial, read, sign} = await reviewFixture(t);
  const outgoing = acknowledgment(initial,'outgoing',0,'Guard 01');
  for (const invalid of [{actor:'Unknown'}, {reviewed:false}, {note:'x'.repeat(501)}, {commandId:null}]) {
    assert.equal((await sign({...outgoing,...invalid})).status,400);
  }
  assert.equal((await sign(outgoing,'http://elsewhere.invalid')).status,403);
  for (const invalid of [{step:'incoming'}, {shiftId:randomUUID()}, {digest:'0'.repeat(64)}]) {
    assert.equal((await sign({...outgoing,...invalid})).status,409);
  }
  assert.deepEqual(await read(),initial);
  await sign(outgoing);
  const pending = await read();
  assert.equal((await sign(acknowledgment(initial,'incoming',1,'Guard 01'))).status,409);
  assert.equal((await sign(acknowledgment(initial,'outgoing',1,'Guard 02'))).status,409);
  assert.deepEqual(await read(),pending);
});

it('SEC-025 accepts unchanged retries once and admits just one concurrent incoming acknowledgment', async t => {
  const {initial, read, sign} = await reviewFixture(t);
  const outgoing = acknowledgment(initial,'outgoing',0,'Guard 01');
  const attempts = await Promise.all([sign(outgoing),sign(outgoing)]);
  assert.deepEqual(attempts.map(response => response.status),[200,200]);
  assert.equal((await sign({...outgoing, note:'different'})).status,409);
  const contenders = ['Guard 02','Supervisor 01'].map(actor => acknowledgment(initial,'incoming',1,actor));
  const results = await Promise.all(contenders.map(command => sign(command)));
  assert.deepEqual(results.map(response => response.status).sort(),[200,409]);
  const accepted = contenders[results.findIndex(response => response.status === 200)];
  const final = await read();
  assert.equal(final.handover.records.length,1);
  assert.equal(final.handover.records[0].incoming.actor,accepted.actor);
  for (const command of [outgoing,accepted]) assert.deepEqual(await (await sign(command)).json(),final);
});

it('SEC-025 requires another outgoing review after the register changes and retains the earlier briefing', async t => {
  const {initial, read, post, sign} = await reviewFixture(t);
  await sign(acknowledgment(initial,'outgoing',0,'Guard 01'));
  const pending = await read();
  await post('INC-002','complete-review',{outcome:'Issue addressed'});
  const changed = await read();
  for (const shift of [pending,changed]) {
    assert.equal((await sign(acknowledgment(shift,'incoming',1,'Guard 02'))).status,409);
  }
  assert.deepEqual(await read(),changed);
  await sign(acknowledgment(changed,'outgoing',1,'Guard 01'));
  await sign(acknowledgment(changed,'incoming',2,'Guard 02'));
  const [original, updated] = (await read()).handover.records;
  assert.deepEqual(original,pending.handover.records[0]);
  assert.equal(updated.incoming.actor,'Guard 02');
  assert.deepEqual(updated.items.map(row => row.id),['INC-001','INC-003','ALT-001']);
});

it('dates sample log times before the first review, including across SAST midnight', async t => {
  const {initial} = await reviewFixture(t);
  const [incident] = initial.incidents;
  delete incident.loggedAt;
  incident.time = '23:58';
  incident.history = [{state: 'In review', at: '2026-12-13T22:01:00.000Z'}];
  const fixture = await startOperationsPreview(0, initial);
  t.after(() => new Promise(resolve => fixture.close(resolve)));
  const shift = await (await fetch('http://127.0.0.1:' + fixture.address().port + api)).json();
  assert.equal(shift.incidents[0].loggedAt, '2026-12-13T21:58:00.000Z');
});

it('SEC-026 records desk attribution and ownership through assignment, review, reassignment and resolution', async t => {
  const {initial,read,post} = await reviewFixture(t);
  const id = 'INC-001', actor = 'Operations desk (demo)';
  const first = {version:1,assigneeId:'guard-01',reason:'  Site follow-up  '};
  assert.equal((await post(id,'assign',{...first,version:0})).status,409);
  assert.equal((await post(id,'acknowledge')).status,200);
  assert.equal((await post(id,'assign',first)).status,200);
  const assigned = (await read()).incidents[0];
  assert.equal(assigned.state,'Assigned');
  assert.equal(assigned.assignee,'Guard 01');
  assert.equal(assigned.history[0].actor,actor);
  assert.deepEqual(assigned.history[1],{kind:'assignment',from:null,to:'Guard 01',assigneeId:'guard-01',
    previousState:'Acknowledged',state:'Assigned',priority:'High',reason:'Site follow-up',actor,at:assigned.history[1].at});
  assert.ok(Number.isFinite(Date.parse(assigned.history[1].at)));
  assert.equal((await post(id,'resolve')).status,409);
  assert.equal((await post(id,'review',{version:2})).status,200);
  assert.equal((await post(id,'assign',{version:3,assigneeId:'supervisor-01',reason:'Shift change'})).status,200);
  assert.equal((await post(id,'review',{version:3})).status,409);
  const reviewing = (await read()).incidents[0];
  assert.equal(reviewing.state,'In review');
  assert.equal(reviewing.history[3].from,'Guard 01');
  assert.equal(reviewing.history[3].to,'Supervisor 01');
  assert.equal((await post(id,'complete-review',{version:4,outcome:'Issue addressed'})).status,200);
  const done = await read();
  assert.equal(done.incidents[0].assignee,'Supervisor 01');
  assert.equal(done.incidents[0].loggedAt,initial.incidents[0].loggedAt);
  assert.deepEqual(done.incidents[0].history.slice(0,2),assigned.history);
  assert.equal((await post(id,'assign',{...first,version:5})).status,409);
  assert.equal((await post(id,'assign',first)).status,200);
  assert.deepEqual(await read(),done);
});

it('SEC-026 refuses foreign staff, clients, spoofed fields, invalid reasons and stale or unchanged assignments', async t => {
  const {initial,read,post} = await reviewFixture(t);
  const change = {assigneeId:'supervisor-01',reason:'Shift change'};
  for (const assigneeId of ['guard-02','client-01','unknown']) {
    assert.equal((await post('INC-003','assign',{...change,assigneeId})).status,403);
  }
  for (const invalid of [{site:4},{actor:'Guard 01'},{at:new Date().toISOString()},{reason:'  '},
      {reason:'x'.repeat(161)},{reason:'two\nlines'},{reason:null},{assigneeId:1}]) {
    assert.equal((await post('INC-003','assign',{...change,...invalid})).status,400);
  }
  for (const stale of [{assigneeId:'guard-01'},{shiftId:randomUUID()},{version:2}]) {
    assert.equal((await post('INC-003','assign',{...change,...stale})).status,409);
  }
  assert.equal((await post('INC-003','assign',change,'http://elsewhere.invalid')).status,403);
  assert.deepEqual(await read(),initial);
});

it('SEC-026 serializes competing assignees and deduplicates matching assignment retries', async t => {
  const {read,post} = await reviewFixture(t);
  const write = assigneeId => post('INC-002','assign',{assigneeId,reason:'Handover'});
  const responses = await Promise.all([write('guard-02'),write('supervisor-01')]);
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);
  const saved = await read();
  const [event] = saved.incidents[1].history;
  assert.equal(saved.incidents[1].history.length,1);
  assert.equal(saved.incidents[1].assignee,event.to);
  assert.equal((await write(event.assigneeId)).status,200);
  assert.equal((await post('INC-002','assign',{assigneeId:event.assigneeId,reason:'Changed'})).status,409);
  assert.deepEqual(await read(),saved);
});

it('SEC-026 changes invalidate pending SEC-025 reviews without leaking the assignment reason or rewriting receipts', async t => {
  const {base,initial,read,post,sign} = await reviewFixture(t);
  const site = (actor,command) => fetch(base + api + '/occurrence-book/4/briefing',{
    method:command ? 'POST':'GET',headers:{origin:base,'Content-Type':'application/json','X-Demo-Actor':actor},
    body:command && JSON.stringify(command),
  });
  const before = await (await site('guard-01')).json();
  assert.equal((await site('guard-01',siteAck(before,'Guard 01','outgoing',0))).status,200);
  assert.equal((await sign(acknowledgment(initial,'outgoing',0,'Guard 01'))).status,200);
  assert.equal((await post('INC-003','assign',{assigneeId:'supervisor-02',reason:'Internal assignment reason'})).status,200);
  assert.equal((await site('supervisor-01',siteAck(before,'Supervisor 01','incoming',1))).status,409);
  assert.equal((await sign(acknowledgment(initial,'incoming',1,'Supervisor 01'))).status,409);
  const after = await (await site('guard-01')).json();
  assert.deepEqual(after.records[0].items,before.items);
  assert.equal(after.items.find(row=>row.id==='INC-003').assignee,'Supervisor 02');
  assert.equal((await read()).handover.records[0].items.find(row=>row.id==='INC-003').assignee,'Guard 01');
  assert.ok(!JSON.stringify(after).includes('Internal assignment reason'));
});

it('reviews an assigned case and records one resolution across concurrent and late retries', async t => {
  const {read, initial, post} = await reviewFixture(t);
  const id = 'INC-003';
  const start = () => post(id, 'review');
  const finish = () => post(id, 'complete-review', {version: 1, outcome: 'Issue addressed'});
  for (const response of await Promise.all([start(), start()])) assert.equal(response.status, 200);
  const reviewing = await read();
  assert.equal(reviewing.incidents[2].state, 'In review');
  assert.equal((await post(id, 'resolve')).status, 409);
  assert.equal((await post(id, 'complete-review', {outcome: 'Issue addressed'})).status, 409);
  assert.deepEqual(await read(), reviewing);
  for (const response of await Promise.all([finish(), finish()])) assert.equal(response.status, 200);
  const resolved = await read();
  const history = resolved.incidents[2].history;
  assert.deepEqual(history.map(({at, ...change}) => {
    assert.ok(Number.isFinite(Date.parse(at)));
    return change;
  }), [{state:'In review',actor:'Operations desk (demo)'}, {state:'Resolved',outcome:'Issue addressed',actor:'Operations desk (demo)'}]);
  const expected = structuredClone(initial);
  Object.assign(expected.incidents[2], {state: 'Resolved', history});
  assert.deepEqual(resolved, expected);
  assert.deepEqual(await (await start()).json(), resolved);
  assert.equal((await post(id, 'complete-review', {version: 1, outcome: 'Duplicate report'})).status, 409);
  assert.equal((await post(id, 'review', {version: 2})).status, 409);
  assert.deepEqual(await read(), resolved);
});

it('validates review outcomes, shift and status before changing a case', async t => {
  const {read, initial, post} = await reviewFixture(t);
  const outcome = 'No further action needed';
  assert.ok(initial.reviewOutcomes.includes(outcome));
  for (const invalid of [{}, {outcome: ''}, {outcome: 'Unlisted'}, {outcome, version: -1}]) {
    assert.equal((await post('INC-002', 'complete-review', invalid)).status, 400);
  }
  assert.equal((await post('INC-001', 'review')).status, 409);
  assert.equal((await post('INC-003', 'resolve')).status, 409);
  assert.equal((await post('INC-003', 'complete-review', {outcome})).status, 409);
  assert.equal((await post('INC-002', 'complete-review', {outcome, shiftId: randomUUID()})).status, 409);
  assert.equal((await post('INC-002', 'complete-review', {outcome}, 'http://elsewhere.invalid')).status, 403);
  assert.equal((await post('INC-999', 'review')).status, 404);
  assert.deepEqual(await read(), initial);
  assert.equal((await post('INC-002', 'complete-review', {outcome})).status, 200);
  assert.equal((await post('INC-001', 'acknowledge')).status, 200);
  assert.equal((await post('INC-001', 'review', {version: 1})).status, 200);
  const current = await read();
  assert.equal(current.incidents[1].history[0].outcome, outcome);
  assert.equal(current.incidents[0].state, 'In review');
});

it('tracks a follow-up independently of resolution and preserves evidence after reopening', async t => {
  const {read, initial, post} = await reviewFixture(t);
  const id = 'INC-002';
  await post(id, 'complete-review', {outcome: 'Issue addressed'});
  const resolved = await read();
  const create = {version: 1, title: 'Check the repair log', owner: initial.followUpOwners[0], due: '2026-12-15'};
  const close = {version: 2, evidence: 'Demo entry checked'};
  const reopen = {version: 3, reason: 'Missing second sign-off'};
  const steps = [['follow-ups', create], ['follow-ups/FU-2/close', close], ['follow-ups/FU-2/reopen', reopen]];
  for (const [path, body] of steps) {
    const results = await Promise.all([post(id, path, body), post(id, path, body)]);
    for (const response of results) assert.equal(response.status, 200);
  }
  const final = await read();
  const [resolution, ...events] = final.incidents[1].history;
  assert.deepEqual(resolution, resolved.incidents[1].history[0]);
  assert.deepEqual(events.map(e => e.operation), ['create', 'close', 'reopen']);
  for (const event of events) {
    assert.equal(event.kind, 'followup');
    assert.equal(event.actor, 'Operations desk (demo)');
    assert.ok(Number.isFinite(Date.parse(event.at)));
    assert.equal(event.title, create.title);
    assert.equal(event.owner, create.owner);
    assert.equal(event.due, create.due);
  }
  assert.equal(events[1].evidence, close.evidence);
  assert.equal(events[2].reason, reopen.reason);
  assert.equal(events[2].evidence, undefined);
  for (const [path, body] of steps) assert.deepEqual(await (await post(id, path, body)).json(), final);
  resolved.incidents[1].history.push(...events);
  assert.deepEqual(final, resolved);
});

it('refuses invalid follow-ups, stale changes and actions against the wrong incident', async t => {
  const {read, initial, post} = await reviewFixture(t);
  const id = 'INC-003';
  const create = {title: 'Verify repair', owner: initial.followUpOwners[1], due: '2026-12-14'};
  const path = 'follow-ups/FU-1/';
  for (const invalid of [{title:' '}, {title:'X'.repeat(101)}, {due:'2026-02-30'}, {due:'today'}, {owner:'Unknown'}]) {
    assert.equal((await post(id, 'follow-ups', {...create,...invalid})).status, 400);
  }
  assert.equal((await post(id, 'follow-ups', create, 'http://elsewhere.invalid')).status, 403);
  assert.equal((await post(id, 'follow-ups', {...create, shiftId:randomUUID()})).status, 409);
  assert.deepEqual(await read(), initial);
  const saved = await (await post(id, 'follow-ups', create)).json();
  assert.equal((await post(id, 'follow-ups', {...create, title:'Different'})).status, 409);
  assert.equal((await post('INC-001', path + 'close', {evidence:'Checked'})).status, 404);
  assert.equal((await post(id, path + 'reopen', {version:1, reason:'Already open'})).status, 409);
  for (const evidence of [undefined, '  ', 'X'.repeat(161)]) {
    assert.equal((await post(id, path + 'close', {version:1, evidence})).status, 400);
  }
  assert.deepEqual(await read(), saved);
  const closed = await (await post(id, path + 'close', {version:1, evidence:'Checked'})).json();
  assert.equal((await post(id, path + 'close', {version:1, evidence:'Changed'})).status, 409);
  assert.equal((await post(id, path + 'close', {version:2, evidence:'Again'})).status, 409);
  assert.equal((await post(id, path + 'reopen', {version:2, reason:' '})).status, 400);
  assert.deepEqual(await read(), closed);
});

it('carries open work on a resolved case into the right site report, earliest due first', async t => {
  const {initial, post, read} = await reviewFixture(t);
  const id = 'INC-002';
  await post(id, 'complete-review', {outcome:'Issue addressed'});
  const task = {title:'Confirm entry', owner:'Site supervisor', due:'2026-12-15'};
  await post(id, 'follow-ups', {...task, version:1});
  await post('INC-003', 'follow-ups', {...task, due:'2026-12-13'});
  const shift = await read();
  const saved = capture(shift);
  assert.equal(validFollowUpCapture(saved), true);
  assert.deepEqual(openFollowUps(saved).map(row => row.incident), ['INC-003', id]);
  assert.deepEqual(compareFollowUps(capture(initial), saved).changes.map(item => item.change), ['New', 'New']);
  const scoped = capture({...shift, incidents:shift.incidents.filter(row => row.site === 4)});
  assert.equal(shift.incidents[1].state, 'Resolved');
  assert.deepEqual(openFollowUps(scoped).map(row => [row.incident, row.site]), [[id, 'Central Arcade']]);
});

it('distinguishes repeated action numbers, preserves old snapshots and compares closes and reopens', async t => {
  const {post, read} = await reviewFixture(t);
  const task = {title:'Check record', owner:'Operations desk', due:'2026-12-14'};
  for (const id of ['INC-001', 'INC-003']) await post(id, 'follow-ups', task);
  const saved = capture(await read());
  const url = 'follow-ups/FU-1/';
  await post('INC-003', url + 'close', {version:1, evidence:'Demo evidence'});
  const closed = capture(await read());
  assert.deepEqual(openFollowUps(closed).map(row => row.incident), ['INC-001']);
  assert.deepEqual(compareFollowUps(saved, closed).changes.map(({row,change}) => [row.incident, change]), [['INC-003','Closed']]);
  assert.equal(JSON.stringify(closed).includes('Demo evidence'), false);
  await post('INC-003', url + 'reopen', {version:2, reason:'Demo reason'});
  const reopened = capture(await read());
  assert.equal(openFollowUps(saved).length, 2);
  assert.equal(JSON.stringify(reopened).includes('Demo reason'), false);
  for (const before of [saved, closed]) assert.deepEqual(compareFollowUps(before, reopened).changes.map(c => c.change), ['Reopened']);
  assert.deepEqual(compareFollowUps(reopened, reopened).changes, []);
});

it('does not interpret missing, unrelated or malformed handovers as empty follow-up registers', async t => {
  const {post, read} = await reviewFixture(t);
  await post('INC-001','follow-ups',{title:'Check log', owner:'Maintenance lead', due:'2026-12-14'});
  const saved = capture(await read());
  const [row] = saved.rows;
  for (const before of [undefined, {shiftId:randomUUID(),rows:[]}]) {
    const diff = compareFollowUps(before, saved);
    assert.ok(diff.notice);
    assert.deepEqual(diff.changes, []);
  }
  for (const rows of [[row,row], [null], [{...row,due:'2026-02-30'}], [{...row,operation:'unknown'}]]) {
    assert.equal(validFollowUpCapture({...saved,rows}), false);
  }
});

it('starts a scheduled patrol and records ordered demo checkpoints exactly once across retries', async () => {
  const initial = await (await fetch(base + api)).json();
  const target = initial.patrols.find(patrol => patrol.state === 'Scheduled');
  const route = base + api + '/patrols/' + target.id + '/';
  const post = action => fetch(route + action, { method: 'POST', headers: { origin: base } });
  assert.equal((await post('checkpoints/1')).status, 409);
  assert.equal((await fetch(route + 'start', { method: 'POST' })).status, 403);
  assert.deepEqual(await (await fetch(base + api)).json(), initial);
  for (const response of await Promise.all([post('start'), post('start')])) {
    assert.equal(response.status, 200);
    assert.equal((await response.json()).patrols.find(row => row.id === target.id).state, 'In progress');
  }
  assert.equal((await post('checkpoints/2')).status, 409);
  for (let number = 1; number <= target.total; number++) {
    const action = 'checkpoints/' + number;
    const responses = await Promise.all([post(action), post(action)]);
    for (const response of responses) {
      assert.equal(response.status, 200);
      const patrol = (await response.json()).patrols.find(row => row.id === target.id);
      assert.equal(patrol.completed, number);
      assert.equal(patrol.progress, number + ' of ' + target.total);
      assert.equal(patrol.state, number === target.total ? 'Complete' : 'In progress');
    }
  }
  const finished = await (await fetch(base + api)).json();
  assert.deepEqual(await (await post('checkpoints/1')).json(), finished);
  assert.deepEqual(await (await post('start')).json(), finished);
  assert.equal((await post('checkpoints/' + (target.total + 1))).status, 409);
  assert.deepEqual(await (await fetch(base + api)).json(), finished);
  assert.deepEqual(finished.incidents, initial.incidents);
  assert.deepEqual(finished.patrols.filter(p => p.id !== target.id), initial.patrols.filter(p => p.id !== target.id));
});
