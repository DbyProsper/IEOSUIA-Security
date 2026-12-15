// SEC-037. This ledger exists only for the lifetime of a synthetic training shift.
import { randomUUID } from 'node:crypto';
import { sastDay } from './inspections-preview.mjs';

const company='demo-company-a';
const types=['Patrol SUV','Crew van','Utility pickup','Pool car'];
const fields={
  register:['model','licence','km','due','dueKm'],
  inspect:['outcome','expiry','photo','km'],
  service:['km','due','dueKm'],
  renew:['licence'],
  transfer:['destination'],
  hold:['reason'],release:[],retire:[],
};
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const date=s=>typeof s==='string' && /^20\d\d-\d\d-\d\d$/.test(s) &&
  Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10)===s;
const mileage=n=>Number.isSafeInteger(n) && n>=0 && n<=9999999;

function condition(row,today) {
  if (row.retired) return {state:'Retired',warnings:[]};
  const warnings=[];
  if (row.licence<today) warnings.push('Licence expired');
  if (row.outcome==='Fail') warnings.push('Failed inspection');
  else if (row.expiry && row.expiry<today) warnings.push('Inspection expired');
  const blocked=warnings.length>0;
  if (row.due<today) warnings.push('Service overdue');
  else if (row.due===today) warnings.push('Service due today');
  if (row.km>=row.dueKm) warnings.push('Service mileage reached');
  const state=row.hold || blocked?'Off service':!row.outcome?'New':warnings.length?'Service due':'Active';
  return {state,warnings};
}

function seed(now) {
  const day=offset=>sastDay(now+offset*86400000);
  const ledger=new Map();
  for (const [plate,model,branch,km,dueKm,due,expiry,licence] of [
    ['DEMO-101',types[0],'north',48620,50000,-4,18,107],
    ['DEMO-102',types[1],'north',31150,35000,41,-2,-6],
    ['DEMO-103',types[2],'north',82910,90000,82,35,170],
    ['DEMO-104',types[3],'north',25050,25000,12,14,90],
    ['DEMO-201',types[1],'south',19370,20000,0,9,58],
    ['DEMO-202',types[0],'south',52310,60000,74,41,218],
  ]) {
    const row={plate,model,company,branch,km,dueKm,due:day(due),expiry:day(expiry),licence:day(licence),
      outcome:'Pass',hold:null,retired:false,version:1};
    row.history=[{...row,kind:'register',at:new Date(now-60*86400000).toISOString(),
      by:'Training fixture',actor:'fixture',source:'Sample fleet record'}];
    ledger.set(plate,row);
  }
  return ledger;
}

export function vehiclesPreview(shift,readForm,clock,reservations=new Map()) {
  let ledger;
  const receipts=new Map();
  shift.fleetActors=[
    {id:'fleet-01',label:'Fleet officer · North',role:'fleet_officer',branches:['north'],company},
    {id:'fleet-02',label:'Fleet officer · South',role:'fleet_officer',branches:['south'],company},
    {id:'manager-01',label:'Operations manager',role:'operations_manager',branches:['north','south'],company},
  ];
  function list(branch,now) {
    ledger??=seed(now);
    return [...ledger.values()].filter(r=>r.company===company && r.branch===branch)
      .map(r=>({plate:r.plate,model:r.model,version:r.version,state:condition(r,sastDay(now)).state}));
  }
  const handle=async (request,branch,json)=>{
    const requestId=randomUUID();
    const fail=(status,error)=>json(status,{requestId,error});
    const denied=()=>fail(403,'Vehicle or action unavailable for this branch and role.');
    const invalid=()=>fail(400,'Check the registration, dates and odometer readings.');
    const conflict=()=>fail(409,'This record changed. Refresh the register before continuing.');
    const post=request.method==='POST';
    if (!post && request.method!=='GET') return fail(405,'Method unavailable.');
    const form=post && await readForm(request,2048);
    if (form?.error) return fail(form.status,form.error);
    const actor=shift.fleetActors.find(a=>a.id===request.headers['x-demo-actor'] && a.company===company &&
      ['operations_manager','fleet_officer'].includes(a.role) && a.branches.includes(branch));
    if (!actor) return denied();
    const manager=actor.role==='operations_manager';
    const now=clock(),today=sastDay(now);
    ledger??=seed(now);
    const visible=row=>row?.company===actor.company && actor.branches.includes(row.branch);
    const destinations=actor.branches.filter(id=>id!==branch);
    function actions(row) {
      if (row.retired) return [];
      if (!manager) return ['service','inspect','renew'];
      const choices=destinations.length?['transfer']:[];
      if (!row.hold) choices.push('hold');
      else if (condition({...row,hold:null},today).state==='Active') choices.push('release');
      choices.push('retire');
      return reservations.has(row.plate)?choices.filter(k=>k!=='transfer' && k!=='retire'):choices;
    }
    function result(receipt=null) {
      const rows=[...ledger.values()].filter(row=>visible(row) && row.branch===branch).map(row=>({
        ...row,...condition(row,today),actions:actions(row),reserved:reservations.has(row.plate),
        history:row.history.filter(h=>actor.branches.includes(h.branch) &&
          (!h.destination || actor.branches.includes(h.destination))),
      }));
      json(200,{requestId,shiftId:shift.shiftId,actor:actor.id,branch,today,rows,receipt,types,destinations});
    }
    if (!post) return result();
    const b=form.input,key=request.headers['idempotency-key'];
    if (!b || typeof b.kind!=='string' || !Object.hasOwn(fields,b.kind) || !uuid.test(key??'') ||
        typeof b.plate!=='string' || !/^DEMO-\d{3}$/.test(b.plate) || !Number.isSafeInteger(b.version)) return invalid();
    const keys=['shiftId','kind','plate','version',...fields[b.kind]];
    if (Object.keys(b).length!==keys.length || !keys.every(k=>Object.hasOwn(b,k))) return invalid();
    if (b.shiftId!==shift.shiftId) return conflict();
    const {kind,plate}=b;
    const row=ledger.get(plate);
    const managerial=['transfer','hold','release','retire'].includes(kind);
    if (manager!==managerial || (kind==='transfer' && !destinations.includes(b.destination))) return denied();
    if (kind!=='register' && !visible(row)) return denied();
    const signature=JSON.stringify([actor.id,branch,...keys.map(k=>b[k])]);
    const prior=receipts.get(key);
    if (prior) return visible(row) && signature===prior.signature?result(prior.receipt):conflict();

    if (kind==='register') {
      if (row) return fail(409,'Registration unavailable. Choose another demo number.');
      if (ledger.size>=100) return fail(409,'Training register is full.');
      if (b.version!==0 || !types.includes(b.model)) return invalid();
    } else {
      if (row.branch!==branch) return denied();
      if (row.version!==b.version || !actions(row).includes(kind) || row.version>=100) return conflict();
    }
    if ('km' in b && (!mileage(b.km) || b.km<(row?.km??0))) return invalid();
    if ('due' in b && (!date(b.due) || b.due<=today || !mileage(b.dueKm) || b.dueKm<=b.km)) return invalid();
    if ('licence' in b && (!date(b.licence) || b.licence<=today || b.licence<=(row?.licence??''))) return invalid();
    if (kind==='inspect' && (!['Pass','Fail'].includes(b.outcome) || typeof b.photo!=='boolean' ||
        (b.outcome==='Pass'?(!date(b.expiry) || b.expiry<=today):b.expiry!==null))) return invalid();
    if (kind==='hold' && !['Workshop repair','Awaiting parts','Inspection required'].includes(b.reason)) return invalid();

    const next=row?{...row}:{plate,model:b.model,company,branch,expiry:null,outcome:null,hold:null,retired:false,history:[]};
    if ('licence' in b) next.licence=b.licence;
    if ('km' in b) next.km=b.km;
    if ('due' in b) Object.assign(next,{due:b.due,dueKm:b.dueKm});
    if (kind==='inspect') Object.assign(next,{outcome:b.outcome,expiry:b.expiry});
    if (kind==='transfer') next.branch=b.destination;
    if (kind==='hold') next.hold=b.reason;
    if (kind==='release') next.hold=null;
    if (kind==='retire') next.retired=true;
    next.version=b.version+1;
    const source={register:'Fleet record',inspect:'Odometer · inspection',service:'Workshop record',
      renew:'Licence disc'}[kind]??'Manager decision';
    const event={...b,requestId,branch,version:next.version,actor:actor.id,by:actor.label,
      at:new Date(now).toISOString(),source,state:condition(next,today).state,
      evidence:b.photo?'SAMPLE-'+plate+'-'+next.version:undefined};
    // One current branch per plate. Commit the change and receipt together before yielding.
    next.history=[...next.history,event];
    ledger.set(plate,next);
    receipts.set(key,{signature,receipt:event});
    result(event);
  };
  return {handle,list};
}
