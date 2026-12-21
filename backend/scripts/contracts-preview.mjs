// SEC-008. One contract record per demo site, shared with the customer directory.
import {randomUUID} from 'node:crypto';
import {serviceDate,moveDate,schedule,termsOn} from './contract-terms.mjs';
import {publication} from './client-portal-preview.mjs';

const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const exact=(o,keys)=>o && typeof o==='object' && !Array.isArray(o) &&
  Object.keys(o).length===keys.length && keys.every(k=>Object.hasOwn(o,k));
const validDate=d=>typeof d==='string' && /^20\d\d-\d\d-\d\d$/.test(d) &&
  Number.isFinite(Date.parse(d)) && moveDate(d,0)===d;
const within=(n,max)=>Number.isInteger(n) && n>0 && n<=max;
const fields=['kind','customerId','from','until','coverage','patrols','minutes','guardRate','patrolRate'];
const managerOps=['save','submit','discard'],adminOps=['approve','return'];
const ids={A:1,B:2};

function validate(terms,c,today) {
  const {from,until,kind,coverage,patrols,minutes,guardRate,patrolRate}=terms;
  if(!validDate(from) || !validDate(until) || until<from || from<=today) return 'DATES';
  if(!within(coverage,100) || !within(patrols,100) || !within(minutes,1440) ||
      !within(guardRate,10000000) || !within(patrolRate,10000000)) return 'LIMITS';
  if(!c) return kind==='New'?null:'INVALID_CHANGE';
  const last=schedule(c).at(-1);
  if(!last || c.state!=='approved' || from<=last.from) return 'OVERLAP';
  if(kind==='Renewal') return from>c.until?null:'OVERLAP';
  if(kind==='Amendment') return from<=c.until && until===c.until?null:'AMEND_DATES';
  if(kind==='Termination') {
    if(until>=c.until || ['coverage','patrols','minutes','guardRate','patrolRate'].some(k=>terms[k]!==last[k]))
      return 'END_DATES';
    return null;
  }
  return 'INVALID_CHANGE';
}

export function contractRegister(shift,portal,directory) {
  const {contracts}=portal;
  const records=contracts.map(c=>{
    const org=c.org===1?'A':'B';
    const group=directory.find(g=>g.org===org);
    const customer=group.rows.find(row=>row.client===c.client);
    // The first edit preserves the name that was on the original fixture terms.
    const initial=group.history.find(h=>h.customerId===customer.id && h.op==='update')?.before??customer;
    const snapshot={name:initial.name,reference:initial.reference};
    c.versions=c.versions.map(v=>({...v,until:c.until,customer:snapshot,kind:v.version===1?'New':'Amendment'}));
    return {org,site:c.site,name:c.name,number:c.number,customerId:customer.id,contract:c};
  });
  // Southpoint is the sole uncontracted site in the local fixtures.
  records.push({org:'A',site:6,name:shift.sites[5].name,number:'SVC-206',customerId:null,contract:null});
  for(const r of records) Object.assign(r,{revision:1,draft:null,history:[]});
  return records;
}

export function contractsPreview(shift,readForm,clock,portal,directory,records=contractRegister(shift,portal,directory),storage) {
  const {contracts}=portal;
  const clients=['client-a','client-b'];
  shift.contractActors=[...shift.customerActors,...clients.map(id=>{
    const org=id.at(-1).toUpperCase();
    return {id,org,label:'Client · '+org};
  })];
  const commands=new Map(),writers=new Map();
  function publish(org,{key,fingerprint,receipt,created}) {
    const r=records.find(x=>x.org===org && x.number===receipt.number);
    if(!r || receipt.org!==org || receipt.revision!==r.revision+1)
      throw Error('Invalid contract history');
    if(created) {
      if(r.contract || created.org!==ids[org] || created.site!==r.site ||
          created.number!==r.number || !directory.find(g=>g.org===org).rows.some(c=>c.id===created.customerId))
        throw Error('Invalid contract link');
      r.customerId=created.customerId;
      r.contract={...created,versions:[]};
      contracts.push(r.contract);
    }
    if(receipt.approved) {
      if(receipt.approved.version!==(r.contract.versions.at(-1)?.version??0)+1)
        throw Error('Invalid terms version');
      r.contract.versions.push(receipt.approved);
      r.contract.until=receipt.approved.until;
    }
    r.draft=receipt.after;
    r.revision=receipt.revision;
    r.history.push(receipt);
    commands.set(org+'/'+key,{fingerprint,receipt});
  }
  if(storage) for(const {org} of directory)
    writers.set(org,storage.open(org,'company',change=>publish(org,change),'contracts'));
  function resolve(id) {
    if(clients.includes(id)) {
      const grant=portal.actors.get(id);
      const org=id.at(-1).toUpperCase();
      if(grant?.state==='active' && grant.role==='client' && grant.org===ids[org] && grant.client===org)
        return {id,org,role:'client',grant};
      return;
    }
    const group=directory.find(g=>g.actors.some(a=>a.id===id));
    const actor=group?.actors.find(a=>a.id===id);
    if(actor && !actor.revoked && actor.org===group.org && ['account_manager','company_admin'].includes(actor.role))
      return actor;
  }
  return async (req,json)=>{
    const requestId=randomUUID();
    const fail=(status,code)=>json(status,{code,requestId});
    const deny=()=>fail(403,'UNAVAILABLE'),invalid=()=>fail(400,'INVALID_COMMAND');
    if(!['GET','POST'].includes(req.method)) return fail(405,'METHOD_UNAVAILABLE');
    const form=req.method==='POST' && await readForm(req,2048);
    if(form?.error) return fail(form.status,'INVALID_COMMAND');
    const actor=resolve(req.headers['x-demo-actor']);
    if(!actor) return deny();
    const now=clock(),today=serviceDate(now),{id,org,role,grant}=actor;
    const customers=directory.find(g=>g.org===org).rows;
    const visible=r=>{
      if(r.org!==org) return false;
      const c=r.contract;
      if(!c) return !grant;
      const owner=customers.find(x=>x.id===r.customerId);
      if(!owner || c.org!==ids[org] || c.site!==r.site || c.number!==r.number ||
         (c.customerId?owner.id!==c.customerId:c.client!==owner.client)) return false;
      return !grant || (grant.client===c.client && grant.sites.includes(c.site) && !!termsOn(c,today));
    };
    function project(r) {
      const c=r.contract;
      const versions=c?schedule(c).map(v=>{
        if(!grant) return v;
        const {version,from,end,kind,customer}=v;
        const view={version,from,end,kind,customer};
        for(const key of ['coverage','patrols','minutes']) if(c.grants.includes(key)) view[key]=v[key];
        return view;
      }):[];
      const reports=c?['2026-12-07','2026-11-30'].flatMap(week=>{
        const report=publication(portal,c,week);
        return report?[{week,version:report.version,metrics:report.metrics}]:[];
      }):[];
      const data={site:r.site,name:r.name,number:r.number,versions,reports};
      return grant?data:{...data,archived:!!r.archived,customerId:r.customerId,revision:r.revision,draft:r.draft,
        history:r.history.slice().reverse()};
    }
    const result=(receipt=null,replay=false)=>json(200,{requestId,actor:id,org,role,shiftId:shift.shiftId,today,
      records:records.filter(visible).map(project),receipt,replay,
      customers:grant?[]:customers.map(({id,name,reference,stage})=>({id,name,reference,stage}))});
    if(!form) return result();
    if(grant) return deny();
    const b=form.input,key=req.headers['idempotency-key'];
    if(!exact(b,['op','org','shiftId','number','revision','values']) || !uuid.test(key??'') ||
       !Number.isSafeInteger(b.revision) || ![...managerOps,...adminOps].includes(b.op)) return invalid();
    const {op,values}=b;
    if(b.org!==org || !(role==='account_manager'?managerOps:adminOps).includes(op)) return deny();
    const r=records.find(x=>x.number===b.number && visible(x));
    if(!r) return deny();
    if(op==='save'?!exact(values,fields):values!==null) return invalid();
    const command=org+'/'+key.toLowerCase();
    const fingerprint=JSON.stringify([id,b.shiftId,r.number,op,b.revision,values && fields.map(k=>values[k])]);
    const prev=commands.get(command);
    if(prev?.fingerprint===fingerprint) return result(prev.receipt,true);
    if(b.shiftId!==shift.shiftId) return fail(409,'SHIFT_CHANGED');
    if(prev) return fail(409,'KEY_CONFLICT');
    if(b.revision!==r.revision) return fail(409,'STALE');
    if(r.archived) return fail(409,'SITE_ARCHIVED');
    if(r.history.length>=100) return fail(409,'FULL');
    const before=r.draft,c=r.contract;
    if((op==='save' && before?.state==='Review') ||
       (['discard','submit'].includes(op) && before?.state!=='Draft') ||
       (adminOps.includes(op) && before?.state!=='Review')) return fail(409,'TRANSITION');
    const terms=op==='save'?values:before.terms;
    const owner=customers.find(x=>x.id===terms.customerId);
    if(!owner || (r.customerId && owner.id!==r.customerId)) return deny();
    if(!['return','discard'].includes(op)) {
      if(owner.stage!=='Active' || (op!=='save' && owner.version!==before.customerVersion))
        return fail(409,'CUSTOMER_CHANGED');
      const code=validate(terms,c,today);
      if(code) return fail(409,code);
      if(contracts.some(other=>other!==c && other.org===ids[org] && other.site===r.site &&
          other.state==='approved' && other.from<=terms.until && terms.from<=other.until)) return fail(409,'OVERLAP');
    }
    let after=null,approved=null,created=null;
    if(op==='save') after={state:'Draft',terms,author:id,customerVersion:owner.version,
      customer:{name:owner.name,reference:owner.reference}};
    if(op==='submit') after={...before,state:'Review',submittedBy:id};
    if(op==='return') after={...before,state:'Draft'};
    if(op==='approve') {
      if(id===before.author || id===before.submittedBy) return deny();
      const {customerId,...values}=terms;
      approved={...values,version:(c?.versions.at(-1)?.version??0)+1,customer:before.customer};
      if(!c) {
        created={org:ids[org],customerId,client:owner.client??customerId,site:r.site,number:r.number,
          name:r.name,from:terms.from,state:'approved',grants:[]};
      }
    }
    const receipt={org,number:r.number,revision:r.revision+1,requestId,op,at:now,actor:id,by:actor.label,before,after,approved};
    const change={kind:'terms',key:key.toLowerCase(),at:now,fingerprint,receipt,created};
    if(storage) {
      if(!await writers.get(org)(change)) return fail(503,'STORAGE_UNAVAILABLE');
    } else publish(org,change);
    return result(receipt);
  };
}
