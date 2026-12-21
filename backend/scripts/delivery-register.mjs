import {randomUUID,createHash} from 'node:crypto';
import {notificationsPreview,rates,maxAttempts} from './notifications-preview.mjs';
import {outboxPreview} from './outbox-preview.mjs';

// The simulator and Outbox share balances, recipients and provider receipts.
// Work on a private copy and commit their changes together, including a
// simulated acceptance whose HTTP confirmation is deliberately lost.
const different=(a,b)=>JSON.stringify(a)!==JSON.stringify(b);
const changes=(a,b)=>[...b].filter(([id,row])=>different(a.get(id),row));
const keyed=rows=>new Map(rows.map(r=>[r.id,r]));
const commandKey=(channel,actor,key)=>{
  const h=createHash('sha256').update(JSON.stringify([channel,actor,key])).digest('hex');
  return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20,32)].join('-');
};
function delta(before,after) {
  const a=before.company,b=after.company;
  return {credit:b.credit,quota:b.quota,templates:changes(keyed(a.templates),keyed(b.templates)),
    recipients:changes(keyed(a.recipients),keyed(b.recipients)),jobs:changes(a.jobs,b.jobs),
    audit:b.audit.slice(a.audit.length),commands:changes(a.commands,b.commands),
    scheduled:changes(before.queue.jobs,after.queue.jobs),requests:changes(before.queue.commands,after.queue.commands)};
}
function apply(org,{company,queue},e) {
  const requireMatch=ok=>{if(!ok) throw new Error('Invalid notification history');};
  const d=e.delivery;
  for(const [rows,updated] of [[company.templates,d.templates],[company.recipients,d.recipients]]) {
    for(const [id,row] of updated) {
      const i=rows.findIndex(r=>r.id===id);
      requireMatch(i>=0 && row.id===id && rows[i].site===row.site);
      rows[i]=row;
    }
  }
  for(const [rows,updated] of [[company.commands,d.commands],[queue.commands,d.requests]]) {
    for(const [id,row] of updated) {
      const normalized=id.toLowerCase();
      requireMatch(!rows.has(normalized) && id.startsWith(e.actor+'/') && row.receipt.requestId===e.requestId);
      rows.set(normalized,row);
    }
  }
  let {credit,quota}=company;
  for(const [rows,updated] of [[company.jobs,d.jobs],[queue.jobs,d.scheduled]]) {
    for(const [id,row] of updated) {
      const prior=rows.get(id);
      requireMatch(row.id===id && row.version>(prior?.version??0) &&
        company.recipients.some(r=>r.id===row.recipient && r.site===row.site) &&
        company.templates.some(t=>t.id===row.templateId) &&
        (!prior || !different(prior.events,row.events.slice(0,prior.events.length))));
      if(rows===queue.jobs) requireMatch(row.org===org);
      else {
        const target=company.recipients.find(r=>r.id===row.recipient);
        const template=company.templates.find(t=>t.id===row.templateId);
        const last=row.events.at(-1);
        requireMatch(['sms','push'].includes(row.channel) && template.approved &&
          template.version===row.templateVersion && row.fee===rates[row.channel] &&
          row.message===template.body.replace('{site}',target.siteName) &&
          row.version===(prior?.version??0)+1 && last.state===row.state &&
          (!prior || ['recipient','templateId','channel','consentVersion'].every(k=>row[k]===prior[k])));
        if(row.state==='RECEIPT_CONFIRMED') {
          // Consent may have changed since acceptance. A receipt is never a new attempt.
          requireMatch(prior?.state==='SENT' && row.attempts===prior.attempts &&
            prior.providerRef===row.providerRef && last.providerRef===row.providerRef && row.charged===prior.charged);
        } else {
          const sent=row.state==='SENT';
          requireMatch((!prior || prior.state==='FAILED') && (sent || row.state==='FAILED') &&
            target.valid && target[row.channel] && target.consentVersions[row.channel]===row.consentVersion &&
            last.consent===true && last.consentVersion===row.consentVersion &&
            row.attempts===(prior?.attempts??0)+1 && row.attempts<=maxAttempts && last.attempt===row.attempts &&
            Boolean(row.providerRef)===sent && last.providerRef===row.providerRef &&
            last.charged===row.charged && row.charged===(sent?row.fee:0));
          if(sent) {
            credit-=row.charged;
            quota--;
          }
        }
      }
      rows.set(id,row);
    }
  }
  requireMatch(credit===d.credit && quota===d.quota && credit>=0 && quota>=0);
  Object.assign(company,{credit,quota});
  company.audit.push(...d.audit);
}

export function deliveryRegister(shift,readForm,clock,db,storage) {
  const queues=new Map(),writers=new Map();
  const current=org=>({company:db.companies.get(org),queue:queues.get(org)});
  for(const org of db.companies.keys()) {
    queues.set(org,{jobs:new Map(),commands:new Map()});
    writers.set(org,storage.open(org,'company',e=>apply(org,current(org),e),'notifications'));
  }
  const read={notifications:notificationsPreview(shift,readForm,clock,db),
    outbox:outboxPreview(shift,readForm,clock,db,queues).handle};
  const draftFor=(org,draft)=>({...db,companies:new Map([[org,draft.company]])});
  const queueFor=(org,draft)=>new Map([[org,draft.queue]]);
  function route(channel) {
    return async (req,json)=>{
      for(const header of ['idempotency-key','x-demo-confirmation']) {
        if(typeof req.headers[header]==='string') req.headers[header]=req.headers[header].toLowerCase();
      }
      const actor=db.actors.find(a=>a.id===req.headers['x-demo-actor']);
      if(req.method!=='POST' || !actor) return read[channel](req,json);
      const {org,id}=actor,before=current(org),draft=structuredClone(before);
      const copy=draftFor(org,draft);
      const handle=channel==='notifications'?notificationsPreview({shiftId:shift.shiftId},readForm,clock,copy):
        outboxPreview({shiftId:shift.shiftId},readForm,clock,copy,queueFor(org,draft)).handle;
      let status,body;
      await handle(req,(s,b)=>{status=s;body=b;});
      if((status===200 && !body.replay) || body.code==='CONFIRMATION_LOST') {
        const key=commandKey(channel,id,req.headers['idempotency-key']);
        const ok=await writers.get(org)({key,actor:id,requestId:body.requestId,at:new Date(clock()).toISOString(),
          delivery:delta(before,draft)});
        if(!ok) return json(503,{requestId:body.requestId,code:'STORAGE_UNAVAILABLE'});
      }
      json(status,body);
    };
  }
  let running=false;
  const due=q=>[...q.jobs.values()].some(j=>j.due!==null && j.due<=clock());
  async function tick() {
    if(running || ![...queues.values()].some(due)) return;
    running=true;
    try {
      await storage.run(null,()=>{},async()=>{
        for(const [org,q] of queues) if(due(q)) {
          const before=current(org),draft=structuredClone(before);
          outboxPreview({shiftId:shift.shiftId},readForm,clock,draftFor(org,draft),queueFor(org,draft)).tick();
          const delivery=delta(before,draft);
          if(delivery.scheduled.length && !await writers.get(org)({delivery,actor:'local-outbox',key:randomUUID(),
            requestId:randomUUID(),at:new Date(clock()).toISOString()})) throw new Error('Outbox storage unavailable');
        }
      });
    } finally {running=false;}
  }
  return {notifications:route('notifications'),handle:route('outbox'),tick};
}
