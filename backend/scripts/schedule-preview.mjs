// SEC-015 · synthetic daily rosters. All changes run synchronously after reading the request.
import {createHash,randomUUID} from 'node:crypto';
import {moveDate,serviceDate} from './contract-terms.mjs';
import {windows} from './staffing-preview.mjs';
import {swapPreview} from './swap-preview.mjs';

const operations={assign:['requirement','guard'],remove:['assignment'],propose:[],revise:[],publish:['reason']};
const exact=(obj,keys)=>obj && typeof obj==='object' && !Array.isArray(obj) &&
  Object.keys(obj).length===keys.length && keys.every(k=>Object.hasOwn(obj,k));
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const overlaps=(a,b)=>a.start<b.end && b.start<a.end;
const phase=(row,now)=>now>=row.end?'Complete':now>=row.start?'In progress':'Published';
const issue=(g,r)=>!g?'Guard unavailable':g.skill!==r.skill?'Requires '+r.skill:
  g.checks[r.date][r.slot==='night'?'night':'day'].join(' · ');
function requirement(e,posts) {
  const midnight=Date.parse(e.date+'T00:00:00+02:00');
  const [start,end]=windows[e.slot].map(h=>midnight+h*3600000);
  const {id,postId,skill,minimum,date,slot}=e;
  return {id,postId,post:posts.find(p=>p.id===postId)?.name,skill,minimum,date,slot,start,end};
}

export function schedulePreview(shift,readForm,clock,staffing,groups,staff,onLeave,storage) {
  const books=new Map(),commands=new Map();
  const keyOf=(org,site,date)=>[org,site,date].join('/');
  const writers=new Map(),swapCommands=new Map();
  function apply(org,e){
    const {receipt:r,token,fingerprint,basis,publication,branch}=e;
    const key=keyOf(org,r.site,r.date);
    const book=books.get(key)??{org,site:r.site,date:r.date,branch,history:[],versions:[],published:null,revision:0,
      state:'Draft',assignments:[]};
    if(e.kind==='swap'){
      const {next,swapRevision,audit}=e;
      const swaps=book.swaps??[],prior=swaps.find(x=>x.id===next.id);
      if(!book.published || swapRevision!==(book.swapRevision??0)+1 || r.id!==next.id ||
        (r.op==='request')!==!prior || !token.startsWith(org+'/'+r.actor+'/') || swapCommands.has(token) ||
        next.history.at(-1).requestId!==r.requestId || next.state!==r.state ||
        Boolean(publication)!==['approve','restore'].includes(r.op) ||
        (publication??book.published).number!==r.number) throw Error('Invalid swap revision');
      if(publication){
        if(audit.org!==org || audit.revision!==book.revision+1 || publication.number!==book.versions.length+1 ||
          publication.swapId!==r.id || publication.requestId!==r.requestId || audit.requestId!==r.requestId ||
          hash(audit.after.assignments)!==hash(publication.assignments)) throw Error('Invalid replacement');
        Object.assign(book,{published:publication,assignments:publication.assignments,revision:audit.revision});
        book.versions.push(publication);
        book.history.push(audit);
      }
      book.swaps=prior?swaps.map(x=>x.id===r.id?next:x):[...swaps,next];
      book.swapRevision=swapRevision;
      swapCommands.set(token,{fingerprint,receipt:r});
      return;
    }
    if(e.kind!=='roster' || org!==r.org || book.branch!==branch || book.revision+1!==r.revision ||
      hash(r.before)!==hash({state:book.state,assignments:book.assignments}) ||
      !token.startsWith(org+'/'+r.actor+'/') || commands.has(token)) throw Error('Invalid roster revision');
    Object.assign(book,r.after,{revision:r.revision,basis});
    if(publication){
      if(publication.number!==book.versions.length+1 || publication.requestId!==r.requestId ||
        hash(publication.assignments)!==hash(book.assignments)) throw Error('Invalid publication');
      book.published=publication;
      book.versions.push(publication);
    }
    book.history.push(r);
    books.set(key,book);
    commands.set(token,{receipt:r,fingerprint});
  }
  if(storage)for(const {org} of groups)
    writers.set(org,storage.open(org,'company',e=>apply(org,e),'schedule'));
  const profiles=groups.flatMap(company=>company.rows.filter(g=>g.state==='Active').map(g=>
    ({id:'roster-'+g.id,label:g.name+' · '+g.org+' · My shifts',member:g})));
  shift.scheduleActors=[...shift.staffingActors,...profiles.map(({id,label})=>({id,label}))];

  // Use the latest publication even when the planner has a newer working draft.
  function leaveRoster(branch,org,now) {
    const rows=[],dates=[],team=branch==='north'?'North':'South';
    const ctx=org && staffing.context('ops-'+org,now);
    const sites=new Map();
    if(org) {
      if(!ctx?.manager || ctx.org!==org) return null;
      for(const p of ctx.scope) {
        if(p.branch===team && p.row.state==='Active') sites.set(p.site,ctx.project(p));
      }
      if(!sites.size) return null;
    }
    let revision=0;
    for(const book of books.values()) {
      const v=book.published;
      if(!v || book.org!==(org??'A') || book.branch!==team) continue;
      if(org && !sites.has(book.site)) return null;
      const current=org && ctx.dates.includes(book.date)
        ? dayView(ctx,sites.get(book.site),book.date,now).view.published : v;
      dates.push(book.date);
      revision+=v.number;
      for(const r of v.requirements) {
        const matches=current.assignments.filter(a=>a.requirement===r.id);
        const assigned=matches.map(a=>org?a.guard:a.rosterName).filter(Boolean);
        const scope=org?{siteId:book.site,number:v.number,
          blocked:matches.filter(a=>a.problem && a.problem!=='Approved leave').map(a=>a.guard)}:{};
        rows.push({...scope,id:book.date+'/'+r.id,site:v.siteName+' · '+r.post+' · '+r.skill,from:book.date,
          to:serviceDate(r.end-1),hours:r.hours,assigned,required:r.minimum});
      }
    }
    return {revision,dates,rows};
  }

  // Preserve published assignments during revision. Pending work on another day also reserves time.
  function reservations(org,site,date) {
    const rows=[];
    for(const b of books.values()) {
      if(b.org!==org || (b.site===site && b.date===date)) continue;
      rows.push(...(b.published?.assignments??[]));
      if(b.state!=='Published') rows.push(...b.assignments);
    }
    return rows;
  }

  function dayView(ctx,s,date,now) {
    const {org,slots}=ctx;
    const b=books.get(keyOf(org,s.site,date))??{org,site:s.site,branch:s.branch,date,state:'Draft',
      revision:0,assignments:[],history:[],versions:[],published:null};
    const requirements=s.calendar.filter(e=>e.date===date).map(e=>({...requirement(e,s.posts),hours:slots[e.slot]}));
    const others=reservations(org,s.site,date);
    const conflicts=(r,guard,local)=>[...others,...local].some(a=>a.guard===guard && overlaps(r,a));
    const candidates=requirements.map(r=>({...r,guards:s.matrix.map(g=>({
      id:g.id,name:g.name,skill:g.skill,reason:issue(g,r)||
        (conflicts(r,g.id,b.assignments)?'Overlapping shift':'')
    }))}));
    function inspect(rows) {
      const assignments=rows.map(a=>{
        const r=requirements.find(r=>r.id===a.requirement);
        const guard=s.matrix.find(g=>g.id===a.guard);
        const problem=!r || !r.post?'Requirement changed':issue(guard,r) ||
          (conflicts(r,a.guard,rows.filter(other=>other.id!==a.id))?'Overlapping shift':'');
        return {...a,problem,phase:phase(a,now)};
      });
      const gaps=requirements.map(r=>({id:r.id,post:r.post,skill:r.skill,slot:r.slot,
        missing:r.minimum-assignments.filter(a=>!a.problem && a.requirement===r.id).length})).filter(g=>g.missing);
      return {assignments,gaps,missing:gaps.reduce((n,g)=>n+g.missing,0),blocked:assignments.some(a=>a.problem)};
    }
    const check=inspect(b.assignments);
    const basis=hash([s.name,candidates,check.assignments.map(a=>a.problem)]);
    const version=hash([ctx.today,s.version,b.revision,basis]);
    const locked=[...requirements,...(b.published?.requirements??[])].some(r=>r.start<=now);
    const stale=b.state==='Proposed' && basis!==b.basis;
    const published=b.published && {...b.published,...inspect(b.published.assignments)};
    const carry=books.get(keyOf(org,s.site,moveDate(date,-1)))?.published?.assignments
      .filter(a=>serviceDate(a.end-1)===date)??[];
    return {book:b,basis,requirements,inspect,view:{date,version,state:b.state,locked,stale,requirements:candidates,
      ...check,carry,published,history:[...b.history].reverse(),versions:[...b.versions].reverse()}};
  }

  async function handle(req,json) {
    const requestId=randomUUID(),fail=(status,code)=>json(status,{requestId,code});
    const deny=()=>fail(403,'UNAVAILABLE'),invalid=()=>fail(400,'INVALID_COMMAND'),stop=code=>fail(409,code);
    if(!['GET','POST'].includes(req.method)) return fail(405,'METHOD_UNAVAILABLE');
    const form=req.method==='POST'?await readForm(req,1536):null;
    if(form?.error) return fail(form.status,'INVALID_COMMAND');
    const actor=req.headers['x-demo-actor'],now=clock(),shiftId=shift.shiftId;
    const profile=profiles.find(p=>p.id===actor);
    if(profile) {
      const g=profile.member;
      if(form || g.state!=='Active') return deny();
      const notices=[];
      for(const b of books.values()) {
        if(b.org!==g.org || b.branch!==g.branch) continue;
        for(const [index,v] of b.versions.entries()) {
          const mine=v.assignments.filter(a=>a.guard===g.id);
          if(!mine.length && !b.versions[index-1]?.assignments.some(a=>a.guard===g.id)) continue;
          notices.push({date:b.date,site:v.siteName,at:v.at,number:v.number,current:v===b.published,
            shifts:mine.map(a=>({post:a.post,hours:a.hours,skill:a.skill,phase:phase(a,now),start:a.start,end:a.end,
              away:v===b.published && onLeave(g,a.date,serviceDate(a.end-1))}))});
        }
      }
      return json(200,{requestId,actor,shiftId,role:'guard',name:g.name,today:serviceDate(now),
        notices:notices.reverse().sort((a,b)=>b.at-a.at)});
    }
    const ctx=staffing.context(actor,now);
    if(!ctx) return deny();
    const {org,role,dates,today,manager}=ctx;
    const sites=ctx.scope.map(ctx.project);
    const result=(receipt=null,replay=false)=>json(200,{requestId,actor,org,role,shiftId,dates,today,receipt,replay,
      sites:sites.map(s=>({name:s.name,site:s.site,branch:s.branch,days:dates.map(date=>dayView(ctx,s,date,now).view)}))});
    if(!form) return result();
    const body=form.input,key=req.headers['idempotency-key'];
    if(!exact(body,['org','site','date','version','shiftId','op','values']) ||
       typeof body.op!=='string' || !Object.hasOwn(operations,body.op) ||
       !exact(body.values,operations[body.op]) || !Object.values(body.values).every(v=>typeof v==='string') ||
       typeof body.version!=='string' || !Number.isSafeInteger(body.site) || typeof body.date!=='string' ||
       !/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(key)) return invalid();
    const {op,date,values:v}=body,s=sites.find(s=>s.site===body.site);
    if(org!==body.org || !s || (op==='publish' && !manager)) return deny();
    if(body.shiftId!==shiftId) return stop('SHIFT_CHANGED');
    const token=[org,actor,key].join('/'),fingerprint=hash([s.site,date,body.version,op,...operations[op].map(k=>v[k])]);
    const prior=commands.get(token);
    if(prior) return prior.fingerprint===fingerprint?result(prior.receipt,true):stop('KEY_CONFLICT');
    if(!dates.includes(date)) return stop('STALE');
    const {book:b,view,basis,requirements}=dayView(ctx,s,date,now);
    if(view.version!==body.version) return stop('STALE');
    if(view.locked) return stop('STARTED');
    if(b.history.length>=150) return stop('FULL');
    if(op==='revise'?b.state==='Draft':b.state!==(op==='publish'?'Proposed':'Draft')) return stop('STATE');
    const before={state:b.state,assignments:b.assignments};
    let assignments=b.assignments,state=b.state,publication=null;
    if(op==='assign') {
      const r=requirements.find(r=>r.id===v.requirement),g=s.matrix.find(g=>g.id===v.guard);
      if(!r || !r.post || !g) return deny();
      const existing=assignments.filter(a=>a.requirement===r.id);
      if(existing.some(a=>a.guard===g.id)) return stop('DUPLICATE');
      if(existing.length>=r.minimum) return stop('POST_FULL');
      if(issue(g,r)) return stop('INELIGIBLE');
      if([...reservations(org,s.site,date),...assignments].some(a=>a.guard===g.id && overlaps(a,r))) return stop('OVERLAP');
      const member=groups.find(c=>c.org===org).rows.find(m=>m.id===g.id);
      assignments=[...assignments,{...r,id:randomUUID(),requirement:r.id,guard:g.id,name:g.name,
        rosterName:staff.rosterLabel(member)}];
    } else if(op==='remove') {
      if(!assignments.some(a=>a.id===v.assignment)) return deny();
      assignments=assignments.filter(a=>a.id!==v.assignment);
    } else if(op==='revise') {
      state='Draft';
    } else {
      if(view.stale) return stop('STALE_PROPOSAL');
      if(view.blocked) return stop('RECHECK');
      if(!assignments.length && !b.published?.assignments.length) return stop('EMPTY');
      if(op==='propose') state='Proposed';
      else {
        if(v.reason.length>180 || /[\x00-\x1f\x7f]/.test(v.reason) || !!v.reason.trim()!==!!(view.missing || !assignments.length))
          return stop('GAP_REASON');
        state='Published';
        publication={number:b.versions.length+1,at:now,by:ctx.actor.label,siteName:s.name,requirements,
          assignments,gaps:view.gaps,reason:v.reason.trim(),requestId};
      }
    }
    const receipt={requestId,at:now,actor,by:ctx.actor.label,op,date,org,site:s.site,revision:b.revision+1,
      before,after:{state,assignments},number:publication?.number,reason:publication?.reason,gapsBefore:view.gaps};
    const event={kind:'roster',key:randomUUID(),at:now,receipt,token,fingerprint,basis,publication,branch:s.branch};
    if(storage){
      if(!await writers.get(org)(event))return fail(503,'STORAGE_UNAVAILABLE');
    }else apply(org,event);
    return result(receipt);
  }
  const swaps=swapPreview({shift,readForm,clock,staffing,profiles,staff,books,dayView,
    commands:swapCommands,commit:async(org,event)=>{
      if(storage) return writers.get(org)(event);
      apply(org,event);
      return true;
    }});
  // Read only the latest publication, including yesterday's overnight carry.
  function attendanceRoster(member,site,now) {
    const ctx=staffing.guardContext(member,now);
    const plan=ctx?.scope.find(p=>p.site===site);
    if(!plan) return [];
    const s=ctx.project(plan);
    return [moveDate(ctx.today,-1),ctx.today].flatMap(date=>{
      if(!books.get(keyOf(ctx.org,site,date))?.published) return [];
      const v=dayView(ctx,s,date,now).view.published;
      return v.assignments.filter(a=>a.guard===member.id && serviceDate(a.end-1)>=ctx.today)
        .map(({id,start,end,post,problem})=>({id,start,end,post,problem,date,siteName:v.siteName,number:v.number}));
    }).sort((a,b)=>a.start-b.start);
  }
  // A prior service date remains reconcilable after it drops out of the guard's rolling schedule.
  function timesheetRoster(org) {
    const rows=[];
    for(const b of books.values()) {
      if(b.org!==org || !b.published) continue;
      const {number,siteName,assignments}=b.published;
      for(const {id,guard,name,start,end,post} of assignments) {
        rows.push({org,site:b.site,siteName,date:b.date,assignment:id,member:guard,name,number,start,end,post});
      }
    }
    return rows;
  }
  function analyticsRoster(org) {
    const rows=[];
    for(const {org:company,site,date,published:v} of books.values()) {
      if(company!==org || !v) continue;
      for(const r of v.requirements) {
        const assigned=v.assignments.filter(a=>a.requirement===r.id);
        rows.push({site,date,number:v.number,required:r.minimum,post:r.post,slot:r.slot,id:r.id,
          assigned:assigned.map(({id,guard,start,end})=>({assignment:id,member:guard,start,end}))});
      }
    }
    return rows;
  }
  return {handle,leaveRoster,swaps,attendanceRoster,timesheetRoster,analyticsRoster};
}
