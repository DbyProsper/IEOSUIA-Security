// SEC-020. Route definitions are private to assigned sites. Shift patrols keep their original sequence.
import {createHash,randomUUID} from 'node:crypto';

const exact=(value,keys)=>value && typeof value==='object' && !Array.isArray(value) &&
  Object.keys(value).length===keys.length && keys.every(k=>Object.hasOwn(value,k));
const text=(s,max)=>typeof s==='string' && s.length>0 && s.length<=max && s===s.trim() && !/[\x00-\x1f\x7f]/.test(s);
const normalized=s=>s.normalize('NFKC').replace(/\s+/gu,' ').toUpperCase();
const coordinate=n=>Number.isInteger(n) && n>=0 && n<=100;
const ops=['save','approve','publish','discard','retire'];
const stops=[
  ['Main gate','Check the gate log and confirm the pedestrian entrance is clear.',10,84],
  ['West fence','Inspect the fence line and report damaged panels.',10,17],
  ['North entrance','Check the exterior door and lighting.',48,17],
  ['Delivery bay','Confirm the bay is secure and the access lane is clear.',88,29],
  ['Service gate','Check the latch and record any obstruction.',88,84],
  ['Courtyard','Check the path back to the guard post.',50,66]
];
function initial(p,org,site,now) {
  const id=randomUUID();
  const points=Array.from({length:p.total},(_,i)=>{
    const [label,instructions,x,y]=stops[i]??['Stop '+(i+1),'Check the marked location.',i%100,50];
    return {id:randomUUID(),site,label,instructions,x,y};
  });
  const v={number:1,state:'Effective',name:p.name,points,by:'Demo fixture',effectiveAt:now};
  return {org,site,id,revision:1,versions:[v],history:[],patrol:p.id};
}

export function patrolRoutesPreview(shift,readForm,clock,register,sites,managers) {
  const profiles=[...managers,...managers.map(m=>({org:m.org,id:'route-supervisor-'+m.org,
    label:'Supervisor · '+m.org,role:'supervisor',sites:[...m.sites]}))];
  shift.routeActors=profiles.map(({id,label,org,role})=>({id,label,org,role}));
  const routes=[],commands=new Map(),runs=new Map();
  for(const p of shift.patrols) {
    const s=sites.find(s=>s.site===p.site+1);
    if(!s) continue;
    const route=initial(p,s.org,s.site,clock());
    routes.push(route);
    runs.set(p.id,{route:route.id,version:1,points:route.versions[0].points});
    p.routeVersion=1;
  }
  const writers=new Map();
  function apply(org,change) {
    const invalid=()=>{throw new Error('Patrol route history mismatch');};
    if(change.kind==='seed') {
      for(const r of change.initial) {
        const original=routes.find(x=>x.org===org && x.patrol===r.patrol);
        const points=r.versions[0].points;
        if(!original || r.org!==org || r.site!==original.site || points.length!==original.versions[0].points.length ||
          points.some(p=>p.site!==r.site)) invalid();
        Object.assign(original,r);
        runs.set(r.patrol,{route:r.id,version:1,points});
      }
      return;
    }
    const {receipt,hash,after,retired,token}=change;
    const {route,site,revision,superseded}=receipt;
    if(receipt.org!==org || after.points.some(p=>p.site!==site) || commands.has(token)) invalid();
    let r=routes.find(x=>x.id===route);
    if(!r) {
      r={org,site,id:route,revision:0,versions:[],history:[]};
      routes.push(r);
    }
    if(r.org!==org || r.site!==site || r.revision+1!==revision) invalid();
    const before=r.versions.find(v=>['Draft','Approved'].includes(v.state))??r.versions.find(v=>v.state==='Effective');
    if(superseded) r.versions[superseded-1]={...r.versions[superseded-1],state:'Superseded',endedAt:receipt.at};
    r.versions[after.number-1]=after;
    r.revision=revision;
    r.retired=retired;
    r.history.push({...receipt,before,after});
    commands.set(token,{receipt,hash});
  }
  async function restore(storage) {
    if(!storage) return;
    for(const org of new Set(managers.map(m=>m.org))) {
      writers.set(org,await storage.openSeeded(org,'routes',routes.filter(r=>r.org===org),e=>apply(org,e)));
    }
  }
  function record(p,number,scanId,at=clock()) {
    const run=runs.get(p.id);
    if(!run) return;
    const point=run.points[number-1];
    run.events??=[];
    run.events.push({route:run.route,version:run.version,checkpoint:point.id,number,at,scanId});
  }
  async function handle(req,json) {
    const requestId=randomUUID(),fail=(status,code)=>json(status,{requestId,code});
    const bad=()=>fail(400,'INVALID_COMMAND'),deny=()=>fail(403,'UNAVAILABLE'),stop=code=>fail(409,code);
    if(!['GET','POST'].includes(req.method)) return fail(405,'METHOD_UNAVAILABLE');
    const form=req.method==='POST' && await readForm(req,24576);
    if(form?.error) return fail(form.status,'INVALID_COMMAND');
    const actor=profiles.find(p=>p.id===req.headers['x-demo-actor']);
    if(!actor || actor.revoked || actor.onDuty===false || !Array.isArray(actor.sites) ||
       !shift.routeActors.some(a=>a.id===actor.id && a.org===actor.org && a.role===actor.role) ||
       actor.role!==(managers.includes(actor)?'operations_manager':'supervisor')) return deny();
    const {id,role,org}=actor;
    const visible=sites.flatMap(s=>{
      const r=register.find(r=>r.org===org && r.site===s.site && !r.archived);
      return r && s.org===org && actor.sites.includes(s.site)?[{site:s.site,name:r.name,state:s.state}]:[];
    });
    const list=site=>routes.filter(r=>r.org===org && r.site===site);
    function project(r) {
      const p=shift.patrols.find(p=>p.id===r.patrol);
      const row={...r,history:r.history.map(({before,after,...event})=>event)};
      if(!p) return row;
      const run=runs.get(p.id);
      return {...row,run:{id:p.id,state:p.state,completed:p.completed,version:run.version,events:run.events??[]}};
    }
    const result=(receipt=null,replay=false)=>json(200,{requestId,shiftId:shift.shiftId,actor:id,role,org,
      sites:visible.map(s=>({...s,routes:list(s.site).map(project)})),receipt,replay});
    if(!form) return result();
    const b=form.input,key=req.headers['idempotency-key'];
    if(!exact(b,['op','org','site','shiftId','route','revision','values']) || !ops.includes(b.op) ||
       !/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(key??'') || !Number.isSafeInteger(b.revision) ||
       !exact(b.values,b.op==='save'?['name','points']:b.op==='retire'?['reason']:[])) return bad();
    const {op,site,values}=b,s=visible.find(x=>x.site===site);
    if(!s || b.org!==org || (role==='supervisor')!==(op==='approve')) return deny();
    if(b.shiftId!==shift.shiftId) return stop('SHIFT_CHANGED');
    const local=list(site),create=b.route===null;
    const r=create?{org,site,id:randomUUID(),revision:0,versions:[],history:[]}:local.find(r=>r.id===b.route);
    if(!r) return deny();
    if(create && op!=='save') return bad();
    const token=[org,id,key].join('/'),hash=createHash('sha256').update(JSON.stringify({...b,shiftId:null})).digest('hex'),prior=commands.get(token);
    if(prior) return hash===prior.hash?result(prior.receipt,true):stop('KEY_CONFLICT');
    if(r.revision!==b.revision) return stop('STALE');
    if(r.retired || s.state!=='Active') return stop('INACTIVE');
    if((create && local.length>=20) || r.history.length>=100) return stop('FULL');
    const active=r.versions.find(v=>v.state==='Effective');
    const pending=r.versions.find(v=>['Draft','Approved'].includes(v.state));
    const before=pending??active,at=clock();
    let after,retired=false;
    if(op==='save') {
      if(pending?.state==='Approved') return stop('STATE');
      if(!text(values.name,60) || !Array.isArray(values.points) || values.points.length<1 || values.points.length>16)
        return bad();
      if(local.some(other=>other!==r && !other.retired && other.versions.some(v=>
        ['Draft','Approved','Effective'].includes(v.state) && normalized(v.name)===normalized(values.name))))
        return stop('DUPLICATE_ROUTE');
      const points=[],ids=new Set(),labels=new Set();
      for(const p of values.points) {
        if(!exact(p,['id','site','label','instructions','x','y']) || !text(p.label,48) ||
          !text(p.instructions,180) || !coordinate(p.x) || !coordinate(p.y)) return bad();
        if(p.site!==site || (p.id!==null && !before?.points.some(q=>q.id===p.id))) return deny();
        if(ids.has(p.id) || labels.has(normalized(p.label))) return stop('DUPLICATE_POINT');
        if(points.some(q=>q.x===p.x && q.y===p.y)) return stop('DUPLICATE_POSITION');
        const point={...p,id:p.id??randomUUID()};
        ids.add(point.id);
        labels.add(normalized(p.label));
        points.push(point);
      }
      if(before && before.name===values.name && before.points.length===points.length &&
        points.every((p,i)=>Object.keys(p).every(k=>p[k]===before.points[i][k]))) return stop('UNCHANGED');
      after={number:pending?.number??r.versions.length+1,name:values.name,points,state:'Draft',author:id,by:actor.label};
    } else if(op==='approve') {
      if(pending?.state!=='Draft' || pending.author===id) return stop('STATE');
      after={...pending,state:'Approved',approvedAt:at,approver:id};
    } else if(op==='publish') {
      if(pending?.state!=='Approved') return stop('STATE');
      after={...pending,state:'Effective',effectiveAt:at};
    } else if(op==='discard') {
      if(!pending) return stop('STATE');
      after={...pending,state:'Discarded'};
      retired=!active;
    } else {
      if(pending || !active) return stop('STATE');
      if(!text(values.reason,160)) return bad();
      after={...active,state:'Retired',endedAt:at,reason:values.reason};
      retired=true;
    }
    // Replace version objects rather than editing the sequence retained by the patrol or audit journal.
    const superseded=op==='publish' && active?{...active,state:'Superseded',endedAt:at}:null;
    const receipt={requestId,op,org,site,actor:id,by:actor.label,at,route:r.id,revision:r.revision+1,
      number:after.number,from:before?.state??null,to:after.state,superseded:superseded?.number};
    const change={key:randomUUID(),at,receipt,token,hash,after,retired};
    if(writers.has(org)) {
      if(!await writers.get(org)(change)) return stop('FULL');
    } else apply(org,change);
    return result(receipt);
  }
  function assigned(org,site,patrol) {
    const r=routes.find(r=>r.org===org && r.site===site && r.patrol===patrol);
    const run=r && runs.get(patrol);
    if(!run || run.route!==r.id) return;
    return {route:r.id,version:run.version,points:run.points};
  }
  return {handle,record,assigned,restore};
}
