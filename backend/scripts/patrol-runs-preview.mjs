import {randomUUID} from 'node:crypto';

// SEC-022. The assigned SEC-020 version stays fixed even if a new version is published.
const fields=['shiftId','org','site','device','assignment','clockIn','patrol','route','version','revision','op','reason'];
const operations=['start','finish','incomplete'];
export function validRunCommand(b) {
  return b && Object.keys(b).length===fields.length && fields.every(k=>Object.hasOwn(b,k)) &&
    operations.includes(b.op) && Number.isSafeInteger(b.revision) && typeof b.reason==='string' &&
    (b.op==='incomplete'?b.reason.trim()===b.reason && b.reason.length>0 && b.reason.length<=160 &&
      !/[\x00-\x1f\x7f]/.test(b.reason):b.reason==='');
}

export function patrolExecution({run,patrol,events},evaluate) {
  const changes=[],commands=new Map();
  const revision=()=>changes.length+events.length;
  const plan=run.points.map(({id,label,instructions},i)=>({id,label,instructions,number:i+1}));
  function timeline() {
    const records=new Map(events.filter(e=>e.status==='Recorded').map(e=>[e.checkpoint,e]));
    const missed=new Set(changes[1]?.missed);
    return {revision:revision(),changes,points:plan.map(point=>{
      const scan=records.get(point.id);
      const state=scan?'Recorded':missed.has(point.id)?'Missed':
        patrol.state==='In progress' && point.number===patrol.completed+1?'Next':'Pending';
      return {...point,state,method:scan?.method,at:scan?.at,receipt:scan?.id};
    })};
  }
  function apply({receipt,token,fingerprint}) {
    const starting=changes.length===0;
    const missed=starting?[]:timeline().points.filter(p=>p.state!=='Recorded').map(p=>p.id);
    const op=starting?'start':missed.length?'incomplete':'finish';
    const state=starting?'In progress':missed.length?'Incomplete':'Complete';
    if(commands.has(token) || receipt.revision!==revision()+1 || receipt.before!==patrol.state ||
      receipt.op!==op || receipt.after!==state || JSON.stringify(receipt.missed)!==JSON.stringify(missed) ||
      (!starting && (changes.length!==1 || ['actor','assignment','clockIn','member','device'].some(k=>receipt[k]!==changes[0][k]))))
      throw new Error('Unexpected patrol revision');
    patrol.state=receipt.after;
    changes.push(receipt);
    commands.set(token,{fingerprint,receipt});
  }
  async function change({b,key,actor,now,context,requestId,session,result,stop,commit}) {
    const token=actor+'/'+key,fingerprint=JSON.stringify(fields.slice(1).map(k=>b[k])),prior=commands.get(token);
    if(prior) return prior.fingerprint===fingerprint?result(prior.receipt,true):stop('KEY_CONFLICT');
    if(!session || session.assignment!==b.assignment || session.clockIn!==b.clockIn) return stop('DUTY_CHANGED');
    if(b.revision!==revision()) return stop('RUN_CHANGED');
    const start=b.op==='start',before=patrol.state;
    if(start?before!=='Scheduled':before!=='In progress') return stop('RUN_STATE');
    if(!start && (changes[0]?.clockIn!==session.clockIn || changes[0]?.actor!==actor)) return stop('DUTY_CHANGED');
    const missed=start?[]:timeline().points.filter(p=>p.state!=='Recorded').map(p=>p.id);
    if(b.op==='finish' && missed.length) return stop('STOPS_REMAIN');
    if(b.op==='incomplete' && !missed.length) return stop('ALL_RECORDED');
    const after=start?'In progress':missed.length?'Incomplete':'Complete';
    const receipt={...context,requestId,actor,member:session.member,assignment:session.assignment,
      clockIn:session.clockIn,at:now,op:b.op,before,after,revision:revision()+1,reason:b.reason,missed};
    await evaluate(patrol.site);
    if(!await commit({kind:'run',token,fingerprint,receipt})) return stop('FULL');
    await evaluate(patrol.site);
    return result(receipt);
  }
  return {timeline,change,apply,started:()=>changes[0]};
}

// Signed patrol transitions share the scan stream. Keep the original deadlines
// and the desk-only demonstration patrols independent of handset proofs.
export async function bindPatrolRegister(storage,shift,register,advance,clock) {
  const writers=new Map();
  const orgOf=p=>register.find(r=>r.site===p.site+1)?.org;
  function apply(org,e) {
    const invalid=()=>{throw Error('Patrol register mismatch');};
    if(e.kind==='seed') {
      for(const row of e.initial) {
        const p=shift.patrols.find(p=>p.id===row.id);
        if(!p || orgOf(p)!==org || row.site!==p.site || row.total!==p.total) invalid();
        Object.assign(p,{time:row.time,dueAt:row.dueAt});
      }
      return;
    }
    const p=shift.patrols.find(p=>p.id===e.patrol);
    if(!p || orgOf(p)!==org || p.scanRequired || e.before!==p.state || e.completed!==p.completed) invalid();
    if(e.kind==='start' && p.state==='Scheduled') p.state='In progress';
    else if(e.kind==='checkpoint' && p.state==='In progress' && p.completed<p.total)
      advance(p,p.completed+1,undefined,e.at);
    else invalid();
  }
  if(storage) for(const org of ['A','B']) {
    const initial=shift.patrols.filter(p=>orgOf(p)===org).map(({id,site,total,time,dueAt})=>({id,site,total,time,dueAt}));
    writers.set(org,await storage.openSeeded(org,'runs',initial,e=>apply(org,e)));
  }
  return async(p,kind)=>{
    const org=orgOf(p);
    const change={kind,at:clock(),actor:'operations-desk',key:randomUUID(),requestId:randomUUID(),
      patrol:p.id,before:p.state,completed:p.completed};
    if(storage) return writers.get(org)(change);
    apply(org,change);
    return true;
  };
}
