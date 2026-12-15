// SEC-036. Synthetic, unregulated items only. The server owns all serials and timestamps.
import { randomUUID } from 'node:crypto';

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

export function equipmentPreview(shift,readForm,clock) {
  const sites=shift.sites.map((_,i)=>i);
  const ledger=new Map(), receipts=new Map();
  const profiles=[
    {id:'logistics-01',label:'Logistics 01',role:'logistics',sites,company},
    ...sites.map(site=>({id:'relief-'+(site+1),label:'Relief guard '+(site+1),role:'guard',sites:[site],company})),
    {id:'logistics-02',label:'Logistics 02',role:'logistics',sites,company:'demo-company-b'},
  ];
  // Resolve the shared demo roster again for each request, including replays.
  function roster() {
    return [profiles[0],...shift.bookActors.filter(p=>p.canWrite && ['guard-01','guard-02','supervisor-01'].includes(p.id))
      .map(p=>({...p,company,role:p.id.startsWith('guard')?'guard':'supervisor'})),...profiles.slice(1)];
  }
  shift.equipmentActors=roster().filter(p=>p.company===company).map(({id,label,role,sites})=>({id,label,role,sites}));
  for (const site of sites) {
    catalog.forEach((name,i)=>{
      const serial='EQ-'+(site+1)+'0'+(i+1);
      ledger.set(serial,{serial,name,company,site,state:'Available',version:0,loan:0,holder:null,history:[]});
    });
  }
  return async (request,site,json)=>{
    const requestId=randomUUID();
    const error=(code,message)=>json(code,{requestId,error:message});
    const invalid=()=>error(400,'Check the details and sign with the selected demo role.');
    const denied=()=>error(403,'Equipment unavailable for this role or site.');
    const conflict=()=>error(409,'The record has changed. Refresh before continuing.');
    const post=request.method==='POST';
    if (!post && request.method!=='GET') return error(405,'Method unavailable.');
    const form=post && await readForm(request,1536);
    if (form?.error) return error(form.status,form.error);
    const available=roster().filter(p=>p.company===company && p.sites.includes(site));
    const actor=available.find(p=>p.id===request.headers['x-demo-actor']);
    if (!actor) return denied();
    const guards=available.filter(p=>p.role==='guard').map(({id,label})=>({id,label}));
    const visible=row=>row?.company===actor.company && row.site===site &&
      (actor.role!=='guard' || row.holder?.id===actor.id);
    const allowed=row=>Object.entries(commands)
      .filter(([,c])=>c.role===actor.role && c.from.includes(row.state))
      .map(([kind,c])=>({kind,title:c.title,field:c.field,
        options:c.field==='guard'?guards:(c.field==='condition'?
          (kind==='return' && row.state==='Damage reported'?['Damaged']:conditions):c.choices)
          ?.map(label=>({id:label,label}))}));
    function result(receipt=null) {
      const rows=[...ledger.values()].filter(visible).map(row=>({...row,actions:allowed(row),
        history:actor.role==='guard'?row.history.filter(e=>e.loan===row.loan):row.history}));
      json(200,{requestId,shiftId:shift.shiftId,site,actor:actor.id,rows,receipt});
    }
    if (!post) return result();
    const b=form.input,key=request.headers['idempotency-key'];
    if (!b || typeof b!=='object' || Array.isArray(b) || !uuid.test(key??'') ||
        typeof b.kind!=='string' || !Object.hasOwn(commands,b.kind) || b.signed!==true ||
        typeof b.serial!=='string' || !Number.isSafeInteger(b.version)) return invalid();
    const command=commands[b.kind];
    const fields=['shiftId','kind','serial','version','signed'];
    if (command.field) fields.push(command.field);
    if (Object.keys(b).length!==fields.length || !fields.every(k=>Object.hasOwn(b,k)) ||
        (command.field && typeof b[command.field]!=='string')) return invalid();
    if (b.shiftId!==shift.shiftId) return conflict();
    const row=ledger.get(b.serial);
    if (!visible(row) || command.role!==actor.role) return denied();
    const signature=JSON.stringify([company,actor.id,site,...fields.map(k=>b[k])]);
    const prior=receipts.get(key);
    if (prior) return prior.signature===signature?result(prior.receipt):conflict();
    if (b.version!==row.version || !command.from.includes(row.state)) return conflict();
    const action=allowed(row).find(a=>a.kind===b.kind);
    if (command.field && !action.options.some(o=>o.id===b[command.field])) return invalid();
    if (row.version>=100) return error(409,'This training record has reached its history limit.');
    const next={...row,version:row.version+1,state:command.to};
    if (b.kind==='issue') {
      next.loan++;
      next.holder=guards.find(g=>g.id===b.guard);
      next.declared=null;
    }
    if (b.kind==='return') next.declared=b.condition;
    if (b.kind==='receive') next.state=row.declared===b.condition?statusFor(b.condition):'Disputed';
    if (b.kind==='resolve' || b.kind==='recover') next.state=statusFor(b.condition);
    const event={requestId,serial:row.serial,site,loan:next.loan,version:next.version,kind:b.kind,
      from:row.state,state:next.state,holder:next.holder,actor:actor.id,by:actor.label,
      at:new Date(clock()).toISOString(),signed:true,condition:b.condition,reason:b.reason};
    next.history=[...row.history,event];
    // No await between the version check and these two writes in this single-process preview.
    ledger.set(row.serial,next);
    receipts.set(key,{signature,receipt:event});
    result(event);
  };
}
