// SEC-014. Requirements and qualification capacity only. No shifts or individual assignments.
import {createHash,randomUUID} from 'node:crypto';
import {serviceDate,moveDate} from './contract-terms.mjs';

const skills=['Patrol','Access control','Response'];
// SAST hours since the start date, with exclusive ends. At most two slots overlap.
export const windows={day:[6,18],evening:[16,24],night:[18,30],early:[4,8]};
const slots={day:'06:00 – 18:00',evening:'16:00 – 00:00',night:'18:00 – 06:00 (+1)',early:'04:00 – 08:00'};
const uuid=/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i;
const fields=['postId','skill','minimum','from','until','days','slot','replaces'];
const operations={save:fields,activate:['id','acknowledged'],retire:['id','reason'],discard:['id']};
const exact=(o,keys)=>o && typeof o==='object' && !Array.isArray(o) &&
  Object.keys(o).length===keys.length && keys.every(k=>Object.hasOwn(o,k));
const weekday=date=>(new Date(date).getUTCDay()+6)%7;
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');

function expand(template,dates) {
  const [from,end]=windows[template.slot];
  return dates.flatMap((date,i)=>date>=template.from && date<=template.until && template.days.includes(weekday(date))?
    [{id:template.id,postId:template.postId,date,skill:template.skill,minimum:template.minimum,
      slot:template.slot,start:i*24+from,end:i*24+end}]:[]);
}
function evaluate(templates,dates,matrix) {
  const entries=templates.flatMap(t=>expand(t,dates));
  const pools=new Map();
  for(const e of entries) {
    const key=[e.date,e.slot,e.skill].join('/');
    if(!pools.has(key)) {
      const candidates=matrix.filter(r=>r.skill===e.skill && !r.checks[e.date][e.slot==='night'?'night':'day'].length);
      pools.set(key,{start:e.start,end:e.end,skill:e.skill,candidates,need:0,posts:new Set(),conflict:false});
    }
    const pool=pools.get(key);
    pool.need+=e.minimum;
    if(pool.posts.has(e.postId)) pool.conflict=true;
    pool.posts.add(e.postId);
    e.pool=key;
  }
  // Evaluate demand at each start boundary. Capacity shared between overlapping slots
  // is counted once, and a surplus in one slot cannot fill a shortage in the other.
  const groups=[...pools.values()].sort((a,b)=>a.start-b.start);
  for(const g of groups) {
    g.short=Math.max(0,g.need-g.candidates.length);
    g.first={gap:g.short,demand:g.need};
    if(g.end>(Math.floor(g.start/24)+1)*24) g.carry={...g.first};
  }
  for(let i=0;i<groups.length;i++) {
    const a=groups[i];
    for(const b of groups.slice(i+1)) {
      if(b.start>=a.end) break;
      if(a.skill!==b.skill) continue;
      if([...a.posts].some(id=>b.posts.has(id))) a.conflict=b.conflict=true;
      const demand=a.need+b.need;
      const gap=Math.max(a.short+b.short,demand-new Set([...a.candidates,...b.candidates]).size);
      for(const group of [a,b]) {
        const segment=Math.floor(group.start/24)===Math.floor(b.start/24)?group.first:group.carry;
        segment.gap=Math.max(segment.gap,gap);
        segment.demand=Math.max(segment.demand,demand);
      }
    }
  }
  return entries.sort((a,b)=>a.start-b.start).map(({pool,start,end,...e})=>{
    const {first,carry,conflict,candidates}=pools.get(pool);
    return {...e,available:candidates.length,first,carry,conflict,
      gap:Math.max(first.gap,carry?.gap??0),demand:Math.max(first.demand,carry?.demand??0)};
  });
}

export function staffingPreview(shift,readForm,clock,register,postRows,managers,staff,assess,onLeave,storage) {
  const initial=serviceDate(clock()),commands=new Map();
  const plans=managers.flatMap(manager=>manager.sites.map(site=>{
    const org=manager.org,branch=site===2?'South':'North';
    const row=postRows.find(r=>r.site===site && r.org===org);
    // The leave exercise starts with two qualified patrol guards on one post.
    const paired=shift.siteLeaveDemo && org==='A' && site===1;
    const templates=row.posts.slice(0,paired?1:2).map((p,i)=>({
      id:randomUUID(),postId:p.id,skill:skills[i],minimum:paired?2:1,
      from:shift.siteAnalyticsDemo?moveDate(initial,-3):initial,until:moveDate(initial,6),
      days:[0,1,2,3,4,5,6],slot:'day',state:'EFFECTIVE',replaces:null
    }));
    return {org,site,branch,row,templates,version:1,history:[]};
  }));
  const writers=new Map();
  function apply(org,event) {
    const scoped=plans.filter(p=>p.org===org);
    if(event.kind==='seed'){
      if(event.initial.length!==scoped.length) throw Error('Invalid staffing scope');
      for(const p of scoped) {
        const saved=event.initial.find(x=>x.site===p.site);
        if(!saved || saved.templates.some(t=>!p.row.posts.some(a=>a.id===t.postId))) throw Error('Invalid staffing post');
        p.templates=saved.templates;
      }
      return;
    }
    const {receipt:r,token,hash}=event;
    const p=scoped.find(plan=>plan.site===r.site);
    if(event.kind!=='staffing' || !p || r.org!==org || r.version!==p.version+1 ||
        !token.startsWith(org+'/'+r.actor+'/') || commands.has(token)) throw Error('Invalid staffing event');
    function replace(original,next){
      const i=p.templates.findIndex(t=>t.id===original.id);
      if(i<0 || digest(p.templates[i])!==digest(original))throw Error('Invalid template revision');
      p.templates[i]=next;
    }
    if(r.replaced) replace(r.replaced,{...r.replaced,state:'REPLACED'});
    if(r.before) replace(r.before,r.after);
    else p.templates.push(r.after);
    p.version=r.version;
    p.history.push(r);
    commands.set(token,{hash,receipt:r});
  }
  async function restore(){
    if(storage)for(const org of new Set(plans.map(p=>p.org))){
      const data=plans.filter(p=>p.org===org).map(({site,templates})=>({site,templates}));
      writers.set(org,await storage.openSeeded(org,'staffing',data,event=>apply(org,event)));
    }
  }
  const actors=[...managers,...plans.map(({org,site,branch})=>({id:'staffing-'+org+'-'+site,
    label:'Supervisor · '+org+' · '+branch,role:'supervisor',org,sites:[site]}))];
  shift.staffingActors=actors.map(({id,label})=>({id,label}));
  const references=(row,post)=>plans.some(p=>p.row===row && p.templates.some(t=>
    t.postId===post.id && ['EFFECTIVE','DRAFT'].includes(t.state)));

  // SEC-015 reads the same effective requirements and guard checks as the planner.
  function context(actorId,now) {
    const actor=actors.find(a=>a.id===actorId);
    if(!actor || actor.revoked || !Array.isArray(actor.sites) ||
      !['operations_manager','supervisor'].includes(actor.role)) return;
    return scopedContext(actor,now);
  }
  // Internal input for personal swap eligibility. Never grant access to the staffing API.
  function guardContext(member,now) {
    if(member.state!=='Active') return;
    const {org,branch,id,name}=member;
    const sites=plans.filter(p=>p.org===org && p.branch===branch).map(p=>p.site);
    return scopedContext({org,sites,id:'roster-'+id,label:name,role:'guard'},now);
  }
  function scopedContext(actor,now) {
    const {org,id,role}=actor,manager=role==='operations_manager';
    const company=staff.find(g=>g.org===org);
    const record=p=>register.find(r=>r.org===org && r.site===p.site && !r.archived);
    const scope=plans.filter(p=>p.org===org && p.row.org===org && p.row.site===p.site &&
      actor.sites.includes(p.site) && record(p));
    if(!company || !scope.length) return;
    const today=serviceDate(now),dates=Array.from({length:14},(_,i)=>moveDate(today,i));
    const range=[moveDate(today,-1),...dates];
    function project(p) {
      const r=record(p);
      const posts=p.row.posts.filter(a=>a.state==='Active' && p.row.state==='Active').map(({id,name,code})=>({id,name,code}));
      const matrix=company.rows.filter(g=>g.org===org && g.branch===p.branch && g.state!=='Applicant').map(g=>{
        const checks={};
        for(const date of range) {
          checks[date]={};
          for(const slot of ['day','night']) {
            const {reasons,through}=assess(g,date,slot);
            if(onLeave(g,date,through)) reasons.push('Approved leave');
            if(g.started && date<g.started) reasons.push('Employment has not started');
            checks[date][slot]=reasons;
          }
        }
        return {id:g.id,name:g.name,skill:g.qualification,checks};
      });
      const effective=p.templates.filter(t=>t.state==='EFFECTIVE');
      const draft=manager?p.templates.find(t=>t.state==='DRAFT'):undefined;
      const calendar=evaluate(effective,range,matrix);
      const preview=draft?evaluate([...effective.filter(t=>t.id!==draft.replaces),draft],range,matrix)
        .filter(e=>e.id===draft.id):[];
      const version=digest([today,p.version,p.row.version,r.revision,matrix]);
      return {site:p.site,name:r.name,branch:p.branch,posts,matrix,calendar,version,effective,draft,preview,
        history:p.history.filter(h=>manager || ['activate','retire'].includes(h.op)).reverse()};
    }
    return {org,id,role,manager,today,dates,scope,project,slots,actor};
  }
  async function handle(req,json) {
    const requestId=randomUUID(),fail=(status,code)=>json(status,{requestId,code});
    const invalid=()=>fail(400,'INVALID_COMMAND'),deny=()=>fail(403,'UNAVAILABLE'),conflict=code=>fail(409,code);
    if(!['GET','POST'].includes(req.method)) return fail(405,'METHOD_UNAVAILABLE');
    const form=req.method==='POST'?await readForm(req,1536):null;
    if(form?.error) return fail(form.status,'INVALID_COMMAND');
    const now=clock(),ctx=context(req.headers['x-demo-actor'],now);
    if(!ctx) return deny();
    const {org,id,role,manager,today,dates,scope,project,actor}=ctx;
    const result=(receipt=null,replay=false)=>json(200,{requestId,shiftId:shift.shiftId,actor:id,org,role,
      today,dates,slots,skills,sites:scope.map(project),receipt,replay});
    if(!form) return result();
    if(!manager) return deny();
    const b=form.input,key=req.headers['idempotency-key'];
    if(!uuid.test(key) || !exact(b,['shiftId','org','site','version','op','values']) ||
        typeof b.op!=='string' || !Object.hasOwn(operations,b.op) || !exact(b.values,operations[b.op]) ||
        typeof b.version!=='string' || !Number.isSafeInteger(b.site)) return invalid();
    const {op,values:v}=b,p=scope.find(plan=>plan.site===b.site && b.org===org);
    if(!p) return deny();
    if(b.shiftId!==shift.shiftId) return conflict('SHIFT_CHANGED');
    const target=op==='save'?v.replaces:v.id;
    const original=p.templates.find(t=>t.id===target);
    if((target!==null || op!=='save') && !original) return deny();
    const postId=op==='save'?v.postId:original.postId;
    const post=p.row.posts.find(a=>a.id===postId);
    if(!post) return deny();
    const token=[org,id,key].join('/'),hash=digest([p.site,b.version,op,...operations[op].map(k=>v[k])]);
    const prior=commands.get(token);
    if(prior) return prior.hash===hash?result(prior.receipt,true):conflict('KEY_CONFLICT');
    const current=project(p);
    if(b.version!==current.version) return conflict('STALE');
    const draft=current.draft;
    if(['save','activate'].includes(op) && !current.posts.some(a=>a.id===postId)) return conflict('POST_INACTIVE');
    if(op==='save' && p.history.length>=100) return conflict('FULL');
    let before=null,after,replaced=null;
    if(op==='save') {
      if(!skills.includes(v.skill) || !Number.isInteger(v.minimum) || v.minimum<1 || v.minimum>50 ||
        typeof v.slot!=='string' || !Object.hasOwn(slots,v.slot) || !dates.includes(v.from) ||
        !dates.includes(v.until) || v.until<v.from || !Array.isArray(v.days) || !v.days.length ||
        new Set(v.days).size!==v.days.length || !v.days.every(d=>Number.isInteger(d) && d>=0 && d<7)) return invalid();
      if(original && (original.state!=='EFFECTIVE' || original.postId!==postId)) return conflict('STATE');
      if(draft && draft.replaces!==v.replaces) return conflict('DRAFT_OPEN');
      before=draft??null;
      after={...v,id:draft?.id??randomUUID(),state:'DRAFT'};
      if(!expand(after,dates).length) return conflict('EMPTY');
    } else if(op==='retire') {
      if(original.state!=='EFFECTIVE' || draft?.replaces===target) return conflict('STATE');
      if(typeof v.reason!=='string' || !v.reason.trim() || v.reason.length>120 || /[\x00-\x1f\x7f]/.test(v.reason)) return invalid();
      before=original;
      after={...original,state:'RETIRED'};
    } else {
      if(!draft || draft.id!==target) return conflict('STATE');
      before=draft;
      if(op==='activate') {
        if(typeof v.acknowledged!=='boolean') return invalid();
        if(draft.from<today || !current.preview.length) return conflict('DATES');
        if(current.preview.some(e=>e.conflict)) return conflict('OVERLAP');
        if(current.preview.some(e=>e.gap>0)!==v.acknowledged) return conflict('SHORTAGE');
        if(draft.replaces) {
          replaced=p.templates.find(t=>t.id===draft.replaces && t.state==='EFFECTIVE');
          if(!replaced) return conflict('STATE');
        }
      }
      after={...draft,state:op==='activate'?'EFFECTIVE':'DISCARDED'};
    }
    const receipt={requestId,at:now,actor:id,by:actor.label,op,site:p.site,org,version:p.version+1,
      before,after,replaced,reason:v.reason?.trim(),acknowledged:v.acknowledged,
      shortages:op==='activate'?current.preview.filter(e=>e.gap):undefined};
    const event={kind:'staffing',key:randomUUID(),at:now,receipt,token,hash};
    if(storage){
      if(!await writers.get(org)(event)) return fail(503,'STORAGE_UNAVAILABLE');
    }else apply(org,event);
    return result(receipt);
  }
  return {restore,handle,references,context,guardContext};
}
