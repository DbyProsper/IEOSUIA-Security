import {createHash,randomUUID} from 'node:crypto';
import {bookAccessError} from './occurrence-book-preview.mjs';
import {snapshot} from './evidence-preview.mjs';
import {siteEvidence} from './site-evidence-preview.mjs';
import {siteInvestigations} from './site-investigations-preview.mjs';

const severities=['Low','Medium','High','Critical'];
const required={
  report:['category','severity','note'],triage:['note'],assign:['target','note'],
  investigate:['note'],severity:['severity','note'],escalate:['note'],
  evidence:[],resolve:['note'],close:['note','witnessed']
};
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const summary=r=>({state:r.state,severity:r.severity,assignee:r.assignee,version:r.version});
const hash=text=>createHash('sha256').update(text).digest('hex');

// SEC-026. Keep site narratives and event history out of the shared operations snapshot.
// The earlier all-site examples use three-digit numbers and a separate workflow.
export function incidentDesk(shift,readForm,clock,access) {
  const reportedOffsets=new Map();
  const rows=new Map(),receipts=new Map(),{shiftId}=shift;
  const categories=shift.incidentTypes;
  const operators=shift.bookActors.filter(p=>p.role==='supervisor').map(({site,org})=>({
    id:'operator-'+org,label:'Operator · '+org,role:'operator',site,org
  }));
  const staff=[...operators,...shift.bookActors.filter(a=>a.canWrite)];
  shift.deskProfiles=staff;
  const custody=shift.custodyDemo?siteEvidence(shift,readForm,clock,access,rows,staff):null;
  const investigations=shift.investigationDemo?siteInvestigations(shift,readForm,clock,access,rows,staff,custody):null;
  const validEvidence=r=>custody?custody.verify(r):r.evidence && hash(r.evidence.text)===r.evidence.sha256;
  const sameSite=(r,a)=>r.org===a.org && r.site===a.site;
  const name=a=>shift.sites[a.site-1].name;
  const label=id=>staff.find(a=>a.id===id)?.label;
  const eligible=(p,a)=>sameSite(p,a) && ['guard','operator'].includes(p.role);
  function actions(r,a) {
    const desk=a.role==='operator' || a.role==='supervisor';
    if(r.state==='Closed') return [];
    if(r.state==='Resolved') return a.role==='supervisor' && r.resolver!==a.id && !investigations?.summary(r).blocked?['close']:[];
    const allowed=[];
    if(r.state==='New' && desk) allowed.push('triage');
    if(['Triaged','Assigned'].includes(r.state) && desk) allowed.push('assign');
    if(r.assignee===a.id) {
      if(r.state==='Assigned') allowed.push('investigate');
      if(r.state==='Investigating') allowed.push(r.evidence?'resolve':'evidence');
    }
    if(!r.alert) {
      if(desk) allowed.push('severity');
      allowed.push('escalate');
    }
    return allowed;
  }
  function outstanding(org,index) {
    return [...rows.values()].filter(r=>r.org===org && r.site===index+1 && r.state!=='Closed')
      .map(r=>({id:r.id,site:name(r),name:r.category,priority:r.severity,version:r.version,
        state:r.state==='Resolved'?'Resolved · awaiting closure':r.state,assignee:label(r.assignee)}));
  }
  const store=access.response;
  const alertFor=(row,at,key)=>{
    const queue=access.alerts.forSite?.(row.org,row.site-1)??access.alerts;
    return queue.intake({id:row.id,site:row.site-1,priority:'Critical',name:'Emergency incident',loggedAt:at,key});
  };
  store?.register('incident',e=>{
    const {key,org,location:site,actor,at,requestId,change,signature,receipt}=e;
    const {id}=receipt,current=rows.get(id),person=staff.find(a=>a.id===actor);
    const {op,from,to}=change;
    if(!person || person.org!==org || person.site!==site || change.actor!==actor ||
       receipt.actor!==actor || receipt.commandId!==key || receipt.requestId!==requestId ||
       change.requestId!==requestId || change.at!==at || receipt.at!==at ||
       to.version!==receipt.version || receipt.version!==(current?.version??0)+1 ||
       !severities.includes(to.severity) || !/^INC-\d{4,}$/.test(id) ||
       (current ? !sameSite(current,person) || !actions(current,person).includes(op) ||
        JSON.stringify(from)!==JSON.stringify(summary(current)) :
        op!=='report' || from!==null || !categories.includes(e.category)) ||
       (to.assignee && !staff.some(a=>a.id===to.assignee && eligible(a,person))))
      throw new Error('Invalid incident history');
    const states={report:'New',triage:'Triaged',assign:'Assigned',investigate:'Investigating',
      resolve:'Resolved',close:'Closed'};
    if(to.state!==(states[op]??current?.state) || (op==='close' && !change.witnessed) ||
        (['resolve','close'].includes(op) && !validEvidence(current))) throw new Error('Invalid incident transition');
    const row=current?{...current}:{org,site,id,category:e.category,loggedAt:at,reporter:actor,history:[]};
    if(op==='report') {
      const offset=e.slaOffset??0;
      if(!Number.isSafeInteger(offset) || offset<0) throw Error('Invalid incident clock');
      reportedOffsets.set(id,offset);
    }
    if(op==='evidence') {
      const ref=custody.restore(current,e.attachment,requestId,at);
      if(ref.id!==change.evidence || ref.sha256!==e.sha256 || ref.state!=='Accepted')
        throw new Error('Timeline mismatch');
      row.evidence={id:ref.id,at,actor,sha256:ref.sha256};
    }
    if(op==='resolve') row.resolver=actor;
    Object.assign(row,to);
    // The alert is a projection of the same committed incident, including on replay.
    if(e.emergency) row.alert=alertFor(row,at,key);
    row.history=[...row.history,change];
    rows.set(id,row);
    receipts.set(org+'/'+key,{signature,receipt});
  });
  async function overview(req,json) {
    const requestId=randomUUID();
    const actor=operators.find(p=>p.id===req.headers['x-demo-actor']);
    if(!actor) return json(403,{requestId,code:'UNAVAILABLE'});
    if(req.method!=='GET') return json(405,{requestId,code:'METHOD_UNAVAILABLE'});
    const {org,site,id}=actor;
    await access.sla.syncSite(site-1);
    const open=outstanding(org,site-1).reverse();
    const obligations=access.sla.openAt(org,site-1);
    const count=state=>open.filter(r=>r.state===state).length;
    const awaiting=open.filter(r=>r.state.startsWith('Resolved')).length;
    const urgent=open.filter(r=>['Critical','High'].includes(r.priority) && !r.state.startsWith('Resolved')).length;
    return json(200,{requestId,actor:id,shiftId,org,site,siteName:name(actor),
      active:open.length-awaiting,awaiting,urgent,untriaged:count('New'),
      cases:open.slice(0,5),obligations:obligations.slice(0,5),total:obligations.length});
  }
  async function handle(req,json) {
    const requestId=randomUUID();
    const fail=(status,code)=>json(status,{code,requestId});
    const deny=()=>fail(403,'UNAVAILABLE'),invalid=()=>fail(400,'INVALID_COMMAND');
    const conflict=()=>fail(409,'REVIEW_LATEST');
    const actor=staff.find(a=>a.id===req.headers['x-demo-actor']);
    if(!actor) return deny();
    if(!['GET','POST'].includes(req.method)) return fail(405,'METHOD_UNAVAILABLE');
    const form=req.method==='POST'?await readForm(req,4096):null;
    if(form?.error) return fail(form.status,'INVALID_COMMAND');
    const b=form?.input,now=clock();
    if(actor.role!=='operator') {
      const blocked=bookAccessError(access,actor,req,shiftId,b??null,now);
      if(blocked) return fail(403,blocked);
    }
    const {site,org}=actor;
    const result=(receipt=null,replay=false)=>json(200,{shiftId,org,site,siteName:name(actor),
      actor:actor.id,requestId,receipt,replay,categories,severities,
      candidates:staff.filter(p=>eligible(p,actor)).map(p=>p.id),
      cases:[...rows.values()].filter(r=>sameSite(r,actor)).reverse().map(r=>({...r,
        fileCount:custody?.count(r),investigation:investigations?.summary(r),actions:actions(r,actor)}))});
    if(!form) return result();
    const key=req.headers['idempotency-key'];
    if(!b || typeof b.op!=='string' || !Object.hasOwn(required,b.op) || !uuid.test(key??'') ||
       key!==b.commandId || !Number.isSafeInteger(b.version) || typeof b.id!=='string') return invalid();
    const fields=['shiftId','org','site','id','version','op','commandId',...required[b.op]];
    if(investigations && b.op==='close') fields.push('investigationVersion');
    if(Object.keys(b).length!==fields.length || !fields.every(k=>Object.hasOwn(b,k))) return invalid();
    if(b.site!==site || b.org!==org) return deny();
    if(b.shiftId!==shiftId) return conflict();
    if(b.op!=='evidence' && (typeof b.note!=='string' || !b.note.trim() || b.note.length>500 ||
       /[\x00-\x09\x0b-\x1f\x7f]/.test(b.note))) return invalid();
    const original=receipts.get(store?org+'/'+key:key),signature=JSON.stringify([actor.id,...fields.map(k=>b[k])]);
    if(original) return original.signature===signature?result(original.receipt,true):conflict();
    if(store?.used(org,key)) return conflict();
    if(receipts.size>=2000) return fail(409,'DEMO_FULL');
    const at=new Date(now).toISOString(),op=b.op;
    let row,attachment,from=null;
    if(op==='report') {
      if(b.id!=='' || b.version!==0 || !categories.includes(b.category) || !severities.includes(b.severity)) return invalid();
      if(rows.size>=250) return fail(409,'DEMO_FULL');
      row={id:'INC-'+(1001+rows.size),org,site,category:b.category,severity:b.severity,
        state:'New',loggedAt:at,reporter:actor.id,assignee:null,version:0,history:[]};
    } else {
      const current=rows.get(b.id);
      if(!current || !sameSite(current,actor)) return deny();
      if(current.version!==b.version) return conflict();
      if(investigations && op==='close' && b.investigationVersion!==investigations.summary(current).version) return conflict();
      if(!actions(current,actor).includes(op)) return deny();
      from=summary(current);
      row={...current};
      switch(op) {
        case 'triage': row.state='Triaged'; break;
        case 'assign':
          if(!staff.some(p=>p.id===b.target && eligible(p,actor))) return deny();
          if(row.assignee===b.target) return invalid();
          row.assignee=b.target;
          row.state='Assigned';
          break;
        case 'investigate': row.state='Investigating'; break;
        case 'severity':
          if(!severities.includes(b.severity) || b.severity==='Critical' || b.severity===row.severity) return invalid();
          row.severity=b.severity;
          break;
        case 'escalate': row.severity='Critical'; break;
        case 'evidence': {
          if(custody) {
            const file=custody.capture(row,'timeline',actor,now,requestId,true);
            if(!file) return fail(409,'DEMO_FULL');
            if(store) attachment=custody.seal(file);
            row.evidence={id:file.id,at,actor:actor.id,sha256:file.sha256};
            break;
          }
          const text=snapshot({id:row.id,name:row.category,loggedAt:row.loggedAt,
            history:row.history.map(e=>({state:e.to.state,actor:label(e.actor),at:e.at}))},name(row),'timeline',at);
          row.evidence={id:'EV-'+row.id,at,text,sha256:hash(text),actor:actor.id};
          break;
        }
        case 'resolve':
          if(!validEvidence(row)) return conflict();
          row.resolver=actor.id;
          row.state='Resolved';
          break;
        case 'close':
          if(b.witnessed!==true || !validEvidence(row)) return invalid();
          row.state='Closed';
          break;
      }
    }
    // Only a controlled emergency notification goes to the demo control room.
    const emergency=row.severity==='Critical' && !row.alert;
    if(emergency && !store) row.alert=alertFor(row,at);
    row.version++;
    const event={op,at,actor:actor.id,requestId,from,to:summary(row),note:b.note?.trim(),
      evidence:row.evidence?.id,alert:row.alert,witnessed:b.witnessed};
    const receipt={id:row.id,commandId:key,version:row.version,actor:actor.id,requestId,at};
    if(store) {
      // Settle any deadline reached before a triage. Journal the report's
      // simulated offset so earlier patrol jumps cannot age a brand-new case.
      if(op==='triage') await access.sla?.syncSite(site-1);
      const slaOffset=op==='report'?access.sla?.offsetAt(org,site-1):undefined;
      const ok=await store.save(org,{kind:'incident',location:site,key,actor:actor.id,requestId,at,receipt,
        signature,slaOffset,category:row.category,change:event,emergency,attachment,sha256:row.evidence?.sha256});
      if(!ok) return fail(409,'DEMO_FULL');
      if(op==='report' || op==='triage') await access.sla?.syncSite(site-1);
    } else {
      row.history=[...row.history,event];
      rows.set(row.id,row);
      receipts.set(key,{signature,receipt});
    }
    return result(receipt);
  }
  const analyticsCases=org=>[...rows.values()].filter(r=>r.org===org)
    .map(({id,site,loggedAt,version})=>({id,site,loggedAt,version}));
  // Only these fields belong in a rule simulation. Notes and evidence stay in the desk.
  const slaSources=(org,index)=>[...rows.values()].filter(r=>r.org===org && r.site===index+1)
    .map(r=>({id:r.id,name:r.category,state:r.state,revision:r.version,
      sourceAt:Date.parse(r.loggedAt)+reportedOffsets.get(r.id),outstanding:r.state==='New'}));
  return {handle,overview,outstanding,custody,investigations,analyticsCases,slaSources};
}
