import {isDeepStrictEqual} from 'node:util';
import {randomUUID} from 'node:crypto';
import {checkProof,deviceBlock} from './devices-preview.mjs';

// SEC-047. Isolated transport receipts for synthetic events. No operational side effects.
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const kinds=['incident','checkpoint','clock','sos'];
const exact=(obj,keys)=>obj && typeof obj==='object' && !Array.isArray(obj) &&
  Object.keys(obj).length===keys.length && keys.every(k=>Object.hasOwn(obj,k));
const validId=id=>typeof id==='string' && uuid.test(id);
const fingerprint=e=>JSON.stringify([e.id,e.seq,e.at,e.kind]);

export function offlineExample(now) {
  return ['A','B'].map((org,i)=>({
    org,site:i?4:1,device:'Demo handset '+org,owner:'guard-'+org,expires:now+86400000,
    actors:['guard','supervisor'].map(role=>({id:role+'-'+org,role,org,site:i?4:1,
      label:(role==='guard'?'Guard':'Supervisor')+' · '+org})),
    state:'ACTIVE',rows:[],commands:new Map(),version:1,revocation:null
  }));
}
function classify(rows,event,now) {
  if (event.at>now+60000 || (rows.length && rows.at(-1).event.at>event.at)) return 'CLOCK_SKEW';
  if (event.kind==='clock') return 'MISSING_EVIDENCE';
  if (event.kind==='checkpoint' && rows.some(r=>r.event.kind==='checkpoint')) return 'REPEAT_SCAN';
  if (event.kind==='sos' && rows.some(r=>r.event.kind==='sos')) return 'REPEAT_DRILL';
  return null;
}

// Check the original synthetic receipt before publishing any recovered queue state.
export function validateOfflineChange(g,change) {
  const {actor,kind,command,payload,upload,retry,at,requestId,auditReceipt:r}=change;
  const member=g.actors.find(a=>a.id===actor);
  const key=command.split('/').at(-1);
  if(!member || member.role!==(kind==='sync'?'guard':'supervisor') ||
     !validId(key) || command!==[g.org,actor,kind,key].join('/') ||
     !Number.isSafeInteger(at) || !r || r.actor!==actor || r.by!==member.label ||
     r.site!==g.site || r.device!==g.device || r.org!==g.org ||
     (!retry && (r.at!==at || r.requestId!==requestId || r.version!==g.version+1)))
    throw Error('Offline actor or receipt mismatch');
  if(kind==='sync') {
    if(!exact(upload,['id','kind','seq','at']) || !validId(upload.id) ||
       !Number.isSafeInteger(upload.at) || upload.at<0 || upload.at>8640000000000000 ||
       !kinds.includes(upload.kind) || payload!==fingerprint(upload) || !change.publicKey ||
       (g.appKey && g.appKey!==change.publicKey)) throw Error('Offline event mismatch');
    const original=g.rows.find(row=>row.event.id.toLowerCase()===upload.id.toLowerCase());
    if(retry) {
      if(!isDeepStrictEqual(original?.event,upload) || !isDeepStrictEqual(original.receipt,r))
        throw Error('Offline retry mismatch');
    } else {
      const reason=classify(g.rows,upload,at);
      if(original || upload.seq!==g.rows.length+1 || r.seq!==upload.seq || r.target!==upload.id ||
         r.reason!==reason || r.before!=='QUEUED' || r.after!==(reason?'CONFLICT':'APPLIED'))
        throw Error('Offline classification mismatch');
    }
  } else {
    const decision=kind==='resolve'?(r.after==='RETAINED'?'retain':'exclude'):null;
    if(retry || upload || (kind==='resolve' && (r.before!=='CONFLICT' || !['RETAINED','REJECTED'].includes(r.after))) ||
       (kind==='revoke' && (r.before!==g.state || r.after!=='REVOKED' || r.target)) ||
       payload!==JSON.stringify([g.version,r.target,decision]) || change.publicKey!==g.appKey)
      throw Error('Offline decision mismatch');
  }
  return [g.org,actor,kind,key.toLowerCase()].join('/');
}

function deliverySummary(rows) {
  const counts={through:rows.at(-1)?.event.seq??0,applied:0,open:0,retained:0,excluded:0};
  for (const row of rows) {
    if (row.receipt.after==='APPLIED') counts.applied++;
    else if (!row.review) counts.open++;
    else if (row.review.after==='RETAINED') counts.retained++;
    else counts.excluded++;
  }
  return counts;
}

export function offlinePreview(shift,readForm,clock,groups=offlineExample(clock()),handsetActive=()=>true) {
  shift.offlineActors=groups.flatMap(g=>g.actors.map(({id,role,label})=>
    ({id,role,label,org:g.org,site:g.site,device:g.device})));
  return async (req,json)=>{
    const requestId=randomUUID();
    const fail=(status,code,extra={})=>json(status,{requestId,code,...extra});
    const deny=()=>fail(403,'UNAVAILABLE');
    if (!['GET','POST'].includes(req.method)) return fail(405,'METHOD_UNAVAILABLE');
    const form=req.method==='POST'?await readForm(req,1536):null;
    if (form?.error) return fail(form.status,'INVALID_COMMAND');
    const id=req.headers['x-demo-actor'];
    const g=groups.find(group=>group.actors.some(a=>a.id===id));
    const actor=g?.actors.find(a=>a.id===id);
    if (!actor || actor.revoked || actor.org!==g.org || actor.site!==g.site ||
        !['guard','supervisor'].includes(actor.role)) return deny();
    const guard=actor.role==='guard';
    if (guard && actor.id!==g.owner) return deny();
    const now=clock(),blocked=deviceBlock(g,now,handsetActive);
    const context={shiftId:shift.shiftId,device:g.device,site:g.site};
    const result=(receipt=null,replay=false)=>json(200,{...context,actor:id,requestId,receipt,replay,
      version:g.version,blocked:g.revocation?'REVOKED':blocked,expires:g.expires,
      revocation:g.revocation,rows:guard && blocked?[]:g.rows,
      delivery:guard && blocked?null:deliverySummary(g.rows)});
    if (!form) {
      if (guard && !blocked && g.appKey) {
        const error=checkProof(groups,g,req,shift.shiftId,null,now);
        if(error) return fail(403,error);
      }
      return result();
    }
    if (guard && blocked) return fail(403,'DEVICE_'+blocked);
    const b=form.input,key=req.headers['idempotency-key'];
    const invalid=()=>fail(400,'INVALID_COMMAND');
    const ops={sync:['event'],resolve:['target','version','decision'],revoke:['version']};
    if (!validId(key) || typeof b?.op!=='string' || !Object.hasOwn(ops,b.op) ||
        !exact(b,['op','shiftId','site','device',...ops[b.op]])) return invalid();
    if (guard!==(b.op==='sync') || b.site!==g.site || b.device!==g.device) return deny();
    if (b.shiftId!==shift.shiftId) return fail(409,'SHIFT_CHANGED');
    const e=b.event;
    if (guard && (!exact(e,['id','seq','at','kind']) || !validId(e.id) ||
        !Number.isSafeInteger(e.seq) || e.seq<1 || !Number.isSafeInteger(e.at) ||
        e.at<0 || e.at>8640000000000000 || !kinds.includes(e.kind))) return invalid();
    if (!guard && !Number.isSafeInteger(b.version)) return invalid();
    if (b.op==='resolve' && (!validId(b.target) || !['retain','exclude'].includes(b.decision))) return invalid();

    if(guard) {
      const error=checkProof(groups,g,req,shift.shiftId,b,now);
      if(error) return fail(403,error);
    }
    const command=[g.org,id,b.op,key.toLowerCase()].join('/');
    const payload=guard?fingerprint(e):JSON.stringify([b.version,b.target,b.decision]);
    const prior=g.commands.get(command);
    if (prior) return prior.payload===payload?result(prior.receipt,true):fail(409,'KEY_CONFLICT');
    if (g.commands.size>=600) return fail(409,'PREVIEW_FULL');
    const remember=async(receipt,replay=false)=>{
      if(g.saveDevice) {
        const saved=await g.saveDevice({kind:b.op,at:now,actor:id,requestId,command,payload,
          auditReceipt:receipt,retry:replay,upload:e,publicKey:g.appKey??(guard?req.headers['x-app-key']:undefined)});
        return saved?result(receipt,replay):fail(503,'STORAGE_UNAVAILABLE');
      }
      g.commands.set(command,{payload,receipt});
      return result(receipt,replay);
    };
    const audit={...context,requestId,actor:id,by:actor.label,org:g.org,at:now,version:g.version+1};
    if (guard) {
      const original=g.rows.find(r=>r.event.id.toLowerCase()===e.id.toLowerCase());
      if (original) return fingerprint(original.event)===payload?
        remember(original.receipt,true):fail(409,'ID_COLLISION');
      const expected=g.rows.length+1;
      if (e.seq!==expected) return fail(409,e.seq>expected?'GAP':'SEQUENCE_TAKEN',{expected});
      if (expected>150) return fail(409,'PREVIEW_FULL');
      const reason=classify(g.rows,e,now);
      const receipt={...audit,target:e.id,seq:e.seq,before:'QUEUED',after:reason?'CONFLICT':'APPLIED',reason};
      // Only the original demo fixtures start active without a key. Pin on first accepted upload.
      if(g.saveDevice) return remember(receipt);
      g.appKey??=req.headers['x-app-key'];
      g.rows.push({event:e,receipt,review:null});
      g.version++;
      return remember(receipt);
    }
    const row=b.op==='resolve'?g.rows.find(r=>r.event.id===b.target):null;
    if (b.op==='resolve' && !row) return deny();
    if (g.version!==b.version) return fail(409,'REFRESH');
    if (b.op==='revoke') {
      if (blocked && !['EMPLOYMENT','LOST'].includes(blocked)) return fail(409,'DEVICE_INACTIVE');
      const revoked={...audit,before:g.state,after:'REVOKED',reason:'Revoked from offline queue'};
      if(g.saveDevice) return remember(revoked);
      g.revocation=revoked;
      g.version++;
      return remember(g.revocation);
    }
    if (row.receipt.after!=='CONFLICT' || row.review) return fail(409,'NOT_OPEN');
    // Neither choice converts quarantined evidence into attendance or patrol credit.
    const review={...audit,target:b.target,before:'CONFLICT',after:b.decision==='retain'?'RETAINED':'REJECTED'};
    if(g.saveDevice) return remember(review);
    row.review=review;
    g.version++;
    return remember(row.review);
  };
}
