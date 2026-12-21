// SEC-039 local training shift. Only the legacy demo fills gaps with sample shifts.
import { createHash,randomUUID } from 'node:crypto';

const company='demo-company-a';
const day=86400000;
const sast=ms=>new Date(ms+7200000).toISOString().slice(0,10);
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const overlap=(a,b)=>a.from<=b.to && a.to>=b.from;
const state=(r,today)=>r.status!=='Approved'?r.status:
  today>r.to?'Completed':today>=r.from?'Active':'Approved';

function validLeaveRecord(row,receipt,team) {
  const {kind,impact,acknowledged,retroactive,at,requestId}=receipt;
  const time=Date.parse(at);
  if(!uuid.test(requestId) || !Number.isFinite(time) || retroactive!==(row.from<sast(time))) return false;
  if(kind==='request') {
    const dates=Array.from({length:28},(_,i)=>sast(time+(i-7)*day));
    if(!dates.includes(row.from) || !dates.includes(row.to) || row.from>row.to ||
      team.rows.some(r=>r.guard===row.guard && r.status!=='Denied' && overlap(r,row))) return false;
  }
  if(kind!=='approve') return ['request','deny'].includes(kind) && impact===undefined && acknowledged===undefined;
  // A later roster change must never rewrite the original decision's coverage.
  return Array.isArray(impact) && acknowledged===(impact.length>0 || retroactive) &&
    new Set(impact.map(s=>s.shift)).size===impact.length &&
    impact.every(s=>s.shift && s.from<=s.to && overlap(s,row) &&
      [s.before,s.after,s.required].every(Number.isSafeInteger) && s.required>0 &&
      s.after>=0 && [0,1].includes(s.before-s.after));
}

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

export function leavePreview(shift,readForm,clock,staff,readRoster,groups,storage) {
  const teams=new Map(),receipts=new Map();
  const anchor=clock();
  const dates=Array.from({length:28},(_,i)=>sast(anchor+(i-7)*day));
  shift.leaveActors=[];
  if(groups) {
    for(const {org,rows} of groups) {
      for(const branch of new Set(rows.map(g=>g.branch))) {
        const key=branch.toLowerCase(),scope=org+'-'+key,label=org+' · '+branch;
        const members=rows.filter(g=>g.branch===branch && g.state==='Active');
        teams.set(scope,{members,guards:members.map(g=>g.id),shifts:[],rows:[],revision:0});
        const base={org,company:'demo-company-'+org.toLowerCase(),branch:key};
        shift.leaveActors.push(
          {...base,id:'ops-'+scope,role:'operations_manager',label:'Operations manager · '+label},
          {...base,id:'hr-'+scope,role:'hr',label:'HR · '+label},
          ...members.map(g=>({...base,id:'leave-'+g.id,guard:g.id,role:'guard',label:g.name+' · '+label})));
      }
    }
  } else for (const branch of ['north','south']) {
    const team=roster(shift,branch,dates);
    teams.set(branch,team);
    const label=branch==='north'?'North':'South';
    shift.leaveActors.push(
      {id:'ops-'+branch,role:'operations_manager',label:'Operations manager · '+label,branch,company},
      {id:'hr-'+branch,role:'hr',label:'HR · '+label,branch,company},
      ...team.guards.map(guard=>({id:guard.toLowerCase().replace(' ','-'),guard,role:'guard',
        label:guard+' · '+label,branch,company})));
  }
  const grants=new Map(shift.leaveActors.map(a=>[a.id,{...a}]));
  const writers=new Map();
  let planning=!!storage;
  function publish({key,fingerprint,row,receipt}) {
    const {org,branch,actor,kind,guard}=receipt;
    const team=teams.get(org+'-'+branch),grant=grants.get(actor);
    const previous=team?.rows.find(r=>r.id===row.id);
    if(storage && (!team || !team.guards.includes(guard) || grant?.org!==org || grant.branch!==branch ||
      row.company!==grant.company || row.branch!==branch || row.guard!==guard || row.id!==receipt.id ||
      row.status!==receipt.after || !uuid.test(key) || receipts.has(org+'/'+key.toLowerCase()) ||
      receipt.before!==(previous?.status??null) || !validLeaveRecord(row,receipt,team) ||
      (kind==='request' ? previous || grant.guard!==guard || row.status!=='Requested' :
        grant.role==='guard' || previous?.status!=='Requested' || previous.guard!==guard ||
        previous.from!==row.from || previous.to!==row.to || row.status!==({approve:'Approved',deny:'Denied'})[kind])))
      throw new Error('Invalid leave history');
    team.revision++;
    const next={...row,history:[...(previous?.history??[]),receipt]};
    if(previous) team.rows[team.rows.indexOf(previous)]=next;
    else team.rows.push(next);
    receipts.set(org+'/'+key.toLowerCase(),{fingerprint,receipt});
  }
  if(storage) for(const org of ['A','B']) writers.set(org,storage.open(org,'company',e=>{
    if(e.receipt.org!==org || e.receipt.at!==e.at) throw new Error('Leave scope mismatch');
    publish(e);
  },'leave'));
  // SEC-014 uses the original roster identity, even after an HR display name edit.
  function onLeave(member,from,to) {
    // Rebuild the published fixture first, then overlay absences without deleting assignments.
    if(planning) return false;
    if(groups) return !!teams.get(member.org+'-'+member.branch.toLowerCase())?.rows.some(r=>
      r.guard===member.id && r.status==='Approved' && overlap(r,{from,to}));
    const guard=staff?.rosterLabel(member);
    if(!guard) return false;
    return [...teams.values()].some(team=>team.rows.some(r=>r.guard===guard &&
      r.status==='Approved' && overlap(r,{from,to})));
  }
  async function handle(request,branch,json) {
    if(planning) return json(503,{error:'Preparing roster'});
    const requestId=randomUUID();
    const fail=(status,error)=>json(status,{error,requestId,code:({400:'INVALID_COMMAND',403:'UNAVAILABLE',
      405:'METHOD_UNAVAILABLE',409:'REVIEW_LATEST',413:'TOO_LARGE'})[status]});
    const deny=()=>fail(403,'Leave unavailable for this role or branch.');
    const invalid=()=>fail(400,'Check the leave details.');
    const conflict=()=>fail(409,'Leave or staffing has changed. Refresh and review the dates again.');
    const post=request.method==='POST';
    if (!post && request.method!=='GET') return fail(405,'Method unavailable.');
    const form=post && await readForm(request,1024);
    if (form?.error) return fail(form.status,form.error);
    const actor=shift.leaveActors.find(a=>a.id===request.headers['x-demo-actor'] && !a.revoked && a.branch===branch);
    const grant=grants.get(actor?.id);
    if(!grant || ['org','company','branch','guard','role'].some(k=>actor[k]!==grant[k])) return deny();
    const {org,company:owner}=grant;
    const scope=groups?org+'-'+branch:branch,team=teams.get(scope);
    if (!team) return deny();
    const reviewer=['hr','operations_manager'].includes(actor.role);
    const inactive=groups?team.members.filter(g=>g.state!=='Active' || g.org!==org ||
      g.branch.toLowerCase()!==branch).map(g=>g.id):team.guards.filter(g=>staff && !staff.rosterActive(g));
    if (!reviewer && (actor.role!=='guard' || !team.guards.includes(actor.guard) || inactive.includes(actor.guard))) return deny();
    const now=clock(),today=sast(now);
    const published=groups?readRoster(branch,org,now):readRoster?.(branch)??{dates:[],rows:[],revision:0};
    if(!published) return deny();
    const calendar=groups?Array.from({length:28},(_,i)=>sast(now+(i-7)*day)):dates;
    const schedule=[...team.shifts.filter(s=>!published.dates.includes(s.from)),...published.rows]
      .filter(s=>!groups || overlap(s,{from:calendar[0],to:calendar.at(-1)}))
      .sort((a,b)=>a.from.localeCompare(b.from));
    const revision=(increment=0)=>groups?createHash('sha256').update(JSON.stringify([scope,team.revision+increment,
      team.members.map(g=>[g.id,g.version,g.state]),schedule])).digest('hex'):
      team.revision+increment+(staff?.branchRevision(branch)??0)+published.revision;
    const visible=r=>r.company===owner && r.branch===branch && (reviewer || r.guard===actor.guard);
    const affected=r=>schedule.filter(s=>s.assigned.includes(r.guard) && overlap(s,r));
    // Project from the current rows so a decision response includes its own staffing change.
    const absent=s=>s.assigned.filter(g=>s.blocked?.includes(g) || (s.to>=today && inactive.includes(g)) ||
      team.rows.some(r=>r.status==='Approved' && r.guard===g && overlap(s,r)));
    const impact=r=>affected(r).map(s=>{
      const away=absent(s),before=s.assigned.length-away.length;
      return {shift:s.id,before,after:before-(away.includes(r.guard)?0:1),required:s.required??s.assigned.length,
        ...(groups?{site:s.site,number:s.number,from:s.from,to:s.to,hours:s.hours}:{})};
    });
    function result(receipt=null,replay=false) {
      const rows=team.rows.filter(visible).reverse().map(r=>({
        id:r.id,guard:r.guard,from:r.from,to:r.to,status:state(r,today),
        history:reviewer?r.history:r.history.map(({at,after,by,retroactive})=>({at,after,by,retroactive})),
        ...(reviewer && r.status==='Requested'?{impact:impact(r)}:{}),
      }));
      const shifts=reviewer?schedule.map(s=>({...s,absent:absent(s)})):
        schedule.filter(s=>s.assigned.includes(actor.guard)).map(({assigned,blocked,...s})=>s);
      const names=groups && Object.fromEntries(team.members.filter(g=>reviewer || g.id===actor.guard).map(g=>[g.id,g.name]));
      json(200,{shiftId:shift.shiftId,actor:actor.id,org,names,branch,today,dates:calendar,rows,shifts,requestId,receipt,replay,
        guards:reviewer?team.guards:[actor.guard],inactive:reviewer?inactive:[],revision:revision()});
    }
    if (!post) return result();
    const b=form.input,key=request.headers['idempotency-key'];
    if (!b || !uuid.test(key??'') || !['request','approve','deny'].includes(b.kind)) return invalid();
    const submit=b.kind==='request';
    if (submit===reviewer) return deny();
    const fields=['shiftId','revision','today','kind',...(groups?['org','branch']:[]),...(submit?['from','to']:['id','acknowledged'])];
    if (Object.keys(b).length!==fields.length || !fields.every(k=>Object.hasOwn(b,k))) return invalid();
    if(groups && (b.org!==org || b.branch!==branch)) return deny();
    let row=submit?null:team.rows.find(r=>r.id===b.id && visible(r));
    if (!submit && !row) return deny();
    const fingerprint=JSON.stringify([owner,branch,actor.id,actor.role,actor.guard,...fields.filter(k=>!storage || k!=='shiftId').map(k=>b[k])]);
    const token=storage?org+'/'+key.toLowerCase():groups?scope+'/'+actor.id+'/'+key:key;
    if (!storage && b.shiftId!==shift.shiftId) return conflict();
    const prior=receipts.get(token);
    if (prior) return prior.fingerprint===fingerprint?result(prior.receipt,true):conflict();
    if (b.shiftId!==shift.shiftId || b.revision!==revision() || b.today!==today) return conflict();
    const event={requestId,actor:actor.id,by:actor.label,at:new Date(now).toISOString(),before:row?.status??null};
    if (submit) {
      if (!calendar.includes(b.from) || !calendar.includes(b.to) || b.from>b.to)
        return fail(400,'Choose an ordered date range inside this calendar.');
      if (team.rows.some(r=>r.guard===actor.guard && r.status!=='Denied' && overlap(r,b)))
        return fail(409,'This overlaps an existing leave period. Choose different dates.');
      if (team.rows.length>=100) return fail(409,'Training shift request limit reached.');
      row={id:'LV-'+(org?org+'-':'')+branch[0].toUpperCase()+String(team.rows.length+1).padStart(3,'0'),
        company:owner,branch,guard:actor.guard,from:b.from,to:b.to,status:'Requested',history:[]};
    } else {
      if (row.status!=='Requested') return conflict();
      const approve=b.kind==='approve';
      if(groups && approve && (inactive.includes(row.guard) || row.from<calendar[0])) return conflict();
      const changes=impact(row);
      const required=approve && (changes.length>0 || row.from<today);
      if (b.acknowledged!==required)
        return fail(400,'Review the affected shifts and past dates before approving.');
      if (approve) {
        event.impact=changes;
        event.acknowledged=required;
      }
      row={...row,status:approve?'Approved':'Denied'};
    }
    const receipt={...event,id:row.id,kind:b.kind,after:row.status,revision:revision(1),retroactive:row.from<today};
    if(groups) Object.assign(receipt,{org,branch,guard:row.guard});
    if(storage) {
      const {history,...details}=row;
      if(!await writers.get(org)({key,fingerprint,row:details,receipt,at:event.at}))
        return fail(503,'Leave storage unavailable. Check the register.');
    } else {
      team.revision++;
      row.history.push(receipt);
      if(submit) team.rows.push(row);
      else team.rows[team.rows.findIndex(r=>r.id===row.id)]=row;
      receipts.set(token,{fingerprint,receipt});
    }
    result(receipt);
  }
  return Object.assign(handle,{onLeave,finishPlanning(){planning=false;}});
}
