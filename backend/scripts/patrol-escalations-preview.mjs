// SEC-023 extends the existing SEC-049 obligation. No external notification provider.
import {randomUUID} from 'node:crypto';

export const patrolFields={
  jump:['source'],failNext:['source'],retry:['source'],cancel:['source','reason'],
  offer:['source','owner','reason'],accept:['source'],resolve:['source','reason']
};

export function patrolDeadline(c) {
  if(c.state==='watching') return c.sourceAt;
  if(c.state==='overdue') return c.due;
  if(c.state==='escalated' && !c.timeout) return c.ackDue;
  return Infinity;
}

export function patrolEscalations(shift,owner,record) {
  const source=c=>shift.patrols.find(p=>p.id===c.source);
  function inbox(g,c,now,kind,target) {
    const attempt={kind,target,at:now,id:randomUUID()};
    if(target!=='supervisor' && !owner(g,target)?.enabled) attempt.status='Unavailable';
    else if(target!=='supervisor' && c.failNext) {
      c.failNext=false;
      attempt.status='Failed';
    } else {
      attempt.status='Delivered';
      attempt.receipt=randomUUID();
    }
    c.attempts.push(attempt);
    record(g,now,'notice',c.source,target,attempt.status,'Local inbox',attempt.id,kind);
    if(!attempt.receipt) inbox(g,c,now,'Routing required','supervisor');
    return attempt;
  }
  function tick(g,c,now) {
    const p=source(c);
    c.progress={state:c.state==='cancelled'?'Cancelled':p.state,completed:p.completed,total:p.total};
    const transition=(op,state)=>{
      const previous=c.state;
      c.state=state;
      record(g,now,op,c.source,previous,state);
    };
    if(['watching','overdue'].includes(c.state) && p.state==='Complete') transition('satisfy','satisfied');
    if(c.state==='watching' && now>=c.sourceAt) transition('due','overdue');
    if(c.state==='overdue' && now>=c.due) {
      c.kind=p.state==='In progress'?'Late patrol':'Missed patrol';
      c.atTrigger={...c.progress};
      transition('escalate','escalated');
      c.lastNotice=now;
      c.ackDue=c.due+c.ackMinutes*60000;
      inbox(g,c,now,c.kind,c.owner);
    }
    if(c.state==='escalated' && !c.timeout && now>=c.ackDue) {
      c.timeout=inbox(g,c,now,'Acknowledgement overdue','supervisor');
    }
    return patrolDeadline(c);
  }
  function change({g,item:c,b,actor,target,now,log,deny,invalid,conflict,staged}) {
    const current=c.owner===actor.id,open=['escalated','acknowledged'].includes(c.state);
    const supervisor=actor.role==='operations_manager';
    const p=source(c),op=b.op;
    const badState=()=>conflict('CASE_STATE');
    if(patrolFields[op].includes('reason') && (typeof b.reason!=='string'||!b.reason.trim() ||
      b.reason!==b.reason.trim() || b.reason.length>160 || /[\x00-\x1f\x7f]/.test(b.reason))) return invalid();
    switch(op) {
      case 'jump': {
        const at=patrolDeadline(c);
        if(!Number.isFinite(at)) return badState();
        g.offset+=at-now;
        return log('Demo clock',now,at);
      }
      case 'cancel': {
        if(p.state!=='Scheduled' || !['watching','overdue'].includes(c.state)) return badState();
        const before=c.state;
        if(!staged) p.state='Cancelled';
        c.state='cancelled';
        return log(c.source,before,c.state,b.reason);
      }
      case 'failNext':
        if(c.failNext || !['watching','overdue'].includes(c.state)) return badState();
        c.failNext=true;
        return log(c.source,null,'Simulated failure armed');
      case 'retry': {
        const last=c.attempts.findLast(a=>a.target===c.owner);
        if(c.state!=='escalated'||c.offer||!last||last.receipt) return badState();
        if(!owner(g,c.owner)?.enabled) return conflict('OWNER_DISABLED');
        c.lastNotice=now;
        const a=inbox(g,c,now,c.kind,c.owner);
        return log(c.source,last.status,a.status,a.id);
      }
      case 'offer': {
        if(!supervisor && (!current||c.state!=='acknowledged')) return deny();
        if(!open || c.offer || target.id===c.owner) return badState();
        if(!target.enabled) return conflict('OWNER_DISABLED');
        const receipt=log(c.source,c.owner,target.id,b.reason);
        c.offer={...receipt,notice:inbox(g,c,now,'Handover requested',target.id)};
        return receipt;
      }
      case 'accept': {
        if(!open || actor.id!==c.offer?.after || !c.offer.notice.receipt) return deny();
        const receipt=log(c.source,c.owner,actor.id,c.offer.requestId);
        c.owner=actor.id;
        c.offer=null;
        c.state='acknowledged';
        c.ack=receipt;
        return receipt;
      }
      case 'resolve': {
        if(!current) return deny();
        if(c.state!=='acknowledged'||c.offer) return badState();
        c.state='resolved';
        return log(c.source,'acknowledged',c.state,b.reason);
      }
    }
  }
  function offCall(g,target,now) {
    for(const c of g.cases) {
      if(!c.attempts || !['escalated','acknowledged'].includes(c.state)) continue;
      if(c.offer?.after===target.id) {
        record(g,now,'withdraw',c.source,target.id,c.owner,'Local inbox',randomUUID(),c.offer.requestId);
        c.offer=null;
        inbox(g,c,now,'Relief operator unavailable','supervisor');
      } else if(c.owner===target.id) {
        inbox(g,c,now,'Owner unavailable','supervisor');
      }
    }
  }
  return {tick,change,offCall};
}
