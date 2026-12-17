// SEC-016 · one published position changes hands. No external notifications.
import {createHash,randomUUID} from 'node:crypto';

const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const exact=(obj,keys)=>obj && typeof obj==='object' && !Array.isArray(obj) &&
  Object.keys(obj).length===keys.length && keys.every(k=>Object.hasOwn(obj,k));
const uuid=/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i;
const operations=['request','approve','deny','cancel','restore'];
const position=({id,guard,name,post,skill,hours})=>({id,guard,name,post,skill,hours});
const coverage=(requirements,check)=>{
  const required=requirements.reduce((n,r)=>n+r.minimum,0);
  return {required,covered:required-check.missing,gaps:check.gaps};
};

// Recalculate at decision time, including previous-night reservations and approved leave.
// Only the outgoing guard may have become unavailable. Other positions must remain sound.
function preview(day,id,target) {
  const {book,view,requirements,inspect}=day;
  const current=book.published;
  const before=coverage(requirements,view.published);
  const a=current.assignments.find(x=>x.id===id);
  const blocked=problem=>({before,problem});
  if(view.locked) return blocked('Planning closed at the first start time.');
  if(book.state!=='Published') return blocked('Roster revision in progress.');
  if(!a || digest(requirements)!==digest(current.requirements)) return blocked('Staffing changed. Revise the roster first.');
  if(book.history.length>=150) return blocked('Roster edit limit reached.');
  const r=view.requirements.find(x=>x.id===a.requirement);
  const candidates=r.guards.filter(g=>g.id!==a.guard);
  const choices=candidates.map(g=>({id:g.id,name:g.name,problem:g.reason}));
  const candidate=candidates.find(g=>g.id===target);
  if(!target) return {before,choices};
  if(!candidate || candidate.reason) return blocked(candidate?.reason||'Replacement unavailable.');
  const rows=current.assignments.map(x=>x===a?{...a,guard:candidate.id,name:candidate.name}:x);
  const check=inspect(rows);
  if(check.blocked || digest(check.gaps)!==digest(current.gaps))
    return blocked('Other coverage has changed. Check the published roster.');
  return {before,after:coverage(requirements,check),rows};
}

export function swapPreview({shift,readForm,clock,staffing,profiles,staff,books,dayView}) {
  const commands=new Map();
  return async function handle(req,json) {
    const requestId=randomUUID(),fail=(status,code)=>json(status,{requestId,code});
    const deny=()=>fail(403,'UNAVAILABLE'),invalid=()=>fail(400,'INVALID_COMMAND'),stop=code=>fail(409,code);
    if(!['GET','POST'].includes(req.method)) return fail(405,'METHOD_UNAVAILABLE');
    const form=req.method==='POST'?await readForm(req,1536):null;
    if(form?.error) return fail(form.status,'INVALID_COMMAND');
    const actor=req.headers['x-demo-actor'],now=clock(),shiftId=shift.shiftId;
    const me=profiles.find(p=>p.id===actor)?.member;
    const ctx=me?staffing.guardContext(me,now):staffing.context(actor,now);
    if(!ctx) return deny();
    const {org,role,manager,dates}=ctx;
    const sites=ctx.scope.map(ctx.project);
    const visible=r=>!me || r.original.guard===me.id;
    function project() {
      const offers=[],requests=[];
      for(const [key,b] of books) {
        const s=sites.find(x=>x.site===b.site);
        if(!s || org!==b.org || !b.published) continue;
        const list=b.swaps??[],v=b.published;
        const day=dates.includes(b.date)?dayView(ctx,s,b.date,now):null;
        const version=digest([day?.view.version,b.swapRevision??0]);
        const common={site:b.site,siteName:s.name,date:b.date,number:v.number,version};
        const pending=r=>r.state==='Requested' && r.number===v.number;
        if(day && !day.view.locked && !manager) {
          for(const a of v.assignments) {
            if(me && me.id!==a.guard) continue;
            if(list.some(r=>pending(r) && r.original.id===a.id)) continue;
            const p=preview(day,a.id);
            // Every eligible replacement fills the same position, so coverage is identical.
            const candidate=p.choices?.find(c=>!c.problem);
            const checked=candidate && preview(day,a.id,candidate.id);
            const choices=checked?.problem?[]:(p.choices??[]).filter(c=>!me || !c.problem);
            offers.push({key,day,...common,original:position(a),choices,problem:p.problem,
              before:me?undefined:p.before,after:me?undefined:checked?.after});
          }
        }
        for(const r of list.filter(visible)) {
          const applied=r.state==='Applied',actions=[];
          const state=r.state!=='Requested'?r.state:!pending(r)?'Superseded':
            !day || day.view.locked?'Expired':'Requested';
          let plan;
          if(state==='Requested') {
            plan=preview(day,r.original.id,r.target.id);
            if(actor===r.requestedBy) actions.push('cancel');
            if(manager && actor!==r.requestedBy) {
              if(!plan.problem) actions.push('approve');
              actions.push('deny');
            }
          } else if(applied && day && !day.view.locked && r.appliedNumber===v.number && manager) {
            plan=preview(day,r.replacementId,r.original.guard);
            if(!plan.problem) actions.push('restore');
          }
          const item={...common,id:r.id,state,original:r.original,target:r.target,actions,
            initialNumber:r.number,appliedNumber:r.appliedNumber,restoredNumber:r.restoredNumber,
            by:r.by,at:r.at,reason:r.reason,problem:me && plan?.problem?'Replacement cannot be applied.':plan?.problem,
            history:r.history.map(({before,after,by,at,reason,requestId})=>({before,after,by,at,reason,requestId}))};
          if(!me) Object.assign(item,{before:plan?.before??r.before,after:plan?plan.after:r.after,
            snapshot:r.snapshot,applied:r.applied});
          requests.push({key,day,record:r,plan,...item});
        }
      }
      offers.sort((a,b)=>a.date.localeCompare(b.date));
      requests.reverse().sort((a,b)=>b.at-a.at);
      return {offers,requests};
    }
    const result=(receipt=null,replay=false)=>{
      const {offers,requests}=project();
      const clean=({key,day,record,plan,...item})=>item;
      return json(200,{requestId,actor,role,org,shiftId,receipt,replay,
        offers:offers.map(clean),requests:requests.map(clean)});
    };
    if(!form) return result();
    const body=form.input,key=req.headers['idempotency-key'];
    if(!exact(body,['shiftId','org','id','version','op','target','reason']) ||
       !Object.values(body).every(x=>typeof x==='string') || !uuid.test(key??'') || !uuid.test(body.id) ||
       !operations.includes(body.op) || !body.reason.trim() || body.reason.length>160 ||
       /[\x00-\x1f\x7f]/.test(body.reason) || (body.op==='request'?!body.target:!!body.target)) return invalid();
    const {op,id,version,target}=body,reason=body.reason.trim();
    if(body.org!==org || (['approve','deny','restore'].includes(op) && !manager) ||
       (op==='request' && manager)) return deny();
    if(body.shiftId!==shiftId) return stop('SHIFT_CHANGED');
    const token=[org,actor,key].join('/'),fingerprint=digest([id,version,op,target,body.reason]);
    const prior=commands.get(token);
    if(prior) {
      if(!sites.some(s=>s.site===prior.receipt.site)) return deny();
      return prior.fingerprint===fingerprint?result(prior.receipt,true):stop('KEY_CONFLICT');
    }
    const {offers,requests}=project();
    const row=op==='request'?offers.find(o=>o.original.id===id):requests.find(r=>r.id===id);
    if(!row) return deny();
    const b=books.get(row.key),v=b.published;
    if(row.version!==version) return stop('STALE');
    let r=row.record,plan=row.plan;
    if(op==='request') {
      if((b.swaps?.length??0)>=100) return stop('FULL');
      const candidate=row.choices.find(c=>c.id===target);
      if(!candidate) return deny();
      plan=preview(row.day,id,target);
      if(plan.problem) return stop('INELIGIBLE');
      r={id:randomUUID(),requestedBy:actor,by:ctx.actor.label,at:now,reason,number:v.number,
        original:row.original,target:{id:target,name:candidate.name},history:[],
        before:plan.before,after:plan.after,snapshot:{before:plan.before,after:plan.after}};
    } else {
      if(op==='cancel' && actor!==r.requestedBy) return deny();
      if(!row.actions.includes(op)) return stop(plan?.problem?'INELIGIBLE':'STATE');
    }
    const event=(before,after)=>({requestId,actor,by:ctx.actor.label,at:now,op,reason,before,after});
    const state={request:'Requested',approve:'Applied',deny:'Denied',cancel:'Cancelled',restore:'Cancelled'}[op];
    const history=[...r.history,...(op==='approve'?[event(r.state,'Approved'),event('Approved','Applied')]:
      [event(r.state??null,state)])];
    const next={...r,state,history},updated={...b,swapRevision:(b.swapRevision??0)+1};
    if(op==='approve' || op==='restore') {
      const replacing=op==='approve'?r.original.id:r.replacementId;
      const newId=randomUUID(),number=v.number+1;
      const assignments=plan.rows.map(a=>{
        if(a.id!==replacing) return a;
        const member=profiles.find(p=>p.member.org===org && p.member.id===a.guard)?.member;
        return {...a,id:newId,rosterName:member?staff.rosterLabel(member):null};
      });
      const publication={...v,assignments,at:now,by:ctx.actor.label,requestId,number,swapId:r.id};
      const audit={...event('Published','Published'),org,site:b.site,date:b.date,swapId:r.id,
        op:op==='approve'?'replace':'restore',revision:b.revision+1,number,gapsBefore:plan.before.gaps,
        before:{state:'Published',assignments:v.assignments},after:{state:'Published',assignments}};
      Object.assign(updated,{assignments,published:publication,versions:[...b.versions,publication],
        revision:audit.revision,history:[...b.history,audit]});
      if(op==='approve') Object.assign(next,{appliedNumber:number,replacementId:newId,
        applied:{before:plan.before,after:plan.after}});
      else next.restoredNumber=number;
      Object.assign(next,{before:plan.before,after:plan.after});
    }
    updated.swaps=op==='request'?[...(b.swaps??[]),next]:b.swaps.map(x=>x.id===id?next:x);
    const receipt={requestId,op,site:b.site,date:b.date,id:r.id,state,number:updated.published.number};
    // Single synchronous commit. Roster, notices and leave all read the same book.
    books.set(row.key,updated);
    commands.set(token,{fingerprint,receipt});
    return result(receipt);
  };
}
