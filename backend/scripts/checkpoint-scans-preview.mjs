// SEC-021. The browser simulates presentations. No physical tag, camera or external provider.
import {randomUUID} from 'node:crypto';
import {checkProof,deviceBlock} from './devices-preview.mjs';
import {patrolExecution,validRunCommand} from './patrol-runs-preview.mjs';

const uuid=s=>typeof s==='string' && /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(s);
const fields=['shiftId','org','site','device','assignment','clockIn','patrol','route','version','point','ticket','at','method','sample'];
const samples=['current','copy','site','route','shift','expired','outage'];
const exact=b=>b && typeof b==='object' && Object.keys(b).length===fields.length && fields.every(k=>Object.hasOwn(b,k));

export function checkpointScansPreview({shift,readForm,clock,handsets,active,duty,routes,credentials,advance,evaluate,storage}) {
  const {shiftId}=shift,logs=new Map(),tickets=new Map(),commands=new Map();
  const devices=handsets.filter(g=>!g.staffOwner);
  for(const g of devices) {
    const patrol=shift.patrols.find(p=>p.site+1===g.site && (shift.runDemo?p.scanRequired:p.state==='In progress'));
    const run=patrol && routes.assigned(g.org,g.site,patrol.id);
    if(!run || run.points.length!==patrol.total) continue;
    patrol.scanRequired=true;
    const nfc=g.org==='A';
    // Local NFC tags are independent of QR credentials. Use the same mock signing contract.
    const tags=run.points.map((point,i)=>{
      const tag={id:randomUUID(),org:g.org,site:patrol.site,route:patrol.id,point:i+1,
        shiftId,issued:clock(),expires:clock()+86400000,state:'ACTIVE',checkpoint:point.id};
      tag.signature=credentials.provider.issue(tag);
      return tag;
    });
    const log={patrol,run,nfc,tags,events:[]};
    if(shift.runDemo) log.execution=patrolExecution(log,evaluate);
    logs.set(g,log);
  }
  shift.scanActors=shift.attendanceActors.filter(a=>devices.some(g=>logs.has(g) &&
    a.org===g.org && a.site===g.site && a.device===g.device && [g.owner,g.guardian].includes(a.id)));

  // Interleave scans with the requisite start receipt so replay follows commit order.
  // Only receipts survive a restart. Unused tickets and app proofs remain session-bound.
  const writers=new Map();
  function apply(org,change) {
    const {kind,receipt:r,token,fingerprint}=change;
    const g=devices.find(d=>d.org===org && d.site===r.site && d.device===r.device);
    const log=logs.get(g),invalid=()=>{throw new Error('Invalid checkpoint history');};
    if(!log || r.org!==org || r.actor!==g.owner || r.route!==log.run.route ||
      r.patrol!==log.patrol.id || r.version!==log.run.version || !token.startsWith(r.actor+'/')) invalid();
    if(kind==='run') return log.execution.apply(change);
    const point=log.run.points[r.number-1],start=log.execution?.started();
    if(kind!=='scan' || commands.has(token) || !point || r.checkpoint!==point.id ||
      (log.execution && (!start || start.assignment!==r.assignment || start.clockIn!==r.clockIn))) invalid();
    if(r.status==='Recorded') {
      if(r.outcome!=='VALID' || log.patrol.state!=='In progress' || r.number!==log.patrol.completed+1) invalid();
      log.assignment=r.assignment;
      advance(log.patrol,r.number,r.id,r.received);
    } else if(r.status!=='Rejected' || r.outcome==='VALID') invalid();
    log.events.push(r);
    commands.set(token,{fingerprint,receipt:r});
  }
  if(storage) for(const org of new Set(devices.map(g=>g.org)))
    writers.set(org,storage.open(org,'company',e=>apply(org,e),'scans'));

  const handle=async(req,json,runRequest=false)=>{
    const requestId=randomUUID(),fail=(status,code)=>json(status,{requestId,code});
    const deny=()=>fail(403,'UNAVAILABLE'),bad=()=>fail(400,'INVALID_COMMAND'),stop=code=>fail(409,code);
    if(!['GET','POST'].includes(req.method)) return fail(405,'METHOD_UNAVAILABLE');
    const form=req.method==='POST'?await readForm(req,2048):null;
    if(form?.error) return fail(form.status,'INVALID_COMMAND');
    const id=req.headers['x-demo-actor'],viewer=shift.scanActors.find(a=>a.id===id);
    if(!viewer) return deny();
    const g=devices.find(d=>d.org===viewer.org && d.site===viewer.site && d.device===viewer.device);
    const actor=g?.actors.find(a=>a.id===id && a.org===g.org && a.site===g.site && !a.revoked && a.role===viewer.role);
    const guard=actor?.role==='guard',log=logs.get(g);
    if(!actor || !log || (guard?id!==g.owner:actor.role!=='supervisor' || id!==g.guardian || form)) return deny();
    const {org,site,device}=g,{patrol,run,nfc,events,tags,execution}=log;
    const now=clock(),blocked=deviceBlock(g,now,active);
    if(guard && blocked) return fail(403,'DEVICE_'+blocked);
    const b=form?.input,key=req.headers['idempotency-key'];
    if(form) {
      if(!uuid(key)) return bad();
      if(runRequest) {
        if(!execution || !validRunCommand(b)) return bad();
      } else if(!exact(b) || !uuid(b.ticket) || !Number.isSafeInteger(b.at) || b.at<0 ||
         b.at>8640000000000000 || !['QR','NFC'].includes(b.method) || !samples.includes(b.sample)) return bad();
      if(b.org!==org || b.site!==site || b.device!==device || b.patrol!==patrol.id || b.route!==run.route ||
        b.version!==run.version || (!runRequest && !run.points.some(p=>p.id===b.point && p.site===site))) return deny();
      if(b.shiftId!==shiftId) return stop('SHIFT_CHANGED');
      if(b.method==='NFC' && !nfc) return stop('NO_NFC');
    }
    if(guard && (form || g.appKey)) {
      const error=checkProof(handsets,g,req,shiftId,b??null,now);
      if(error) return fail(403,error);
    }
    const session=duty(g,now);
    const started=execution?.started();
    const ready=session && g.appKey && !blocked && (!log.assignment || log.assignment===session.assignment) &&
      (!started || (started.assignment===session.assignment && started.clockIn===session.clockIn));
    const pointAt=i=>run.points[i-1];
    const qrAt=i=>credentials.points.get(patrol.id+'-'+i)?.rows[0];
    const context={org,site,shiftId,device,patrol:patrol.id,route:run.route,version:run.version};
    function result(receipt=null,replay=false) {
      const number=patrol.completed+1,point=pointAt(number);
      let capture;
      if(guard && ready && point && patrol.state==='In progress') {
        for(const [k,t] of tickets) if(t.expires<now && !t.used) tickets.delete(k);
        if(tickets.size<1000) {
          capture={...context,assignment:session.assignment,clockIn:session.clockIn,point:point.id,ticket:randomUUID()};
          tickets.set(capture.ticket,{capture,id,number,issued:now,expires:now+300000,qr:qrAt(number)?.id});
        }
      }
      return json(200,{...context,requestId,actor:id,now,receipt,replay,nfc,
        guard:shift.scanActors.find(a=>a.id===g.owner).label,siteName:session?.siteName??shift.sites[patrol.site].name,
        name:patrol.name,total:patrol.total,completed:patrol.completed,state:patrol.state,
        session:ready?session:undefined,capture,point:ready || !guard?point:undefined,execution:execution?.timeline(),
        events:events.slice().reverse(),provider:'BLOCKED_EXTERNAL'});
    }
    if(!form) return result();
    async function commit(change) {
      if(storage) return writers.get(org)({...change,key:randomUUID(),at:now});
      apply(org,change);
      return true;
    }
    if(runRequest) return execution.change({b,key,commit,actor:id,now,context,requestId,session:ready?session:null,result,stop});
    const token=id+'/'+key,fingerprint=JSON.stringify(fields.slice(1).map(k=>b[k])),prior=commands.get(token);
    if(prior) return prior.fingerprint===fingerprint?result(prior.receipt,true):stop('KEY_CONFLICT');
    if(!ready || session.assignment!==b.assignment || session.clockIn!==b.clockIn) return stop('DUTY_CHANGED');
    const ticket=tickets.get(b.ticket);
    if(!ticket) return stop('EXPIRED_TICKET');
    if(ticket.id!==id || Object.entries(ticket.capture).some(([k,v])=>b[k]!==v)) return deny();
    if(events.length>=200) return stop('FULL');
    const {number}=ticket,point=pointAt(number),qr=b.method==='QR',row=qr?qrAt(number):tags[number-1];
    function verify() {
      if(ticket.used) return 'REPLAY';
      if(execution && patrol.state!=='In progress') return 'RUN_CLOSED';
      if(started && b.at<started.at) return 'STALE';
      if(patrol.state!=='In progress' || number!==patrol.completed+1) return 'OUT_OF_ORDER';
      if(now>ticket.expires || b.at<ticket.issued-5000 || b.at<session.since || b.at>=session.end ||
        b.at>now+5000 || now-b.at>120000 || events.some(e=>e.status==='Recorded' && e.at>b.at)) return 'STALE';
      if(qr && row?.id!==ticket.qr) return 'QR_CHANGED';
      if(!qr && row.checkpoint!==point.id) return 'MISMATCH';
      const expected={org,site:site-1,route:patrol.id,point:number,shiftId:qr?(credentials.shifts?.get(org)??shiftId):shiftId};
      // Simulate a valid tag from another context by presenting different signed claims.
      let presented=row;
      if(row && ['site','route','shift'].includes(b.sample)) {
        const k=b.sample==='shift'?'shiftId':b.sample;
        presented={...row,[k]:'other'};
        presented.signature=credentials.provider.issue(presented);
      }
      const outcome=credentials.provider.check(presented,expected,now,b.sample==='route'?'current':b.sample,
        {org,device,id,route:patrol.id});
      if(outcome==='MISMATCH' && ['site','route','shift'].includes(b.sample)) return 'WRONG_'+b.sample.toUpperCase();
      return outcome;
    }
    const outcome=verify(),accepted=outcome==='VALID';
    const receipt={...context,id:randomUUID(),requestId,actor:id,member:session.member,
      assignment:session.assignment,shiftVersion:session.number,clockIn:session.clockIn,
      number,checkpoint:point.id,label:point.label,method:b.method,at:b.at,received:now,
      outcome,status:accepted?'Recorded':'Rejected',credential:qr?ticket.qr:row.id};
    if(accepted) await evaluate(patrol.site);
    if(!await commit({kind:'scan',token,fingerprint,receipt})) return stop('FULL');
    ticket.used=true;
    if(accepted) await evaluate(patrol.site);
    return result(receipt);
  };
  handle.analyticsRuns=org=>[...logs].filter(([g,log])=>g.org===org && log.execution)
    .map(([g,{patrol,execution}])=>({site:g.site,id:patrol.id,dueAt:patrol.dueAt,
      state:patrol.state,revision:1+execution.timeline().revision}));
  return handle;
}
