import {checkProof,deviceBlock} from './devices-preview.mjs';

// The site book uses zero-based indexes. Attendance and device records use one-based sites.
export function prepareSiteBooks(shift,books,now) {
  const actors=shift.scanActors.map(a=>({...a,sites:[a.site-1],canWrite:true}));
  shift.bookActors=[];
  for(const supervisor of actors.filter(a=>a.role==='supervisor')) {
    const {site,org,sites}=supervisor;
    const guard=actors.find(a=>a.org===org && a.site===site && a.role==='guard');
    shift.bookActors.push(supervisor,guard,{id:'client-'+org,label:'Client · '+org,role:'client',org,site,sites,canWrite:false});
    const entries=books[site-1];
    function seed(actor,minutes,text,open=false) {
      entries.push(Object.freeze({id:bookNumber(site,entries),author:actor.label,role:actor.role,
        period:minutes?'previous':'current',at:new Date(now-minutes*60000).toISOString(),
        text,correctionOf:null,...(open?{handoverOf:null,handoverState:'Open'}:{})}));
    }
    seed(guard,720,'Key cabinet checked. All keys accounted for.');
    seed(supervisor,690,org==='A'?'Loading bay light is flickering. Confirm the repair on the next round.':
      'Visitor gate intercom is intermittent. Confirm the service visit.',true);
    seed(supervisor,0,'Shift opened. Radio check complete and site keys received.');
  }
}

export function bookNumber(site,entries) {
  return 'OB-'+String(site).padStart(2,'0')+'-'+String(entries.length+1).padStart(4,'0');
}

export function bookAccessError({handsets,active,duty},actor,request,shiftId,body,now) {
  if(actor.role==='client') return null;
  const g=handsets.find(d=>!d.staffOwner && d.org===actor.org && d.site===actor.site && d.device===actor.device);
  if(!g?.actors.some(a=>a.id===actor.id && a.role===actor.role && a.org===g.org && a.site===g.site && !a.revoked))
    return 'UNAVAILABLE';
  if(actor.role==='supervisor' && actor.id===g.guardian) return null;
  if(actor.role!=='guard' || actor.id!==g.owner || deviceBlock(g,now,active)) return 'DEVICE_UNAVAILABLE';
  if(!g.appKey || !duty(g,now)) return 'DUTY_REQUIRED';
  if(request.headers['x-app-key']!==g.appKey) return 'WRONG_APP';
  return checkProof(handsets,g,request,shiftId,body,now);
}

// Only server-issued references and controlled metadata may leave in an export.
export function redactedBook(entries,period) {
  return entries.filter(e=>period==='all' || e.period===period).map(e=>({
    id:e.id,at:e.at,period:e.period,role:e.role,
    action:e.correctionOf?'Correction':e.handoverState==='Resolved'?'Resolution':
      e.handoverOf?'Handover':e.handoverState?'Entry for handover':'Entry',
    related:e.correctionOf || e.handoverOf || null
  }));
}
