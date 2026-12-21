import {randomUUID} from 'node:crypto';
import {checksum,runDrills} from './readiness-drills.mjs';

const actions={
  run:['engineering','scenario'],step:['operations','runId','step'],
  review:['security_reviewer','runId','decision'],hold:['operations','runId','reason']
};
const roles={engineering:'Engineering',operations:'Operations',security_reviewer:'Security reviewer'};
const steps=['Log the outage and preserve the original event ID.',
  'Assign a manual handoff and record who took responsibility.',
  'Reconcile the event and receipt before resuming the queue.'];
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export function readinessExample() {
  return ['A','B'].map((org,index)=>({
    org,site:index?4:1,version:1,busy:false,commands:new Map(),runs:[],
    actors:Object.entries(roles).map(([role,name])=>({role,org,site:index?4:1,
      id:'readiness-'+org+'-'+role,label:name+' · '+org}))
  }));
}

function evidenceMatches({digest,log,completed,state,...evidence}) {
  return digest===checksum(JSON.stringify(evidence)) &&
    log.length>0 && log.every(row=>row.runId===evidence.id && row.evidenceDigest===digest);
}

export function readinessPreview(shift,readForm,groups=readinessExample(),storage) {
  const writers=new Map();
  function publish(g,{key,payload,receipt,evidence}) {
    if(evidence) g.runs.push({...evidence,log:[],completed:0});
    const run=g.runs.at(-1);
    if(run.id!==receipt.runId || receipt.version!==g.version+1 || run.org!==g.org ||
       run.site!==g.site || receipt.evidenceDigest!==run.digest) throw Error('Invalid readiness receipt');
    if(receipt.op==='step') run.completed++;
    run.log.push(receipt);
    run.state=receipt.after;
    g.version=receipt.version;
    g.commands.set(key,{payload,receipt});
  }
  if(storage) for(const g of groups)
    writers.set(g,storage.open(g.org,'company',change=>publish(g,change),'readiness'));
  shift.readinessActors=groups.flatMap(g=>g.actors.map(({id,role,label,site,org})=>({id,role,label,site,org})));
  return async (req,json)=>{
    const requestId=randomUUID();
    const fail=(status,code)=>json(status,{requestId,code});
    const invalid=()=>fail(400,'INVALID_COMMAND'),deny=()=>fail(403,'UNAVAILABLE');
    const conflict=code=>fail(409,code);
    if (!['GET','POST'].includes(req.method)) return fail(405,'METHOD_UNAVAILABLE');
    const form=req.method==='POST'?await readForm(req,1024):null;
    if (form?.error) return fail(form.status,'INVALID_COMMAND');
    const id=req.headers['x-demo-actor'];
    const g=groups.find(group=>group.actors.some(a=>a.id===id));
    const actor=g?.actors.find(a=>a.id===id);
    const valid=()=>actor && !actor.revoked && actor.org===g.org && actor.site===g.site &&
      Object.hasOwn(roles,actor.role) && g.actors.includes(actor);
    if (!valid()) return deny();
    if (!g.runs.every(evidenceMatches)) return conflict('EVIDENCE_CHANGED');
    const result=(receipt=null,replay=false)=>json(200,{requestId,actor:id,org:g.org,site:g.site,shiftId:shift.shiftId,
      version:g.version,release:'HOLD',steps,runs:g.runs,receipt,replay});
    if (!form) return result();
    const b=form.input,key=req.headers['idempotency-key'];
    if (typeof b?.op!=='string'||!Object.hasOwn(actions,b.op)||typeof key!=='string'||!uuid.test(key)) return invalid();
    const [role,...args]=actions[b.op];
    const fields=['op','version','site','shiftId',...args];
    if (Object.keys(b).length!==fields.length || !fields.every(k=>Object.hasOwn(b,k)) ||
        !Number.isSafeInteger(b.version)) return invalid();
    if (actor.role!==role || b.site!==g.site) return deny();
    const command=key.toLowerCase(),payload=JSON.stringify([id,...fields.map(k=>b[k])]);
    const prior=g.commands.get(command);
    if (prior) return prior.payload===payload?result(prior.receipt,true):conflict('KEY_CONFLICT');
    if (b.shiftId!==shift.shiftId) return conflict('SHIFT_CHANGED');
    if (g.busy || b.version!==g.version) return conflict('REFRESH');
    let run=g.runs.at(-1);
    if (b.op!=='run' && (!run || b.runId!==run.id)) return deny();
    const before=b.op==='run'?'plan':run.state;
    let after,reason;
    switch (b.op) {
      case 'run': {
        if (!['standard','damaged'].includes(b.scenario)) return invalid();
        if (run && !['failed','returned','held'].includes(run.state)) return conflict('SEQUENCE');
        if (g.runs.length>=30) return conflict('FULL');
        g.busy=true;
        let checks;
        try {checks=await runDrills(g.org,b.scenario);}
        finally {g.busy=false;}
        if (!valid() || actor.role!==role) return deny();
        if (b.version!==g.version) return conflict('REFRESH');
        const evidence={id:randomUUID(),number:g.runs.length+1,org:g.org,site:g.site,shiftId:shift.shiftId,
          scenario:b.scenario,at:Date.now(),actor:id,requestId,checks};
        run={...evidence,digest:checksum(JSON.stringify(evidence)),log:[],completed:0};

        after=checks.length===5 && checks.every(c=>c.ok===true)?'executed':'failed';
        reason=b.scenario;
        break;
      }
      case 'step':
        if (before!=='executed' || b.step!==run.completed+1 || b.step>steps.length) return conflict('SEQUENCE');
        reason=steps[run.completed];
        after=run.completed+1===steps.length?'review':'executed';
        break;
      case 'review':
        if (before!=='review' || run.actor===id) return conflict('SEQUENCE');
        if (!['forward','return'].includes(b.decision)) return invalid();
        reason=b.decision;
        after=reason==='return'?'returned':'decision';
        break;
      case 'hold':
        if (before!=='decision') return conflict('SEQUENCE');
        if (!['Unsigned criteria','Recovery evidence pending','Owner approval pending'].includes(b.reason)) return invalid();
        reason=b.reason;
        after='held';
        break;
    }
    const receipt={requestId,version:g.version+1,runId:run.id,at:Date.now(),actor:id,by:actor.label,
      op:b.op,before,after,reason,evidenceDigest:run.digest};
    const change={kind:'readiness',key:command,at:receipt.at,payload,receipt,
      evidence:b.op==='run'?run:undefined};
    if(storage) {
      if(!await writers.get(g)(change)) return fail(503,'STORAGE_UNAVAILABLE');
    } else publish(g,change);
    return result(receipt);
  };
}
