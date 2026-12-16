// SEC-042. Fixed fictional recipients and a local provider simulation. No network transport.
import {randomUUID} from 'node:crypto';

const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const rates={sms:35,push:0};
export const maxAttempts=3;
const exact=(o,keys)=>Object.keys(o).length===keys.length && keys.every(k=>Object.hasOwn(o,k));

export function notificationExample(shift) {
  const actors=[
    {id:'operator-a',label:'Operator · A',org:'A',sites:[1],admin:false},
    {id:'admin-a',label:'Company admin · A',org:'A',sites:[1,2],admin:true},
    {id:'admin-b',label:'Company admin · B',org:'B',sites:[4],admin:true}
  ];
  const companies=new Map();
  for(const [org,sites,credit] of [['A',[1,2],1200],['B',[4],10]]) {
    const templates=[
      {id:org+'-shift',name:'Shift reminder',body:'Your next shift at {site} is on the roster. Please check your start time.',approved:true,version:1},
      {id:org+'-brief',name:'New briefing',body:'A new briefing is available for {site}. Open the app to review it before your shift.',approved:false,version:1}
    ];
    const recipients=sites.flatMap(site=>[
      {id:org+site+'-01',name:'Guard 01',site,sms:true,push:true,valid:true},
      {id:org+site+'-02',name:'Guard 02',site,sms:false,push:true,valid:true},
      {id:org+site+'-03',name:'Guard 03',site,sms:true,push:true,valid:false}
    ].map(r=>({...r,siteName:shift.sites[site-1].name})));
    companies.set(org,{templates,recipients,credit,quota:25,jobs:new Map(),audit:[],commands:new Map()});
  }
  return {actors,companies,contract:'mock-v1'};
}

// Explicit mock contract. A failed attempt is definitive and uncharged.
// A lost acknowledgement happens after acceptance and must be reconciled by key.
function simulate(outcome) {
  return outcome==='outage'?{state:'FAILED',reason:'Provider unavailable'}:
    {state:'SENT',providerRef:'mock-'+randomUUID()};
}

// Shared with SEC-006. Only the mock acceptance path consumes credit and quota.
export function deliveryBlock(company,template,target,route) {
  if(!template.approved) return 'TEMPLATE_PENDING';
  if(!target.valid) return 'INVALID_RECIPIENT';
  if(!target[route]) return 'NO_CONSENT';
  if(company.quota<1) return 'QUOTA_EXCEEDED';
  if(company.credit<rates[route]) return 'LOW_CREDIT';
}

export function attemptNotification(company,template,target,route,evidence,outcome,previous,id) {
  const fee=rates[route];
  const base=previous??{
    id,version:0,attempts:0,recipient:target.id,name:target.name,site:target.site,siteName:target.siteName,channel:route,
    templateId:template.id,templateVersion:template.version,title:template.name,
    message:template.body.replace('{site}',target.siteName),fee,
    events:[{...evidence,state:'PREPARED'},{...evidence,state:'APPROVED',templateVersion:template.version}]
  };
  const response=simulate(outcome);
  const charged=response.state==='SENT'?fee:0;
  const attempt=base.attempts+1;
  const event={...evidence,...response,attempt,charged,consent:true};
  const row={...base,...response,version:base.version+1,attempts:attempt,charged,events:[...base.events,event]};
  if(response.state==='SENT') {
    delete row.reason;
    company.credit-=charged;
    company.quota--;
  }
  company.jobs.set(row.id,row);
  return row;
}

export function notificationsPreview(shift,readForm,clock,db=notificationExample(shift)) {
  shift.notificationActors=db.actors.map(({id,label})=>({id,label}));
  return async function handle(req,json) {
    const requestId=randomUUID();
    const fail=(status,code)=>json(status,{code,requestId});
    const invalid=()=>fail(400,'INVALID_COMMAND');
    const deny=()=>fail(403,'UNAVAILABLE');
    const conflict=()=>fail(409,'STALE_REQUEST');
    if(!['GET','POST'].includes(req.method)) return fail(405,'METHOD_UNAVAILABLE');
    const form=req.method==='POST' && await readForm(req,2048);
    if(form?.error) return fail(form.status,'INVALID_COMMAND');
    const actor=db.actors.find(a=>a.id===req.headers['x-demo-actor'] && !a.revoked);
    if(!actor || !db.companies.has(actor.org)) return deny();
    const company=db.companies.get(actor.org);
    const visible=r=>actor.sites.includes(r.site);
    const recipients=company.recipients.filter(visible);
    const {templates,jobs,commands}=company;
    const result=(receipt=null,replay=false)=>json(200,{
      actor:actor.id,admin:actor.admin,shiftId:shift.shiftId,provider:'BLOCKED_EXTERNAL',contract:db.contract,
      recipients,templates,rates,credit:company.credit,quota:company.quota,maxAttempts,
      history:[...jobs.values()].filter(visible).reverse(),receipt,replay,requestId
    });
    if(!form) return result();
    const key=req.headers['idempotency-key'];
    const input=form.input;
    if(!uuid.test(key??'') || !input || typeof input!=='object' || Array.isArray(input)) return invalid();
    const {op,id,version,channel,recipient,outcome}=input;
    const fields=['op','id','version','shiftId'];
    if(op==='send') fields.push('recipient','channel','outcome');
    if(op==='retry') fields.push('outcome');
    if(!exact(input,fields) || !['approve','send','retry','confirm'].includes(op) ||
        typeof id!=='string' || !Number.isSafeInteger(version) ||
        (op==='send' && (!['sms','push'].includes(channel) || typeof recipient!=='string')) ||
        (['send','retry'].includes(op) && !['normal','outage','lost'].includes(outcome))) return invalid();
    if(input.shiftId!==shift.shiftId) return conflict();
    const previous=jobs.get(id);
    const isJob=op==='retry' || op==='confirm';
    if(isJob && (!previous || !visible(previous))) return deny();
    if(op==='approve' && !actor.admin) return deny();
    const template=templates.find(t=>t.id===(isJob?previous.templateId:id));
    if(!template) return deny();
    const target=recipients.find(r=>r.id===(isJob?previous.recipient:recipient));
    if(op!=='approve' && (!target || (isJob && previous.site!==target.site))) return deny();
    const fingerprint=JSON.stringify(fields.map(k=>input[k]));
    const commandId=actor.id+'/'+key;
    const prior=commands.get(commandId);
    if(prior) return prior.fingerprint===fingerprint?result(prior.receipt,true):fail(409,'KEY_CONFLICT');
    if(db.contract!=='mock-v1') return fail(409,'CONTRACT_UNAVAILABLE');
    if(commands.size>=500 || (op==='send' && jobs.size>=100)) return fail(409,'PREVIEW_FULL');
    const at=new Date(clock()).toISOString();
    const evidence={by:actor.label,actor:actor.id,at,requestId};
    const record=(row,before,state)=>{
      const receipt={id:row.id,version:row.version,state,at,requestId};
      commands.set(commandId,{fingerprint,receipt});
      company.audit.push({...evidence,op,before,...receipt});
      if(outcome==='lost') return fail(503,'CONFIRMATION_LOST');
      return result(receipt);
    };
    if(op==='approve') {
      if(template.approved || version!==template.version) return conflict();
      template.approved=true;
      template.approval=evidence;
      template.version++;
      return record(template,'DRAFT','APPROVED');
    }
    if(version!==(isJob?previous.version:template.version)) return conflict();
    if(op==='confirm') {
      if(previous.state!=='SENT') return conflict();
      const state='RECEIPT_CONFIRMED';
      const row={...previous,state,version:version+1,events:[...previous.events,
        {...evidence,state,providerRef:previous.providerRef}]};
      jobs.set(id,row);
      return record(row,previous.state,state);
    }
    // Recheck the pinned template, destination and available budget at every attempt.
    const retry=op==='retry';
    const route=retry?previous.channel:channel;
    if(retry && (previous.state!=='FAILED' || previous.attempts>=maxAttempts ||
        previous.templateVersion!==template.version)) return conflict();
    const reason=deliveryBlock(company,template,target,route);
    if(reason) return fail(reason==='INVALID_RECIPIENT'?422:409,reason);
    const row=attemptNotification(company,template,target,route,evidence,outcome,retry?previous:null,
      'NT-'+String(jobs.size+1).padStart(3,'0')+'-'+randomUUID().slice(0,8));
    return record(row,retry?previous.state:null,row.state);
  };
}
