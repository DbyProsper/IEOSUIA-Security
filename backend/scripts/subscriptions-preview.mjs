// SEC-045 • Local IEOSUIA platform subscription drill. No payment links or network calls.
import {isDeepStrictEqual} from 'node:util';
import {createHmac,randomBytes,randomUUID,timingSafeEqual} from 'node:crypto';

const plans=[{id:'core',name:'Core',cents:49000},{id:'plus',name:'Plus',cents:89000}];
const term=30*86400000;
const keyPattern=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const pending=i=>['PROPOSED','AUTHORIZED','REDIRECTED'].includes(i?.state);
const latest=a=>a.terms.find(t=>!t.refunded);
function access(a,now) {
  const t=latest(a);
  return a.suspended?'SUSPENDED':!t?(a.terms.length?'REFUNDED':'INACTIVE'):t.until<=now?'EXPIRED':'ACTIVE';
}
function samples(a) {
  const list=[];
  if (a.intent?.state==='REDIRECTED') list.push('paid','pending','cancelled','failed','forged','mismatch','gap','timeout');
  if (latest(a)) list.push('refund');
  if (a.suspended) list.push('resume');
  else if (latest(a)) list.push('suspend');
  if (a.last) list.push('duplicate');
  return list;
}
// A suspension belongs to the account even if its final term is refunded.
function callbackTarget(a,type) {
  if (type==='resume') return latest(a)??a.terms[0];
  return ['suspend','refund'].includes(type)?latest(a):a.intent;
}

// Synthetic provider. The client can select a scenario but never supplies an
// event, signature, destination, provider reference or price.
export function mockPayos() {
  const secret=randomBytes(32);
  const mac=body=>createHmac('sha256',secret).update(JSON.stringify(body)).digest();
  return {
    contract:'mock-v1',
    deliver(a,sample,now,id=randomUUID()) {
      if (sample==='duplicate') return {body:a.last.body,signature:mac(a.last.body)};
      if (sample==='timeout') return null;
      const target=callbackTarget(a,sample);
      const body={id,issuer:'demo-payOS',product:'SECURITY_OS',account:a.id,org:a.org,
        intent:target.id,plan:target.plan,cents:target.cents,currency:'ZAR',sequence:a.sequence+1,
        type:['forged','mismatch','gap'].includes(sample)?'paid':sample,at:now};
      if (sample==='gap') body.sequence++;
      if (sample==='mismatch') body.cents++;
      const signature=mac(body);
      if (sample==='forged') signature[0]^=1;
      return {body,signature};
    },
    verify({body,signature}) {
      return Buffer.isBuffer(signature) && signature.length===32 && timingSafeEqual(signature,mac(body));
    }
  };
}

export function subscriptionExample(provider=mockPayos()) {
  const actors=[],accounts=new Map();
  for (const org of ['A','B']) {
    actors.push({org,id:'owner-'+org,label:'Company owner · '+org,role:'company_owner'},
      {org,id:'admin-'+org,label:'Platform admin · '+org,role:'platform_admin'});
    accounts.set(org,{org,id:'SUB-'+org,version:1,intent:null,terms:[],suspended:false,
      events:[],commands:new Map(),accepted:new Map(),sequence:0,last:null});
  }
  return {actors,accounts,provider};
}

function applyCallback(a,envelope,provider,now) {
  if (!envelope) return 'TIMEOUT';
  if (!provider.verify(envelope)) return 'BAD_SIGNATURE';
  const b=envelope.body;
  if (b.issuer!=='demo-payOS' || b.product!=='SECURITY_OS' || b.account!==a.id || b.org!==a.org ||
      typeof b.id!=='string' || !keyPattern.test(b.id)) return 'MISMATCH';
  const fingerprint=JSON.stringify(b);
  if (a.accepted.has(b.id)) return a.accepted.get(b.id)===fingerprint?'DUPLICATE':'CONFLICT';
  if (b.sequence!==a.sequence+1 || !Number.isSafeInteger(b.at) || b.at>now ||
      (a.last && b.at<a.last.body.at)) return 'OUT_OF_ORDER';
  const paidTerm=latest(a);
  const adjustment=['refund','suspend','resume'].includes(b.type);
  const target=callbackTarget(a,b.type);
  if (!target || b.intent!==target.id || b.plan!==target.plan || b.cents!==target.cents ||
      b.currency!=='ZAR' || (!adjustment && (target.state!=='REDIRECTED'||b.at<target.created))) return 'MISMATCH';
  let outcome;
  switch (b.type) {
    case 'pending': outcome='PENDING'; break;
    case 'failed':
    case 'cancelled':
      target.state='FAILED';
      target.reason=outcome=b.type==='cancelled'?'CANCELLED':'FAILED';
      break;
    case 'paid': {
      if (a.suspended) return 'BLOCKED';
      const start=Math.max(b.at,paidTerm?.until??0);
      target.state='VERIFIED';
      a.terms.unshift({id:target.id,plan:b.plan,cents:b.cents,receipt:b.id,start,until:start+term,refunded:false});
      outcome='VERIFIED';
      break;
    }
    case 'refund':
      target.refunded=true;
      target.refund=b.id;
      outcome='REFUNDED';
      break;
    case 'suspend':
    case 'resume':
      if (a.suspended===(b.type==='suspend')) return 'OUT_OF_ORDER';
      a.suspended=b.type==='suspend';
      outcome=a.suspended?'SUSPENDED':'RESUMED';
      break;
    default: return 'MISMATCH';
  }
  a.accepted.set(b.id,fingerprint);
  a.sequence=b.sequence;
  a.last=envelope;
  return outcome;
}

function transition(a,{op,plan,sample},now,provider,ids={}) {
  const i=a.intent;
  if (op==='propose' && !pending(i) && !a.suspended) {
    const price=plans.find(p=>p.id===plan);
    const renewal=access(a,now)==='ACTIVE';
    if (!price || (renewal && latest(a).plan!==plan)) return;
    a.intent={id:ids.intent??randomUUID(),plan,cents:price.cents,state:'PROPOSED',created:now,renewal};
    return 'PROPOSED';
  }
  if (op==='discard' && ['PROPOSED','AUTHORIZED'].includes(i?.state)) {
    a.intent=null;
    return 'DISCARDED';
  }
  if (op==='authorize' && i?.state==='PROPOSED' && !a.suspended) return i.state='AUTHORIZED';
  if (op==='checkout' && i?.state==='AUTHORIZED' && !a.suspended) return i.state='REDIRECTED';
  if (op==='return' && i?.state==='REDIRECTED' && !i.returned) {
    i.returned=true;
    return 'RETURN_ONLY';
  }
  if (op==='simulate' && samples(a).includes(sample)) {
    const envelope=provider.deliver(a,sample,now,ids.callback);
    const outcome=applyCallback(a,envelope,provider,now);
    if (['TIMEOUT','BAD_SIGNATURE','MISMATCH','OUT_OF_ORDER','CONFLICT'].includes(outcome)) return {outcome};
    return {outcome,eventId:envelope.body.id,sourceAt:envelope.body.at,
      target:envelope.body.intent,sequence:envelope.body.sequence};
  }
}

const snapshot=(a,now)=>({access:access(a,now),state:a.intent?.state??null,
  returned:!!a.intent?.returned,until:latest(a)?.until??null,sequence:a.sequence});

export function subscriptionSummary(db,org,now) {
  const account=db.accounts.get(org);
  if (!account || account.org!==org) return null;
  return {access:access(account,now),plan:plans.find(p=>p.id===latest(account)?.plan)?.name??null};
}

export function subscriptionsPreview(shift,readForm,clock,db=subscriptionExample(),storage) {
  const {actors,accounts,provider}=db,writers=new Map();
  if(storage) for(const [org,a] of accounts) {
    writers.set(org,storage.open(org,'company',row=>{
      const {command,fingerprint,event,intent,termChange,suspended,callback}=row;
      const [id,shiftId,op,version,arg]=JSON.parse(fingerprint);
      const actor=actors.find(p=>p.org===org && p.id===event.actor);
      const key=command.slice(event.actor.length+1);
      const normalized=event.actor+'/'+key.toLowerCase();
      const plan=op==='propose'?arg:undefined,sample=op==='simulate'?arg:undefined;
      const fields=[id,shiftId,op,version];
      if(op==='propose'||op==='simulate') fields.push(arg);
      if(!actor || (op==='simulate')!==(actor.role==='platform_admin') || id!==a.id ||
         version!==a.version || typeof shiftId!=='string' || fingerprint!==JSON.stringify(fields) ||
         !keyPattern.test(key) || command!==actor.id+'/'+key || a.commands.has(normalized) ||
         row.key!==event.requestId || !Number.isSafeInteger(row.at) ||
         (op==='propose' && !keyPattern.test(intent?.id)) || (callback && !keyPattern.test(callback.id)))
        throw Error('Subscription history mismatch');
      // Reproduce the synthetic transition with the saved identities. No remote call or new entitlement.
      const draft={...a,intent:structuredClone(a.intent),terms:structuredClone(a.terms),accepted:new Map(a.accepted)};
      const change=transition(draft,{op,plan,sample},row.at,mockPayos(),{intent:intent?.id,callback:callback?.id});
      const details=typeof change==='string'?{outcome:change}:change;
      const target=draft.terms.find(t=>t.id===details?.target)??draft.intent??a.intent;
      const expected={requestId:row.key,actor:actor.id,by:actor.label,org,at:row.at,op,sample,
        intent:target?.id,plan:target?.plan,cents:target?.cents,...details,version:version+1,
        before:snapshot(a,row.at),after:snapshot(draft,row.at)};
      const expectedTerm=['VERIFIED','REFUNDED'].includes(expected.outcome)?target:undefined;
      const expectedCallback=draft.sequence!==a.sequence?draft.last.body:undefined;
      const saved={event,intent,termChange,suspended,callback};
      const replay={event:expected,intent:draft.intent,termChange:expectedTerm,
        suspended:draft.suspended,callback:expectedCallback};
      if(!change || !isDeepStrictEqual(JSON.parse(JSON.stringify(saved)),JSON.parse(JSON.stringify(replay))))
        throw Error('Subscription transition mismatch');
      Object.assign(a,{intent,suspended,version:event.version,terms:draft.terms,sequence:draft.sequence,
        accepted:draft.accepted,last:draft.last});
      a.events.push(event);
      a.commands.set(normalized,{fingerprint,event});
    },'subscriptions'));
  }
  shift.subscriptionActors=actors.map(({id,label})=>({id,label}));
  return async (req,json)=>{
    const requestId=randomUUID();
    const fail=(status,code)=>json(status,{requestId,code});
    const deny=()=>fail(403,'UNAVAILABLE');
    const invalid=()=>fail(400,'INVALID_COMMAND');
    if (!['GET','POST'].includes(req.method)) return fail(405,'METHOD_UNAVAILABLE');
    const form=req.method==='POST'?await readForm(req,1536):null;
    if (form?.error) return fail(form.status,'INVALID_COMMAND');
    const actor=actors.find(p=>p.id===req.headers['x-demo-actor'] && !p.revoked);
    const a=accounts.get(actor?.org);
    if (!a || a.org!==actor.org || !['company_owner','platform_admin'].includes(actor.role)) return deny();
    if (provider.contract!=='mock-v1') return fail(503,'CONTRACT_UNAVAILABLE');
    const now=clock();
    const result=(receipt=null,replay=false)=>json(200,{requestId,actor:actor.id,role:actor.role,
      shiftId:shift.shiftId,contract:provider.contract,provider:'BLOCKED_EXTERNAL',receipt,replay,plans,
      id:a.id,org:a.org,version:a.version,access:access(a,now),intent:a.intent,terms:a.terms,
      callback:a.last?{sequence:a.sequence,at:a.last.body.at,type:a.last.body.type}:null,
      events:a.events.slice().reverse(),samples:actor.role==='platform_admin'?samples(a):[]});
    if (!form) return result();
    const body=form.input,key=req.headers['idempotency-key'];
    if (!keyPattern.test(key??'') || !body || typeof body!=='object' || Array.isArray(body)) return invalid();
    const {id,shiftId,op,version,plan,sample}=body;
    const fields=['id','shiftId','op','version'];
    if (op==='propose') fields.push('plan');
    if (op==='simulate') fields.push('sample');
    if (!['propose','discard','authorize','checkout','return','simulate'].includes(op) ||
        typeof shiftId!=='string' || typeof id!=='string' || !Number.isSafeInteger(version) ||
        (op==='propose' && !plans.some(p=>p.id===plan)) || (op==='simulate' && typeof sample!=='string') ||
        Object.keys(body).length!==fields.length || fields.some(f=>!Object.hasOwn(body,f))) return invalid();
    if (a.id!==id || (op==='simulate')!==(actor.role==='platform_admin')) return deny();
    if (!storage && shiftId!==shift.shiftId) return fail(409,'REFRESH');
    const command=actor.id+'/'+key.toLowerCase();
    const fingerprint=JSON.stringify(fields.map(f=>body[f]));
    const prior=a.commands.get(command);
    if (prior) return prior.fingerprint===fingerprint?result(prior.event,true):fail(409,'KEY_CONFLICT');
    if (shiftId!==shift.shiftId || version!==a.version) return fail(409,'REFRESH');
    if (a.commands.size>=300) return fail(409,'PREVIEW_FULL');
    const before=snapshot(a,now),previous=a.intent;
    const draft=storage?{...a,intent:structuredClone(a.intent),terms:structuredClone(a.terms),accepted:new Map(a.accepted)}:a;
    const change=transition(draft,body,now,provider);
    if (!change) return fail(409,'INVALID_TRANSITION');
    const details=typeof change==='string'?{outcome:change}:change;
    const target=draft.terms.find(t=>t.id===details.target)??draft.intent??previous;
    const event={requestId,actor:actor.id,by:actor.label,org:a.org,at:now,op,sample,
      intent:target?.id,plan:target?.plan,cents:target?.cents,...details,
      version:++draft.version,before,after:snapshot(draft,now)};
    if(storage) {
      const termChange=['VERIFIED','REFUNDED'].includes(event.outcome)?target:undefined;
      const callback=draft.sequence!==a.sequence?draft.last.body:undefined;
      const saved=await writers.get(a.org)({key:requestId,command,fingerprint,event,at:now,
        intent:draft.intent,termChange,suspended:draft.suspended,callback});
      return saved?result(event):fail(503,'STORAGE_UNAVAILABLE');
    }
    a.events.push(event);
    a.commands.set(command,{fingerprint,event});
    return result(event);
  };
}
