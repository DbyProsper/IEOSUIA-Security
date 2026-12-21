// SEC-017. Synthetic observations only. No client coordinates or client decisions.
import {createHash,randomUUID} from 'node:crypto';
import {checkProof,deviceBlock} from './devices-preview.mjs';
import {checkZone} from './zones-preview.mjs';
import {attendancePolicy} from './privacy-preview.mjs';
import {correctionsPreview} from './corrections-preview.mjs';

const samples={
  gate:['At the gate',.3,5],outside:['Outside zone',1.6,5],mock:['Mock location',.3,5],
  poor:['Weak signal',.3,95],edge:['On the boundary',1,8],stale:['Old GPS fix',.3,5,180000],
  outlier:['Distant reading',null,8]
};
const validId=id=>typeof id==='string' && /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id);
const exact=(b,keys)=>b && Object.keys(b).length===keys.length && keys.every(k=>Object.hasOwn(b,k));
function observe(zone,sample,at,now) {
  const [label,scale,accuracy,age=0]=samples[sample];
  const north=scale===null?2500:zone.radius*scale;
  const reading={lat:zone.lat+north*180/(6371000*Math.PI),lng:zone.lng,accuracy,at:at-age};
  const check=checkZone(zone,reading,now);
  const flags=[...check.reasons];
  if(check.outside) flags.push('Outside zone');
  if(sample==='mock') flags.push('Suspected spoofing');
  return {sample,label,accuracy,fixAt:reading.at,metres:check.metres,radius:zone.radius,
    zoneVersion:zone.version,outcome:check.outcome,flags};
}

export function attendancePreview(shift,readForm,clock,handsets,groups,active,roster,effective,policies,storage) {
  const {shiftId}=shift,commands=new Map(),events=[],reviews=new Map();
  const profiles=handsets.flatMap(g=>g.actors.filter(a=>a.role==='guard'||!g.staffOwner).map(actor=>{
    const member=groups.find(c=>c.org===g.org).rows.find(r=>r.person===(g.org==='A'?'DEMO-011':'DEMO-031'));
    return {actor,g,member};
  }));
  shift.attendanceActors=profiles.map(({actor:{id,label,org,site,role},g,member})=>({
    id,org,site,role,device:g.device,member:member.id,
    label:role==='guard'?member.name+' · '+org+(g.staffOwner?' · Spare':''):label
  }));
  const writers=new Map();
  const corrections=correctionsPreview({shift,readForm,clock,profiles,groups,events,reviews,
    write:storage?(org,change)=>writers.get(org)(change):null});
  function apply(org,change){
    if(change.kind==='correction') return corrections.restore(org,change);
    const {token,digest,decision,record,actor}=change;
    const profile=profiles.find(p=>p.g.org===org && p.actor.id===actor);
    if(!profile || !token.startsWith(actor+'/') || commands.has(token)) throw Error('Attendance scope mismatch');
    if(record){
      if(record.org!==org || record.site!==profile.g.site || record.member!==profile.member.id ||
        record.actor!==actor || record.id!==decision.id || record.status!==decision.status ||
        !validId(record.sampleId) || events.some(e=>e.id===record.id)) throw Error('Invalid attendance event');
      events.push(record);
    } else {
      if(decision.actor!==actor || reviews.has(decision.target) ||
         !events.some(e=>e.org===org && e.site===profile.g.site && e.id===decision.target && e.status==='Exception'))
        throw Error('Invalid review');
      reviews.set(decision.target,decision);
    }
    commands.set(token,{digest,receipt:decision});
  }
  if(storage) for(const {org} of groups)
    writers.set(org,storage.open(org,'company',e=>apply(org,e),'attendance'));
  const handle=async(req,json)=>{
    const requestId=randomUUID(),fail=(status,code)=>json(status,{requestId,code});
    const deny=()=>fail(403,'UNAVAILABLE'),invalid=()=>fail(400,'INVALID_COMMAND'),stop=code=>fail(409,code);
    if(!['GET','POST'].includes(req.method)) return fail(405,'METHOD_UNAVAILABLE');
    const form=req.method==='POST'?await readForm(req,1536):null;
    if(form?.error) return fail(form.status,'INVALID_COMMAND');
    const id=req.headers['x-demo-actor'],profile=profiles.find(p=>p.actor.id===id);
    if(!profile) return deny();
    const {actor,g,member}=profile,{org,site,device}=g,guard=actor.role==='guard';
    const policy=policies.find(p=>p.org===org && p.site===site && p.owner===(g.staffOwner??g.owner));
    if(!policy || actor.revoked || actor.site!==site || actor.org!==org || member.org!==org ||
      (guard?id!==g.owner:actor.role!=='supervisor'||id!==g.guardian)) return deny();
    const now=clock(),context={org,site,shiftId},blocked=deviceBlock(g,now,active);
    if(guard && blocked) return fail(403,'DEVICE_'+blocked);
    const b=form?.input,key=req.headers['idempotency-key'];
    const fields=guard?['op','device','assignment','number','consentId','zoneVersion','sample','at']:['op','target','reason'];
    if(form) {
      if(!validId(key) || !exact(b,['shiftId','org','site',...fields])) return invalid();
      if(b.org!==org || b.site!==site || (guard && b.device!==device)) return deny();
      if(b.shiftId!==shiftId) return stop('SHIFT_CHANGED');
      if(guard) {
        if(!['in','out'].includes(b.op) || !validId(b.assignment) || !validId(b.consentId) ||
          !Number.isSafeInteger(b.number) || !Number.isSafeInteger(b.zoneVersion) ||
          typeof b.sample!=='string' || !Object.hasOwn(samples,b.sample) ||
          !Number.isSafeInteger(b.at) || b.at<0 || b.at>8640000000000000) return invalid();
      } else if(b.op!=='review' || !validId(b.target) || typeof b.reason!=='string' ||
        !b.reason.trim() || b.reason.length>160 || /[\x00-\x1f\x7f]/.test(b.reason)) return invalid();
    }
    if(guard && (form || g.appKey)) {
      const error=checkProof(handsets,g,req,shiftId,b??null,now);
      if(error) return fail(403,error);
    }
    const access=attendancePolicy(policy,now,context,actor,requestId);
    const zone=effective(org,site);
    const rows=events.filter(e=>e.org===org && e.site===site && e.member===member.id);
    const shifts=roster(member,site,now);
    const open=()=>rows.find(e=>e.op==='in' && e.status==='Accepted' && !corrections.applied(e.assignment) &&
      !rows.some(o=>o.assignment===e.assignment && o.op==='out' && o.status==='Accepted'));
    const closed=a=>!!corrections.applied(a.id) || rows.some(e=>e.assignment===a.id && e.op==='out' && e.status==='Accepted');
    function result(receipt=null,replay=false) {
      const session=open();
      const assignment=session?shifts.find(a=>a.id===session.assignment):
        shifts.find(a=>now>=a.start && now<a.end)??shifts.find(a=>now<a.start)??shifts.at(-1);
      const ready=assignment && !assignment.problem && !closed(assignment) &&
        now>=assignment.start && now<assignment.end;
      return json(200,{...context,actor:id,requestId,receipt,replay,now,name:member.name,blocked,
        assignment,session:session?.at,complete:assignment && closed(assignment),
        adjustment:assignment && corrections.applied(assignment.id)?.after,
        policy:guard?{version:policy.version,consent:policy.consent,days:policy.policy.days,
          consentId:access.allowed?policy.consentId:null}:undefined,
        samples:guard && ready && access.allowed && zone?Object.keys(samples).map(k=>observe(zone,k,now,now)):[],
        events:rows.slice().reverse().map(({sampleId,...e})=>({...e,review:reviews.get(e.id),
          adjustment:corrections.applied(e.assignment)?.after,
          retained:guard?policy.records.some(r=>r.id===sampleId):undefined}))});
    }
    if(!form) return result();
    const token=id+'/'+key;
    const digest=createHash('sha256').update(JSON.stringify(fields.map(k=>b[k]))).digest('hex');
    const prior=commands.get(token);
    if(prior) return prior.digest===digest?result(prior.receipt,true):stop('KEY_CONFLICT');
    let receipt,record;
    if(guard) {
      const a=shifts.find(s=>s.id===b.assignment && s.number===b.number);
      if(!a || a.problem) return stop('ASSIGNMENT_CHANGED');
      if(!access.allowed || b.consentId!==policy.consentId || b.at<policy.allowedAt) return fail(403,'NO_CONSENT');
      if(!zone || zone.version!==b.zoneVersion) return stop('ZONE_CHANGED');
      const session=open();
      if(closed(a) || (b.op==='in'?session:session?.assignment!==a.id)) return stop('SESSION_CHANGED');
      if(now<a.start || b.at<a.start || b.at>=a.end || (session && b.at<session.at)) return stop('SHIFT_TIME');
      if(rows.length>=150 || policy.records.length>=100) return stop('FULL');
      const evidence=observe(zone,b.sample,b.at,now);
      const flags=[...evidence.flags];
      if(now>=a.end) flags.push('Received after shift');
      const status=flags.length?'Exception':'Accepted';
      if(!g.appKey && g.saveDevice) {
        if(!await g.saveDevice({kind:'bind',at:now,actor:id,requestId,publicKey:req.headers['x-app-key']}))
          return fail(503,'STORAGE_UNAVAILABLE');
      } else if(!g.appKey) {
        g.appKey=req.headers['x-app-key'];
        g.version++;
      }
      const event={id:randomUUID(),...context,actor:id,member:member.id,device,post:a.post,siteName:a.siteName,
        assignment:a.id,number:a.number,op:b.op,at:b.at,received:now,status,flags,
        start:a.start,end:a.end,date:a.date,
        sampleId:access.save(evidence,b.at)};
      record=event;
      rows.push(event);
      receipt={id:event.id,status};
    } else {
      const e=rows.find(e=>e.id===b.target && e.status==='Exception');
      if(!e || e.actor===id) return deny();
      if(reviews.has(e.id) || corrections.applied(e.assignment)) return stop('REVIEWED');
      receipt={id:randomUUID(),status:'Reviewed',actor:id,target:e.id,reason:b.reason.trim(),at:now};
    }
    const change={kind:guard?'clock':'review',key:randomUUID(),at:now,requestId,actor:id,
      token,digest,decision:receipt,record};
    if(!storage) apply(org,change);
    else if(guard) {
      // The policy wrapper holds this response until both writes commit.
      policy.clockEntry=writers.get(org).prepareClock(change);
      if(!policy.clockEntry) throw Error('Attendance register full');
    } else {
      if(!await writers.get(org)(change)) return fail(503,'STORAGE_UNAVAILABLE');
    }
    return result(receipt);
  };
  handle.corrections=corrections.handle;
  // Only a current, published assignment with an accepted clock-in on this handset can scan.
  handle.patrolDuty=(g,now)=>{
    const member=profiles.find(p=>p.g===g && p.actor.id===g.owner)?.member;
    if(!member || member.org!==g.org) return;
    const rows=events.filter(e=>e.org===g.org && e.site===g.site && e.member===member.id && e.status==='Accepted');
    for(const a of roster(member,g.site,now)) {
      if(a.problem || now<a.start || now>=a.end || corrections.applied(a.id) ||
        rows.some(e=>e.assignment===a.id && e.op==='out')) continue;
      const session=rows.find(e=>e.assignment===a.id && e.number===a.number && e.op==='in' &&
        e.actor===g.owner && e.device===g.device && e.at<=now);
      if(session) return {assignment:a.id,number:a.number,start:a.start,end:a.end,clockIn:session.id,
        since:session.at,member:member.id,siteName:a.siteName};
    }
  };
  handle.timesheetSources=corrections.timesheetSources;
  return handle;
}
