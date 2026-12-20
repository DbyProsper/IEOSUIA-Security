// SEC-038. Branch-scoped simulated trips, sharing the SEC-037 training fleet.
import { randomUUID } from 'node:crypto';
import { mockTelematics,telemetrySummary } from './telematics-preview.mjs';

const company='demo-company-a';
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const sitesByBranch={north:[0,1,2],south:[3,4,5]};
const transitions={start:'Started',cancel:'Cancelled',complete:'Completed'};
const past={plan:'Trip planned',start:'Trip started',cancel:'Trip cancelled',complete:'Trip completed'};
const commands=['plan','start','complete','cancel','import','older','duplicate','timeout','retry','invalid','revoke'];

export function tripsPreview(shift,readForm,clock,fleet,reservations) {
  const trips=new Map(),receipts=new Map(),simulate=mockTelematics();
  const operators=Object.keys(sitesByBranch).map(branch=>({id:'operator-'+branch,role:'operator',
    label:'Operator · '+(branch==='north'?'North':'South'),company,branches:[branch]}));
  shift.tripActors=[...shift.fleetActors.filter(a=>a.role==='fleet_officer' && a.company===company),...operators];

  return async (request,branch,json)=>{
    const requestId=randomUUID();
    const fail=(status,error)=>json(status,{requestId,error});
    const deny=()=>fail(403,'Trip unavailable for this role or branch.');
    const invalid=()=>fail(400,'Check the trip details.');
    const conflict=()=>fail(409,'The trip or vehicle changed. Refresh and check again.');
    const post=request.method==='POST';
    if (!post && request.method!=='GET') return fail(405,'Method unavailable.');
    const form=post && await readForm(request,1536);
    if (form?.error) return fail(form.status,form.error);
    const actor=shift.tripActors.find(a=>a.id===request.headers['x-demo-actor'] && a.company===company &&
      a.branches.includes(branch) && ['operator','fleet_officer'].includes(a.role));
    if (!actor || !Object.hasOwn(sitesByBranch,branch)) return deny();
    const officer=actor.role==='fleet_officer';
    if (officer && !shift.fleetActors.includes(actor)) return deny();
    const now=clock(),at=new Date(now).toISOString();
    const sites=sitesByBranch[branch].filter(i=>shift.sites[i]).map(i=>({id:i,name:shift.sites[i].name}));
    const vehicles=fleet.list(branch,now);
    const vehicle=plate=>vehicles.find(v=>v.plate===plate);
    const visible=t=>t?.company===actor.company && t.branch===branch;
    const available=v=>v.state==='Active' && !reservations.has(v.plate);
    function actions(t) {
      if (!officer) return [];
      if (t.state==='Planned') return vehicle(t.plate)?.state==='Active'?['start','cancel']:['cancel'];
      if (t.state!=='Started') return [];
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
    function result(receipt=null) {
      const rows=[...trips.values()].filter(visible).reverse().map(t=>({
        id:t.id,plate:t.plate,from:t.from,to:t.to,version:t.version,state:t.state,
        consent:t.consent,history:t.history,actions:actions(t),telemetry:telemetrySummary(t,now),
        vehicleState:vehicle(t.plate)?.state,
      }));
      json(200,{requestId,shiftId:shift.shiftId,branch,actor:actor.id,at,sites,rows,receipt,
        vehicles:vehicles.map(v=>({...v,available:available(v),reserved:reservations.has(v.plate)}))});
    }
    if (!post) return result();
    if (!officer) return deny();
    const b=form.input,key=request.headers['idempotency-key'];
    if (!b || !uuid.test(key??'') || !commands.includes(b.kind) || !Number.isSafeInteger(b.version)) return invalid();
    const plan=b.kind==='plan';
    const fields=['shiftId','kind','version',...(plan?['plate','from','to','consent']:['id'])];
    if (Object.keys(b).length!==fields.length || !fields.every(k=>Object.hasOwn(b,k))) return invalid();
    if (b.shiftId!==shift.shiftId) return conflict();
    let trip=plan?null:trips.get(b.id);
    if (plan) {
      if (!vehicle(b.plate) || ![b.from,b.to].every(id=>sites.some(s=>s.id===id))) return deny();
      if (b.from===b.to || typeof b.consent!=='boolean') return invalid();
    } else if (!visible(trip)) return deny();
    const signature=JSON.stringify([company,actor.id,branch,...fields.map(k=>b[k])]);
    const prior=receipts.get(key);
    if (prior) return signature===prior.signature?result(prior.receipt):conflict();

    let outcome=past[b.kind];
    if (plan) {
      const v=vehicle(b.plate);
      if (v.version!==b.version || !available(v)) return conflict();
      if (trips.size>=100) return fail(409,'Training shift trip limit reached.');
      const id='TR-'+String(trips.size+1).padStart(3,'0');
      trip={company,branch,id,plate:v.plate,from:b.from,to:b.to,state:'Planned',version:0,history:[],
        consent:b.consent,device:'sim-'+id,events:[],nextSequence:2,health:'Awaiting feed'};
      trips.set(id,trip);
      reservations.set(v.plate,id);
    } else {
      if (b.version!==trip.version || reservations.get(trip.plate)!==trip.id ||
          !actions(trip).includes(b.kind)) return conflict();
      if (Object.hasOwn(transitions,b.kind)) {
        trip.state=transitions[b.kind];
        if (b.kind==='start') trip.started=now;
        else {
          reservations.delete(trip.plate);
          trip.pending=null;
          trip.lastPacket=null;
        }
      } else outcome=simulate(trip,b.kind,now);
    }
    const event={requestId,id:trip.id,kind:b.kind,version:++trip.version,state:trip.state,
      by:actor.label,actor:actor.id,at,outcome};
    if (['Position imported','Older point ignored','Duplicate ignored'].includes(outcome)) {
      const point=b.kind==='duplicate'?trip.latest:trip.events.at(-1);
      Object.assign(event,{eventId:point.id,provider:point.provider,sourceAt:point.sourceAt,receivedAt:point.receivedAt});
    }
    // Reservation check, transition and receipt happen in one synchronous turn.
    trip.history.push(event);
    receipts.set(key,{signature,receipt:event});
    result(event);
  };
}
