import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {slaPreview,slaExample} from './sla-preview.mjs';
import {patrolExecution} from './patrol-runs-preview.mjs';

// Model the journal contract with an injectable failed commit and a controllable clock.
async function fixture(t,history=[],now=0) {
  const source={site:0,id:'PAT-001',name:'North',state:'Scheduled',completed:0,total:2,dueAt:60000};
  const shift={incidents:[],patrols:[source],shiftId:randomUUID(),escalationDemo:true};
  const groups=slaExample(true).slice(0,1);
  const deliveries=[];
  let fail=false;
  const storage={
    open(org,scope,apply,module) {
      assert.deepEqual([org,scope,module],['A','company','sla']);
      for(const e of history) apply(structuredClone(e));
      return async e=>{
        if(fail) return false;
        history.push(structuredClone(e));
        apply(e);
        return true;
      };
    }
  };
  const sla=slaPreview(shift,req=>({input:req.body}),()=>now,groups,
    (org,site,item)=>deliveries.push(item.source),storage);
  t.after(sla.dispose);
  await sla.ready();
  const cancel=async()=>{
    let result;
    await sla.handle({method:'POST',headers:{'x-demo-actor':'sla-A-0','idempotency-key':randomUUID()},
      body:{site:0,shiftId:shift.shiftId,version:groups[0].version,op:'cancel',source:source.id,reason:'Safety drill'}},
      status=>{result=status;});
    return result;
  };
  return {sla,cancel,history,deliveries,source,group:groups[0],reject:v=>{fail=v;},advance:ms=>{now+=ms;}};
}

test('SEC-023 cancelled patrol is visible only after commit and stays cancelled on replay',async t=>{
  const f=await fixture(t);
  f.reject(true);
  assert.equal(await f.cancel(),503);
  assert.equal(f.source.state,'Scheduled');
  assert.equal(f.group.cases[0].state,'watching');
  f.reject(false);
  assert.equal(await f.cancel(),200);
  assert.equal(f.source.state,'Cancelled');
  const restored=await fixture(t,f.history,700000);
  assert.equal(restored.source.state,'Cancelled');
  assert.equal(restored.group.cases[0].progress.state,'Cancelled');
  assert.deepEqual(restored.deliveries,[]);
});

test('SEC-023 missed deadline during downtime keeps one attempt and publishes only after commit',async t=>{
  const f=await fixture(t);
  f.advance(360000);
  f.reject(true);
  await assert.rejects(f.sla.syncSite(0),/save patrol clock/);
  assert.deepEqual(f.deliveries,[]);
  const next=await fixture(t,f.history,360000);
  assert.deepEqual(next.deliveries,['PAT-001']);
  const attempt=next.group.cases[0].attempts[0];
  assert.equal(attempt.at,360000);
  assert(attempt.receipt);
  const restored=await fixture(t,f.history,360001);
  await restored.sla.syncSite(0);
  assert.deepEqual(restored.group.cases[0].attempts,[attempt]);
  assert.equal(restored.group.audit.filter(e=>e.op==='escalate').length,1);
});

test('SEC-022 replay checks guard, duty, revision and missed identities against recorded stops',()=>{
  const patrol={state:'Scheduled',completed:0},events=[];
  const run={points:[{id:'first'},{id:'last'}]};
  const log=patrolExecution({patrol,run,events},()=>{});
  const identity={actor:'guard-A',assignment:'duty',member:'A-0001',clockIn:'in',device:'A'};
  const receipt={...identity,before:'Scheduled',after:'In progress',revision:1,op:'start',missed:[]};
  log.apply({token:'one',receipt});
  events.push({checkpoint:'first',id:'scan',status:'Recorded'});
  patrol.completed++;
  const end={...identity,before:'In progress',after:'Incomplete',revision:3,op:'incomplete',missed:['last']};
  for(const bad of [{member:'other'},{clockIn:'other'},{revision:2},{missed:['first']},{op:'finish'}])
    assert.throws(()=>log.apply({token:'two',receipt:{...end,...bad}}),/patrol revision/);
  log.apply({token:'two',receipt:end});
  assert.deepEqual(log.timeline().points.map(p=>p.state),['Recorded','Missed']);
});
