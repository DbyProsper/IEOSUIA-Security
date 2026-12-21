// SEC-037. The site preview keeps one synthetic fleet journal per company.
import { randomUUID } from 'node:crypto';
import { sastDay } from './inspections-preview.mjs';
import {siteJournal,journalTarget} from './site-journal.mjs';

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

function seed(now,org) {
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
    if(org==='B' && branch!=='north') continue;
    const row={plate:org==='B'?plate.replace('DEMO-1','DEMO-3'):plate,model,company:org==='B'?'demo-company-b':company,
      branch,km,dueKm,due:day(due),expiry:day(expiry),licence:day(licence),
      outcome:'Pass',hold:null,retired:false,version:1};
    row.history=[{...row,kind:'register',at:new Date(now-60*86400000).toISOString(),
      by:'Training fixture',actor:'fixture',source:'Sample fleet record'}];
    ledger.set(row.plate,row);
  }
  return ledger;
}

// Check dates against the original SAST day, even when replaying an older service.
function validDetails(row,b,today) {
  const {kind}=b;
  if(!fields[kind].every(k=>Object.hasOwn(b,k))) return false;
  if(Object.values(fields).flat().some(k=>Object.hasOwn(b,k) && !fields[kind].includes(k))) return false;
  if(kind==='register' && !types.includes(b.model)) return false;
  if ('km' in b && (!mileage(b.km) || b.km<(row?.km??0))) return false;
  if ('due' in b && (!date(b.due) || b.due<=today || !mileage(b.dueKm) || b.dueKm<=b.km)) return false;
  if ('licence' in b && (!date(b.licence) || b.licence<=today || b.licence<=(row?.licence??''))) return false;
  if (kind==='inspect' && (!['Pass','Fail'].includes(b.outcome) || typeof b.photo!=='boolean' ||
      (b.outcome==='Pass'?(!date(b.expiry) || b.expiry<=today):b.expiry!==null))) return false;
  if (kind==='hold' && !['Workshop repair','Awaiting parts','Inspection required'].includes(b.reason)) return false;
  return true;
}

function project(row,b,branch,owner) {
  const next=row?{...row}:{plate:b.plate,model:b.model,company:owner,branch,expiry:null,outcome:null,hold:null,retired:false,history:[]};
  if ('licence' in b) next.licence=b.licence;
  if ('km' in b) next.km=b.km;
  if ('due' in b) Object.assign(next,{due:b.due,dueKm:b.dueKm});
  if (b.kind==='inspect') Object.assign(next,{outcome:b.outcome,expiry:b.expiry});
  if (b.kind==='transfer') next.branch=b.destination;
  if (b.kind==='hold') next.hold=b.reason;
  if (b.kind==='release') next.hold=null;
  if (b.kind==='retire') next.retired=true;
  next.version=(row?.version??0)+1;
  return next;
}

// Keep the branch move, history and replayable receipt in one append.
function fleetStore(org,path,now) {
  let ledger;
  const receipts=new Map();
  function apply({at,kind,key,signature,receipt:h}) {
    if(kind==='seed' && !ledger) {
      ledger=seed(Date.parse(at),org);
      return;
    }
    const row=ledger.get(h.plate);
    if(kind!=='change' || h.at!==at || h.org!==org || !uuid.test(key) || receipts.has(key.toLowerCase()) ||
        !Object.hasOwn(fields,h.kind) || (h.kind==='register')!==!row || row?.retired ||
        !uuid.test(h.requestId) || !validDetails(row,h,sastDay(Date.parse(at))) ||
        (row && row.branch!==h.branch) || h.version!==(row?.version??0)+1) throw new Error('Invalid fleet entry');
    const next=project(row,h,h.branch,org==='B'?'demo-company-b':company);
    const evidence=h.photo?'SAMPLE-'+(org?org+'-':'')+h.plate+'-'+h.version:undefined;
    if(h.evidence!==evidence || h.state!==condition(next,sastDay(Date.parse(at))).state)
      throw new Error('Inconsistent fleet receipt');
    next.history=[...next.history,h];
    ledger.set(h.plate,next);
    receipts.set(key.toLowerCase(),{signature,receipt:h});
  }
  const save=path?siteJournal(journalTarget(path,'.fleet-'+org+'.jsonl'),org,'fleet',apply,'vehicle'):
    change=>{apply(change);return true;};
  if(!ledger && !save({kind:'seed',at:new Date(now).toISOString()})) throw new Error('Fleet initialisation failed');
  return {ledger,receipts,save};
}

export function vehiclesPreview(shift,readForm,clock,reservations=new Map(),site) {
  shift.fleetActors=[
    {id:'fleet-01',label:'Fleet officer · North',role:'fleet_officer',branches:['north'],company},
    {id:'fleet-02',label:'Fleet officer · South',role:'fleet_officer',branches:['south'],company},
    {id:'manager-01',label:'Operations manager',role:'operations_manager',branches:['north','south'],company},
  ];
  const stores=new Map();
  if(site) {
    if(!site.path) throw new Error('A local vehicle journal path is required');
    for(const actor of shift.fleetActors) {
      actor.org='A';
      actor.label=actor.label.replace(' · ',' · A · ');
      if(actor.role==='operations_manager') Object.assign(actor,{id:'ops-A',label:'Operations manager · A'});
    }
    const other={org:'B',company:'demo-company-b',branches:['north']};
    shift.fleetActors.push({...other,id:'fleet-B-north',label:'Fleet officer · B · North',role:'fleet_officer'},
      {...other,id:'ops-B',label:'Operations manager · B',role:'operations_manager'});
    for(const org of ['A','B']) stores.set(org,fleetStore(org,site.path,clock()));
  }
  const assigned=new Map(shift.fleetActors.map(a=>[a.id,{...a,branches:[...a.branches]}]));
  function fleet(org,now) {
    if(!site && !stores.has(undefined)) stores.set(undefined,fleetStore(undefined,null,now));
    return stores.get(org);
  }
  function branchesFor(actor,now) {
    if(!site) return actor.branches;
    const context=site.staffing.context('ops-'+actor.org,now);
    if(!context?.manager || context.org!==actor.org) return [];
    return actor.branches.filter(branch=>context.scope.some(p=>p.org===actor.org &&
      p.row.state==='Active' && p.branch.toLowerCase()===branch));
  }
  function list(branch,now,org='A') {
    if(site && !branchesFor({org,branches:[branch]},now).length) return [];
    const {ledger}=fleet(site?org:undefined,now);
    return [...ledger.values()].filter(r=>r.branch===branch)
      .map(r=>({plate:r.plate,model:r.model,version:r.version,state:condition(r,sastDay(now)).state}));
  }
  const handle=async (request,branch,json)=>{
    const requestId=randomUUID();
    const fail=(status,error)=>json(status,{requestId,error,code:({403:'UNAVAILABLE',409:'REVIEW_LATEST',
      405:'METHOD_UNAVAILABLE',413:'TOO_LARGE',503:'SAVE_UNCONFIRMED'})[status]??'INVALID_COMMAND'});
    const denied=()=>fail(403,'Vehicle or action unavailable for this branch and role.');
    const invalid=()=>fail(400,'Check the registration, dates and odometer readings.');
    const conflict=()=>fail(409,'This record changed. Refresh the register before continuing.');
    const post=request.method==='POST';
    if (!post && request.method!=='GET') return fail(405,'Method unavailable.');
    const form=post && await readForm(request,2048);
    if (form?.error) return fail(form.status,form.error);
    const actor=shift.fleetActors.find(a=>a.id===request.headers['x-demo-actor'] && !a.revoked &&
      ['operations_manager','fleet_officer'].includes(a.role) && a.branches.includes(branch));
    const grant=assigned.get(actor?.id);
    if (!grant || actor.company!==grant.company || actor.org!==grant.org || actor.role!==grant.role ||
        actor.branches.some(b=>!grant.branches.includes(b))) return denied();
    const manager=actor.role==='operations_manager';
    const now=clock(),today=sastDay(now);
    const branches=branchesFor(actor,now);
    if(!branches.includes(branch)) return denied();
    const {ledger,receipts,save}=fleet(actor.org,now);
    const visible=row=>row?.company===actor.company && branches.includes(row.branch);
    const destinations=branches.filter(id=>id!==branch);
    const reserved=row=>reservations.has(actor.company+':'+row.plate);
    function actions(row) {
      if (row.retired) return [];
      if (!manager) return ['service','inspect','renew'];
      const choices=destinations.length?['transfer']:[];
      if (!row.hold) choices.push('hold');
      else if (condition({...row,hold:null},today).state==='Active') choices.push('release');
      choices.push('retire');
      return reserved(row)?choices.filter(k=>k!=='transfer' && k!=='retire'):choices;
    }
    function result(receipt=null,replay=false) {
      const rows=[...ledger.values()].filter(row=>visible(row) && row.branch===branch).map(row=>({
        ...row,...condition(row,today),actions:actions(row),reserved:reserved(row),
        history:row.history.filter(h=>branches.includes(h.branch) &&
          (!h.destination || branches.includes(h.destination))),
      }));
      json(200,{requestId,shiftId:shift.shiftId,actor:actor.id,org:actor.org,branch,today,rows,receipt,replay,types,destinations});
    }
    if (!post) return result();
    const b=form.input,key=request.headers['idempotency-key'];
    if (!b || typeof b.kind!=='string' || !Object.hasOwn(fields,b.kind) || !uuid.test(key??'') ||
        typeof b.plate!=='string' || !/^DEMO-\d{3}$/.test(b.plate) || !Number.isSafeInteger(b.version)) return invalid();
    const keys=['shiftId',...(site?['org','branch']:[]),'kind','plate','version',...fields[b.kind]];
    if (Object.keys(b).length!==keys.length || !keys.every(k=>Object.hasOwn(b,k))) return invalid();
    if (b.shiftId!==shift.shiftId) return conflict();
    if (site && (b.org!==actor.org || b.branch!==branch)) return denied();
    const {kind,plate}=b;
    const row=ledger.get(plate);
    const managerial=['transfer','hold','release','retire'].includes(kind);
    if (manager!==managerial || (kind==='transfer' && !destinations.includes(b.destination))) return denied();
    if (kind!=='register' && !visible(row)) return denied();
    const signature=JSON.stringify([actor.id,branch,...keys.slice(1).map(k=>b[k])]);
    const prior=receipts.get(key.toLowerCase());
    if (prior) return visible(row) && signature===prior.signature?result(prior.receipt,true):conflict();

    if (kind==='register') {
      if (row) return fail(409,'Registration unavailable. Choose another demo number.');
      if (ledger.size>=100) return fail(409,'Training register is full.');
      if (b.version!==0) return invalid();
    } else {
      if (row.branch!==branch) return denied();
      if (row.version!==b.version || !actions(row).includes(kind) || row.version>=100) return conflict();
    }
    if(!validDetails(row,b,today)) return invalid();

    const next=project(row,b,branch,actor.company);
    const source={register:'Fleet record',inspect:'Odometer · inspection',service:'Workshop record',
      renew:'Licence disc'}[kind]??'Manager decision';
    const event={...b,requestId,branch,version:next.version,actor:actor.id,by:actor.label,
      at:new Date(now).toISOString(),source,state:condition(next,today).state,
      evidence:b.photo?'SAMPLE-'+(site?actor.org+'-':'')+plate+'-'+next.version:undefined};
    if(!await save({kind:'change',at:event.at,key,signature,receipt:event}))
      return fail(503,'Save unconfirmed. Preserve the local vehicle journal for review.');
    result(event);
  };
  return {handle,list};
}
