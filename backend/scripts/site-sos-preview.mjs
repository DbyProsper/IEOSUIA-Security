import {randomUUID,createHash} from 'node:crypto';
import {appendFileSync,readFileSync,statSync} from 'node:fs';
import {bookAccessError} from './occurrence-book-preview.mjs';

const roles=new Map([['raise','guard'],['acknowledge','operator'],['escalate','operator'],['resolve','supervisor']]);
const outcomes=['Drill completed','Accidental activation confirmed'];
const uuid=v=>typeof v==='string' && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const windowMs=30000;
const same=(a,b)=>a.org===b.org && a.site===b.site;
const iso=t=>new Date(t).toISOString();

// Single-process training journal. Only the launcher supplies its private local path.
// Persist a complete transition before exposing it. Never skip an unreadable record.
export function siteSos(shift,readForm,clock,access,journal) {
  const store=access.response;
  if(!store && !journal) throw new Error('A local drill journal is required');
  const {shiftId}=shift;
  const guards=shift.scanActors.filter(a=>a.role==='guard');
  const profiles=guards.flatMap(g=>[g,{id:'operator-'+g.org,label:'Operator · '+g.org,
    role:'operator',org:g.org,site:g.site},shift.scanActors.find(a=>same(a,g) && a.role==='supervisor')]);
  shift.sosDrill=true;
  shift.sosProfiles=profiles;
  const signals=[],receipts=new Map();
  let head=null,failed=false,size=0;
  const latest=a=>signals.findLast(r=>same(r,a));
  const receiptKey=(org,id)=>store?org+'/'+id:id;
  function apply(event,digest) {
    const {org,site,id,op,version,at,commandId,requestId,actor,reason,signature,evidence,createdAt}=event;
    let row=latest(event);
    if((!store && (event.prev!==head || event.seq!==receipts.size+1 || hash(event)!==digest)) ||
       !guards.some(g=>same(event,g)) || receipts.has(receiptKey(org,commandId)) || !uuid(commandId) ||
       !roles.has(op) || !Number.isFinite(Date.parse(at))) throw new Error('Invalid drill journal');
    if(op==='raise') {
      if((row && !row.outcome) || version!==1 || (store?(!/^SOS-\d{4,}$/.test(id) || signals.some(s=>s.id===id)):id!=='SOS-'+(1001+signals.length))) throw new Error('Invalid drill receipt');
      row={org,site,id,version:0,createdAt,evidence,receivedAt:at,deadline:iso(Date.parse(at)+windowMs),events:[]};
      signals.push(row);
    }
    if(!row || row.id!==id || row.outcome || row.version+1!==version) throw new Error('Invalid drill transition');
    const from=row.state??'Created';
    if(op==='acknowledge') row.acknowledgedAt=at;
    if(op==='escalate') row.escalatedAt=at;
    if(op==='resolve') row.outcome=reason;
    row.state=row.outcome?'Resolved':row.escalatedAt?'Escalated':row.acknowledgedAt?'Acknowledged':'Received';
    row.version=version;
    row.events.push({op,actor,at,reason,requestId,version,from,to:row.state});
    receipts.set(receiptKey(org,commandId),{signature,receipt:{commandId,id,requestId,at,version,op}});
    head=digest;
  }
  store?.register('sos',e=>{
    const c=e.change,row=latest(c),timer=c.actor==='Demo timer';
    const person=profiles.find(p=>same(p,c) && p.role===roles.get(c.op) && p.label===c.actor);
    if(c.org!==e.org || e.actor!==(timer?'sos-clock':person?.id) || c.commandId!==e.key ||
       c.requestId!==e.requestId || c.at!==e.at || (timer && c.op!=='escalate') ||
       (c.op==='raise' && (!c.evidence?.clockIn || !Number.isFinite(Date.parse(c.createdAt)))) ||
       (c.op==='acknowledge' && row?.acknowledgedAt) ||
       (c.op==='escalate' && (row?.escalatedAt || (timer?
         row?.acknowledgedAt || Date.parse(c.at)<Date.parse(row?.deadline):!row?.acknowledgedAt))) ||
       (c.op==='resolve' && (!row?.acknowledgedAt || !row.escalatedAt || !outcomes.includes(c.reason))))
      throw new Error('Invalid SOS history');
    apply(c);
    if(c.op==='escalate') access.alerts.sos?.(latest(c));
  });
  if(!store) try {
    size=statSync(journal).size;
    if(size>8*1024*1024) throw new Error('Drill journal full');
    const lines=readFileSync(journal,'utf8').split('\n');
    if(lines.pop()!=='') throw new Error('Truncated drill journal');
    for(const line of lines) {
      const {event,digest}=JSON.parse(line);
      apply(event,digest);
    }
  } catch(error) {
    if(error.code!=='ENOENT') throw new Error('Cannot verify the SOS drill journal. Preserve it for review.');
  }
  function persist(change,actor='sos-clock') {
    if(store) return store.save(change.org,{kind:'sos',key:change.commandId,actor,
      requestId:change.requestId,at:change.at,change});
    if(failed) return false;
    const event={seq:receipts.size+1,prev:head,...change},digest=hash(event);
    try {
      const line=JSON.stringify({event,digest})+'\n';
      if(size && statSync(journal).size!==size) throw new Error('Drill journal changed');
      appendFileSync(journal,line,{flag:size?'a':'wx',flush:true,mode:0o600});
      size+=Buffer.byteLength(line);
      apply(event,digest);
    } catch {
      failed=true;
      return false;
    }
    if(change.op==='escalate') access.alerts.sos?.(latest(change));
    return true;
  }
  const overdue=(row,now)=>row && !row.acknowledgedAt && !row.escalatedAt && now>=Date.parse(row.deadline);
  async function advance(now) {
    for(const guard of guards) {
      const row=latest(guard);
      if(!overdue(row,now)) continue;
      const saved=persist({org:row.org,site:row.site,id:row.id,version:row.version+1,actor:'Demo timer',op:'escalate',
        reason:'Acknowledgement overdue',at:iso(now),commandId:randomUUID(),requestId:randomUUID()});
      if(store && !await saved) throw new Error('SOS escalation unconfirmed');
    }
  }
  // Elapsed deadlines are also evaluated on recovery and before any acknowledgement.
  for(const row of signals) if(row.escalatedAt && !row.outcome) access.alerts.sos?.(row);
  let timer;
  function start() {
    if(timer) return;
    let pending=false;
    timer=setInterval(()=>{
      if(!store) return void advance(clock());
      if(pending || !guards.some(g=>overdue(latest(g),clock()))) return;
      pending=true;
      Promise.resolve(access.storage.run(null,()=>{},()=>advance(clock()))).finally(()=>{pending=false;});
    },500);
    timer.unref();
  }
  if(!store) {void advance(clock());start();}
  function openAt(site,org) {
    if(!store) void advance(clock());
    const row=latest({site:site+1,org});
    if(failed) return [{id:'SOS-UNKNOWN',name:'SOS journal unavailable',priority:'Critical',state:'Unconfirmed',sos:true}];
    return row && !row.outcome?[{id:row.id,name:'Open SOS drill',priority:'Critical',sos:true,
      state:row.state,version:row.version}]:[];
  }
  async function handle(req,json) {
    const requestId=randomUUID(),fail=(status,code)=>json(status,{requestId,code});
    const deny=()=>fail(403,'UNAVAILABLE'),invalid=()=>fail(400,'INVALID_COMMAND');
    const conflict=()=>fail(409,'REVIEW_LATEST'),unavailable=()=>fail(503,'RECEIPT_UNAVAILABLE');
    if(!['GET','POST'].includes(req.method)) return fail(405,'METHOD_UNAVAILABLE');
    const form=req.method==='POST'?await readForm(req,2048):null;
    if(form?.error) return invalid();
    const b=form?.input,actor=profiles.find(p=>p.id===req.headers['x-demo-actor']);
    if(!actor) return deny();
    const {org,site}=actor,now=clock();
    if(actor.role!=='operator') {
      const code=bookAccessError(access,actor,req,shiftId,b??null,now);
      if(code) return fail(403,code);
    }
    if(store) await advance(now);
    else void advance(now);
    if(failed) return unavailable();
    const guard=guards.find(g=>same(g,actor));
    const g=access.handsets.find(h=>same(h,guard) && h.device===guard.device && h.owner===guard.id);
    const duty=g && access.duty(g,now);
    const roster=duty && access.roster(org).find(p=>p.site===site && p.assignment===duty.assignment);
    const evidence=roster?{guard:guard.label,device:guard.device,post:roster.post,number:duty.number,
      clockIn:duty.clockIn,since:iso(duty.since),assignment:duty.assignment}:null;
    const result=(receipt=null,replay=false)=>json(200,{requestId,shiftId,org,site,siteName:shift.sites[site-1].name,
      actor:actor.id,now:iso(now),timeoutSeconds:windowMs/1000,outcomes,receipt,replay,evidence,
      drill:latest(actor)??null,previous:signals.filter(r=>same(r,actor)).slice(-6,-1).reverse()});
    if(!form) return result();
    const key=req.headers['idempotency-key'];
    if(!uuid(key) || !b || key!==b.commandId || !roles.has(b.op) || typeof b.id!=='string' ||
       !Number.isSafeInteger(b.version) || !uuid(b.shiftId)) return invalid();
    const raise=b.op==='raise';
    const fields=['commandId','shiftId','org','site','op','id','version',...(raise?['createdAt','clockIn']:
      b.op==='resolve'?['outcome','confirmed']:[])];
    if(Object.keys(b).length!==fields.length || !fields.every(k=>Object.hasOwn(b,k))) return invalid();
    if(b.org!==org || b.site!==site || roles.get(b.op)!==actor.role) return deny();
    const signature=hash([actor.id,...fields.map(k=>b[k])]),prior=receipts.get(receiptKey(org,key));
    // Freshly authorized actor may recover an identical lost receipt after restart.
    if(prior) return prior.signature===signature?result(prior.receipt,true):conflict();
    if(store?.used(org,key)) return conflict();
    if(b.shiftId!==shiftId) return fail(409,'SHIFT_CHANGED');
    const row=latest(actor);
    if(b.id!==(row?.id??'') || b.version!==(row?.version??0)) return conflict();
    const change={org,site,op:b.op,actor:actor.label,id:b.id,version:b.version+1,at:iso(now),signature,commandId:key,requestId};
    if(raise) {
      if(row && !row.outcome) return conflict();
      if(signals.length>=1000) return fail(409,'DEMO_FULL');
      if(!evidence || b.clockIn!==evidence.clockIn) return fail(409,'DUTY_CHANGED');
      const created=Date.parse(b.createdAt);
      if(!Number.isFinite(created) || iso(created)!==b.createdAt || created<duty.since || created>now+5000) return invalid();
      Object.assign(change,{id:'SOS-'+(1001+signals.length),version:1,evidence,createdAt:b.createdAt});
    } else {
      if(!row || row.outcome) return conflict();
      if(b.op==='acknowledge' && row.acknowledgedAt) return conflict();
      if(b.op==='escalate') {
        if(!row.acknowledgedAt || row.escalatedAt) return conflict();
        change.reason='Operator requested review';
      }
      if(b.op==='resolve') {
        if(!row.acknowledgedAt || !row.escalatedAt) return conflict();
        if(!outcomes.includes(b.outcome) || b.confirmed!==true) return invalid();
        change.reason=b.outcome;
      }
    }
    const saved=persist(change,actor.id);
    if(!(store?await saved:saved)) return unavailable();
    return result(receipts.get(receiptKey(org,key)).receipt);
  }
  return {openAt,handle,start,advance,dispose:()=>clearInterval(timer)};
}
