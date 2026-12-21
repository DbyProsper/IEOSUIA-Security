import {randomUUID} from 'node:crypto';
import {serviceDate} from './contract-terms.mjs';
import {bookAccessError} from './occurrence-book-preview.mjs';

const fields=new Map([
  ['assign',['target']],['add',['note','owner','due']],['complete',['task','file','note']],
  ['reopenTask',['task','note']],['submit',['note','witness','consent']],
  ['return',['note']],['verify',['confirmed']],['reopen',['note']]
]);
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const sameSite=(a,b)=>a.org===b.org && a.site===b.site;
const validDate=d=>typeof d==='string' && /^\d{4}-\d\d-\d\d$/.test(d) &&
  Number.isFinite(Date.parse(d)) && new Date(d).toISOString().startsWith(d);
const empty=()=>({state:'Open',version:0,lead:null,tasks:[],history:[]});

// SEC-028. Site investigations share the incident identity and the evidence vault.
// Only the closure gate and progress summary are exposed to incident responders.
export function siteInvestigations(shift,readForm,clock,access,rows,staff,custody) {
  const {shiftId}=shift,records=new Map(),receipts=new Map();
  const leads=staff.filter(a=>a.role==='supervisor');
  const people=[...leads.map(({site,org})=>({site,org,id:'manager-'+org,
    role:'operations_manager',label:'Operations manager · '+org})),...leads];
  shift.investigationProfiles=people.map(({id,label,role,site,org})=>({id,label,role,site,org}));
  function summary(row) {
    const inv=records.get(row.id);
    return {version:inv?.version??0,state:inv?.state??'Unassigned',
      remaining:inv?.tasks.filter(t=>!t.evidence).length??0,blocked:!!inv && inv.state!=='Closed'};
  }
  const store=access.response;
  function transition(row,inv,actor,b,now,requestId) {
    const manager=actor.role==='operations_manager',today=serviceDate(now),at=new Date(now).toISOString();
    const deny=()=>403,invalid=()=>400,conflict=()=>409;
    const op=b.op,note=b.note?.trim(),next={...inv,version:inv.version+1};
    const event={op,requestId,actor:actor.id,at,from:inv.state,note,caseVersion:row.version,version:next.version};
    const editable=['Assigned','Reopened'].includes(inv.state);
    const complete=()=>inv.tasks.length>0 && inv.tasks.every(t=>t.note && custody.verify({id:row.id,evidence:t.evidence}));
    switch(op) {
      case 'assign':
        if(!manager || inv.lead || !leads.some(p=>p.id===b.target && sameSite(p,row))) return deny();
        next.lead=event.target=b.target;
        next.state='Assigned';
        break;
      case 'add':
        if(!editable || manager || !people.some(p=>p.id===b.owner && sameSite(p,row))) return deny();
        if(!validDate(b.due) || b.due<today) return invalid();
        event.task={id:row.id+'-A'+(inv.tasks.length+1),title:note,owner:b.owner,due:b.due,state:'Open'};
        next.tasks=[...inv.tasks,event.task];
        break;
      case 'complete':
      case 'reopenTask': {
        const task=inv.tasks.find(t=>t.id===b.task);
        if(!editable || !task) return deny();
        if(op==='complete') {
          if(actor.id!==task.owner || task.evidence) return deny();
          const evidence=custody.cite(row,b.file,actor,now,requestId,task.id,true);
          if(!evidence) return invalid();
          event.task={...task,state:'Completed',note,evidence,completedAt:at};
        } else {
          if(!task.evidence || manager) return deny();
          event.previous=task;
          event.task={id:task.id,title:task.title,owner:task.owner,due:task.due,state:'Reopened'};
        }
        next.tasks=inv.tasks.map(t=>t===task?event.task:t);
        break;
      }
      case 'submit':
        if(manager || !editable) return deny();
        if(typeof b.witness!=='boolean' || b.witness!==b.consent) return invalid();
        if(!complete()) return conflict();
        event.submission=next.submission={note,witness:b.witness,consent:b.consent,tasks:inv.tasks,caseVersion:row.version};
        next.state='Actioned';
        break;
      case 'verify':
      case 'return':
        if(!manager || inv.state!=='Actioned') return deny();
        if(op==='verify') {
          if(b.confirmed!==true) return invalid();
          if(inv.submission.caseVersion!==row.version || !complete()) return conflict();
          event.verified=true;
          next.state='Closed';
        } else {
          next.state='Assigned';
          delete next.submission;
        }
        break;
      case 'reopen':
        if(!manager || inv.state!=='Closed') return deny();
        next.state='Reopened';
        delete next.submission;
        break;
    }
    event.to=next.state;
    next.history=[...inv.history,event];
    return {next,event};
  }
  function publish(row,actor,change,key,signature,receipt) {
    const {next,event}=change;
    if(event.op==='complete') {
      const task=event.task;
      const ref=custody.cite(row,task.evidence.id,actor,Date.parse(receipt.at),receipt.requestId,task.id);
      if(!ref || ref.sha256!==task.evidence.sha256) throw new Error('Invalid evidence link');
    }
    records.set(row.id,next);
    receipts.set(row.org+'/'+key,{signature,receipt});
  }
  store?.register('investigation',e=>{
    const {org,location,command:b,receipt,signature,key,requestId,at}=e;
    const row=rows.get(b.id),actor=people.find(p=>p.id===e.actor);
    const inv=records.get(b.id)??empty();
    if(!row || !actor || row.org!==org || row.site!==location || !sameSite(actor,row) ||
       b.org!==org || b.site!==location || b.commandId!==key || b.caseVersion!==row.version ||
       row.state==='Closed' || inv.version!==b.version || receipt.id!==row.id || receipt.actor!==actor.id ||
       receipt.version!==inv.version+1 || receipt.requestId!==requestId || receipt.commandId!==key ||
       receipt.at!==at || (actor.role!=='operations_manager' && inv.lead!==actor.id))
      throw new Error('Invalid investigation scope');
    const change=transition(row,inv,actor,b,Date.parse(at),requestId);
    if(!change.event || JSON.stringify(change.event)!==JSON.stringify(e.change))
      throw new Error('Invalid investigation history');
    publish(row,actor,change,key,signature,receipt);
  });

  async function handle(req,json) {
    const requestId=randomUUID(),fail=(status,code)=>json(status,{code,requestId});
    const invalid=()=>fail(400,'INVALID_COMMAND'),deny=()=>fail(403,'UNAVAILABLE'),conflict=()=>fail(409,'REVIEW_LATEST');
    if(!['GET','POST'].includes(req.method)) return fail(405,'METHOD_UNAVAILABLE');
    const form=req.method==='POST'?await readForm(req,4096):null;
    if(form?.error) return invalid();
    const b=form?.input,now=clock(),today=serviceDate(now),at=new Date(now).toISOString();
    const actor=people.find(p=>p.id===req.headers['x-demo-actor']);
    if(!actor) return deny();
    const manager=actor.role==='operations_manager';
    if(!manager && bookAccessError(access,actor,req,shiftId,b??null,now)) return deny();
    const {site,org}=actor;
    const visible=row=>sameSite(actor,row) && (manager || records.get(row.id)?.lead===actor.id);
    const result=(receipt=null,replay=false)=>json(200,{shiftId,site,org,actor:actor.id,siteName:shift.sites[site-1].name,
      today,at,requestId,receipt,replay,cases:[...rows.values()].filter(visible).map(row=>({
        id:row.id,category:row.category,severity:row.severity,incidentState:row.state,caseVersion:row.version,
        report:row.history[0].note,files:row.state==='Closed'?[]:custody.options(row),...(records.get(row.id)??empty())
      }))});
    if(!form) return result();
    const key=req.headers['idempotency-key'],extra=fields.get(b?.op);
    if(!extra || !uuid.test(key??'') || b.commandId!==key || typeof b.id!=='string' ||
       !Number.isSafeInteger(b.caseVersion) || !Number.isSafeInteger(b.version)) return invalid();
    const names=['shiftId','org','site','id','caseVersion','version','commandId','op',...extra];
    if(Object.keys(b).length!==names.length || names.some(k=>!Object.hasOwn(b,k))) return invalid();
    const row=rows.get(b.id);
    if(!row || !visible(row) || b.org!==org || b.site!==site) return deny();
    if(b.shiftId!==shiftId) return conflict();
    const original=receipts.get(org+'/'+key),signature=JSON.stringify([actor.id,...names.map(k=>b[k])]);
    if(original) return original.signature===signature?result(original.receipt,true):conflict();
    const inv=records.get(row.id)??empty();
    if(store?.used(org,key)) return conflict();
    if(row.state==='Closed' || row.version!==b.caseVersion || inv.version!==b.version) return conflict();
    if(receipts.size>=2000) return fail(409,'DEMO_FULL');
    if(extra.includes('note') && (typeof b.note!=='string' || !b.note.trim() || b.note.length>500 ||
       /[\x00-\x09\x0b-\x1f\x7f]/.test(b.note))) return invalid();
    const change=transition(row,inv,actor,b,now,requestId);
    if(change===400) return invalid();
    if(change===403) return deny();
    if(change===409) return conflict();
    const receipt={id:row.id,version:change.next.version,commandId:key,requestId,actor:actor.id,at};
    if(store) {
      const ok=await store.save(org,{kind:'investigation',location:site,key,actor:actor.id,requestId,at,
        receipt,signature,command:b,change:change.event});
      if(!ok) return fail(409,'DEMO_FULL');
    } else publish(row,actor,change,key,signature,receipt);
    return result(receipt);
  }
  return {handle,summary};
}
