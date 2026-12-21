// SEC-009. Keep planning records separate from the public demo shift and its fixed site indexes.
import {randomUUID} from 'node:crypto';
import {termsOn,serviceDate} from './contract-terms.mjs';
import {contactEligible} from './customers-preview.mjs';

const keys={
  site:['name','area','customerId','customerVersion'],building:['name'],
  post:['name','buildingId','code','instructions'],move:['postId','buildingId'],
  siteState:['state'],postState:['postId','state']
};
const transitions={Draft:['Active','Archived'],Active:['Suspended'],Suspended:['Active','Archived'],Archived:[]};
const exact=(o,names)=>o && typeof o==='object' && !Array.isArray(o) &&
  Object.keys(o).length===names.length && names.every(n=>Object.hasOwn(o,n));
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const validName=v=>typeof v==='string' && v.length<=60 && v===v.trim() && /^[\p{L}\p{N}][\p{L}\p{M}\p{N} &.'’-]*$/u.test(v);
const sameName=(a,b)=>a.toUpperCase()===b.toUpperCase();
const building=name=>({id:randomUUID(),name});
const newPost=(buildingId,code,name,instructions,link=null)=>({
  id:randomUUID(),buildingId,code,name,instructions,link,state:link?'Active':'Draft'
});

function seed(r) {
  const buildings=[building('Main building'),building('Service block')];
  const posts=[newPost(buildings[0].id,'MAIN','Main gate','Check the shift handover before taking over.','main'),
    newPost(buildings[1].id,'SERVICE','Service gate','Check arrivals against the visitor log.','service')];
  // Existing shift references remain visible even when commercial coverage has lapsed.
  return {site:r.site,org:r.org,state:'Active',buildings,posts,version:1,history:[]};
}

export function operationsManagers() {
  return ['A','B'].map(org=>({id:'ops-'+org,org,role:'operations_manager',
    label:'Operations manager · '+org,sites:org==='A'?[1,2]:[4]}));
}

export const postRegister=register=>register.map(seed);

// Restore created sites before contract replay. Archive revisions follow all contract edits.
export async function bindPosts(storage,register,rows,directory) {
  const commands=new Map(),writers=new Map(),archives=[];
  const archive=r=>{ r.archived=true; r.revision++; };
  let replaying=true;
  function apply(org,{kind,initial,token,hash,receipt}) {
    if(kind==='seed') {
      for(const row of initial) {
        const base=rows.find(r=>r.org===org && r.site===row.site);
        if(!base || row.org!==org) throw Error('Invalid initial site');
        Object.assign(base,row);
      }
      return;
    }
    const {op,site,version,after}=receipt;
    let s=rows.find(r=>r.org===org && r.site===site);
    if(receipt.org!==org || commands.has(token) || version!==(s?.version??0)+1 ||
       (!s)!==(op==='site')) throw Error('Invalid site history');
    if(op==='site') {
      const {name,area,customerId,number}=after;
      if(!directory.find(g=>g.org===org).rows.some(c=>c.id===customerId)) throw Error('Site owner missing');
      register.push({site,org,name,number,customerId,contract:null,revision:1,draft:null,history:[]});
      s={site,org,area,state:'Draft',buildings:[],posts:[],history:[]};
      rows.push(s);
    } else if(op==='building') s.buildings.push(after);
    else if(op==='siteState') {
      s.state=after.state;
      if(s.state==='Archived') {
        const r=register.find(r=>r.org===org && r.site===site);
        if(replaying) archives.push(r);
        else archive(r);
      }
    } else {
      const index=s.posts.findIndex(p=>p.id===after.id);
      if(!s.buildings.some(b=>b.id===after.buildingId) || (index<0)!==(op==='post'))
        throw Error('Invalid post link');
      if(index<0) s.posts.push(after);
      else s.posts[index]=after;
    }
    s.version=version;
    s.history.push(receipt);
    commands.set(token,{hash,receipt});
  }
  if(storage) for(const {org} of directory)
    writers.set(org,await storage.openSeeded(org,'posts',rows.filter(r=>r.org===org),e=>apply(org,e)));
  replaying=false;
  return {commands,apply,writers,restoreArchives:()=>archives.forEach(archive)};
}

export function postsPreview(shift,readForm,clock,register,directory,managers=operationsManagers(),
    rows=postRegister(register),staffingReference=()=>false,store) {
  const ready=store??bindPosts(null,register,rows,directory);
  const actors=directory.flatMap(g=>[
    ...g.actors.filter(a=>a.role==='company_admin'),
    ...managers.filter(a=>a.org===g.org)
  ]);
  shift.postActors=actors.map(({id,org,label})=>({id,org,label}));
  return async function handler(req,json) {
    const requestId=randomUUID();
    const fail=(status,code)=>json(status,{code,requestId});
    const deny=()=>fail(403,'UNAVAILABLE'),conflict=code=>fail(409,code),invalid=()=>fail(400,'INVALID_COMMAND');
    if(!['GET','POST'].includes(req.method)) return fail(405,'METHOD_UNAVAILABLE');
    const form=req.method==='POST' && await readForm(req,2048);
    if(form?.error) return fail(form.status,'INVALID_COMMAND');
    const {commands,apply,writers}=await ready;
    const actor=actors.find(a=>a.id===req.headers['x-demo-actor']);
    if(!actor || actor.revoked) return deny();
    const {id,org,role}=actor,admin=role==='company_admin';
    const group=directory.find(g=>g.org===org);
    if(!group || !(admin?group.actors.includes(actor):role==='operations_manager' && Array.isArray(actor.sites))) return deny();
    const now=clock(),today=serviceDate(now);
    const record=s=>register.find(r=>r.site===s.site && r.org===org);
    const visible=s=>s.org===org && (admin || actor.sites.includes(s.site)) && !!record(s);
    function service(r) {
      const owner=group.rows.find(c=>c.id===r.customerId);
      const c=r.contract;
      const matching=c && owner && c.org===(org==='A'?1:2) && c.site===r.site && c.number===r.number &&
        (c.customerId?c.customerId===owner.id:c.client===owner.client);
      const terms=matching && termsOn(c,today);
      const contacts=owner?.contacts.filter(p=>p.role!=='Billing' && contactEligible(group,{
        org,customerId:owner.id,contactId:p.id,version:p.version,purpose:p.role
      })).map(({name,role})=>({name,role}))??[];
      return {customer:owner?.name??null,contacts,covered:!!terms && owner.stage==='Active',
        terms:terms?.version??null,number:r.number,contractOpen:!!r.draft || !!(c && c.until>=today)};
    }
    // Gate keys are permanent references in the visitor register, even between visits.
    function links(s,p) {
      if(!p.link) return staffingReference(s,p)?['Staffing template']:[];
      const refs=[],index=s.site-1;
      if(p.link==='main') {
        const guards=shift.sites[index]?.guards;
        if(guards) refs.push(guards+' guards on duty');
        for(const route of shift.patrols) if(route.site===index && route.state!=='Complete')
          refs.push(route.name+' · '+route.state);
      }
      if(shift.visitorActors.some(a=>a.gates.some(g=>g.site===index && g.id===s.site+'-'+p.link)))
        refs.push('Visitor access point');
      return refs;
    }
    function project(s) {
      const r=record(s),location=shift.sites[s.site-1];
      const posts=s.posts.map(p=>({...p,refs:links(s,p)}));
      return {site:s.site,name:r.name,area:s.area??location.area,shiftSite:!!location,
        state:s.state,version:s.version,buildings:s.buildings,posts,history:s.history.slice().reverse(),
        ...service(r)};
    }
    const result=(receipt=null,replay=false)=>json(200,{requestId,actor:id,org,role,today,shiftId:shift.shiftId,
      sites:rows.filter(visible).map(project),receipt,replay,
      customers:admin?group.rows.filter(c=>c.stage==='Active').map(({id,name,reference,version})=>({id,name,reference,version})):[]});
    if(!form) return result();
    const b=form.input,key=req.headers['idempotency-key'];
    if(!exact(b,['op','org','site','version','values','shiftId']) || !uuid.test(key??'') ||
      typeof b.op!=='string' || !Object.hasOwn(keys,b.op) || !exact(b.values,keys[b.op]) ||
      !Number.isSafeInteger(b.version) || !Number.isSafeInteger(b.site)) return invalid();
    const {op,values:v}=b,create=op==='site';
    if(org!==b.org || (!admin && (create || op==='siteState'))) return deny();
    if(create && (b.site!==0 || b.version!==0)) return invalid();
    let s=rows.find(x=>x.site===b.site && visible(x));
    if(!create && !s) return deny();
    const token=[org,id,key.toLowerCase()].join('/');
    const hash=JSON.stringify([b.shiftId,op,b.site,b.version,...keys[op].map(k=>v[k])]);
    const prior=commands.get(token);
    if(prior?.hash===hash) return result(prior.receipt,true);
    if(b.shiftId!==shift.shiftId) return conflict('SHIFT_CHANGED');
    if(prior) return conflict('KEY_CONFLICT');
    if(!create && b.version!==s.version) return conflict('STALE');
    if(s?.state==='Archived') return conflict('ARCHIVED');
    if(s?.history.length>=100) return conflict('FULL');
    if(Object.hasOwn(v,'name') && !validName(v.name)) return invalid();
    let before=null,after;
    if(create) {
      const owner=group.rows.find(c=>c.id===v.customerId);
      if(!owner) return deny();
      if(owner.stage!=='Active' || owner.version!==v.customerVersion) return conflict('CUSTOMER_CHANGED');
      if(!validName(v.area)) return invalid();
      const local=rows.filter(x=>x.org===org);
      if(local.length>=30) return conflict('FULL');
      if(local.some(x=>sameName(record(x).name,v.name))) return conflict('DUPLICATE');
      const site=(org==='A'?100:200)+local.length+1;
      const number='SVC-'+(200+site);
      s={site,version:0,state:'Draft'};
      after={name:v.name,area:v.area,customerId:owner.id,number,state:s.state};
    } else if(op==='building') {
      if(s.buildings.length>=20) return conflict('FULL');
      if(s.buildings.some(x=>sameName(x.name,v.name))) return conflict('DUPLICATE');
      after=building(v.name);
    } else if(op==='post') {
      if(!s.buildings.some(x=>x.id===v.buildingId)) return deny();
      if(typeof v.code!=='string' || !/^[a-zA-Z0-9][a-zA-Z0-9-]{1,15}$/.test(v.code) ||
        typeof v.instructions!=='string' || !v.instructions.trim() || v.instructions.length>180 ||
        /[\x00-\x1f\x7f]/.test(v.instructions)) return invalid();
      if(s.posts.length>=40) return conflict('FULL');
      if(s.posts.some(p=>sameName(p.code,v.code))) return conflict('DUPLICATE');
      after=newPost(v.buildingId,v.code.toUpperCase(),v.name,v.instructions.trim());
    } else if(op==='siteState') {
      if(!transitions[s.state].includes(v.state)) return conflict('TRANSITION');
      const r=record(s);
      if(v.state==='Active' && !service(r).covered) return conflict('COVERAGE');
      if(v.state!=='Active' && s.posts.some(p=>links(s,p).length || p.state==='Active')) return conflict('IN_USE');
      if(v.state==='Archived') {
        if(s.posts.some(p=>p.state!=='Archived') || r.draft || (r.contract && r.contract.until>=today))
          return conflict('IN_USE');
      }
      before={state:s.state};
      after={state:v.state};
    } else {
      const i=s.posts.findIndex(p=>p.id===v.postId);
      if(i<0) return deny();
      before=s.posts[i];
      if(before.state==='Archived') return conflict('ARCHIVED');
      if(op==='move') {
        if(!s.buildings.some(x=>x.id===v.buildingId)) return deny();
        if(before.buildingId===v.buildingId) return conflict('UNCHANGED');
        after={...before,buildingId:v.buildingId};
      } else {
        if(!transitions[before.state].includes(v.state)) return conflict('TRANSITION');
        if(v.state==='Active' && (s.state!=='Active' || !service(record(s)).covered)) return conflict('COVERAGE');
        after={...before,state:v.state};
      }
      if(links(s,before).length) return conflict('IN_USE');
    }
    const receipt={requestId,op,org,actor:id,by:actor.label,site:s.site,at:now,version:s.version+1,before,after};
    const change={kind:'post-change',key:randomUUID(),at:now,receipt,token,hash};
    if(writers.has(org)) {
      if(!await writers.get(org)(change)) return fail(503,'STORAGE_UNAVAILABLE');
    } else apply(org,change);
    return result(receipt);
  };
}
