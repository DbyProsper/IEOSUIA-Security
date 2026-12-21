import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {responseRegister} from './response-register.mjs';
import {siteSos} from './site-sos-preview.mjs';
import {siteAlerts} from './alerts-preview.mjs';

// Start at a committed guard tap and move the clock across a preview restart.
// The guard proof and offline path are exercised by site-sos-preview.test.mjs.
function drill() {
  const iso='2026-12-21T07:15:00.000Z',key=randomUUID(),requestId=randomUUID();
  const guard={role:'guard',id:'guard-A',label:'Guard A',org:'A',site:1};
  const supervisor={...guard,id:'supervisor-A',role:'supervisor',label:'Supervisor A'};
  const changes=[{kind:'sos',org:'A',actor:guard.id,key,requestId,at:iso,
    change:{op:'raise',actor:guard.label,org:'A',site:1,id:'SOS-1001',version:1,
      at:iso,createdAt:iso,commandId:key,requestId,evidence:{clockIn:randomUUID()}}}];
  let blocked=false;
  async function open(elapsed) {
    const clock=()=>Date.parse(iso)+elapsed;
    const store=responseRegister({
      async openSeeded(org,module,initial,apply) {
        assert.equal(module,'response');
        changes.forEach(apply);
        return async change=>{
          if(blocked) return false;
          const saved=structuredClone({...change,org});
          changes.push(saved);
          apply(saved);
          return true;
        };
      }
    });
    const shift={shiftId:randomUUID(),scanActors:[guard,supervisor],sites:[{name:'Test gate'}]};
    const read=req=>({input:req.body});
    const alerts=siteAlerts(shift,read,clock,undefined,undefined,store);
    const sos=siteSos(shift,read,clock,{response:store,alerts,handsets:[]});
    await store.restore([['A',[]]]);
    const ack={shiftId:shift.shiftId,org:'A',site:1,commandId:randomUUID(),
      op:'acknowledge',id:'SOS-1001',version:2};
    const send=body=>sos.handle({method:body?'POST':'GET',body,
      headers:{'x-demo-actor':'operator-A','idempotency-key':body?.commandId}},
      (status,result)=>({status,...result}));
    return {ack,send,advance:()=>sos.advance(clock()),queue:()=>alerts.forSite('A',0).list()};
  }
  return {open,changes,block:value=>{blocked=value;}};
}

test('SEC-029 missed deadline creates one queue entry and acknowledgement survives another restart',async()=>{
  const {open,changes}=drill();
  const before=await open(29999);
  await before.advance();
  assert.equal(before.queue().length,0);
  const after=await open(30000);
  await after.advance();
  await after.advance();
  assert.deepEqual(after.queue().map(a=>a.source),['SOS-1001']);
  const saved=await after.send(after.ack);
  assert.equal(saved.status,200);
  const again=await open(45000);
  const replay=await again.send(after.ack);
  assert.equal(replay.replay,true);
  assert.deepEqual(replay.receipt,saved.receipt);
  assert.equal(again.queue().length,1);
  assert.deepEqual(changes.map(e=>e.change.op),['raise','escalate','acknowledge']);
});

test('SEC-029 unavailable writer cannot publish an escalation or acknowledge an unsaved transition',async()=>{
  const {open,block,changes}=drill();
  const desk=await open(31000);
  block(true);
  await assert.rejects(desk.advance(),/unconfirmed/);
  assert.equal(desk.queue().length,0);
  block(false);
  await desk.advance();
  block(true);
  assert.equal((await desk.send(desk.ack)).status,503);
  assert.equal((await desk.send()).drill.acknowledgedAt,undefined);
  assert.equal(changes.length,2);
});
