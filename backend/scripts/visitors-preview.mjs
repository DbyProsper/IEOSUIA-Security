// SEC-035. A training register only. No identity documents, contacts or real gate controls.
import { createHash,randomUUID } from 'node:crypto';
import {siteJournal,journalTarget} from './site-journal.mjs';

const legacyCompany = 'demo-company-a';
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const choices = {
  aliases:['Jamie K','Alex B','Sam N','Mika S','Jordan T','Toni D','Lee R','Robin M'],
  types:['Visitor','Contractor'],
  reasons:['Meeting','Delivery','Maintenance','Site tour','Collection'],
  vehicles:['On foot','Car · DEMO 01','Van · DEMO 02','Truck · DEMO 03'],
  durations:[1,4,8],
  denials:['Identity unconfirmed','Visit cancelled','Consent unavailable','Visit expired','Entry declined'],
};
const transitions = {
  arrive:{from:['Expected'],to:'Arrived'},
  verify:{from:['Arrived'],to:'Verified',confirmation:'identityChecked'},
  admit:{from:['Verified'],to:'Admitted',confirmation:'entryConfirmed'},
  deny:{from:['Expected','Arrived','Verified'],to:'Denied'},
  exit:{from:['Admitted'],to:'Exited',confirmation:'departureChecked'},
};
const active = row => !['Denied','Exited'].includes(row.state);
const exact = (body,...keys) => Object.keys(body).length===keys.length+2 && keys.every(k=>Object.hasOwn(body,k));

// SEC-009 gate links survive a new demo shift even though its internal post UUIDs change.
function siteProfiles(shift,{postRows,staffing,active},now) {
  const people=[];
  function include(actor,org,number,guard) {
    const row=postRows.find(r=>r.org===org && r.site===number && r.state==='Active');
    const gates=row?.posts.filter(p=>p.state==='Active' &&
      (p.link==='main' || (!guard && p.link==='service'))).map(p=>({
        id:number+'-'+p.link,site:number-1,label:p.name
      }));
    if(gates?.length) people.push({id:actor.id,label:guard?'Guard · '+org:actor.label,org,role:actor.role,gates});
  }
  for(const actor of shift.bookActors) {
    if(actor.role==='guard' && actor.canWrite && !actor.revoked && actor.sites.includes(actor.site-1) &&
       active(actor.org,actor.id)) include(actor,actor.org,actor.site,true);
  }
  for(const {id} of shift.staffingActors) {
    const access=staffing.context(id,now);
    if(access?.role==='supervisor') for(const p of access.scope) include(access.actor,access.org,p.site,false);
  }
  return people;
}

// Only the registration carries guest details. Later events refer to it by visit ID.
function visitStore({postRows,path},visits,receipts) {
  if(!path) throw new Error('Visitor journal path required');
  const stores=new Map();
  for(const {org,site,posts} of postRows) {
    const apply=({at,key,signature,id,registration,event})=>{
      const prior=visits.get(id),step=transitions[event.kind];
      const gate=posts.find(p=>p.link && site+'-'+p.link===event.gateId);
      const fields=['requestId','by','actor','gateId','post','at','version','state','kind'];
      if(event.kind==='deny') fields.push('denial');
      // Older records have only the transition. Preserve them without inventing confirmations.
      if(step?.confirmation && event[step.confirmation]===true) fields.push(step.confirmation);
      if(Object.keys(event).some(k=>!fields.includes(k)) ||
         !gate || !uuid.test(key) || receipts.has(key.toLowerCase()) || !uuid.test(event.requestId) ||
         !/^[a-f0-9]{64}$/.test(signature) || event.at!==at || event.post!==gate.name ||
         !id.startsWith('VIS-'+org+'-'+event.gateId+'-') || event.version!==(prior?.version??0)+1)
        throw new Error('Invalid visit event');
      if(prior) {
        const expired=Date.parse(at)>=Date.parse(prior.until);
        if((expired && !['deny','exit'].includes(event.kind)) || (!expired && event.denial==='Visit expired') ||
           registration || prior.gateId!==event.gateId || !step?.from.includes(prior.state) ||
           event.state!==step.to || (event.kind==='deny' && !choices.denials.includes(event.denial)))
          throw new Error('Invalid visit transition');
      } else if(event.kind!=='expect' || event.state!=='Expected' || registration?.consent!==true ||
          Object.keys(registration).some(k=>!['type','alias','reason','vehicle','consent','until'].includes(k)) ||
          !choices.aliases.includes(registration.alias) || !choices.types.includes(registration.type) ||
          !choices.vehicles.includes(registration.vehicle) || !choices.reasons.includes(registration.reason) ||
          !choices.durations.includes((Date.parse(registration.until)-Date.parse(at))/3600000))
        throw new Error('Invalid visit registration');
      const record=prior??{...registration,id,company:org,site:site-1,gateId:event.gateId,post:event.post,history:[]};
      const {actor,gateId,kind,state,requestId,version}=event;
      visits.set(id,{...record,version,state,history:[...record.history,event],
        ...(kind==='deny'?{denial:event.denial}:{})});
      receipts.set(key.toLowerCase(),{signature,receipt:{id,key,actor,gateId,org,kind,state,requestId,version}});
    };
    stores.set(org+'/'+(site-1),siteJournal(journalTarget(path,'.visitors-'+org+'-'+site+'.jsonl'),org,site,apply,'visitors'));
  }
  return stores;
}

export function visitorsPreview(shift,readForm,clock,scope) {
  const visits = new Map(), receipts = new Map();
  const stores=scope && visitStore(scope,visits,receipts);
  const grants = new Map([
    ['guard-01',{company:legacyCompany,posts:['main']}],['guard-02',{company:legacyCompany,posts:['main']}],
    ['supervisor-01',{company:legacyCompany,posts:['main','service']}],
    ['manager-02',{company:'demo-company-b',posts:['main']}],
  ]);
  function gates(p) {
    const grant=grants.get(p.id);
    if (grant?.company!==legacyCompany || !p.canWrite) return [];
    return p.sites.filter(i=>shift.sites[i]).flatMap(i=>grant.posts.map(post=>({
      id:(i+1)+'-'+post,site:i,label:post==='main'?'Main gate':'Service gate',
    })));
  }
  shift.visitorActors=scope ? siteProfiles(shift,scope,clock()) :
    shift.bookActors.filter(p=>gates(p).length).map(p=>({id:p.id,label:p.label,gates:gates(p)}));
  return async (request,gateId,json) => {
    const requestId=randomUUID();
    const fail=(status,error)=>json(status,{requestId,error,...(scope?{code:({
      403:'UNAVAILABLE',409:'REVIEW_LATEST',405:'METHOD_UNAVAILABLE',413:'TOO_LARGE',503:'SAVE_UNCONFIRMED'
    })[status]??'INVALID_COMMAND'}:{})});
    const deny=()=>fail(403,'Visitor log unavailable for this post.');
    const invalid=()=>fail(400,'Check the visit details and required confirmations.');
    const conflict=()=>fail(409,'The visit or shift has changed. Refresh the register.');
    const post=request.method==='POST';
    if (!post && request.method!=='GET') return fail(405,'Method unavailable.');
    const form=post && await readForm(request,2048);
    if (form?.error) return fail(form.status,form.error);
    const now=clock(), at=new Date(now).toISOString();
    const actor=(scope?siteProfiles(shift,scope,now):shift.bookActors).find(p=>p.id===request.headers['x-demo-actor']);
    const gate=actor && (scope?actor.gates:gates(actor)).find(g=>g.id===gateId);
    if (!gate) return deny();
    const company=scope?actor.org:legacyCompany;
    const store=stores?.get(company+'/'+gate.site);
    if(scope && !store) return deny();
    const scoped = row => row?.company===company && row.site===gate.site && row.gateId===gateId;
    const expired = row => Date.parse(row.until)<=now;
    const rows = () => [...visits.values()].filter(scoped);
    function result(receipt=null,replay=false) {
      json(200,{requestId,shiftId:shift.shiftId,actor:actor.id,gate,asOf:at,receipt,choices,
        ...(scope?{org:company,replay}:{}),
        rows:rows().reverse().map(row=>({...row,
          ...(scope && actor.role==='guard' && !active(row)?{alias:'Guest hidden',vehicle:null}:{}),
          expired:active(row) && row.state!=='Admitted' && expired(row),
          exitDue:row.state==='Admitted' && expired(row),
        }))});
    }
    if (!post) return result();
    const input=form.input, key=request.headers['idempotency-key'];
    if (!input || typeof input!=='object' || Array.isArray(input) || !uuid.test(key??'') ||
        Object.values(input).some(v=>!['string','number','boolean'].includes(typeof v))) return invalid();
    if (input.shiftId!==shift.shiftId) return conflict();
    if(scope && (input.org!==company || input.gateId!==gateId)) return deny();
    const body={...input};
    if(scope) {delete body.org;delete body.gateId;}
    const {kind,id,version,alias,type,reason,vehicle,hours,consent,denial}=body;
    if (kind!=='expect' && !Object.hasOwn(transitions,kind)) return invalid();
    const row=visits.get(id);
    if (kind!=='expect' && !scoped(row)) return deny();
    const signature=createHash('sha256').update(JSON.stringify([company,actor.id,gateId,
      Object.keys(body).filter(k=>k!=='shiftId').sort().map(k=>[k,body[k]])])).digest('hex');
    const prior=receipts.get(scope?key.toLowerCase():key);
    if (prior) return prior.signature===signature ? result(prior.receipt,true) : conflict();
    let next;
    if (kind==='expect') {
      if (!exact(body,'alias','type','reason','vehicle','hours','consent') ||
          !choices.aliases.includes(alias) || !choices.types.includes(type) || !choices.reasons.includes(reason) ||
          !choices.vehicles.includes(vehicle) || !choices.durations.includes(hours) || consent!==true) return invalid();
      if (rows().length>=60) return fail(409,'This demo register is full.');
      if ([...visits.values()].some(r=>r.company===company && r.site===gate.site && (scope || scoped(r)) &&
          r.alias===alias && active(r) && (r.state==='Admitted'||!expired(r))))
        return fail(409,'This demo guest already has an open visit.');
      const ref=scope?'VIS-'+company+'-'+gateId+'-'+String(rows().length+1).padStart(3,'0'):
        'VIS-'+String(visits.size+1).padStart(3,'0');
      next={company,site:gate.site,gateId,post:gate.label,id:ref,
        version:1,state:'Expected',type,alias,reason,vehicle,consent,until:new Date(now+hours*3600000).toISOString(),history:[]};
    } else {
      const step=transitions[kind];
      const extra=kind==='deny'?['denial']:step.confirmation?[step.confirmation]:[];
      if (!exact(body,'id','version',...extra) || (step.confirmation && body[step.confirmation]!==true) ||
          (kind==='deny' && !choices.denials.includes(denial))) return invalid();
      if (row.version!==version || !step.from.includes(row.state)) return conflict();
      if (kind!=='exit' && kind!=='deny' && expired(row)) return fail(409,'Visit expired. Refresh to review the record.');
      if (denial==='Visit expired' && !expired(row)) return invalid();
      next={...row,version:version+1,state:step.to};
      if (kind==='deny') next.denial=denial;
    }
    const event={requestId,by:actor.label,actor:actor.id,gateId,post:gate.label,at,
      version:next.version,state:next.state,kind};
    if (kind==='deny') event.denial=denial;
    if(store) {
      const confirmation=transitions[kind]?.confirmation;
      if(confirmation) event[confirmation]=true;
      const registration=kind==='expect'?{type,alias,reason,vehicle,consent,until:next.until}:undefined;
      if(!await store({at,key,signature,id:next.id,event,registration}))
        return fail(503,'Save unconfirmed. Check the post register.');
      return result(receipts.get(key.toLowerCase()).receipt);
    }
    next.history=[...next.history,event];
    const receipt={requestId,id:next.id,version:next.version,state:next.state};
    // Commit and store the original command result together, with no intervening async work.
    visits.set(next.id,next);
    receipts.set(key,{signature,receipt,before:row,after:next});
    return result(receipt);
  };
}
