import {createHash,createPublicKey,randomUUID,verify} from 'node:crypto';

const uuid=/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i;
const exact=(obj,keys)=>obj && typeof obj==='object' && !Array.isArray(obj) &&
  Object.keys(obj).length===keys.length && keys.every(k=>Object.hasOwn(obj,k));
const fields={request:['attestation'],approve:['days','guardian'],activate:['challenge'],
  lost:['reason'],revoke:['reason'],reject:['reason']};
const day=86400000;
export function deviceState(g,now) {
  if(g.revocation) return 'REVOKED';
  if(g.state==='LOST') return 'LOST';
  if(g.expires && g.expires<=now) return 'EXPIRED';
  return g.state;
}
export function deviceBlock(g,now,active) {
  const state=deviceState(g,now);
  return state!=='ACTIVE'?state:!active(g.org,g.staffOwner??g.owner)?'EMPLOYMENT':null;
}

// Only sample app keys are used. A nonce is single-use even for a delivery retry.
// The event ID and idempotency key survive a lost response, the proof does not.
export function checkProof(groups,g,req,shiftId,body,now) {
  const h=req.headers,nonce=h['x-app-nonce'],at=Number(h['x-app-time']);
  const spki=h['x-app-key'],sig=h['x-app-signature'];
  if(!uuid.test(nonce) || !Number.isSafeInteger(at) || spki?.length!==124 || sig?.length!==88)
    return 'PROOF_REQUIRED';
  if(Math.abs(now-at)>60000) return 'CLOCK_SKEW';
  if(g.appKey && body?.op!=='request' && g.appKey!==spki) return 'WRONG_APP';
  const data=JSON.stringify([shiftId,g.org,g.site,g.device,h['x-demo-actor'],
    body?h['idempotency-key']:null,nonce,at,body]);
  try {
    const key=createPublicKey({key:Buffer.from(spki,'base64'),format:'der',type:'spki'});
    if(key.asymmetricKeyDetails?.namedCurve!=='prime256v1' ||
        key.export({format:'der',type:'spki'}).toString('base64')!==spki ||
        !verify('sha256',Buffer.from(data),{key,dsaEncoding:'ieee-p1363'},Buffer.from(sig,'base64')))
      return 'INVALID_PROOF';
  } catch {return 'INVALID_PROOF';}
  if(groups.some(x=>x!==g && x.appKey===spki)) return 'ALREADY_BOUND';
  g.nonces??=new Map();
  for(const [id,end] of g.nonces) if(end<now) g.nonces.delete(id);
  if(g.nonces.has(nonce)) return 'NONCE_USED';
  if(g.nonces.size>=1200) return 'PROOF_LIMIT';
  g.nonces.set(nonce,at+60000);
  return null;
}

function actions(g,actor,now,active) {
  const state=deviceState(g,now),guard=actor.role==='guard';
  if(state==='REVOKED') return [];
  if(state==='LOST') return guard?[]:['revoke'];
  if(state==='AVAILABLE' || (state==='EXPIRED' && g.state==='REQUESTED'))
    return guard && active?['request']:[];
  if(state==='REQUESTED') return guard?[]:active?['approve','reject']:['reject'];
  if(state==='EXPIRED') return guard?[]:['revoke'];
  if(!guard) return ['lost','revoke'];
  return state==='ENROLLED' && active?['activate','lost']:['lost'];
}

export function devicesPreview(shift,readForm,clock,groups,staff,active,commands=new Map()) {
  const actors=[];
  for(const primary of groups.slice()) {
    const {org,site,owner}=primary;
    const company=staff.find(c=>c.org===org);
    const admin=company.actors.find(a=>a.role==='company_admin');
    actors.push(...primary.actors,admin);
    primary.guardian=primary.actors.find(a=>a.role==='supervisor').id;
    primary.history=[];
    groups.push({org,site,device:'Spare handset '+org,owner:'guard-spare-'+org,staffOwner:owner,
      actors:primary.actors.map(a=>({...a,id:a.role+'-spare-'+org,label:a.label+' · Spare',
        get revoked(){return a.revoked || a.org!==org || a.site!==site || a.role!==this.role;}})),
      state:'AVAILABLE',expires:null,guardian:null,history:[],rows:[],commands:new Map(),version:1,revocation:null});
  }
  shift.deviceActors=actors.map(({id,label,org,role})=>({id,label,org,role}));
  return async(req,json)=>{
    const requestId=randomUUID(),fail=(status,code)=>json(status,{requestId,code});
    const deny=()=>fail(403,'UNAVAILABLE'),invalid=()=>fail(400,'INVALID_COMMAND');
    if(!['GET','POST'].includes(req.method)) return fail(405,'METHOD_UNAVAILABLE');
    const form=req.method==='POST'?await readForm(req,1536):null;
    if(form?.error) return fail(form.status,'INVALID_COMMAND');
    const id=req.headers['x-demo-actor'],actor=actors.find(a=>a.id===id);
    if(!actor || actor.revoked || !['guard','supervisor','company_admin'].includes(actor.role)) return deny();
    const {org,role}=actor,now=clock(),guard=role==='guard';
    const member=staff.find(c=>c.org===org)?.rows.find(r=>r.person===(org==='A'?'DEMO-011':'DEMO-031'));
    const visible=groups.filter(g=>g.org===org && (role==='company_admin' || g.site===actor.site) &&
      (!guard || (g.staffOwner??g.owner)===id));
    if(!member || !visible.length) return deny();
    const guardians=actors.filter(a=>a.org===org && a.role!=='guard' && !a.revoked).map(({id,label})=>({id,label}));
    const enabled=active(org,'guard-'+org);
    function result(receipt=null,replay=false) {
      return json(200,{requestId,shiftId:shift.shiftId,org,actor:id,guardians,receipt,replay,
        owner:{id:member.id,name:member.name,eligible:enabled,version:member.version},
        rows:visible.map(g=>{
          const state=deviceState(g,now);
          return {device:g.device,site:g.site,state,expires:g.expires,guardian:g.guardian,
            version:g.version,blocked:deviceBlock(g,now,active),bound:!!g.appKey,
            queue:g.actors.find(a=>a.role===(guard?'guard':'supervisor')).id,
            actions:actions(g,actor,now,enabled),
            challenge:guard && enabled && state==='ENROLLED'?g.challenge:undefined,
            history:[...g.history,...(g.revocation?[g.revocation]:[])].reverse()};
        })});
    }
    if(!form) return result();
    const b=form.input,key=req.headers['idempotency-key'];
    if(!uuid.test(key) || typeof b?.op!=='string' || !Object.hasOwn(fields,b.op) ||
      !exact(b,['shiftId','device','org','site','op','version','staffVersion',...fields[b.op]]) ||
      !Number.isSafeInteger(b.version) || !Number.isSafeInteger(b.staffVersion)) return invalid();
    let g=visible.find(x=>x.device===b.device && x.site===b.site && x.org===b.org);
    if(!g || (guard && !['request','activate','lost'].includes(b.op)) ||
      (!guard && ['request','activate'].includes(b.op))) return deny();
    if(b.shiftId!==shift.shiftId) return fail(409,'SHIFT_CHANGED');
    if(['request','approve','activate'].includes(b.op) && !enabled) return fail(403,'EMPLOYMENT');
    if(b.op==='request' && b.attestation!=='pass') return fail(403,'ATTESTATION');
    if(b.op==='approve' && (![1,7,30].includes(b.days) || !guardians.some(a=>a.id===b.guardian))) return invalid();
    if(fields[b.op].includes('reason') && (typeof b.reason!=='string' || !b.reason.trim() || b.reason.length>120))
      return invalid();
    const signed=['request','activate'].includes(b.op);
    if(signed) {
      if(['LOST','REVOKED'].includes(deviceState(g,now))) return deny();
      const error=checkProof(groups,g,req,shift.shiftId,b,now);
      if(error) return fail(403,error);
    }
    const command=[org,id,b.op,key].join('/');
    const payload=createHash('sha256').update(JSON.stringify([g.device,b.version,b.staffVersion,
      ...fields[b.op].map(k=>b[k]),signed?req.headers['x-app-key']:null])).digest('hex');
    const prior=commands.get(command);
    if(prior) return prior.payload===payload?result(prior.receipt,true):fail(409,'KEY_CONFLICT');
    if(g.version!==b.version || member.version!==b.staffVersion) return fail(409,'STALE');
    if(!actions(g,actor,now,enabled).includes(b.op)) return fail(409,'STATE');
    if(g.history.length>=100 && ['request','approve'].includes(b.op)) return fail(409,'FULL');
    if(g.saveDevice) g={...g};
    const before=deviceState(g,now);
    if(b.op==='request') {
      g.appKey=req.headers['x-app-key'];
      g.state='REQUESTED';
      g.expires=now+10*60000;
    } else if(b.op==='approve') {
      g.guardian=b.guardian;
      g.state='ENROLLED';
      g.expires=now+b.days*day;
      g.challenge=randomUUID();
    } else if(b.op==='activate') {
      if(!g.challenge || b.challenge!==g.challenge) return fail(403,'CHALLENGE');
      g.state='ACTIVE';
    } else if(b.op==='reject') {
      g.state='AVAILABLE';
      g.expires=g.appKey=null;
    } else g.state=b.op==='lost'?'LOST':'REVOKED';
    if(g.state!=='ENROLLED') g.challenge=null;
    const receipt={requestId,actor:id,by:actor.label,org,site:g.site,shiftId:shift.shiftId,
      device:g.device,owner:member.id,guardian:g.guardian,expires:g.expires,at:now,
      version:++g.version,before,after:g.state,reason:b.reason?.trim()};
    if(g.saveDevice) {
      const saved=await g.saveDevice({kind:'enroll',at:now,actor:id,requestId,command,payload,
        auditReceipt:receipt,expires:g.expires,publicKey:g.appKey});
      return saved?result(receipt):fail(503,'STORAGE_UNAVAILABLE');
    }
    if(b.op==='revoke') g.revocation=receipt;
    else g.history.push(receipt);
    commands.set(command,{payload,receipt});
    return result(receipt);
  };
}
