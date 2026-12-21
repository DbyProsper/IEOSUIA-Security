// SEC-012. Local, synthetic documents only. The assignment check never books a shift.
import {randomUUID} from 'node:crypto';
import {eligible} from './staff-preview.mjs';

const types={licence:'Guard licence',training:'Safety training',document:'First aid certificate'};
const policies={A:['licence','training'],B:['licence']};
const reminderDays=30;
const day=86400000;
const sast=ms=>new Date(ms+7200000).toISOString().slice(0,10);
const plus=(date,n)=>new Date(Date.parse(date)+n*day).toISOString().slice(0,10);
const validDate=s=>typeof s==='string' && /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  Number.isFinite(Date.parse(s)) && plus(s,0)===s;
const exact=(o,keys)=>o && typeof o==='object' && !Array.isArray(o) &&
  Object.keys(o).length===keys.length && keys.every(k=>Object.hasOwn(o,k));
const shifts={day:'06:00 – 18:00',evening:'16:00 – 00:00',night:'18:00 – 06:00'};
const status=(record,date)=>!record?'Missing':record.revoked?'Revoked':
  record.from>date?'Upcoming':record.until<date?'Expired':
  record.until<=plus(date,reminderDays)?'Expiring':'Verified';

export function certificationActors() {
  return ['A','B'].flatMap(org=>[
    {id:'staff-'+org+'-hr',org,role:'hr',label:'HR · '+org},
    ...(org==='A'?['North','South']:['North']).map(branch=>({
      id:'review-'+org+'-'+branch,org,role:'supervisor',branch,label:'Supervisor · '+org+' · '+branch
    }))
  ]);
}

export function certificationsPreview(shift,readForm,clock,groups,actors=certificationActors(),storage) {
  shift.certificationActors=actors.map(({id,label})=>({id,label}));
  const files=new Map(),commands=new Map(),alerts=new Map();
  const start=sast(clock());
  function fileFor(r) {
    if(!files.has(r.id)) files.set(r.id,{version:1,items:{},history:[]});
    return files.get(r.id);
  }
  // Only guards present at startup receive fictional baseline evidence.
  for(const r of groups.flatMap(g=>g.rows).filter(eligible)) {
    const remaining={
      'A-0001':[7,120,160],'A-0002':[-2,95,65],'A-0003':[84,shift.siteLeaveDemo?30:0,180],
      'A-0004':[130,null,99],'A-0005':[92,68,-6],'B-0001':[120,-1,45]
    }[r.id]??[140,95,85];
    Object.keys(types).forEach((type,i)=>{
      const record={source:'Sample-'+r.id+'-'+type,from:plus(start,-75),until:plus(start,remaining[i]??180)};
      fileFor(r).items[type]=remaining[i]===null?{pending:record}:
        {current:{...record,verifiedBy:'Demo fixture'}};
    });
  }

  function assess(r,date,slot='day') {
    // Intervals are half-open. A shift ending at midnight needs no coverage on the next day.
    const through=slot==='night'?plus(date,1):date;
    const file=fileFor(r),reasons=[];
    if(!eligible(r)) reasons.push('Employment · '+r.state);
    for(const type of policies[r.org]) {
      const item=file.items[type],current=item?.current;
      const state=status(current,date);
      if(state!=='Verified' && state!=='Expiring')
        reasons.push(types[type]+' · '+(!current && item?.pending?'Pending':state));
      else if(current.until<through) reasons.push(types[type]+' · Expires during shift');
    }
    return {date,slot,through,allowed:!reasons.length,reasons,stamp:[r.version,file.version,date,slot].join('/')};
  }
  const shiftCheck=r=>assess(r,sast(clock()));

  // Keep workforce alerts private to this register, separate from SMS and incident dispatch.
  let lastDay;
  const writers=new Map();
  function scan(r,today,items=fileFor(r).items) {
    const found=[];
    if(r.state==='Terminated') return found;
    for(const [type,{current}] of Object.entries(items)) {
      const state=status(current,today);
      if(!['Expired','Expiring'].includes(state)) continue;
      const due=state==='Expired'?plus(current.until,1):[current.from,plus(current.until,-reminderDays)].sort()[1];
      const key=[r.org,r.id,type,current.source,state].join('/');
      if(!alerts.has(key)) found.push([key,{id:randomUUID(),org:r.org,guard:r.id,type,state,due,at:clock(),source:current.source}]);
    }
    return found;
  }
  function apply(group,{kind,initial,receipt,token,fingerprint,found=[]}) {
    if(kind==='seed') {
      for(const [id,file] of initial) files.set(id,file);
      return;
    }
    if(receipt) {
      const row=group.rows.find(r=>r.id===receipt.id);
      if(!row || receipt.org!==group.org || commands.has(token)) throw new Error('Invalid certification owner');
      const file=fileFor(row);
      if(receipt.version!==file.version+(receipt.check?0:1)) throw new Error('Invalid certification revision');
      if(!receipt.check) file.items[receipt.type]=receipt.after;
      file.version=receipt.version;
      file.history.push(receipt);
      commands.set(token,{fingerprint,receipt});
    }
    for(const [key,alert] of found) {
      if(alert.org!==group.org || alerts.has(key)) throw new Error('Invalid expiry alert');
      alerts.set(key,alert);
    }
  }
  async function refresh(today) {
    if(today===lastDay) return;
    for(const group of groups) {
      const found=group.rows.flatMap(r=>scan(r,today));
      if(!found.length) continue;
      if(!storage) apply(group,{found});
      else if(!await writers.get(group.org)({kind:'expiry',actor:'expiry',key:randomUUID(),
        requestId:randomUUID(),at:clock(),found})) throw new Error('Expiry storage unavailable');
    }
    lastDay=today;
  }
  async function restore() {
    if(!storage) return;
    for(const group of groups) {
      const initial=group.rows.map(r=>[r.id,fileFor(r)]);
      writers.set(group.org,await storage.openSeeded(group.org,'certifications',initial,e=>apply(group,e)));
    }
    await refresh(sast(clock()));
  }
  function tick() {
    const today=sast(clock());
    if(today===lastDay) return;
    if(storage) return storage.run(null,()=>{},()=>refresh(sast(clock())));
    return refresh(today);
  }
  if(!storage) tick();
  function project(r,today,hr) {
    const file=fileFor(r);
    const items=Object.entries(types).map(([type,label])=>{
      const {current=null,pending=null}=file.items[type]??{};
      const state=status(current,today);
      const alert=alerts.get([r.org,r.id,type,current?.source,state].join('/'));
      // A server-issued sample binds company, guard, category, revision and effective dates.
      const sample=hr && !pending && r.state!=='Terminated'?
        {source:'Demo-'+r.id+'-'+type+'-'+file.version+'-'+today,from:today,until:plus(today,365)}:null;
      return {type,label,required:policies[r.org].includes(type),current,pending,sample,
        state:!current && pending?'Pending':state,alert:r.state==='Terminated'?null:alert??null};
    });
    return {id:r.id,name:r.name,state:r.state,branch:r.branch,staffVersion:r.version,version:file.version,
      items,check:assess(r,today),history:file.history.slice().reverse()};
  }
  async function handle(req,json) {
    const requestId=randomUUID();
    const fail=(status,code)=>json(status,{code,requestId});
    const invalid=()=>fail(400,'INVALID_COMMAND'),deny=()=>fail(403,'UNAVAILABLE');
    const stale=()=>fail(409,'STALE');
    if(!['GET','POST'].includes(req.method)) return fail(405,'METHOD_UNAVAILABLE');
    const form=req.method==='POST'?await readForm(req,1024):null;
    if(form?.error) return fail(form.status,'INVALID_COMMAND');
    const actor=actors.find(a=>a.id===req.headers['x-demo-actor'] && !a.revoked);
    const group=groups.find(g=>g.org===actor?.org);
    if(!group || !['hr','supervisor'].includes(actor.role)) return deny();
    const {org,role}=actor,hr=role==='hr';
    if(hr && !group.actors.some(a=>a.id===actor.id && a.org===org && a.role===role && !a.revoked)) return deny();
    const rows=group.rows.filter(r=>r.org===org && (hr || r.branch===actor.branch));
    const today=sast(clock());
    await refresh(today);
    const result=(receipt=null,replay=false)=>json(200,{requestId,shiftId:shift.shiftId,actor:actor.id,
      org,role,today,reminderDays,shifts,required:policies[org].map(t=>types[t]),
      rows:rows.map(r=>project(r,today,hr)),receipt,replay});
    if(!form) return result();
    const b=form.input,key=req.headers['idempotency-key'];
    if(!exact(b,['op','org','shiftId','id','staffVersion','version','today','values']) ||
      !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(key??'') ||
      !['submit','verify','reject','revoke','check'].includes(b.op)) return invalid();
    const r=rows.find(r=>r.id===b.id);
    if(!r || b.org!==org) return deny();
    const {op,values:v}=b,check=op==='check';
    if(!check && hr!==['submit','revoke'].includes(op)) return deny();
    if((!storage && b.shiftId!==shift.shiftId) || b.today!==today) return stale();
    const file=fileFor(r);
    if(check) {
      if(!exact(v,['date','slot']) || !validDate(v.date) || v.date<today || v.date>plus(today,365) ||
         typeof v.slot!=='string' || !Object.hasOwn(shifts,v.slot)) return invalid();
    } else {
      const submit=op==='submit';
      if(!exact(v,submit?['type','source','from','until']:['type','source','reason']) ||
        typeof v.type!=='string' || !Object.hasOwn(types,v.type) || typeof v.source!=='string' ||
        (!submit && (typeof v.reason!=='string' || !v.reason.trim() || v.reason.length>120 ||
          /[\x00-\x1f\x7f]/.test(v.reason)))) return invalid();
    }
    const token=[org,actor.id,role,key].join('/');
    const fingerprint=JSON.stringify([b.shiftId,r.id,b.staffVersion,b.version,today,op,...Object.keys(v).sort().map(k=>[k,v[k]])]);
    const prior=commands.get(token);
    if(prior) {
      if(prior.fingerprint!==fingerprint) return fail(409,'KEY_CONFLICT');
      if(check && (b.version!==file.version || b.staffVersion!==r.version)) return stale();
      return result(prior.receipt,true);
    }
    if(b.shiftId!==shift.shiftId || b.version!==file.version || b.staffVersion!==r.version) return stale();
    if(file.history.length>=100 && op!=='revoke') return fail(409,'FULL');
    const receipt={requestId,op,org,id:r.id,staffVersion:r.version,by:actor.label,actor:actor.id,at:clock()};
    if(check) receipt.check=assess(r,v.date,v.slot);
    else {
      if(r.state==='Terminated') return fail(409,'TERMINATED');
      const before=file.items[v.type]??{},after={...before};
      if(op==='submit') {
        const sample=project(r,today,true).items.find(i=>i.type===v.type).sample;
        if(!sample || sample.source!==v.source || sample.from!==v.from || sample.until!==v.until)
          return fail(409,'EVIDENCE');
        after.pending={...sample,submittedBy:actor.label};
      } else if(op==='revoke') {
        if(!before.current || before.current.revoked || before.current.source!==v.source) return stale();
        after.current={...before.current,revoked:true};
      } else {
        if(!before.pending || before.pending.source!==v.source) return stale();
        if(op==='verify') {
          if(before.pending.until<today) return fail(409,'EXPIRED');
          after.current={...before.pending,verifiedBy:actor.label};
        }
        delete after.pending;
      }
      Object.assign(receipt,{type:v.type,before,after,reason:v.reason?.trim()});
    }
    receipt.version=file.version+(check?0:1);
    const found=check?[]:scan(r,today,{[v.type]:receipt.after});
    const change={key:requestId,at:receipt.at,receipt,token,fingerprint,found};
    if(!storage) apply(group,change);
    else if(!await writers.get(org)(change)) return fail(503,'STORAGE_UNAVAILABLE');
    return result(receipt);
  }
  return {handle,shiftCheck,tick,assess,restore};
}
