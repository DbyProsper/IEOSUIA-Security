// SEC-039 local training shift. Sample shifts fill dates without a published SEC-015 roster.
import { randomUUID } from 'node:crypto';

const company='demo-company-a';
const day=86400000;
const sast=ms=>new Date(ms+7200000).toISOString().slice(0,10);
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const overlap=(a,b)=>a.from<=b.to && a.to>=b.from;
const state=(r,today)=>r.status!=='Approved'?r.status:
  today>r.to?'Completed':today>=r.from?'Active':'Approved';

function roster(shift,branch,dates) {
  const north=branch==='north';
  const guards=(north?['Guard 11','Guard 12','Guard 13']:['Guard 21','Guard 22','Guard 23']);
  const shifts=dates.slice(0,-1).map((from,i)=>{
    const night=i%2===1;
    const site=shift.sites[(north?0:3)+(night?1:0)].name;
    return {id:branch+'-'+from,site,from,to:night?dates[i+1]:from,
      hours:night?'18:00–06:00':'06:00–18:00',assigned:night?[guards[2]]:guards.slice(0,2)};
  });
  return {guards,shifts,rows:[],revision:0};
}

export function leavePreview(shift,readForm,clock,staff,readRoster) {
  const teams=new Map(),receipts=new Map();
  const anchor=clock();
  const dates=Array.from({length:28},(_,i)=>sast(anchor+(i-7)*day));
  shift.leaveActors=[];
  for (const branch of ['north','south']) {
    const team=roster(shift,branch,dates);
    teams.set(branch,team);
    const label=branch==='north'?'North':'South';
    shift.leaveActors.push(
      {id:'ops-'+branch,role:'operations_manager',label:'Operations manager · '+label,branch,company},
      {id:'hr-'+branch,role:'hr',label:'HR · '+label,branch,company},
      ...team.guards.map(guard=>({id:guard.toLowerCase().replace(' ','-'),guard,role:'guard',
        label:guard+' · '+label,branch,company})));
  }
  // SEC-014 uses the original roster identity, even after an HR display name edit.
  function onLeave(member,from,to) {
    const guard=staff?.rosterLabel(member);
    if(!guard) return false;
    return [...teams.values()].some(team=>team.rows.some(r=>r.guard===guard &&
      r.status==='Approved' && overlap(r,{from,to})));
  }
  async function handle(request,branch,json) {
    const requestId=randomUUID();
    const fail=(status,error)=>json(status,{error,requestId});
    const deny=()=>fail(403,'Leave unavailable for this role or branch.');
    const invalid=()=>fail(400,'Check the leave details.');
    const conflict=()=>fail(409,'Leave or staffing has changed. Refresh and review the dates again.');
    const post=request.method==='POST';
    if (!post && request.method!=='GET') return fail(405,'Method unavailable.');
    const form=post && await readForm(request,1024);
    if (form?.error) return fail(form.status,form.error);
    const team=teams.get(branch);
    const actor=shift.leaveActors.find(a=>a.id===request.headers['x-demo-actor'] &&
      a.company===company && a.branch===branch);
    if (!team || !actor) return deny();
    const reviewer=['hr','operations_manager'].includes(actor.role);
    if (!reviewer && (actor.role!=='guard' || !team.guards.includes(actor.guard) ||
      (staff && !staff.rosterActive(actor.guard)))) return deny();
    const now=clock(),today=sast(now);
    const published=readRoster?.(branch)??{dates:[],rows:[],revision:0};
    const schedule=[...team.shifts.filter(s=>!published.dates.includes(s.from)),...published.rows]
      .sort((a,b)=>a.from.localeCompare(b.from));
    const revision=()=>team.revision+(staff?.branchRevision(branch)??0)+published.revision;
    const inactive=team.guards.filter(g=>staff && !staff.rosterActive(g));
    const visible=r=>r.company===company && r.branch===branch && (reviewer || r.guard===actor.guard);
    const affected=r=>schedule.filter(s=>s.assigned.includes(r.guard) && overlap(s,r));
    // Project from the current rows so a decision response includes its own staffing change.
    const absent=s=>s.assigned.filter(g=>(s.to>=today && inactive.includes(g)) ||
      team.rows.some(r=>r.status==='Approved' && r.guard===g && overlap(s,r)));
    const impact=r=>affected(r).map(s=>{
      const away=absent(s),before=s.assigned.length-away.length;
      return {shift:s.id,before,after:before-(away.includes(r.guard)?0:1),required:s.required??s.assigned.length};
    });
    function result(receipt=null) {
      const rows=team.rows.filter(visible).reverse().map(r=>({
        id:r.id,guard:r.guard,from:r.from,to:r.to,status:state(r,today),
        history:reviewer?r.history:r.history.map(({at,after,by,retroactive})=>({at,after,by,retroactive})),
        ...(reviewer && r.status==='Requested'?{impact:impact(r)}:{}),
      }));
      const shifts=reviewer?schedule.map(s=>({...s,absent:absent(s)})):
        schedule.filter(s=>s.assigned.includes(actor.guard)).map(({assigned,...s})=>s);
      json(200,{shiftId:shift.shiftId,actor:actor.id,branch,today,dates,rows,shifts,requestId,receipt,
        guards:reviewer?team.guards:[actor.guard],inactive:reviewer?inactive:[],revision:revision()});
    }
    if (!post) return result();
    const b=form.input,key=request.headers['idempotency-key'];
    if (!b || !uuid.test(key??'') || !['request','approve','deny'].includes(b.kind)) return invalid();
    const submit=b.kind==='request';
    if (submit===reviewer) return deny();
    const fields=['shiftId','revision','today','kind',...(submit?['from','to']:['id','acknowledged'])];
    if (Object.keys(b).length!==fields.length || !fields.every(k=>Object.hasOwn(b,k))) return invalid();
    if (b.shiftId!==shift.shiftId) return conflict();
    let row=submit?null:team.rows.find(r=>r.id===b.id && visible(r));
    if (!submit && !row) return deny();
    const fingerprint=JSON.stringify([company,branch,actor.id,actor.role,actor.guard,...fields.map(k=>b[k])]);
    const prior=receipts.get(key);
    if (prior) return prior.fingerprint===fingerprint?result(prior.receipt):conflict();
    if (b.revision!==revision() || b.today!==today) return conflict();
    const event={requestId,actor:actor.id,by:actor.label,at:new Date(now).toISOString(),before:row?.status??null};
    if (submit) {
      if (!dates.includes(b.from) || !dates.includes(b.to) || b.from>b.to)
        return fail(400,'Choose an ordered date range inside this calendar.');
      if (team.rows.some(r=>r.guard===actor.guard && r.status!=='Denied' && overlap(r,b)))
        return fail(409,'This overlaps an existing leave period. Choose different dates.');
      if (team.rows.length>=100) return fail(409,'Training shift request limit reached.');
      row={id:'LV-'+branch[0].toUpperCase()+String(team.rows.length+1).padStart(3,'0'),
        company,branch,guard:actor.guard,from:b.from,to:b.to,status:'Requested',history:[]};
      team.rows.push(row);
    } else {
      if (row.status!=='Requested') return conflict();
      const approve=b.kind==='approve';
      const changes=impact(row);
      const required=approve && (changes.length>0 || row.from<today);
      if (b.acknowledged!==required)
        return fail(400,'Review the affected shifts and past dates before approving.');
      if (approve) {
        event.impact=changes;
        event.acknowledged=required;
      }
      row.status=approve?'Approved':'Denied';
    }
    // No awaits between revision check, decision and receipt. Published assignments stay intact.
    team.revision++;
    const receipt={...event,id:row.id,kind:b.kind,after:row.status,revision:revision(),retroactive:row.from<today};
    row.history.push(receipt);
    receipts.set(key,{fingerprint,receipt});
    result(receipt);
  }
  return Object.assign(handle,{onLeave});
}
