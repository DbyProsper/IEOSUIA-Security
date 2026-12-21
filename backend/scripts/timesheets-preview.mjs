// SEC-019. Local hours handoff. No payroll provider or payment operations.
import {createHash,randomUUID} from 'node:crypto';
import {moveDate} from './contract-terms.mjs';

const sha=text=>createHash('sha256').update(text).digest('hex');
const hash=value=>sha(JSON.stringify(value));
const weekOf=date=>moveDate(date,-((new Date(date).getUTCDay()+6)%7));
const idOf=r=>r.member+'/'+weekOf(r.date);
const roles={review:'hr',approve:'finance',return:'finance',export:'finance',download:'finance'};
const exact=(v,keys)=>v && typeof v==='object' && !Array.isArray(v) &&
  Object.keys(v).length===keys.length && keys.every(k=>Object.hasOwn(v,k));

function totals(lines) {
  const sum=k=>lines.reduce((n,row)=>n+row[k],0);
  const workedMs=sum('workedMs'),overtimeMs=sum('overtimeMs');
  return {scheduledMs:sum('scheduledMs'),workedMs,regularMs:workedMs-overtimeMs,overtimeMs};
}

// Include published shifts even when no clock event exists. Never drop an unmatched source silently.
export function reconcileHours(roster,sources) {
  const sheets=new Map(),attendance=new Map(),duplicates=new Set();
  function sheet(r) {
    const id=idOf(r);
    if(!sheets.has(id)) sheets.set(id,{id,week:weekOf(r.date),member:r.member,name:r.name,lines:[],issues:[]});
    return sheets.get(id);
  }
  for(const r of sources) {
    if(attendance.has(r.assignment)) duplicates.add(r.assignment);
    attendance.set(r.assignment,r);
  }
  const seen=new Set(),ends=new Map();
  for(const r of roster.slice().sort((a,b)=>a.start-b.start || a.assignment.localeCompare(b.assignment))) {
    const s=sheet(r),a=attendance.get(r.assignment),h=a?.handoff;
    let issue;
    if(seen.has(r.assignment) || duplicates.has(r.assignment)) issue='Duplicate assignment';
    else if(r.start<ends.get(r.member)) issue='Overlapping shifts';
    else if(!a) issue='No attendance';
    else if(['site','number','member','date','start','end'].some(k=>r[k]!==a[k])) issue='Roster mismatch';
    else if(a.pending) issue='Correction under review';
    else if(!h) issue='Incomplete attendance';
    else if(['org','site','member','assignment','number'].some(k=>h[k]!==r[k]) || h.version!==a.version ||
      !Number.isSafeInteger(h.in) || !Number.isSafeInteger(h.out) || h.in<r.start || h.out>r.end ||
      h.out<=h.in || h.durationMs!==h.out-h.in) issue='Attendance mismatch';
    seen.add(r.assignment);
    ends.set(r.member,Math.max(ends.get(r.member)??0,r.end));
    if(issue) s.issues.push(issue);
    s.lines.push({...r,scheduledMs:r.end-r.start,version:a?.version,issue,overtimeMs:0,
      workedMs:issue?0:h.durationMs,...(issue?{}:{in:h.in,out:h.out,source:h.source,adjustmentId:h.adjustmentId})});
  }
  for(const r of sources) if(!seen.has(r.assignment)) sheet(r).issues.push('Missing published assignment');
  return [...sheets.values()].sort((a,b)=>b.week.localeCompare(a.week)||a.member.localeCompare(b.member));
}

function handoff(sheet,org,batch,previous,review,approval) {
  const rows=sheet.lines.map(({date,site,assignment,number,start,end,source,adjustmentId,version,
    in:clockIn,out:clockOut,workedMs,overtimeMs})=>({date,site,assignment,number,start,end,source,adjustmentId,
      version,clockIn,clockOut,workedMs,regularMs:workedMs-overtimeMs,overtimeMs}));
  return JSON.stringify({format:'IEOSUIA-demo-hours-v1',org,member:sheet.member,week:sheet.week,
    timeZone:'Africa/Johannesburg',timestamps:'epoch milliseconds',batch,replaces:previous??null,
    reviewed:review.id,approved:approval.id,sourceHash:sheet.basis,rows,totals:sheet.totals},null,2)+'\n';
}

export function timesheetsPreview(shift,readForm,clock,groups,financeActors,roster,sources,storage) {
  const profiles=[],books=new Map(),commands=new Map(),{shiftId}=shift;
  for(const group of groups) {
    const org=group.org,company=org==='A'?1:org==='B'?2:null;
    const hr=group.actors.find(a=>a.role==='hr');
    const finance=company && financeActors.find(a=>a.org===company && a.role==='finance');
    if(hr) profiles.push({actor:hr,org,role:'hr',company:org});
    if(finance) profiles.push({actor:finance,org,role:'finance',company});
  }
  shift.timesheetActors=profiles.map(({org,role,actor:{id,label}})=>({org,role,id,label}));
  const writers=new Map();
  function apply(org,{sheetId,previous,token,fingerprint,event,file}) {
    const k=org+'/'+sheetId,book=books.get(k)??{history:[]};
    const invalid=()=>{throw new Error('Timesheet history mismatch');};
    if(previous!==(book.history.at(-1)?.id??null) || event.org!==org ||
      !token.startsWith(org+'/'+event.actor+'/') || commands.has(token)) invalid();
    if(event.op==='download') {
      if(!book.batch || event.batchId!==book.batch.id) invalid();
      commands.set(token,{fingerprint,receipt:book.batch});
      return;
    }
    if(event.op==='review') {
      if(hash(totals(event.lines))!==hash(event.totals)) invalid();
      book.lines=event.lines;
      book.review=event;
    } else if(event.op==='approve') {
      if(event.review!==book.review?.id || book.review.actor===event.actor) invalid();
      book.approval=event;
    } else if(event.op==='export') {
      if(sha(file)!==event.sha256 || JSON.parse(file).approved!==book.approval?.id) invalid();
      book.batch=event;
      book.file=file;
    } else if(event.op!=='return') invalid();
    book.history.push(event);
    books.set(k,book);
    commands.set(token,{fingerprint,receipt:event});
  }
  if(storage) for(const {org} of groups)
    writers.set(org,storage.open(org,'company',e=>apply(org,e),'timesheets'));
  return async(req,json,exports)=>{
    const requestId=randomUUID(),fail=(status,code)=>json(status,{requestId,code});
    const deny=()=>fail(403,'UNAVAILABLE'),bad=()=>fail(400,'INVALID_COMMAND'),stop=code=>fail(409,code);
    if(!['GET','POST'].includes(req.method)) return fail(405,'METHOD_UNAVAILABLE');
    const form=req.method==='POST'?await readForm(req,8192):null;
    if(form?.error) return fail(form.status,'INVALID_COMMAND');
    const id=req.headers['x-demo-actor'],profile=profiles.find(p=>p.actor.id===id);
    if(!profile) return deny();
    const {org,actor,role,company}=profile;
    if(actor.revoked || actor.org!==company || actor.role!==role || (exports && role!=='finance')) return deny();
    const now=clock(),rows=reconcileHours(roster(org),sources(org,now));
    const bookKey=r=>org+'/'+r.id;
    function view(r) {
      const book=books.get(bookKey(r)),history=book?.history??[],last=history.at(-1);
      const basis=hash([r.lines,r.issues]),changed=!!last && last.basis!==basis;
      const state=changed || !last?'Draft':last.state;
      const lines=state==='Draft'?r.lines:book.lines;
      const version=hash([basis,last?.id]);
      return {...r,lines,history,basis,state,version,changed,totals:totals(lines),
        previous:book?.batch?.id,batch:state==='Exported'?book.batch:undefined};
    }
    const result=(receipt=null,replay=false,file)=>json(200,{requestId,actor:id,org,role,shiftId,
      rows:rows.map(view),receipt,replay,file});
    if(!form) return result();
    const b=form.input,key=req.headers['idempotency-key'],op=b?.op;
    if(typeof op!=='string' || !Object.hasOwn(roles,op) ||
      !/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(key??'')) return bad();
    if(roles[op]!==role || exports!==['export','download'].includes(op)) return deny();
    const fields=['shiftId','org','id','version','op'];
    if(op==='review') fields.push('claims');
    if(op==='return') fields.push('reason');
    if(!exact(b,fields) || typeof b.version!=='string') return bad();
    const raw=rows.find(r=>r.id===b.id);
    if(!raw || org!==b.org) return deny();
    if(shiftId!==b.shiftId) return stop('SHIFT_CHANGED');
    const r=view(raw),k=bookKey(r),book=books.get(k)??{history:[]};
    const token=[org,id,key].join('/'),fingerprint=hash(fields.slice(1).map(f=>b[f])),prior=commands.get(token);
    if(prior && prior.fingerprint!==fingerprint) return stop('KEY_CONFLICT');
    if(prior && op!=='download') return result(prior.receipt,true);
    if(r.version!==b.version) return stop('REFRESH');
    if(r.issues.length || !r.lines.length) return stop('UNRESOLVED');
    async function commit(event,file) {
      const change={key:randomUUID(),at:event.at,sheetId:r.id,previous:book.history.at(-1)?.id??null,
        token,fingerprint,event,file};
      if(storage) return writers.get(org)(change);
      apply(org,change);
      return true;
    }
    if(op==='download') {
      if(r.state!=='Exported' || sha(book.file)!==r.batch.sha256) return stop('NOT_READY');
      if(!prior && commands.size>=500) return stop('FULL');
      if(!prior && !await commit({op,org,actor:id,requestId,at:now,batchId:r.batch.id})) return stop('FULL');
      return result(r.batch,!!prior,book.file);
    }
    if(commands.size>=500) return stop('FULL');
    const event={id:randomUUID(),requestId,org,actor:id,by:actor.label,at:now,op,basis:r.basis,
      before:r.state,totals:r.totals};
    let file;
    if(op==='review') {
      if(r.state!=='Draft') return stop('STATE');
      if(!Array.isArray(b.claims) || b.claims.length!==r.lines.length) return bad();
      const lines=[];
      for(const [i,row] of r.lines.entries()) {
        const claim=b.claims[i];
        if(!exact(claim,['assignment','minutes']) || claim.assignment!==row.assignment ||
          !Number.isSafeInteger(claim.minutes) || claim.minutes<0 || claim.minutes>Math.floor(row.workedMs/60000))
          return stop('INVALID_OVERTIME');
        lines.push({...row,overtimeMs:claim.minutes*60000});
      }
      event.state='Reviewed';
      event.totals=totals(lines);
      event.lines=lines;
    } else if(op==='return') {
      if(r.state!=='Reviewed') return stop('STATE');
      if(typeof b.reason!=='string' || !b.reason.trim() || b.reason.length>160 || /[\x00-\x1f\x7f]/.test(b.reason)) return bad();
      event.reason=b.reason.trim();
      event.state='Draft';
    } else if(op==='approve') {
      if(r.state!=='Reviewed' || book.review.actor===id) return stop('STATE');
      event.state='Approved';
      event.review=book.review.id;
    } else {
      if(r.state!=='Approved' || book.approval.basis!==r.basis || book.approval.review!==book.review.id)
        return stop('STATE');
      event.state='Exported';
      file=handoff(r,org,event.id,r.previous,book.review,book.approval);
      event.sha256=sha(file);
      event.replaces=r.previous;
    }
    if(!await commit(event,file)) return stop('FULL');
    return result(event);
  };
}
