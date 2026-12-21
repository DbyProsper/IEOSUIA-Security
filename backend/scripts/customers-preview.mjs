// SEC-007. Synthetic commercial directory for the local operations preview.
import {randomUUID} from 'node:crypto';

const stages={Lead:['Active'],Active:['Inactive','Archived'],Inactive:['Active','Archived'],Archived:[]};
const roles=['Escalation','Service','Billing'];
const states=['Pending','Granted','Declined','Withdrawn'];
const fields={
  create:['name','reference'],
  update:['name','stage'],
  addContact:['name','role','consent'],
  editContact:['contactId','name','role','consent'],
  revoke:['contactId']
};
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const exact=(o,keys)=>o && typeof o==='object' && !Array.isArray(o) &&
  Object.keys(o).length===keys.length && keys.every(k=>Object.hasOwn(o,k));
const validName=v=>typeof v==='string' && v===v.trim() && v.length<=60 &&
  /^[\p{L}\p{N}][\p{L}\p{M}\p{N} &.'’-]*$/u.test(v);
const contact=(name,role,consent)=>({id:randomUUID(),name,role,consent,revoked:false,version:1});
const customer=(name,reference,client=null,contacts=[])=>({
  id:randomUUID(),name,reference,client,contacts,version:1,stage:client?'Active':'Lead'
});

export function customerExample() {
  return ['A','B'].map(org=>({
    org,commands:new Map(),history:[],
    actors:['account_manager','company_admin'].map(role=>({org,role,id:'crm-'+org+'-'+role,
      label:(role==='company_admin'?'Company admin':'Account manager')+' · '+org})),
    rows:org==='A'?[
      customer('Acacia Properties','AC-101','A',[
        contact('Nandi Demo','Escalation','Granted'),contact('Thabo Demo','Service','Pending'),
        contact('Maya Demo','Billing','Declined')]),
      customer('Cedar Retail','CR-203','C',[contact('Ari Demo','Escalation','Pending')]),
      customer('Summit Offices','SO-404')
    ]:[customer('Bay Logistics','BL-102','B',[contact('Lebo Demo','Escalation','Granted')])]
  }));
}

// A delayed eligibility check must use the current relationship and the original purpose.
export function contactEligible(group,{org,customerId,contactId,version,purpose}) {
  if(!group || group.org!==org) return false;
  const row=group.rows.find(c=>c.id===customerId);
  const link=row?.contacts.find(c=>c.id===contactId);
  return row?.stage==='Active' && !!link && !link.revoked && link.version===version &&
    link.role===purpose && link.consent==='Granted';
}

export function customersPreview(shift,readForm,clock,contracts,groups=customerExample(),storage) {
  const writers=new Map();
  function publish(g,{kind,key,clientKey=key,rows,next,fingerprint,receipt}) {
    if(kind==='seed') {
      g.rows=rows;
      return;
    }
    const index=g.rows.findIndex(row=>row.id===next.id);
    if(receipt.org!==g.org || receipt.customerId!==next.id ||
       next.version!==receipt.version || next.version!==(g.rows[index]?.version??0)+1 ||
       (index===-1)!==(receipt.op==='create')) throw Error('Invalid customer history');
    if(index===-1) g.rows.push(next);
    else g.rows[index]=next;
    g.history.push(receipt);
    g.commands.set(receipt.actor+'/'+clientKey,{fingerprint,receipt});
  }
  if(storage) for(const g of groups)
    writers.set(g,storage.open(g.org,'company',change=>publish(g,change),'customers'));
  shift.customerActors=groups.flatMap(g=>g.actors.map(({id,label,org})=>({id,label,org})));
  return async function handle(req,json) {
    const requestId=randomUUID();
    const fail=(status,code)=>json(status,{code,requestId});
    const deny=()=>fail(403,'UNAVAILABLE'), invalid=()=>fail(400,'INVALID_CUSTOMER');
    if(!['GET','POST'].includes(req.method)) return fail(405,'METHOD_UNAVAILABLE');
    const form=req.method==='POST' && await readForm(req,2048);
    if(form?.error) return fail(form.status,'INVALID_CUSTOMER');
    const id=req.headers['x-demo-actor'];
    const g=groups.find(group=>group.actors.some(a=>a.id===id));
    const actor=g?.actors.find(a=>a.id===id);
    if(!actor || actor.org!==g.org || actor.revoked || !['company_admin','account_manager'].includes(actor.role)) return deny();
    const {org,rows,commands,history}=g;
    function project(row) {
      const sites=contracts.filter(c=>c.org===({A:1,B:2})[org] &&
        (c.customerId?c.customerId===row.id:row.client && c.client===row.client))
        .map(({name,number})=>({name,number}));
      const contacts=row.contacts.map(c=>({...c,address:'desk-'+c.id.slice(0,8)+'@example.invalid',
        eligible:contactEligible(g,{org,customerId:row.id,contactId:c.id,version:c.version,purpose:c.role})}));
      return {...row,sites,contacts,next:stages[row.stage]};
    }
    const result=(receipt=null,replay=false)=>json(200,{requestId,actor:id,org,shiftId:shift.shiftId,
      customers:rows.map(project),roles,states,history:history.slice().reverse(),receipt,replay});
    if(!form) return result();
    const b=form.input,key=req.headers['idempotency-key'];
    if(!exact(b,['op','shiftId','org','customerId','version','values']) || !uuid.test(key??'') ||
       typeof b.op!=='string' || !Object.hasOwn(fields,b.op) || !exact(b.values,fields[b.op]) ||
       !Number.isSafeInteger(b.version)) return invalid();
    if(b.org!==org) return deny();
    const {op,values:v}=b;
    const create=op==='create',editing=op==='editContact' || op==='revoke';
    if(create && (b.customerId!==null || b.version!==0)) return invalid();
    const row=rows.find(c=>c.id===b.customerId);
    const link=row?.contacts.find(c=>c.id===v.contactId);
    if((!create && !row) || (editing && !link)) return deny();
    if(op!=='revoke' && !validName(v.name)) return invalid();
    if(create && (typeof v.reference!=='string' || !/^[A-Za-z0-9][A-Za-z0-9-]{1,19}$/.test(v.reference))) return invalid();
    if((op==='editContact'||op==='addContact') && (!roles.includes(v.role)||!states.includes(v.consent))) return invalid();
    const clientKey=key.toLowerCase(),command=id+'/'+clientKey;
    const fingerprint=JSON.stringify([id,b.shiftId,op,b.customerId,b.version,...fields[op].map(k=>v[k])]);
    const prior=commands.get(command);
    if(prior) return prior.fingerprint===fingerprint?result(prior.receipt,true):fail(409,'KEY_CONFLICT');
    if(b.shiftId!==shift.shiftId) return fail(409,'SHIFT_CHANGED');
    if(!create && row.version!==b.version) return fail(409,'STALE');
    if(row?.stage==='Archived' || link?.revoked) return fail(409,'LOCKED');
    if(history.length>=100 || (create && rows.length>=40) ||
       (op==='addContact' && row.contacts.length>=20)) return fail(409,'FULL');

    const next=create?customer(v.name,v.reference.toUpperCase()):{...row,version:row.version+1};
    const summary=c=>({name:c.name,reference:c.reference,stage:c.stage});
    let before=row?summary(row):null,after;
    if(create) {
      if(rows.some(c=>c.reference===next.reference)) return fail(409,'DUPLICATE');
      after=summary(next);
    } else if(op==='update') {
      if(v.stage!==row.stage && !stages[row.stage].includes(v.stage)) return fail(409,'INVALID_STAGE');
      if(v.name===row.name && v.stage===row.stage) return fail(409,'UNCHANGED');
      next.name=v.name;
      next.stage=v.stage;
      after=summary(next);
    } else {
      before=link??null;
      if(!link) after=contact(v.name,v.role,v.consent);
      else {
        if(op==='editContact' && v.name===link.name && v.role===link.role && v.consent===link.consent)
          return fail(409,'UNCHANGED');
        const changes=op==='revoke'?{revoked:true,consent:'Withdrawn'}:{name:v.name,role:v.role,consent:v.consent};
        after={...link,...changes,version:link.version+1};
      }
      next.contacts=link?row.contacts.map(c=>c===link?after:c):[...row.contacts,after];
    }
    const receipt={requestId,org,actor:id,by:actor.label,at:clock(),op,customerId:next.id,version:next.version,before,after};
    // The database key is company-wide. Preserve the caller's key per profile.
    const change={kind:'customer',at:receipt.at,key:randomUUID(),clientKey,fingerprint,receipt,next};
    if(storage) {
      if(!await writers.get(g)(change)) return fail(503,'STORAGE_UNAVAILABLE');
    } else publish(g,change);
    return result(receipt);
  };
}
