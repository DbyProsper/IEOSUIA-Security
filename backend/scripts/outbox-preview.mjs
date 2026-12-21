// SEC-006. One in-memory monitor per preview, with SEC-042's fictional accounts.
import {randomUUID} from 'node:crypto';
import {attemptNotification,deliveryBlock,maxAttempts,rates} from './notifications-preview.mjs';

const profiles=['normal','transient','outage','interrupt','invalid'];
const delays=[3,15,60];
const keyPattern=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const exact=(o,fields)=>o && typeof o==='object' && !Array.isArray(o) &&
  Object.keys(o).length===fields.length && fields.every(f=>Object.hasOwn(o,f));
const active=new Set(['PENDING','RETRY','CLAIMED']);
const retryable=j=>j.state==='DEAD_LETTER' && j.reason==='EXHAUSTED' && !j.approvedBy;
const system={id:'local-outbox',label:'Demo worker'};

export function outboxPreview(shift,readForm,clock,db,persistentQueues) {
  const queues=persistentQueues??new Map([...db.companies.keys()].map(org=>[org,{jobs:new Map(),commands:new Map()}]));
  const actorFor=(id,org)=>db.actors.find(a=>a.id===id && !a.revoked && a.org===org);
  function transition(j,state,now,actor,reason,requestId=randomUUID()) {
    j.state=state;
    j.reason=reason;
    j.events.push({state,reason,at:now,actor:actor.id,by:actor.label,requestId,
      version:++j.version,attempt:j.attempts,due:active.has(state)?j.due:null});
    if(!active.has(state)) j.due=null;
    return j.events.at(-1);
  }
  function validate(company,j) {
    const template=company.templates.find(t=>t.id===j.templateId);
    const target=company.recipients.find(r=>r.id===j.recipient && r.site===j.site);
    if(!target || !template || template.version!==j.templateVersion ||
        template.body.replace('{site}',target.siteName)!==j.message) return {error:'SOURCE_CHANGED'};
    if(db.contract!=='mock-v1') return {error:'CONTRACT_UNAVAILABLE'};
    if(company.jobs.size>=100) return {error:'PREVIEW_FULL'};
    return {template,target,error:deliveryBlock(company,template,target,j.channel,j.consentVersion)};
  }
  function processDue(org,company,j,now) {
    const stop=reason=>transition(j,'DEAD_LETTER',now,system,reason);
    if(j.org!==org || !profiles.includes(j.scenario) || !['sms','push'].includes(j.channel)) return stop('INVALID_JOB');
    // SEC-042 keeps the mock acceptance by event ID even if the worker loses its response.
    const existing=company.jobs.get(j.id);
    if(existing) {
      if(existing.site!==j.site || existing.recipient!==j.recipient || existing.templateId!==j.templateId ||
          existing.channel!==j.channel || !existing.providerRef) return stop('INVALID_JOB');
      j.providerRef=existing.providerRef;
      return transition(j,'SUCCEEDED',now,system,'RECOVERED');
    }
    if(now>=j.expires) return stop('EXPIRED');
    if(!actorFor(j.createdBy,org)?.sites.includes(j.site)) return stop('ACCESS_CHANGED');
    if(j.approvedBy) {
      const admin=actorFor(j.approvedBy,org);
      if(!admin?.admin || !admin.sites.includes(j.site)) return stop('ACCESS_CHANGED');
    }
    const {error,template,target}=validate(company,j);
    if(error) return stop(error);
    if(j.scenario==='invalid') return stop('INVALID_JOB');
    j.attempts++;
    j.due=now+5000;
    const claim=transition(j,'CLAIMED',now,system,'CLAIM');
    if(!j.approvedBy && (j.scenario==='outage' || (j.scenario==='transient' && j.attempts===1))) {
      if(j.attempts>=maxAttempts) return stop('EXHAUSTED');
      j.due=now+4000*2**(j.attempts-1);
      return transition(j,'RETRY',now,system,'OUTAGE');
    }
    const evidence={by:system.label,actor:system.id,at:new Date(now).toISOString(),requestId:claim.requestId};
    const row=attemptNotification(company,template,target,j.channel,evidence,'normal',null,j.id);
    row.outboxAttempts=j.attempts;
    if(j.scenario==='interrupt') return transition(j,'CLAIMED',now,system,'INTERRUPTED');
    j.providerRef=row.providerRef;
    transition(j,'SUCCEEDED',now,system,'ACCEPTED');
  }
  // No await between checking eligibility, claiming and recording an acceptance.
  function tick() {
    const now=clock();
    for(const [org,q] of queues) {
      const company=db.companies.get(org);
      if(!company) continue;
      for(const j of q.jobs.values()) {
        if(active.has(j.state) && now>=j.due) processDue(org,company,j,now);
      }
    }
  }
  async function handle(req,json) {
    const requestId=randomUUID();
    const fail=(status,code)=>json(status,{code,requestId});
    const deny=()=>fail(403,'UNAVAILABLE'),invalid=()=>fail(400,'INVALID_COMMAND');
    if(!['GET','POST'].includes(req.method)) return fail(405,'METHOD_UNAVAILABLE');
    const form=req.method==='POST'?await readForm(req,2048):null;
    if(form?.error) return fail(form.status,'INVALID_COMMAND');
    const actor=db.actors.find(a=>a.id===req.headers['x-demo-actor'] && !a.revoked);
    const company=db.companies.get(actor?.org),q=queues.get(actor?.org);
    if(!actor || !company || !q) return deny();
    const now=clock(),org=actor.org;
    const visible=j=>j?.org===org && actor.sites.includes(j.site);
    const recipients=company.recipients.filter(r=>actor.sites.includes(r.site)).map(({changes,...r})=>r);
    const result=(receipt=null,replay=false)=>json(200,{requestId,actor:actor.id,admin:actor.admin,org,
      shiftId:shift.shiftId,provider:'BLOCKED_EXTERNAL',now,delays,maxAttempts,rates,quota:company.quota,credit:company.credit,
      templates:company.templates.filter(t=>t.approved),recipients,receipt,replay,
      jobs:[...q.jobs.values()].filter(visible).reverse().map(j=>{
        const replayBlock=retryable(j)?validate(company,j).error:undefined;
        return {...j,replayBlock,canReplay:actor.admin && retryable(j) && now<j.expires && !replayBlock};
      })});
    if(!form) return result();
    const b=form.input,key=req.headers['idempotency-key'];
    const schedule=b?.op==='schedule';
    const fields=['op','id','version','shiftId'];
    if(schedule) fields.push('recipient','channel','delay','scenario');
    if(schedule && Object.hasOwn(b,'consentVersion')) {
      if(!Number.isSafeInteger(b.consentVersion)) return invalid();
      fields.push('consentVersion');
    }
    if(!exact(b,fields) || (!schedule && b.op!=='replay') || typeof b.id!=='string' ||
       !Number.isSafeInteger(b.version) || !keyPattern.test(key??'')) return invalid();
    if(!persistentQueues && b.shiftId!==shift.shiftId) return fail(409,'SHIFT_CHANGED');
    if(schedule && (!profiles.includes(b.scenario) || !delays.includes(b.delay) ||
        !['sms','push'].includes(b.channel) || typeof b.recipient!=='string')) return invalid();
    const template=company.templates.find(t=>t.id===b.id);
    const target=recipients.find(r=>r.id===b.recipient);
    let j=q.jobs.get(b.id);
    if(schedule?(!template || !target):(!actor.admin || !visible(j))) return deny();
    const command=actor.id+'/'+key,fingerprint=JSON.stringify(fields.map(k=>b[k]));
    const prior=q.commands.get(command);
    if(prior) {
      if(!visible(q.jobs.get(prior.receipt.id))) return deny();
      return prior.fingerprint===fingerprint?result(prior.receipt,true):fail(409,'KEY_CONFLICT');
    }
    // An exact prior command may recover its receipt after restart. Only
    // the current shift may create another job or authorise another replay.
    if(b.shiftId!==shift.shiftId) return fail(409,'SHIFT_CHANGED');
    if(b.version!==(schedule?template:j).version) return fail(409,'STALE');
    if(schedule) {
      if(q.jobs.size>=50) return fail(409,'PREVIEW_FULL');
      j={id:'OBX-'+randomUUID(),version:0,org,site:target.site,siteName:target.siteName,
        createdBy:actor.id,recipient:target.id,name:target.name,channel:b.channel,consentVersion:b.consentVersion??1,
        templateId:template.id,templateVersion:template.version,title:template.name,
        message:template.body.replace('{site}',target.siteName),scenario:b.scenario,attempts:0,
        due:now+b.delay*1000,expires:now+300000,events:[]};
    } else if(!retryable(j) || now>=j.expires || company.jobs.has(j.id) ||
        !actorFor(j.createdBy,org)?.sites.includes(j.site)) return fail(409,'REPLAY_BLOCKED');
    const {error}=validate(company,j);
    if(error) return fail(409,error);
    if(!schedule) {
      j.approvedBy=actor.id;
      j.due=now;
    }
    const event=transition(j,'PENDING',now,actor,schedule?'SCHEDULED':'APPROVED_REPLAY',requestId);
    q.jobs.set(j.id,j);
    const receipt={id:j.id,version:event.version,requestId,op:b.op};
    q.commands.set(command,{fingerprint,receipt});
    return result(receipt);
  }
  return {handle,tick};
}
