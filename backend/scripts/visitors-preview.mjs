// SEC-035. A training register only. No identity documents, contacts or real gate controls.
import { randomUUID } from 'node:crypto';

const company = 'demo-company-a';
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

export function visitorsPreview(shift,readForm,clock) {
  const visits = new Map(), receipts = new Map();
  const grants = new Map([
    ['guard-01',{company,posts:['main']}],['guard-02',{company,posts:['main']}],
    ['supervisor-01',{company,posts:['main','service']}],
    ['manager-02',{company:'demo-company-b',posts:['main']}],
  ]);
  function gates(p) {
    const grant=grants.get(p.id);
    if (grant?.company!==company || !p.canWrite) return [];
    return p.sites.filter(i=>shift.sites[i]).flatMap(i=>grant.posts.map(post=>({
      id:(i+1)+'-'+post,site:i,label:post==='main'?'Main gate':'Service gate',
    })));
  }
  shift.visitorActors=shift.bookActors.filter(p=>gates(p).length).map(p=>({id:p.id,label:p.label,gates:gates(p)}));
  return async (request,gateId,json) => {
    const requestId=randomUUID();
    const fail=(status,error)=>json(status,{requestId,error});
    const deny=()=>fail(403,'Visitor log unavailable for this post.');
    const invalid=()=>fail(400,'Check the visit details and required confirmations.');
    const conflict=()=>fail(409,'The visit or shift has changed. Refresh the register.');
    const post=request.method==='POST';
    if (!post && request.method!=='GET') return fail(405,'Method unavailable.');
    const form=post && await readForm(request,2048);
    if (form?.error) return fail(form.status,form.error);
    const actor=shift.bookActors.find(p=>p.id===request.headers['x-demo-actor']);
    const gate=actor && gates(actor).find(g=>g.id===gateId);
    if (!gate) return deny();
    const scoped = row => row?.company===company && row.site===gate.site && row.gateId===gateId;
    const now=clock(), at=new Date(now).toISOString();
    const expired = row => Date.parse(row.until)<=now;
    const rows = () => [...visits.values()].filter(scoped);
    function result(receipt=null) {
      json(200,{requestId,shiftId:shift.shiftId,actor:actor.id,gate,asOf:at,receipt,choices,
        rows:rows().reverse().map(row=>({...row,
          expired:active(row) && row.state!=='Admitted' && expired(row),
          exitDue:row.state==='Admitted' && expired(row),
        }))});
    }
    if (!post) return result();
    const body=form.input, key=request.headers['idempotency-key'];
    if (!body || typeof body!=='object' || Array.isArray(body) || !uuid.test(key??'') ||
        Object.values(body).some(v=>!['string','number','boolean'].includes(typeof v))) return invalid();
    if (body.shiftId!==shift.shiftId) return conflict();
    const {kind,id,version,alias,type,reason,vehicle,hours,consent,denial}=body;
    if (kind!=='expect' && !Object.hasOwn(transitions,kind)) return invalid();
    const row=visits.get(id);
    if (kind!=='expect' && !scoped(row)) return deny();
    const signature=JSON.stringify([company,actor.id,gateId,Object.keys(body).sort().map(k=>[k,body[k]])]);
    const prior=receipts.get(key);
    if (prior) return prior.signature===signature ? result(prior.receipt) : conflict();
    let next;
    if (kind==='expect') {
      if (!exact(body,'alias','type','reason','vehicle','hours','consent') ||
          !choices.aliases.includes(alias) || !choices.types.includes(type) || !choices.reasons.includes(reason) ||
          !choices.vehicles.includes(vehicle) || !choices.durations.includes(hours) || consent!==true) return invalid();
      if (rows().length>=60) return fail(409,'This demo register is full.');
      if (rows().some(r=>r.alias===alias && active(r) && (r.state==='Admitted'||!expired(r))))
        return fail(409,'This demo guest already has an open visit at this post.');
      next={company,site:gate.site,gateId,post:gate.label,id:'VIS-'+String(visits.size+1).padStart(3,'0'),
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
    next.history=[...next.history,event];
    const receipt={requestId,id:next.id,version:next.version,state:next.state};
    // Commit and store the original command result together, with no intervening async work.
    visits.set(next.id,next);
    receipts.set(key,{signature,receipt,before:row,after:next});
    return result(receipt);
  };
}
