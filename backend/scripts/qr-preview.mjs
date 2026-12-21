// SEC-043. Local mock-v1. No camera input, physical access or patrol completion.
import {createHmac, randomBytes, randomUUID, timingSafeEqual} from 'node:crypto';

const lifetime = 8 * 3600_000;
const samples = ['current','copy','unknown','signature','expired','route','company','offline','outage'];
const actions = ['issue','verify','activate','revoke','scan'];
const reasons = ['Replaced','Damaged','Suspected copy'];
const keyFormat = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const claims = c => [c.id,c.org,c.site,c.route,c.point,c.shiftId,c.issued,c.expires];

// The issuer and verifier share an ephemeral key for this preview process only.
export function mockQrProvider() {
  const secret = randomBytes(32);
  const sign = data => createHmac('sha256',secret).update(JSON.stringify(data)).digest();
  const seen = new Set();
  const last = new Map();
  function check(row, binding, now, sample, actor) {
    if (sample === 'outage') return 'UNAVAILABLE';
    if (sample === 'offline') return 'STALE_VALIDATOR';
    if (sample === 'unknown' || !row) return 'UNKNOWN';
    if (row.state === 'REVOKED') return 'REVOKED';
    if (row.state !== 'ACTIVE' && actor) return 'INACTIVE';

    const presented = {...row};
    if (sample === 'signature') presented.signature = Buffer.alloc(32);
    if (sample === 'expired') presented.expires = now;
    if (sample === 'route') presented.route = 'unassigned';
    if (sample === 'company') presented.org = 'unassigned';
    // Other issuer-signed samples exercise binding and expiry independently.
    if (['expired','route','company'].includes(sample)) presented.signature = sign(claims(presented));
    const signature = presented.signature;
    if (!Buffer.isBuffer(signature) || signature.length !== 32 ||
        !timingSafeEqual(signature,sign(claims(presented)))) return 'BAD_SIGNATURE';
    if (now < presented.issued || now >= presented.expires) return 'EXPIRED';
    if (['org','site','route','point','shiftId'].some(k=>presented[k] !== binding[k])) return 'MISMATCH';
    if (!actor) return 'VALID';
    if (!actor.device || actor.route !== binding.route || actor.org !== binding.org) return 'MISMATCH';

    // A fresh presentation has a one-use ID. A copy reuses the last accepted proof.
    const proof = sample === 'copy' ? last.get(row.id) : {
      id:randomUUID(),credential:row.id,guard:actor.id,device:actor.device,shift:binding.shiftId,at:now
    };
    if (!proof || seen.has(proof.id)) return 'REPLAY';
    seen.add(proof.id);
    last.set(row.id,proof);
    return 'VALID';
  }
  return {contract:'mock-v1',issue:row=>sign(claims(row)),check};
}

export function qrExample(shift, clock, provider = mockQrProvider()) {
  const actors = [];
  const points = new Map();
  const commands = new Map();
  const now = clock();
  for (const [org,sites] of [['A',[0,2]],['B',[3,4]]]) {
    const routes = shift.patrols.filter(p=>sites.includes(p.site));
    if (!routes.length) continue;
    actors.push({id:'admin-'+org,label:'Company admin · '+org,org,admin:true});
    actors.push({id:'guard-'+org,label:'Guard · '+org,org,route:routes[0].id,device:'Handset '+org,admin:false});
    commands.set(org,new Map());
    for (const route of routes) {
      for (let point=1;point<=route.total;point++) {
        const id = route.id+'-'+point;
        const binding = {org,route:route.id,site:route.site,point,shiftId:shift.shiftId};
        const item = {id,binding,site:shift.sites[route.site].name,name:route.name,version:0,rows:[],events:[]};
        if (point === Math.min(route.completed+1,route.total) ||
          (shift.scanDemo && (route.state==='In progress' || route.scanRequired) && point>route.completed)) {
          const row = {...binding,id:'QR-'+randomUUID(),issued:now,expires:now+lifetime,state:'ACTIVE'};
          row.signature = provider.issue(row);
          item.rows.push(row);
          item.version = 1;
          item.events.push({by:'Demo setup',at:now,op:'seed',after:row.state,id:row.id,requestId:randomUUID()});
        }
        points.set(id,item);
      }
    }
  }
  return {actors,points,commands,provider};
}

// The QR exercise has its own durable shift. The operations session and
// signing key still rotate on boot. Recreate only mock signatures, never
// extend credential lifetimes or grant a revoked credential a fresh ID.
export async function restoreQr(db,storage,clock) {
  const {actors,points,commands,provider}=db;
  db.writers=new Map();
  db.shifts=new Map();
  // Historical checks use an isolated simulator and the recorded time. They
  // cannot issue a presentation on the active guard's handset.
  const historical=mockQrProvider();
  const ids=new Set();
  const requireMatch=value=>{if(!value) throw new Error('Invalid QR register');};
  for(const [org,log] of commands) {
    const scoped=[...points.values()].filter(p=>p.binding.org===org);
    const write=storage.open(org,'company',e=>{
      if(e.seed) {
        requireMatch(e.seq===1 && e.seed.length===scoped.length && keyFormat.test(e.shiftId));
        db.shifts.set(org,e.shiftId);
        for(const [i,p] of scoped.entries()) {
          const seed=e.seed[i];
          requireMatch(p.id===seed.id && p.binding.site===seed.site);
          p.binding.shiftId=e.shiftId;
          requireMatch(seed.events.length<=1);
          p.events=seed.events;
          p.version=seed.events.length;
          p.rows=seed.events.map(event=>{
            requireMatch(event.op==='seed' && event.after==='ACTIVE' && keyFormat.test(event.requestId) &&
              Number.isSafeInteger(event.at) && !ids.has(event.id));
            ids.add(event.id);
            const row={...p.binding,id:event.id,state:event.after,issued:event.at,expires:event.at+lifetime};
            return {...row,signature:provider.issue(row)};
          });
        }
        return;
      }
      const r=e.receipt,p=points.get(r.point),actor=actors.find(a=>a.id===r.actor && a.org===org);
      const command=r.actor+'/'+e.key.toLowerCase();
      requireMatch(keyFormat.test(e.key) && keyFormat.test(r.requestId) && Number.isSafeInteger(r.at) &&
        r.device===actor?.device && typeof r.id==='string' && r.id.startsWith('QR-') && keyFormat.test(r.id.slice(3)));
      requireMatch(actor && p?.binding.org===org && !log.has(command) && e.at===new Date(r.at).toISOString() &&
        r.shiftId===db.shifts.get(org) && actions.includes(r.op) &&
        (actor.admin?r.op!=='scan':r.op==='scan' && actor.route===p.binding.route));
      let row=p.rows.find(v=>v.id===r.id);
      if(r.op==='issue') {
        requireMatch(!ids.has(r.id) && !row && (!p.rows.length || p.rows[0].state==='REVOKED') && r.before===null && r.after==='CANDIDATE');
        ids.add(r.id);
        row={...p.binding,id:r.id,issued:r.at,expires:r.at+lifetime,state:r.after};
        row.signature=provider.issue(row);
        p.rows.unshift(row);
      } else {
        requireMatch(row && row.state===r.before);
        if(['scan','verify','activate'].includes(r.op)) {
          const original={...row,signature:historical.issue(row)};
          requireMatch(r.outcome===historical.check(original,p.binding,r.at,
            r.op==='scan'?r.sample:'current',r.op==='scan'?actor:undefined));
        }
        if(r.op==='scan') requireMatch(r.after===r.before && samples.includes(r.sample));
        else {
          requireMatch(row===p.rows[0] && r.before!=='REVOKED');
          if(r.op==='revoke') requireMatch(r.after==='REVOKED' && reasons.includes(r.reason));
          else requireMatch(r.before===(r.op==='verify'?'CANDIDATE':'VERIFIED') &&
            r.after===(r.outcome==='VALID'?(r.op==='verify'?'VERIFIED':'ACTIVE'):r.before));
          row.state=r.after;
        }
      }
      if(r.before!==r.after) p.version++;
      requireMatch(p.version===r.version);
      p.events.push(r);
      log.set(command,{fingerprint:e.fingerprint,receipt:r});
    },'qr');
    if(!db.shifts.has(org)) requireMatch(await write({actor:'fixture',requestId:randomUUID(),key:randomUUID(),
      at:new Date(clock()).toISOString(),shiftId:randomUUID(),
      seed:scoped.map(p=>({id:p.id,site:p.binding.site,events:p.events}))}));
    db.writers.set(org,write);
  }
}

export function qrPreview(shift,readForm,clock,db = qrExample(shift,clock)) {
  const {actors,points,commands,provider} = db;
  shift.qrActors = actors.map(({id,label})=>({id,label}));
  return async (req,json)=>{
    const requestId = randomUUID();
    const fail = (status,code)=>json(status,{code,requestId});
    const deny = ()=>fail(403,'UNAVAILABLE');
    const stale = ()=>fail(409,'REFRESH');
    if (!['GET','POST'].includes(req.method)) return fail(405,'METHOD_UNAVAILABLE');
    const form = req.method==='POST' ? await readForm(req,1536) : null;
    if (form?.error) return fail(form.status,'INVALID_COMMAND');
    const actor = actors.find(a=>!a.revoked && a.id===req.headers['x-demo-actor']);
    if (!actor || (!actor.admin && (!actor.device || actor.deviceRevoked))) return deny();
    const exercise=db.shifts?.get(actor.org)??shift.shiftId;
    const scoped = [...points.values()].filter(p=>p.binding.org===actor.org &&
      (actor.admin || p.binding.route===actor.route));
    const now = clock();
    const result = (receipt=null,replay=false)=>json(200,{
      requestId,actor:actor.id,admin:actor.admin,device:actor.device,shiftId:exercise,
      provider:'BLOCKED_EXTERNAL',contract:provider.contract,receipt,replay,samples,reasons,
      checkedAt:now,
      points:scoped.map(p=>({
        routeId:p.binding.route,
        readiness:p.rows[0]?.state==='ACTIVE'?provider.check(p.rows[0],p.binding,now,'current'):p.rows[0]?.state??'UNISSUED',
        id:p.id,route:p.name,site:p.site,number:p.binding.point,version:p.version,
        guard:actors.find(a=>!a.revoked && !a.deviceRevoked && a.org===actor.org && a.route===p.binding.route)?.label,
        rows:p.rows.map(({id,issued,expires,state})=>({id,issued,expires,state,expired:now>=expires})),
        events:p.events.filter(e=>actor.admin || e.actor===actor.id).slice().reverse()
      }))
    });
    if (provider.contract!=='mock-v1') return fail(503,'CONTRACT_UNAVAILABLE');
    if (!form) return result();
    const body = form.input;
    const key = req.headers['idempotency-key']?.toLowerCase();
    const invalid = ()=>fail(400,'INVALID_COMMAND');
    if (!keyFormat.test(key??'') || !body || typeof body!=='object' || Array.isArray(body)) return invalid();
    const {op,point,version,id,shiftId,sample,reason} = body;
    const fields = ['op','point','version','shiftId'];
    if (op!=='issue') fields.push('id');
    if (op==='scan') fields.push('sample');
    if (op==='revoke') fields.push('reason');
    if (!actions.includes(op) || !Number.isSafeInteger(version) || typeof point!=='string' ||
        typeof shiftId!=='string' || (op!=='issue' && typeof id!=='string') ||
        (op==='scan' && !samples.includes(sample)) || (op==='revoke' && !reasons.includes(reason)) ||
        Object.keys(body).length!==fields.length || fields.some(k=>!Object.hasOwn(body,k))) return invalid();
    let item = scoped.find(p=>p.id===point);
    if (!item || (op==='scan' ? actor.admin : !actor.admin)) return deny();
    if (shiftId!==exercise || item.binding.shiftId!==shiftId) return stale();
    const log = commands.get(actor.org);
    const command = actor.id+'/'+key;
    const prior = log.get(command);
    const fingerprint = JSON.stringify(fields.map(k=>body[k]));
    if (prior) return prior.fingerprint===fingerprint ? result(prior.receipt,true) : fail(409,'KEY_CONFLICT');
    if(db.writers) {
      if([...log.keys()].some(k=>k.endsWith('/'+key))) return fail(409,'KEY_CONFLICT');
      item={...item,rows:item.rows.map(row=>({...row}))};
    }
    if (version!==item.version) return stale();
    // At the storage limit the administrator can still revoke remaining credentials.
    if (log.size>=500 && op!=='revoke') return fail(409,'PREVIEW_FULL');
    const current = item.rows[0];
    let row = item.rows.find(r=>r.id===id);
    if (op!=='issue' && !row) return deny();
    const before = row?.state??null;
    let outcome;
    if (op==='issue') {
      if (current && current.state!=='REVOKED') return stale();
      row = {...item.binding,id:'QR-'+randomUUID(),issued:now,expires:now+lifetime,state:'CANDIDATE'};
      row.signature = provider.issue(row);
      item.rows.unshift(row);
    } else if (op==='scan') {
      outcome = provider.check(row,item.binding,now,sample,actor);
    } else {
      if (row!==current || row.state==='REVOKED') return stale();
      if (op==='revoke') row.state = 'REVOKED';
      else {
        if (row.state!==(op==='verify'?'CANDIDATE':'VERIFIED')) return stale();
        outcome = provider.check(row,item.binding,now,'current');
        if (outcome==='VALID') row.state = op==='verify'?'VERIFIED':'ACTIVE';
      }
    }
    if (before!==row.state) item.version++;
    const receipt = {requestId,at:now,actor:actor.id,by:actor.label,device:actor.device,op,id:row.id,
      before,after:row.state,version:item.version,outcome,reason,sample,point,shiftId};
    if(db.writers) {
      if(!await db.writers.get(actor.org)({key,fingerprint,receipt,at:new Date(now).toISOString()}))
        return fail(503,'STORAGE_UNAVAILABLE');
    } else {
      item.events.push(receipt);
      log.set(command,{fingerprint,receipt});
    }
    return result(receipt);
  };
}
