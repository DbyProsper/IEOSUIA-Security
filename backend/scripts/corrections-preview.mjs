// SEC-018. The event stream is read only here. Adjustments live in a separate journal.
import {createHash,randomUUID} from 'node:crypto';

const digest=values=>createHash('sha256').update(JSON.stringify(values)).digest('hex');
const validKey=k=>typeof k==='string' && /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(k);
const validPair=(pair,row,now)=>Number.isSafeInteger(pair.in) && Number.isSafeInteger(pair.out) &&
  pair.in>=row.start && pair.out<=Math.min(now,row.end) && pair.out>pair.in;

export function correctionsPreview({shift,readForm,clock,profiles,groups,events,reviews,write}) {
  const journals=new Map(),commands=new Map(),{shiftId}=shift;
  const reviewers=profiles.filter(p=>p.actor.role==='supervisor').map(({actor,g})=>({actor,g}));
  for(const group of groups) reviewers.push({actor:group.actors.find(a=>a.role==='hr'),group});
  shift.correctionActors=reviewers.map(({actor:{id,label,role,org}})=>({id,label,role,org}));
  const applied=id=>journals.get(id)?.findLast(r=>r.status==='Applied');

  function project(raw,hr,now) {
    const {org,member,site,assignment,post,number,start,end,date,siteName}=raw[0];
    const history=journals.get(assignment)??[],last=history.at(-1);
    const accepted=op=>raw.find(e=>e.op===op && e.status==='Accepted')?.at??null;
    const original={in:accepted('in'),out:accepted('out')};
    const adjustment=applied(assignment),effective=adjustment?.after??original;
    const source=raw.map(e=>e.id);
    const basis=digest(raw.map(e=>[e.id,reviews.get(e.id)?.id]));
    const version=digest([basis,last?.id]);
    const pending=last?.status==='Under review'?last:null;
    const stale=!!pending && pending.basis!==basis;
    const missing=effective.in!==null && effective.out===null && now>=end;
    const flagged=raw.some(e=>e.status==='Exception');
    const status=pending?'Under review':last?.status==='Rejected' && last.decisionBasis===basis?'Rejected':
      adjustment?'Applied':missing || flagged?'Open':'Recorded';
    const eligible=now>=end || raw.some(e=>e.op==='out');
    const name=profiles.find(p=>p.member.id===member && p.g.org===org).member.name;
    // Only completed, settled intervals may feed the next timesheet preview.
    const handoff=hr && !pending && validPair(effective,{start,end},now)?
      {org,site,member,assignment,number,version,...effective,durationMs:effective.out-effective.in,
        adjustmentId:adjustment?.id??null,source}:undefined;
    return {org,site,member,name,assignment,post,number,start,end,date,siteName,status,missing,eligible,
      version,basis,source,original,effective,history,pending,stale,handoff,
      evidence:raw.map(({id,op,at,received,device,status,flags,number})=>
        ({id,op,at,received,device,status,flags,number,review:reviews.get(id)}))};
  }

  async function handle(req,json) {
    const requestId=randomUUID(),fail=(status,code)=>json(status,{requestId,code});
    const deny=()=>fail(403,'UNAVAILABLE'),bad=()=>fail(400,'INVALID_COMMAND'),stop=code=>fail(409,code);
    if(!['GET','POST'].includes(req.method)) return fail(405,'METHOD_UNAVAILABLE');
    const form=req.method==='POST'?await readForm(req,2048):null;
    if(form?.error) return fail(form.status,'INVALID_COMMAND');
    const id=req.headers['x-demo-actor'],profile=reviewers.find(p=>p.actor.id===id);
    if(!profile) return deny();
    const {actor,g,group}=profile,hr=!!group,org=actor.org,now=clock();
    if(actor.revoked || actor.onDuty===false || (hr?actor.role!=='hr'||org!==group.org:
      actor.role!=='supervisor'||org!==g.org||actor.site!==g.site||id!==g.guardian)) return deny();
    const scoped=new Map();
    for(const e of events) {
      if(e.org!==org || (!hr && e.site!==g.site)) continue;
      if(!scoped.has(e.assignment)) scoped.set(e.assignment,[]);
      scoped.get(e.assignment).push(e);
    }
    function result(receipt=null,replay=false) {
      const rows=[...scoped.values()].reverse().map(raw=>project(raw,hr,now));
      return json(200,{requestId,actor:id,shiftId,org,now,rows,receipt,replay});
    }
    if(!form) return result();
    const b=form.input,key=req.headers['idempotency-key'];
    if(!validKey(key) || !['propose','approve','reject'].includes(b?.op)) return bad();
    const proposing=b.op==='propose';
    if(proposing===hr) return deny();
    const fields=['op','org','site','shiftId','assignment','version','reason',...(proposing?['in','out']:['proposal'])];
    if(Object.keys(b).length!==fields.length || !fields.every(k=>Object.hasOwn(b,k)) ||
      typeof b.reason!=='string' || !b.reason.trim() || b.reason.length>240 || /[\x00-\x1f\x7f]/.test(b.reason)) return bad();
    const raw=scoped.get(b.assignment);
    if(!raw || b.org!==org || b.site!==raw[0].site) return deny();
    if(b.shiftId!==shiftId) return stop('SHIFT_CHANGED');
    const token=id+'/'+key,hash=digest(fields.filter(k=>k!=='shiftId').map(k=>b[k])),prior=commands.get(token);
    if(prior) return prior.hash===hash?result(prior.receipt,true):stop('KEY_CONFLICT');
    const row=project(raw,hr,now),pending=row.pending;
    if(b.version!==row.version) return stop('CASE_CHANGED');
    const entry={id:randomUUID(),actor:id,requestId,at:now,reason:b.reason.trim()};
    let additions;
    if(proposing) {
      if(pending) return stop('PENDING');
      if(!row.eligible) return stop('STILL_ACTIVE');
      if(row.history.length>=120) return stop('FULL');
      const after={in:b.in,out:b.out},before=row.effective;
      if(!validPair(after,row,now)) return stop('INVALID_TIMES');
      if(before.in===after.in && before.out===after.out) return stop('NO_CHANGE');
      additions=[{...entry,status:'Under review',before,after,basis:row.basis,source:row.source}];
    } else {
      if(!pending || pending.id!==b.proposal) return stop('CASE_CHANGED');
      if(pending.actor===id) return deny();
      const {before,after,basis,source}=pending;
      const decision={...entry,proposal:pending.id,before,after,basis,source,decisionBasis:row.basis};
      if(b.op==='reject') additions=[{...decision,status:'Rejected'}];
      else {
        if(row.stale || !validPair(after,row,now)) return stop('EVIDENCE_CHANGED');
        additions=[{...decision,status:'Approved'},
          {...decision,id:randomUUID(),approval:decision.id,status:'Applied',reason:pending.reason}];
      }
    }
    const receipt=additions.at(-1);
    const change={kind:'correction',at:now,key:randomUUID(),requestId,actor:id,assignment:b.assignment,
      previous:row.history.length,additions,token,hash};
    if(write){
      if(!await write(org,change)) return fail(503,'STORAGE_UNAVAILABLE');
    } else restore(org,change);
    return result(receipt);
  }
  function restore(org,{assignment,previous,additions,actor,requestId,token,hash}){
    const history=journals.get(assignment)??[],receipt=additions.at(-1),first=additions[0];
    const raw=events.filter(e=>e.assignment===assignment && e.org===org);
    const proposing=first.status==='Under review';
    const last=history.at(-1);
    if(!raw.length || previous!==history.length || !token.startsWith(actor+'/') || commands.has(token) ||
      !reviewers.some(p=>p.actor.id===actor && p.actor.org===org && (proposing?p.g?.site===raw[0].site:p.group)) ||
      !additions.every(e=>e.actor===actor && e.requestId===requestId) ||
      !first.source.every(id=>raw.some(e=>e.id===id)) ||
      (proposing ? last?.status==='Under review' :
        last?.status!=='Under review' || last.id!==first.proposal || last.actor===actor) ||
      (first.status==='Approved' ? additions.length!==2 || receipt.approval!==first.id || receipt.status!=='Applied'
        : additions.length!==1 || !['Under review','Rejected'].includes(first.status))) throw Error('Invalid correction history');
    journals.set(assignment,[...history,...additions]);
    commands.set(token,{hash,receipt});
  }
  function timesheetSources(org,now) {
    const groups=new Map();
    for(const e of events) {
      if(e.org!==org) continue;
      if(!groups.has(e.assignment)) groups.set(e.assignment,[]);
      groups.get(e.assignment).push(e);
    }
    return Array.from(groups.values(),raw=>{
      const {assignment,site,member,date,number,start,end,version,pending,handoff,effective}=project(raw,true,now);
      return {assignment,site,member,date,number,start,end,version,pending:!!pending,handoff,
        checkedIn:effective.in!==null};
    });
  }
  return {handle,applied,timesheetSources,restore};
}
