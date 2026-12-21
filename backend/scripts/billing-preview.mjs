// SEC-044. Synthetic daily charges only. No external provider calls.
import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual as equal} from 'node:util';
import {baseRates,schedule,termsOn} from './contract-terms.mjs';

const day = '2026-12-15'; // SAST service date
const samples = ['confirmed','lost','outage','rejected','policy','mismatch'];
const keyFormat = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const roles = {approve:'company_owner',send:'finance',lookup:'finance',reconcile:'finance',credit:'finance'};

function eligible(row) {
  const c=row.contract, s=row.source;
  const terms=termsOn(c,day);
  return c.org===s.org && c.site===s.site && c.client===s.client && c.number===s.number &&
    !!terms && terms.version===s.revision && terms.guardRate===s.lines[0]?.rate && terms.patrolRate===s.lines[1]?.rate;
}

function priced(fields,policy) {
  const vatBps=policy===1 ? 1500 : 1400; // illustrative policies only
  const net=fields.lines.reduce((n,l)=>n+l.quantity*l.rate,0);
  const vat=Math.floor((net*vatBps+5000)/10000);
  return {...fields,policy,vatBps,net,vat,total:net+vat};
}

// One business source per company, contract and service day, independent of
// browser command keys, policy revision or retries. No callback or payment input.
export function mockInvoices(invoices=new Map()) {
  return {
    contract:'mock-v1',
    send(source,sample) {
      if (invoices.has(source.key)) return 'DUPLICATE';
      if (sample==='outage') return 'UNAVAILABLE';
      const rejected=sample==='rejected';
      const ref=source.number.slice(4)+'-'+source.date.replaceAll('-','');
      const receipt={source:structuredClone(source),id:'ACK-'+ref,
        status:rejected?'REJECTED':'CONFIRMED',invoice:rejected?null:'INV-'+ref,
        amount:rejected?0:source.total};
      invoices.set(source.key,receipt);
      if (sample==='lost') return null;
      if (sample==='mismatch') return {...receipt,amount:receipt.amount+100};
      return structuredClone(receipt);
    },
    lookup(key) { return structuredClone(invoices.get(key)); },
    credit(key) {
      const receipt=invoices.get(key);
      if (!receipt?.invoice) return null;
      return {id:receipt.invoice.replace('INV-','CN-'),key,invoice:receipt.invoice,
        currency:receipt.source.currency,amount:-receipt.amount};
    }
  };
}

export function billingExample(contracts,provider=mockInvoices()) {
  const actors=[];
  for (const [org,tag] of [[1,'A'],[2,'B']]) {
    actors.push({id:'owner-'+tag,org,role:'company_owner',label:'Company owner · '+tag},
      {id:'finance-'+tag,org,role:'finance',label:'Finance · '+tag});
  }
  const rows=contracts.map(contract=>{
    const {number,site,client,org}=contract;
    // Show the last quote for expired fixtures, but never approve it outside its period.
    const terms=termsOn(contract,day)??schedule(contract).filter(v=>v.from<=day).at(-1);
    const {guardRate,patrolRate}=terms??baseRates;
    const lines=[{name:'Guard coverage',quantity:site===1?24:12,rate:guardRate},
      {name:'Mobile patrol',quantity:site+1,rate:patrolRate}];
    const source=priced({key:org+'/'+number+'/'+day,number,site,client,org,date:day,
      revision:terms?.version??null,currency:'ZAR',lines},1);
    return {contract,source,id:'CHG-'+number.slice(4),version:1,state:'DRAFT',approval:null,
      receipt:null,credit:null,events:[]};
  });
  return {actors,rows,provider,commands:new Map()};
}

function matches(source,r) {
  return !!r?.id && equal(source,r.source) &&
    ((r.status==='CONFIRMED' && !!r.invoice && r.amount===source.total) ||
    (r.status==='REJECTED' && r.invoice===null && r.amount===0));
}

function mapped(source,r,credit) {
  return !!r?.invoice && !!credit?.id && credit.invoice===r.invoice && credit.key===source.key &&
    credit.currency===source.currency && credit.amount===-r.amount;
}

function attach(row,receipt) {
  row.variance=null;
  if (!matches(row.source,receipt)) {
    // Never expose amounts or identifiers from an unrelated source.
    if (receipt?.status==='CONFIRMED' && equal(row.source,receipt.source) &&
        Number.isSafeInteger(receipt.amount) && receipt.amount>=0 && receipt.amount!==row.source.total) {
      row.variance={expected:row.source.total,reported:receipt.amount,difference:receipt.amount-row.source.total};
    }
    row.state='SENT';
    return receipt?'MISMATCH':'AWAITING_RECEIPT';
  }
  row.receipt=receipt;
  row.state=receipt.status;
  return row.state;
}

function transition(row,op,sample,provider,actor,at) {
  const {source,state,approval,receipt}=row;
  if (op==='approve' && state==='DRAFT' && !approval && eligible(row)) {
    row.approval={by:actor.id,at,source:structuredClone(source)};
    return 'APPROVED';
  }
  if (op==='send' && state==='DRAFT' && eligible(row) && equal(approval?.source,source)) {
    // A new quote must go back through review before the first provider call.
    if (sample==='policy') {
      if (source.policy!==1) return;
      row.source=priced(source,2);
      row.approval=null;
      return 'POLICY_CHANGED';
    }
    let response;
    try {
      response=provider.send(structuredClone(source),sample);
    } catch {
      // An interrupted call may have reached the provider. Only lookup is safe.
      return attach(row,null);
    }
    if (response==='DUPLICATE') return;
    if (response==='UNAVAILABLE') return response;
    return attach(row,response);
  }
  if (op==='lookup' && state==='SENT') return attach(row,provider.lookup(source.key));
  if (op==='credit' && state==='RECONCILED' && receipt?.invoice && !row.credit) {
    const credit=provider.credit(source.key);
    if (!mapped(source,receipt,credit)) return;
    row.credit=credit;
    row.state='CONFIRMED';
    return 'CREDIT_LINKED';
  }
  if (op==='reconcile' && ['CONFIRMED','REJECTED'].includes(state)) {
    if (!matches(source,receipt) || !equal(receipt,provider.lookup(source.key)) ||
        (row.credit && (!mapped(source,receipt,row.credit) || !equal(row.credit,provider.credit(source.key))))) return;
    row.state='RECONCILED';
    return row.credit?'REVERSED':state==='REJECTED'?'CLOSED_REJECTION':'MATCHED';
  }
}

const snapshot=row=>({state:row.state,by:row.approval?.by??null,policy:row.source.policy,variance:row.variance??null,
  total:row.source.total,receipt:row.receipt?.id??null,invoice:row.receipt?.invoice??null,credit:row.credit?.id??null});

export function billingPreview(shift,readForm,clock,contracts,db=billingExample(contracts),storage) {
  const {actors,rows,commands,provider}=db;
  const writers=new Map(),invoices=new Map();
  if(storage) for(const [org,tag] of [[1,'A'],[2,'B']]) {
    writers.set(org,storage.open(tag,'company',({key,commandId=key,event,charge,invoice,fingerprint,at})=>{
      const row=rows.find(r=>r.id===event.id && r.source.org===org);
      const command=[org,event.actor,commandId.toLowerCase()].join('/');
      const actor=actors.find(a=>a.org===org && a.id===event.actor && a.role===roles[event.op]);
      if(!row || event.org!==org || charge.source.key!==row.source.key ||
        !actor || event.at!==at || !keyFormat.test(commandId) || !keyFormat.test(event.requestId) ||
        (event.op==='send' && !samples.includes(event.sample)) ||
        commands.has(command) || event.version!==row.version+1 || !equal(snapshot(row),event.before) ||
        !equal(snapshot(charge),event.after) || (invoice && !matches(charge.source,invoice)) ||
        (invoices.has(row.source.key) && !equal(invoices.get(row.source.key),invoice)))
        throw new Error('Invalid billing history');
      // Replay only the deterministic local simulator against a private copy.
      // A matching total alone cannot establish approval or a credit link.
      const expected={...row},ledger=new Map(invoices);
      const outcome=transition(expected,event.op,event.sample,mockInvoices(ledger),actor,event.at);
      const {source,approval,receipt,credit,variance,state}=expected;
      if(!outcome || outcome!==event.outcome || !equal(ledger.get(source.key),invoice) ||
        !equal({source,approval,receipt,credit,variance,state},{variance:undefined,...charge}))
        throw new Error('Invalid billing transition');
      if(invoice) invoices.set(row.source.key,invoice);
      Object.assign(row,charge,{version:event.version});
      row.events.push(event);
      commands.set(command,{fingerprint,event});
    },'billing'));
  }
  shift.billingActors=actors.map(({id,label})=>({id,label}));
  return async (req,json)=>{
    const requestId=randomUUID();
    const fail=(status,code)=>json(status,{requestId,code});
    const deny=()=>fail(403,'UNAVAILABLE');
    const invalid=()=>fail(400,'INVALID_COMMAND');
    if (!['GET','POST'].includes(req.method)) return fail(405,'METHOD_UNAVAILABLE');
    const form=req.method==='POST'?await readForm(req,1536):null;
    if (form?.error) return fail(form.status,'INVALID_COMMAND');
    const actor=actors.find(a=>!a.revoked && a.id===req.headers['x-demo-actor']);
    if (!actor || !Object.values(roles).includes(actor.role)) return deny();
    if (provider.contract!=='mock-v1') return fail(503,'CONTRACT_UNAVAILABLE');
    const scoped=rows.filter(r=>r.source.org===actor.org && r.contract.org===actor.org);
    const result=(receipt=null,replay=false)=>json(200,{requestId,actor:actor.id,role:actor.role,
      shiftId:shift.shiftId,provider:'BLOCKED_EXTERNAL',contract:provider.contract,receipt,replay,samples,
      charges:scoped.map(r=>({
        id:r.id,name:r.contract.name,source:r.source,eligible:eligible(r),version:r.version,state:r.state,
        approved:!!r.approval,receipt:r.receipt && {id:r.receipt.id,status:r.receipt.status,
          invoice:r.receipt.invoice,amount:r.receipt.amount},credit:r.credit,events:r.events.slice().reverse()
      }))});
    if (!form) return result();
    const body=form.input,key=req.headers['idempotency-key']?.toLowerCase();
    if (!keyFormat.test(key??'') || !body || typeof body!=='object' || Array.isArray(body)) return invalid();
    const {shiftId,id,version,op,sample}=body;
    const fields=['shiftId','id','version','op'];
    if (op==='send') fields.push('sample');
    if (typeof op!=='string' || !Object.hasOwn(roles,op) || typeof id!=='string' || typeof shiftId!=='string' ||
        !Number.isSafeInteger(version) || (op==='send' && !samples.includes(sample)) ||
        fields.length!==Object.keys(body).length || fields.some(f=>!Object.hasOwn(body,f))) return invalid();
    let row=scoped.find(r=>r.id===id);
    if (!row || actor.role!==roles[op]) return deny();
    if (!storage && shiftId!==shift.shiftId) return fail(409,'REFRESH');
    const command=[actor.org,actor.id,key].join('/');
    const fingerprint=JSON.stringify(fields.map(f=>body[f]));
    const prior=commands.get(command);
    if (prior) return prior.fingerprint===fingerprint?result(prior.event,true):fail(409,'KEY_CONFLICT');
    if (shiftId!==shift.shiftId || version!==row.version) return fail(409,'REFRESH');
    if (commands.size>=500) return fail(409,'PREVIEW_FULL');
    const before=snapshot(row),at=clock();
    // Keep the mock provider's original response even when the UI loses
    // confirmation or sees a mismatched amount. Publish both atomically.
    const draft=storage && new Map(invoices);
    if(storage) row={...row};
    let outcome;
    try {
      outcome=transition(row,op,sample,storage?mockInvoices(draft):provider,actor,at);
    } catch {
      return fail(503,'CONTRACT_UNAVAILABLE');
    }
    if (!outcome) return fail(409,'INVALID_TRANSITION');
    const event={requestId,id,op,sample,outcome,at,by:actor.label,actor:actor.id,org:actor.org,
      before,after:snapshot(row),version:++row.version};
    if(storage) {
      const {source,approval,receipt,credit,variance,state}=row;
      if(!await writers.get(actor.org)({key:requestId,commandId:key,at,event,fingerprint,invoice:draft.get(source.key),
        charge:{source,approval,receipt,credit,variance,state}})) return fail(503,'STORAGE_UNAVAILABLE');
      return result(event);
    }
    row.events.push(event);
    commands.set(command,{fingerprint,event});
    return result(event);
  };
}
