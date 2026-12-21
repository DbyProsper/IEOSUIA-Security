import {createHash,randomUUID} from 'node:crypto';

const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const fields={
  outgoing:['target','note','checked','sos','reviewed'],
  incoming:['checked','sos','reviewed'],
  replace:['target','reason'],
  unavailable:['target','reason']
};

// SEC-025. Keep packages and staff notes out of the general demo shift and browser snapshots.
export function siteHandovers(shift,access,siteRecords) {
  const {sos,alerts,sla,roster}=access;
  const receipts=new Map(),sites=new Map();
  const staff=shift.bookActors.filter(a=>a.canWrite);
  // A site-only reviewer can cover an incoming handover, without a handset or book permissions.
  shift.handover.relief=staff.filter(a=>a.role==='supervisor').map(({site,org,sites})=>({
    site,org,sites,id:'relief-'+org,label:'Relief supervisor · '+org,role:'relief',canWrite:true
  }));
  const profiles=[...staff,...shift.handover.relief];
  const {shiftId}=shift;

  const store=access.response;
  const stateFor=site=>{
    if(!sites.has(site)) sites.set(site,{version:0,delays:[]});
    return sites.get(site);
  };
  // Keep session validation on every command. Rebuild the review digest from
  // the actual assignment and checklist, independent of the web process ID.
  const checksum=(org,site,assignment,items)=>createHash('sha256').update(
    JSON.stringify({shiftId:store?undefined:shiftId,org,site,assignment,items})).digest('hex');
  function publish({org,location:site,key,actor,at,requestId,entry,signature,packet},records) {
    const state=stateFor(site),last=records.at(-1);
    const people=profiles.filter(p=>p.org===org && p.site===site+1 && p.sites.includes(site));
    const user=people.find(p=>p.id===actor),target=people.find(p=>p.id===entry.target);
    const recipient=last?.changes.at(-1)?.target??last?.outgoing.target;
    const valid=last && !last.incoming && last.outgoing.digest===entry.digest;
    if(!user || entry.actor!==actor || entry.commandId!==key || entry.at!==at || entry.requestId!==requestId ||
      entry.version!==state.version+1) throw new Error('Invalid handover history');
    if(entry.step==='outgoing') {
      if(!target || actor===target.id || user.role==='relief' || packet.number!==records.length+1 ||
        entry.digest!==checksum(org,site,packet.assignment,packet.items) ||
        !same(entry.checked,packet.items.map(i=>i.id)) || !same(entry.sos,packet.items.filter(i=>i.sos).map(i=>i.id)))
        throw new Error('Invalid outgoing handover');
      records.push({...packet,outgoing:entry,changes:[]});
    } else if(entry.step==='incoming' && valid && actor===recipient && actor!==last.outgoing.actor &&
        same(entry.checked,last.outgoing.checked) && same(entry.sos,last.outgoing.sos)) last.incoming=entry;
    else if(entry.step==='replace' && valid && user.role==='supervisor' && target &&
        target.id!==recipient && target.id!==last.outgoing.actor) last.changes.push({...entry,previous:recipient});
    else if(entry.step==='unavailable' && !valid && user.role==='supervisor' && target?.role==='guard') state.delays.push(entry);
    else throw new Error('Invalid handover transition');
    state.version++;
    receipts.set(org+'/'+key,{entry,signature});
  }
  store?.register('handover',e=>publish(e,siteRecords[e.location]));

  return async function handle(req,json,actor,current,command,now) {
    const {site,records}=current,{org}=actor;
    const requestId=randomUUID(),fail=(status,code)=>json(status,{requestId,code});
    const deny=()=>fail(403,'UNAVAILABLE'),bad=()=>fail(400,'INVALID_COMMAND');
    const conflict=()=>fail(409,'REVIEW_AGAIN');
    const people=profiles.filter(p=>p.org===org && p.site===site+1 && p.sites.includes(site));
    if(!people.includes(actor)) return deny();
    const guard=people.find(p=>p.role==='guard');
    const duty=roster(org).find(a=>a.site===site+1 && a.member===guard.member && a.start<=now && now<a.end);
    const assignment=duty?{id:duty.assignment,number:duty.number,start:duty.start,end:duty.end,post:duty.post,guard:guard.label}:null;
    const location=shift.sites[site].name;
    // Read the drill first so an elapsed escalation deadline is reflected in the same queue snapshot.
    const drills=sos.openAt(site,org);
    // A timer may still be queued behind this request. Settle deadlines
    // before calculating the checklist digest or accepting a signature.
    if(store) await sla.syncSite(site);
    const obligations=sla.openAt(org,site);
    const inbox=alerts.forSite?.(org,site)??alerts;
    const queue=inbox.list().filter(r=>r.site===site && r.state!=='Resolved').map(r=>({
      id:r.id,name:r.name,priority:r.priority,state:r.state,version:r.version,source:r.source,
      ...(r.response?.responder?{response:r.response.reference+' · '+r.response.responder+' · '+r.response.state.replaceAll('_',' ').toLowerCase()}:{}),
      assignee:inbox.people.find(p=>p.id===r.owner)?.label,sos:r.source.startsWith('SOS-')
    }));
    const items=[
      ...[...drills,...queue,...obligations].map(row=>({...row,site:location})),
      ...(access.desk?.outstanding(org,site)??[]),
      ...current.items.filter(i=>!i.id.startsWith('ALT-') &&
        !(store && access.desk && i.id.startsWith('INC-')))
    ];
    const digest=checksum(org,site,assignment,items);
    const state=stateFor(site),last=records.at(-1);
    const pending=last && !last.incoming && last.outgoing.digest===digest;
    const recipient=last?.changes.at(-1)?.target??last?.outgoing.target;
    const result=(receipt=null,replay=false)=>json(200,{shiftId,org,site,actor:actor.id,requestId,receipt,replay,
      staff:people.map(p=>p.label),people:people.map(({id,label,role})=>({id,label,role})),
      version:state.version,delays:state.delays,assignment,items,digest,records});
    if(!command) return result();
    const b=command.input,key=req.headers['idempotency-key'];
    if(!b || !Object.hasOwn(fields,b.step) || typeof b.step!=='string' || !uuid.test(key??'') ||
      b.commandId!==key || !Number.isSafeInteger(b.version) || typeof b.digest!=='string') return bad();
    const keys=['shiftId','site','actor','step','commandId','version','digest',...fields[b.step]];
    if(!same(Object.keys(b).sort(),keys.sort())) return bad();
    if(b.actor!==actor.id || b.site!==site) return deny();
    if(b.shiftId!==shiftId) return conflict();
    const signature=JSON.stringify([org,...keys.map(k=>b[k])]);
    const saved=receipts.get(org+'/'+key);
    if(saved) return saved.signature===signature?result(saved.entry,true):conflict();
    if(store?.used(org,key)) return conflict();
    let packet;
    if(b.version!==state.version || b.digest!==digest || state.version>=500) return conflict();

    const target=people.find(p=>p.id===b.target);
    const entry={step:b.step,actor:actor.id,at:new Date(now).toISOString(),requestId,commandId:key,
      version:state.version+1,digest};
    if(b.step==='replace' || b.step==='unavailable') {
      if(actor.role!=='supervisor' || !target) return deny();
      if(typeof b.reason!=='string' || !b.reason.trim() || b.reason.length>180 || /[\x00-\x1f\x7f]/.test(b.reason)) return bad();
      Object.assign(entry,{reason:b.reason.trim(),target:target.id});
      if(b.step==='replace') {
        if(!pending || target.id===recipient || target.id===last.outgoing.actor) return conflict();
      } else {
        if(pending || target.role!=='guard' || state.delays.at(-1)?.version===state.version) return conflict();
      }
    } else {
      if(b.reviewed!==true || !same(b.checked,items.map(i=>i.id)) ||
         !same(b.sos,items.filter(i=>i.sos).map(i=>i.id))) return bad();
      if(!assignment) return conflict();
      entry.checked=b.checked;
      entry.sos=b.sos;
      if(b.step==='outgoing') {
        if(actor.role==='relief' || !target || target.id===actor.id) return deny();
        if(pending) return conflict();
        if(typeof b.note!=='string' || b.note.length>500 || /[\x00-\x09\x0b-\x1f\x7f]/.test(b.note)) return bad();
        entry.target=target.id;
        packet=structuredClone({number:records.length+1,items,assignment,note:b.note.trim()});
      } else {
        if(!pending) return conflict();
        if(actor.id===last.outgoing.actor || actor.id!==recipient) return deny();
      }
    }
    const event={kind:'handover',org,location:site,key,actor:actor.id,requestId,at:entry.at,entry,signature,packet};
    if(store) {
      if(!await store.save(org,event)) return fail(409,'DEMO_FULL');
    } else publish(event,records);
    return result(entry);
  };
}
