// SEC-036. Synthetic, unregulated items only. The server owns all serials and timestamps.
import { createHash,randomUUID } from 'node:crypto';
import { eligible } from './staff-preview.mjs';
import {siteJournal,journalTarget} from './site-journal.mjs';

const company='demo-company-a';
const catalog=['Handheld radio','Rechargeable torch','Field tablet','Reflective vest','Power bank'];
const conditions=['Good','Damaged'];
const commands={
  issue:  {role:'logistics',from:['Available','Returned'],to:'Issued',title:'Issue equipment',field:'guard'},
  accept: {role:'guard',from:['Issued'],to:'On loan',title:'Accept equipment'},
  return: {role:'guard',from:['On loan','Damage reported'],to:'Return pending',title:'Sign return',field:'condition'},
  damage: {role:'guard',from:['On loan'],to:'Damage reported',title:'Report damage',field:'reason',
    choices:['Cracked casing','Missing part','Water damage','Fault reported']},
  loss:   {role:'guard',from:['On loan','Damage reported'],to:'Lost',title:'Report loss',field:'reason',
    choices:['Missing at shift end','Missing during shift','Reported stolen']},
  receive:{role:'logistics',from:['Return pending'],title:'Receive return',field:'condition'},
  recover:{role:'logistics',from:['Lost'],title:'Record recovery',field:'condition'},
  resolve:{role:'supervisor',from:['Disputed'],title:'Resolve dispute',field:'condition'},
};
const statusFor=condition=>condition==='Damaged'?'Damaged':'Returned';
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

// Only the seeded demo identities have stable IDs across training shifts.
function siteRoster(shift,{staffGroups,staffing,postRows}) {
  const members=staffGroups.flatMap(g=>g.rows.filter(eligible).map(r=>({
    org:g.org,id:r.id,person:r.person,label:r.name
  })));
  return now=>{
    const actors=[];
    function add(id,label,role,org,scope) {
      const sites=scope.filter(p=>p.org===org && p.row.state==='Active' && postRows.includes(p.row))
        .map(p=>p.site-1);
      if(sites.length) actors.push({id,label,role,company:org,sites});
    }
    for(const {org,rows} of staffGroups) {
      const operations=staffing.context('ops-'+org,now);
      if(operations?.org===org && operations.manager)
        add('logistics-'+org,'Logistics · '+org,'logistics',org,operations.scope);
      for(const m of members.filter(member=>member.org===org)) {
        const guard=rows.find(r=>r.id===m.id && r.person===m.person && r.org===org);
        const ctx=eligible(guard) && staffing.guardContext(guard,now);
        if(ctx) add(ctx.id,m.label,'guard',org,ctx.scope);
      }
    }
    for(const {id} of shift.staffingActors) {
      const ctx=staffing.context(id,now);
      if(ctx?.role==='supervisor') add(id,ctx.actor.label,ctx.role,ctx.org,ctx.scope);
    }
    return actors;
  };
}

function outcome(row,kind,condition) {
  if(kind==='receive' && row.declared!==condition) return 'Disputed';
  return commands[kind].to??statusFor(condition);
}

export function equipmentPreview(shift,readForm,clock,scope) {
  const sites=shift.sites.map((_,i)=>i);
  const ledger=new Map(), receipts=new Map();
  const profiles=[
    {id:'logistics-01',label:'Logistics 01',role:'logistics',sites,company},
    ...sites.map(site=>({id:'relief-'+(site+1),label:'Relief guard '+(site+1),role:'guard',sites:[site],company})),
    {id:'logistics-02',label:'Logistics 02',role:'logistics',sites,company:'demo-company-b'},
  ];
  // Resolve the shared demo roster again for each request, including replays.
  const currentRoster=scope && siteRoster(shift,scope);
  function roster() {
    if(scope) return currentRoster(clock());
    return [profiles[0],...shift.bookActors.filter(p=>p.canWrite && ['guard-01','guard-02','supervisor-01'].includes(p.id))
      .map(p=>({...p,company,role:p.id.startsWith('guard')?'guard':'supervisor'})),...profiles.slice(1)];
  }
  shift.equipmentActors=roster().filter(p=>scope || p.company===company)
    .map(({id,label,role,sites,company})=>({id,label,role,sites,...(scope?{org:company}:{})}));
  const stores=new Map();
  const locations=scope?scope.postRows.map(r=>({site:r.site-1,org:r.org})):sites.map(site=>({site,org:company}));
  function apply({key,signature,event}) {
    const row=ledger.get(event.serial);
    const next={...row,version:event.version,state:event.state,loan:event.loan,holder:event.holder,
      history:[...row.history,event]};
    if(event.kind==='issue') next.declared=null;
    if(event.kind==='return') next.declared=event.condition;
    ledger.set(row.serial,next);
    receipts.set(scope?key.toLowerCase():key,{signature,receipt:event});
  }
  for (const {site,org} of locations) {
    catalog.forEach((name,i)=>{
      const serial='EQ-'+(scope?org+'-':'')+(site+1)+'0'+(i+1);
      ledger.set(serial,{serial,name,company:org,site,state:'Available',version:0,loan:0,holder:null,history:[]});
    });
    if(!scope) continue;
    if(!scope.path) throw new Error('Equipment journal path required');
    const restore=change=>{
      const {event:h,key,signature,at}=change,row=ledger.get(h.serial);
      const step=Object.hasOwn(commands,h.kind) && commands[h.kind];
      if(!step || !row || row.site!==site || row.company!==org || h.org!==org || h.site!==site ||
          !uuid.test(key) || receipts.has(key.toLowerCase()) || !uuid.test(h.requestId) || !/^[a-f0-9]{64}$/.test(signature) ||
          h.at!==at || h.signed!==true || h.from!==row.state || !step.from.includes(h.from) ||
          h.version!==row.version+1 || h.version>100 || h.loan!==row.loan+Number(h.kind==='issue') ||
          !scope.staffGroups.some(g=>g.org===org && g.rows.some(r=>'roster-'+r.id===h.holder?.id)) ||
          (h.kind!=='issue' && (h.holder.id!==row.holder?.id || h.holder.label!==row.holder.label)) ||
          (step.role==='logistics' && h.actor!=='logistics-'+org) ||
          (step.role==='supervisor' && h.actor!=='staffing-'+org+'-'+(site+1)) ||
          (step.field!=='condition' && h.condition!==undefined) ||
          (step.field!=='reason' && h.reason!==undefined) ||
          (step.role==='guard' && h.actor!==h.holder.id) ||
          (step.field==='reason' && !step.choices.includes(h.reason)) ||
          (step.field==='condition' && !conditions.includes(h.condition)) ||
          (h.kind==='return' && row.state==='Damage reported' && h.condition!=='Damaged') ||
          h.state!==outcome(row,h.kind,h.condition)) throw new Error('Invalid custody receipt');
      apply(change);
    };
    stores.set(site,siteJournal(journalTarget(scope.path,'.equipment-'+org+'-'+(site+1)+'.jsonl'),org,site+1,restore,'equipment'));
  }
  return async (request,site,json)=>{
    const requestId=randomUUID();
    const error=(status,message)=>json(status,{requestId,error:message,...(scope?{code:({
      403:'UNAVAILABLE',409:'REVIEW_LATEST',405:'METHOD_UNAVAILABLE',413:'TOO_LARGE',503:'SAVE_UNCONFIRMED'
    })[status]??'INVALID_COMMAND'}:{})});
    const invalid=()=>error(400,'Check the details and sign with the selected demo role.');
    const denied=()=>error(403,'Equipment unavailable for this role or site.');
    const conflict=()=>error(409,'The record has changed. Refresh before continuing.');
    const post=request.method==='POST';
    if (!post && request.method!=='GET') return error(405,'Method unavailable.');
    const form=post && await readForm(request,1536);
    if (form?.error) return error(form.status,form.error);
    const org=scope?locations.find(p=>p.site===site)?.org:company;
    const available=roster().filter(p=>p.company===org && p.sites.includes(site));
    const actor=available.find(p=>p.id===request.headers['x-demo-actor']);
    if (!actor) return denied();
    const guards=available.filter(p=>p.role==='guard').map(({id,label})=>({id,label}));
    const visible=row=>row?.company===actor.company && row.site===site &&
      (actor.role!=='guard' || row.holder?.id===actor.id);
    const allowed=row=>Object.entries(commands)
      .filter(([kind,c])=>c.role===actor.role && c.from.includes(row.state) &&
        (kind!=='issue' || (guards.length && row.version<=94)))
      .map(([kind,c])=>({kind,title:c.title,field:c.field,
        options:c.field==='guard'?guards:(c.field==='condition'?
          (kind==='return' && row.state==='Damage reported'?['Damaged']:conditions):c.choices)
          ?.map(label=>({id:label,label}))}));
    function result(receipt=null,replay=false) {
      const rows=[...ledger.values()].filter(visible).map(row=>({...row,actions:allowed(row),
        history:actor.role==='guard'?row.history.filter(e=>e.loan===row.loan):row.history}));
      json(200,{requestId,shiftId:shift.shiftId,site,actor:actor.id,rows,receipt,
        ...(scope?{org,replay,asOf:new Date(clock()).toISOString()}:{} )});
    }
    if (!post) return result();
    const b=form.input,key=request.headers['idempotency-key'];
    if (!b || typeof b!=='object' || Array.isArray(b) || !uuid.test(key??'') ||
        typeof b.kind!=='string' || !Object.hasOwn(commands,b.kind) || b.signed!==true ||
        typeof b.serial!=='string' || !Number.isSafeInteger(b.version)) return invalid();
    const command=commands[b.kind];
    const fields=['shiftId','kind','serial','version','signed'];
    if(scope) {
      if(b.org!==org || b.site!==site+1) return denied();
      fields.push('org','site');
    }
    if (command.field) fields.push(command.field);
    if (Object.keys(b).length!==fields.length || !fields.every(k=>Object.hasOwn(b,k)) ||
        (command.field && typeof b[command.field]!=='string')) return invalid();
    if (b.shiftId!==shift.shiftId) return conflict();
    const row=ledger.get(b.serial);
    if (!visible(row) || command.role!==actor.role) return denied();
    const signature=createHash('sha256').update(JSON.stringify([org,actor.id,site,
      ...fields.slice(1).map(k=>b[k])])).digest('hex');
    const prior=receipts.get(scope?key.toLowerCase():key);
    if (prior) {
      if(prior.signature!==signature) return conflict();
      if(actor.role==='guard' && prior.receipt.loan!==row.loan) return denied();
      return result(prior.receipt,true);
    }
    if (b.version!==row.version || !command.from.includes(row.state)) return conflict();
    const action=allowed(row).find(a=>a.kind===b.kind);
    if(!action) return conflict();
    if (command.field && !action.options.some(o=>o.id===b[command.field])) return invalid();
    if (row.version>=100) return error(409,'This training record has reached its history limit.');
    const issuing=b.kind==='issue';
    const event={requestId,serial:row.serial,site,loan:row.loan+Number(issuing),version:row.version+1,kind:b.kind,
      from:row.state,state:outcome(row,b.kind,b.condition),holder:issuing?guards.find(g=>g.id===b.guard):row.holder,
      actor:actor.id,by:actor.label,...(scope?{org}:{}),
      at:new Date(clock()).toISOString(),signed:true,condition:b.condition,reason:b.reason};
    // Database mode serializes version checks through publication of the signed receipt.
    const change={at:event.at,key,signature,event};
    if(!scope) apply(change);
    else if(!await stores.get(site)(change)) return error(503,'Save unconfirmed. Check the equipment register.');
    result(event);
  };
}
