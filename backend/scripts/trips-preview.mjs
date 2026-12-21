// SEC-038. Branch-scoped simulated trips, sharing the SEC-037 training fleet.
import { randomUUID } from 'node:crypto';
import { mockTelematics,telemetrySummary,provider } from './telematics-preview.mjs';
import {siteJournal,journalTarget} from './site-journal.mjs';

const company='demo-company-a';
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const sitesByBranch={north:[0,1,2],south:[3,4,5]};
const transitions={start:'Started',cancel:'Cancelled',complete:'Completed'};
const past={plan:'Trip planned',start:'Trip started',cancel:'Trip cancelled',complete:'Trip completed'};
const commands=['plan','start','complete','cancel','import','older','duplicate','timeout','retry','invalid','revoke'];

function routeSites(site,org,branch,now) {
  const ctx=site.staffing.context('ops-'+org,now);
  if(!ctx?.manager || ctx.org!==org) return [];
  const stops=[{id:0,name:(branch==='north'?'North':'South')+' fleet depot',x:16,y:68}];
  for(const p of ctx.scope) {
    if(p.org!==org || p.branch.toLowerCase()!==branch || p.row.state!=='Active') continue;
    const record=site.register.find(r=>r.org===org && r.site===p.site && !r.archived);
    if(record) stops.push({id:p.site,name:record.name,x:82,y:26});
  }
  return stops;
}

// Replay depends on the original trip state. Fleet availability can change later.
function tripActions(t) {
  if(t.state==='Planned') return ['start','cancel'];
  if(t.state!=='Started') return [];
  const choices=['complete','cancel'];
  if (t.consent && t.history.length<98) {
    if (t.revoked) choices.push('import');
    else if (t.pending) choices.push('retry','revoke');
    else {
      choices.push('import',...(t.latest?['duplicate','older']:[]));
      if (t.history.length<97) choices.push('timeout'); // Reserve room to retry.
      choices.push('invalid','revoke');
    }
  }
  return choices;
}

// Replay only local exercise inputs. Recreate simulated packets with a fresh
// process key, preserving source IDs and time without storing signing material.
function tripStore(site,org,owner,reservations) {
  const trips=new Map(),receipts=new Map(),simulate=mockTelematics();
  const reservation=plate=>owner+':'+plate;
  function project({body:b,branch,actor,by,at,requestId,sampleId}) {
    const now=Date.parse(at);
    let trip,outcome=past[b.kind];
    if(b.kind==='plan') {
      const id='TR-'+(site?org+'-':'')+String(trips.size+1).padStart(3,'0');
      if(typeof b.consent!=='boolean' || b.from===b.to || ![b.from,b.to].every(Number.isSafeInteger) ||
         reservations.has(reservation(b.plate))) throw new Error('Reservation conflict');
      trip={company:owner,branch,id,plate:b.plate,from:b.from,to:b.to,state:'Planned',version:0,history:[],
        consent:b.consent,device:'sim-'+id,events:[],nextSequence:2,health:'Awaiting feed'};
    } else {
      const prior=trips.get(b.id);
      if(!prior || prior.version!==b.version || prior.branch!==branch ||
          !tripActions(prior).includes(b.kind) || now<Date.parse(prior.history.at(-1).at) ||
          reservations.get(reservation(prior.plate))!==prior.id) throw new Error('Invalid trip sequence');
      trip={...prior,events:[...prior.events],history:[...prior.history]};
      if(Object.hasOwn(transitions,b.kind)) {
        trip.state=transitions[b.kind];
        if(b.kind==='start') trip.started=now;
        else {
          trip.pending=null;
          trip.lastPacket=null;
        }
      } else outcome=simulate(trip,b.kind,now,sampleId);
    }
    const event={requestId,id:trip.id,kind:b.kind,version:++trip.version,state:trip.state,by,actor,at,outcome};
    if(site) Object.assign(event,{org,branch});
    if(['Position imported','Older point ignored','Duplicate ignored'].includes(outcome)) {
      const point=b.kind==='duplicate'?trip.latest:trip.events.at(-1);
      Object.assign(event,{eventId:point.id,provider:point.provider,sourceAt:point.sourceAt,receivedAt:point.receivedAt});
    }
    if(site && !Object.hasOwn(past,b.kind)) {
      const point=trip.pending?.event;
      event.provider=provider;
      if(point) Object.assign(event,{eventId:point.id,sourceAt:new Date(point.time).toISOString()});
    }
    trip.history.push(event);
    return {trip,event};
  }
  function publish(change,{trip,event}) {
    if(receipts.has(change.key.toLowerCase()) || !uuid.test(change.requestId) || !uuid.test(change.key) || !uuid.test(change.sampleId) ||
       !commands.includes(change.body.kind) || (site && (change.body.org!==org || change.body.branch!==change.branch)))
      throw new Error('Invalid trip entry');
    trips.set(trip.id,trip);
    if(trip.state==='Completed' || trip.state==='Cancelled') reservations.delete(reservation(trip.plate));
    else reservations.set(reservation(trip.plate),trip.id);
    receipts.set(change.key.toLowerCase(),{signature:change.signature,receipt:event});
  }
  const append=site && siteJournal(journalTarget(site.path,'.trips-'+org+'.jsonl'),org,'trips',
    change=>publish(change,project(change)),'trip');
  async function save(change) {
    if(append) {
      if(!await append(change)) return null;
    } else publish(change,project(change));
    return receipts.get(change.key.toLowerCase()).receipt;
  }
  return {trips,receipts,save,reservation};
}

export function tripsPreview(shift,readForm,clock,fleet,reservations,site) {
  const officers=shift.fleetActors.filter(a=>a.role==='fleet_officer' && (site || a.company===company));
  const operators=officers.map(a=>({id:'operator-'+(site?a.org+'-':'')+a.branches[0],role:'operator',
    label:a.label.replace('Fleet officer','Operator'),company:a.company,org:a.org,branches:[...a.branches]}));
  shift.tripActors=[...officers,...operators];
  if(site) for(const actor of shift.tripActors) actor.scopedTrips=true;
  const assigned=new Map(shift.tripActors.map(a=>[a.id,{...a,branch:a.branches[0]}]));
  const stores=new Map();
  for(const a of officers) {
    if(!stores.has(a.company)) stores.set(a.company,tripStore(site,a.org,a.company,reservations));
  }

  return async (request,branch,json)=>{
    const requestId=randomUUID();
    const fail=(status,error)=>json(status,{requestId,error,code:({403:'UNAVAILABLE',409:'REVIEW_LATEST',
      405:'METHOD_UNAVAILABLE',413:'TOO_LARGE',503:'SAVE_UNCONFIRMED'})[status]??'INVALID_COMMAND'});
    const deny=()=>fail(403,'Trip unavailable for this role or branch.');
    const invalid=()=>fail(400,'Check the trip details.');
    const conflict=()=>fail(409,'The trip or vehicle changed. Refresh and check again.');
    const post=request.method==='POST';
    if (!post && request.method!=='GET') return fail(405,'Method unavailable.');
    const form=post && await readForm(request,1536);
    if (form?.error) return fail(form.status,form.error);
    const actor=shift.tripActors.find(a=>a.id===request.headers['x-demo-actor'] && !a.revoked &&
      a.branches.includes(branch) && ['operator','fleet_officer'].includes(a.role));
    const grant=assigned.get(actor?.id);
    if(!grant || grant.company!==actor.company || grant.branch!==branch || grant.role!==actor.role ||
        grant.org!==actor.org || !Object.hasOwn(sitesByBranch,branch)) return deny();
    const {trips,receipts,save,reservation}=stores.get(actor.company);
    const officer=actor.role==='fleet_officer';
    if (officer && !shift.fleetActors.includes(actor)) return deny();
    const now=clock(),at=new Date(now).toISOString();
    const sites=site?routeSites(site,actor.org,branch,now):
      sitesByBranch[branch].filter(i=>shift.sites[i]).map(i=>({id:i,name:shift.sites[i].name}));
    if(site && sites.length<2) return deny();
    const vehicles=fleet.list(branch,now,actor.org);
    const vehicle=plate=>vehicles.find(v=>v.plate===plate);
    const visible=t=>t?.company===actor.company && t.branch===branch &&
      [t.from,t.to].every(id=>sites.some(s=>s.id===id));
    const available=v=>v.state==='Active' && !reservations.has(reservation(v.plate));
    function actions(t) {
      if (!officer) return [];
      if (t.state==='Planned' && vehicle(t.plate)?.state!=='Active') return ['cancel'];
      return tripActions(t);
    }
    function result(receipt=null,replay=false) {
      const rows=[...trips.values()].filter(visible).reverse().map(t=>({
        id:t.id,plate:t.plate,from:t.from,to:t.to,version:t.version,state:t.state,
        consent:t.consent,history:t.history,actions:actions(t),telemetry:telemetrySummary(t,now),
        vehicleState:vehicle(t.plate)?.state,
      }));
      json(200,{requestId,shiftId:shift.shiftId,org:actor.org,branch,actor:actor.id,at,sites,rows,receipt,replay,
        vehicles:vehicles.map(v=>({...v,available:available(v),reserved:reservations.has(reservation(v.plate))}))});
    }
    if (!post) return result();
    if (!officer) return deny();
    const b=form.input,key=request.headers['idempotency-key'];
    if (!b || !uuid.test(key??'') || !commands.includes(b.kind) || !Number.isSafeInteger(b.version)) return invalid();
    const plan=b.kind==='plan';
    const fields=['shiftId',...(site?['org','branch']:[]),'kind','version',...(plan?['plate','from','to','consent']:['id'])];
    if (Object.keys(b).length!==fields.length || !fields.every(k=>Object.hasOwn(b,k))) return invalid();
    if (b.shiftId!==shift.shiftId) return conflict();
    if(site && (b.org!==actor.org || b.branch!==branch)) return deny();
    const trip=plan?null:trips.get(b.id);
    if (plan) {
      if (!vehicle(b.plate) || ![b.from,b.to].every(id=>sites.some(s=>s.id===id))) return deny();
      if (b.from===b.to || typeof b.consent!=='boolean') return invalid();
    } else if (!visible(trip)) return deny();
    const signature=JSON.stringify([actor.company,actor.id,branch,...fields.slice(1).map(k=>b[k])]);
    const prior=receipts.get(key.toLowerCase());
    if (prior) return signature===prior.signature?result(prior.receipt,true):conflict();

    if (plan) {
      const v=vehicle(b.plate);
      if (v.version!==b.version || !available(v)) return conflict();
      if (trips.size>=100) return fail(409,'Training shift trip limit reached.');
    } else if (b.version!==trip.version || reservations.get(reservation(trip.plate))!==trip.id ||
        !actions(trip).includes(b.kind) || now<Date.parse(trip.history.at(-1).at)) return conflict();
    const {shiftId,...body}=b;
    const event=await save({key,signature,body,actor:actor.id,by:actor.label,branch,at,requestId,sampleId:randomUUID()});
    if(!event) return fail(503,'Save unconfirmed. Preserve the local trip journal for review.');
    result(event);
  };
}
