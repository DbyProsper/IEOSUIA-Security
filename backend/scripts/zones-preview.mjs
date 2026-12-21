// SEC-010. Fixed fictional references, unrelated to the percentage pins used by Demo Atlas.
import {randomUUID} from 'node:crypto';

export const anchors=new Map([[1,{lat:-26.201,lng:28.042}],[2,{lat:-26.174,lng:28.018}],[4,{lat:-26.183,lng:28.053}]]);
const samples={near:[35,5,5],edge:[100,5,5],far:[160,8,5],poor:[35,95,5],stale:[35,5,180],outlier:[2500,5,5]};
const radians=Math.PI/180,earth=6371000;
const exact=(v,fields)=>v && typeof v==='object' && !Array.isArray(v) &&
  Object.keys(v).length===fields.length && fields.every(k=>Object.hasOwn(v,k));
const point=p=>Number.isFinite(p?.lat) && Math.abs(p.lat)<=90 && Number.isFinite(p.lng) && Math.abs(p.lng)<=180;
const keyPattern=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function distance(a,b) {
  const sin2=deg=>Math.sin(deg*radians/2)**2;
  const h=sin2(b.lat-a.lat)+Math.cos(a.lat*radians)*Math.cos(b.lat*radians)*sin2(b.lng-a.lng);
  return 2*earth*Math.asin(Math.sqrt(Math.min(1,h)));
}

export function checkZone(zone,reading,now) {
  if(!point(zone) || !Number.isInteger(zone.radius) || zone.radius<10 || zone.radius>300 ||
    !point(reading) || !Number.isFinite(reading.accuracy) || reading.accuracy<=0 ||
    !Number.isSafeInteger(reading.at) || reading.at<0 || !Number.isSafeInteger(now)) return null;
  const metres=distance(zone,reading),delta=metres-zone.radius;
  const reasons=[];
  if(reading.at>now || now-reading.at>=120000) reasons.push('Stale or future time');
  if(reading.accuracy>50) reasons.push('Poor accuracy');
  if(metres>1000) reasons.push('Possible outlier');
  if(Math.abs(delta)<=reading.accuracy) reasons.push('Accuracy overlaps boundary');
  // Keep outside flags even when a second reason makes the reading uncertain.
  const outside=delta>1e-6;
  return {metres:Math.round(metres*100)/100,outside,reasons,
    outcome:outside?'Outside zone':reasons.length?'Uncertain':'Inside zone'};
}

export function zonesPreview(shift,readForm,clock,register,managers,atlas,storage) {
  const actors=[...managers,...managers.map(a=>({id:'zone-supervisor-'+a.org,label:'Supervisor · '+a.org,
    org:a.org,role:'supervisor',sites:[...a.sites]}))];
  shift.zoneActors=actors.map(({id,label})=>({id,label}));
  const rows=register.filter(r=>anchors.has(r.site)).map(r=>{
    const anchor=anchors.get(r.site);
    return {site:r.site,org:r.org,anchor,revision:1,version:1,draft:null,
      active:{...anchor,radius:100,version:1,state:'Effective',author:'Demo fixture'},history:[]};
  });
  const commands=new Map(),writers=new Map();
  const readingFor=(anchor,sample,at)=>{
    const [north,accuracy,age]=samples[sample];
    return {lat:anchor.lat+north/(earth*radians),lng:anchor.lng,at:at-age*1000,accuracy};
  };
  function apply(org,{receipt,token,fingerprint,version}) {
    const row=rows.find(s=>s.org===org && s.site===receipt.site);
    if(!row || receipt.org!==org || receipt.revision!==row.revision+1 || commands.has(token))
      throw new Error('Invalid geofence history');
    // Only a fixture name and result are journalled. Rebuild the demo plot on read.
    const check=receipt.check;
    if(check) receipt={...receipt,check:{...check,reading:readingFor(row.anchor,check.sample,receipt.at)}};
    Object.assign(row,receipt.after,{revision:receipt.revision,version});
    row.history.push(receipt);
    commands.set(token,{fingerprint,receipt});
    return receipt;
  }
  if(storage) for(const org of ['A','B'])
    writers.set(org,storage.open(org,'company',e=>apply(org,e),'zones'));
  const handle=async (req,json)=>{
    const requestId=randomUUID();
    const fail=(status,code)=>json(status,{code,requestId});
    const deny=()=>fail(403,'UNAVAILABLE'),invalid=()=>fail(400,'INVALID_COMMAND'),conflict=code=>fail(409,code);
    if(!['GET','POST'].includes(req.method)) return fail(405,'METHOD_UNAVAILABLE');
    const form=req.method==='POST'?await readForm(req,1024):null;
    if(form?.error) return fail(form.status,'INVALID_COMMAND');
    const actor=actors.find(a=>a.id===req.headers['x-demo-actor']);
    if(!actor || actor.revoked || actor.onDuty===false || !['operations_manager','supervisor'].includes(actor.role)) return deny();
    const {id,org,role}=actor,now=clock();
    const site=r=>register.find(s=>s.site===r.site && s.org===org && !s.archived);
    const provider=r=>atlas.rows.find(s=>s.id===r.site && s.org===org);
    const scope=rows.filter(r=>r.org===org && actor.sites.includes(r.site) && site(r) && provider(r));
    function project(r) {
      const p=provider(r),base={site:r.site,name:site(r).name,revision:r.revision,consent:p.consent};
      if(!p.consent) return base;
      return {...base,anchor:r.anchor,active:r.active,draft:r.draft,
        mapAvailable:p.configured && p.outcome==='READY' && p.cache?.body.tilesAt>now-86400000,
        history:r.history.slice().reverse()};
    }
    const result=(receipt=null,replay=false)=>json(200,{requestId,actor:id,org,role,shiftId:shift.shiftId,
      sites:scope.map(project),receipt,replay});
    if(!form) return result();
    const body=form.input,key=req.headers['idempotency-key'];
    if(!exact(body,['op','org','site','revision','shiftId','values']) || !keyPattern.test(key??'') ||
       !Number.isSafeInteger(body.site) || !Number.isSafeInteger(body.revision)) return invalid();
    const {op,values:v,revision}=body;
    const row=scope.find(s=>s.site===body.site),r=row && {...row};
    if(body.org!==org || !r || !provider(r).consent) return deny();
    if(!['save','verify','publish','discard','retire','check'].includes(op)) return invalid();
    if(op!=='check' && (op==='verify')!==(role==='supervisor')) return deny();
    if(!storage && body.shiftId!==shift.shiftId) return conflict('SHIFT_CHANGED');
    if(op==='save') {
      if(!exact(v,['lat','lng','radius']) || !point(v) || distance(r.anchor,v)>200 ||
         !Number.isInteger(v.radius) || v.radius<10 || v.radius>300) return fail(400,'GEOMETRY');
    } else if(op==='check') {
      if(!exact(v,['sample']) || typeof v.sample!=='string' || !Object.hasOwn(samples,v.sample)) return invalid();
    } else if(v!==null) return invalid();
    const token=[org,id,key].join('/');
    const fingerprint=JSON.stringify([body.shiftId,r.site,revision,op,v?.lat,v?.lng,v?.radius,v?.sample]);
    const previous=commands.get(token);
    if(previous) return previous.fingerprint===fingerprint?result(previous.receipt,true):conflict('KEY_CONFLICT');
    if(body.shiftId!==shift.shiftId) return conflict('SHIFT_CHANGED');
    if(r.revision!==revision) return conflict('STALE');
    if(r.history.length>=150) return conflict('FULL');
    const snapshot=()=>({active:r.active,draft:r.draft});
    const before=snapshot();
    let check=null,retired=null;
    if(op==='check') {
      if(!r.active) return conflict('NO_ZONE');
      const reading=readingFor(r.anchor,v.sample,now);
      const decision=checkZone(r.active,reading,now);
      if(!decision) return invalid();
      check={...decision,sample:v.sample,version:r.active.version};
    } else if(op==='save') {
      if(r.draft?.state==='Verified') return conflict('TRANSITION');
      r.draft={...v,state:'Draft',version:++r.version,author:id};
    } else if(op==='verify') {
      if(r.draft?.state!=='Draft' || r.draft.author===id) return conflict('TRANSITION');
      r.draft={...r.draft,state:'Verified',verifiedBy:id};
    } else if(op==='discard') {
      if(!r.draft) return conflict('TRANSITION');
      r.draft=null;
    } else {
      if(op==='publish'?r.draft?.state!=='Verified':!r.active || r.draft) return conflict('TRANSITION');
      if(r.active) retired={...r.active,state:'Retired'};
      r.active=op==='publish'?{...r.draft,state:'Effective'}:null;
      r.draft=null;
    }
    const receipt={requestId,op,actor:id,by:actor.label,at:now,org,site:r.site,revision:++r.revision,
      before,after:snapshot(),retired,check};
    const change={key:requestId,at:now,receipt,token,fingerprint,version:r.version};
    if(!storage) return result(apply(org,change));
    if(!await writers.get(org)(change)) return fail(503,'STORAGE_UNAVAILABLE');
    return result(commands.get(token).receipt);
  };
  handle.effective=(org,site)=>{
    if(!register.some(s=>s.org===org && s.site===site && !s.archived) ||
      !atlas.rows.some(s=>s.org===org && s.id===site && s.consent)) return null;
    return rows.find(r=>r.org===org && r.site===site)?.active;
  };
  return handle;
}
