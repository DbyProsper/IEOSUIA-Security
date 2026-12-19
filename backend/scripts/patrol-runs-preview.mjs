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
  function change({b,key,actor,now,context,requestId,session,result,stop}) {
    const token=actor+'/'+key,fingerprint=JSON.stringify(fields.map(k=>b[k])),prior=commands.get(token);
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
    evaluate(patrol.site);
    patrol.state=after;
    changes.push(receipt);
    commands.set(token,{fingerprint,receipt});
    evaluate(patrol.site);
    return result(receipt);
  }
  return {timeline,change,started:()=>changes[0]};
}
