import {isDeepStrictEqual} from 'node:util';
import {randomUUID} from 'node:crypto';
import {patrolEscalations,patrolFields,patrolDeadline} from './patrol-escalations-preview.mjs';

// SEC-049. One site per synthetic company. All deliveries stay in the demo inbox.
const minute=60000;
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const triggers=['incident','patrol'];
const fields={
  simulate:['trigger','minutes','cooldown','owner','override'],
  review:['trigger','revision'],activate:['trigger','revision','replace'],
  duty:['owner','enabled'],advance:[],replay:['source'],ack:['source'],
  reroute:['source','owner','reason']
};
export function slaExample(escalations=false) {
  return ['A','B'].map((org,i)=>{
    const site=escalations?(i?3:0):(i?0:3);
    const actors=[escalations?'Supervisor':'Manager','Operator 1','Operator 2'].map((label,n)=>({
      id:'sla-'+org+'-'+n,role:n?'operator':'operations_manager',org,site,enabled:true,label:label+' · '+org
    }));
    return {org,site,actors,offset:0,version:1,rules:[],cases:[],audit:[],commands:new Map()};
  });
}
function sourceRows(shift,g,trigger,date,created) {
  const incident=trigger==='incident';
  const rows=incident?shift.incidents:shift.patrols;
  return rows.filter(r=>r.site===g.site).map(r=>({
    id:r.id,name:r.name,state:r.state,revision:incident?r.history.length:r.completed,
    sourceAt:incident?(created.get(r.id)??Date.parse(r.loggedAt)):(r.dueAt??Date.parse(date+'T'+r.time+':00+02:00')),
    outstanding:incident?r.state==='Open':['Scheduled','In progress','Incomplete'].includes(r.state)
  }));
}

export function slaPreview(shift,readForm,clock,groups=slaExample(shift.escalationDemo),onPatrol,storage,incidentSources) {
  const commands=shift.escalationDemo?{...fields,...patrolFields}:fields;
  const date=new Date(clock()+120*minute).toISOString().slice(0,10);
  const timers=new Map(),created=new Map();
  shift.slaActors=groups.flatMap(g=>g.actors.map(({id,role,site,label})=>({id,role,site,label})));
  const owner=(g,id)=>g.actors.find(a=>a.role==='operator' && a.id===id &&
    a.org===g.org && a.site===g.site && !a.revoked);
  const active=(g,trigger)=>g.rules.find(r=>r.trigger===trigger && r.state==='active');
  const sources=(g,trigger)=>incidentSources && trigger==='incident' ? incidentSources(g.org,g.site) :
    sourceRows(shift,g,trigger,date,created);
  const getCase=(g,id)=>g.cases.find(c=>c.source===id);
  function record(g,now,op,target,before,after,by='SLA clock',requestId=randomUUID(),reason=null) {
    const entry={org:g.org,site:g.site,shiftId:shift.shiftId,version:++g.version,at:now,
      requestId,op,target,before,after,by,reason};
    g.audit.push(entry);
    return entry;
  }
  function forecast(g,rule,now) {
    return sources(g,rule.trigger).map(row=>{
      const due=row.sourceAt+rule.minutes*minute;
      const outcome=getCase(g,row.id)?'covered':!row.outstanding?'satisfied':now>=due?'escalate':'watch';
      return {...row,due,outcome};
    });
  }

  function forecastChanges(g,rule,now) {
    const saved=new Map(rule.dryRun.rows.map(row=>[row.id,row]));
    const changes=[];
    for(const row of forecast(g,rule,now)) {
      const prior=saved.get(row.id);
      if(JSON.stringify(prior)!==JSON.stringify(row))
        changes.push({id:row.id,from:prior?.outcome??null,to:row.outcome});
      saved.delete(row.id);
    }
    for(const row of saved.values()) changes.push({id:row.id,from:row.outcome,to:null});
    return changes;
  }

  const patrol=patrolEscalations(shift,owner,record);
  const writers=new Map(),saving=new Set();
  const durable=storage && shift.escalationDemo;
  // Persist the patrol obligation with the policy command or timer transition
  // that changed it. Incident cases use the audit deltas below to avoid
  // copying the entire site register into every clock or policy event.
  function patrolState(g) {
    return {cases:g.cases.filter(c=>c.attempts),offset:g.offset,
      duty:g.actors.map(({id,enabled})=>({id,enabled})),version:g.version};
  }
  function restorePatrol(g,state) {
    const {cases,offset,duty,version}=state;
    if(cases.length>1 || !Number.isSafeInteger(offset) || offset<0) throw Error('Invalid patrol clock');
    for(const c of cases) {
      const p=shift.patrols.find(p=>p.site===g.site && p.id===c.source);
      if(!p || p.dueAt!==c.sourceAt || !owner(g,c.owner) || (c.offer && !owner(g,c.offer.after)))
        throw Error('Patrol source mismatch');
      if(c.state==='cancelled') p.state='Cancelled';
    }
    for(const a of g.actors) a.enabled=duty.find(r=>r.id===a.id).enabled;
    g.offset=offset;
    g.cases=g.cases.filter(c=>!c.attempts).concat(cases);
    g.version=Math.max(g.version,version);
  }
  function newCase(rule,source,name,sourceAt) {
    return {source,name,sourceAt,trigger:rule.trigger,revision:rule.revision,
      due:sourceAt+rule.minutes*minute,owner:rule.owner,override:rule.override,
      cooldown:rule.cooldown,state:'watching',lastNotice:null,reminders:0};
  }
  function restoreIncidents(g,event) {
    if(!incidentSources) return;
    for(const entry of event.audit) {
      const {target,op,before,after,at,reason,incident}=entry;
      const item=getCase(g,target);
      if(incident) {
        const rule=active(g,'incident');
        if(item || !/^INC-\d{4,}$/.test(target) || op!=='trigger' || after!=='watching' ||
           !Number.isSafeInteger(incident.sourceAt) || !rule || rule.id!==reason)
          throw Error('Invalid incident SLA trigger');
        g.cases.push(newCase(rule,target,incident.name,incident.sourceAt));
        continue;
      }
      if(item?.trigger!=='incident') continue;
      const manager=g.actors[0].id;
      const manual=event.kind==='sla-command' && event.requestId===entry.requestId;
      if(op==='satisfy' && item.state==='watching' && after==='satisfied') item.state=after;
      else if(op==='escalate' && item.state==='watching' && after==='escalated' && at>=item.due) {
        item.state=after;
        item.lastNotice=at;
      } else if(manual && op==='reroute' && event.actor===manager && before===item.owner &&
                ['watching','escalated'].includes(item.state) && owner(g,after)) item.owner=after;
      else if(manual && op==='ack' && event.actor===item.owner && item.state==='escalated' && after==='acknowledged') {
        item.state=after;
        item.ack=entry;
      } else if(manual && op==='replay' && event.actor===manager && item.state==='escalated') {
        const suppressed=at<item.lastNotice+item.cooldown*minute;
        if(after!==(suppressed?'duplicate suppressed':'reminder recorded')) throw Error('Invalid incident reminder');
        if(!suppressed) {item.lastNotice=at;item.reminders++;}
      } else throw Error('Invalid incident SLA transition');
    }
  }
  // Rebuild the allowed rule changes from the command. Do not re-run an old
  // forecast against today's sources or trust an arbitrary replacement snapshot.
  function verifyCommand(g,e) {
    const [id,op,version,site,shiftId,trigger,arg,cooldown,assignee,override]=JSON.parse(e.payload);
    const actor=g.actors.find(a=>a.id===id),r=e.receipt;
    const audit=e.audit.find(a=>a.requestId===e.requestId);
    const invalid=()=>{throw Error('Invalid SLA receipt');};
    if(!actor || id!==e.actor || !uuid.test(e.key) || !Object.hasOwn(commands,op) ||
       site!==g.site || shiftId!==r.shiftId || r.op!==op || !audit ||
       !isDeepStrictEqual({...audit,actor:id},r) || r.by!==actor.label || r.version!==version+1 ||
       e.audit.some(a=>a.site!==site || a.org!==g.org || a.shiftId!==shiftId)) invalid();
    const expected=[];
    const seed=e.rules.find(rule=>rule.id==='patrol v1' && rule.dryRun.by==='Demo fixture');
    if(seed && !g.commands.size && !g.rules.length && shift.escalationDemo) {
      if(seed.trigger!=='patrol' || seed.revision!==1 || seed.state!=='active' ||
         seed.owner!==g.actors[1].id || seed.minutes!==5 || seed.cooldown!==5 ||
         seed.override!=='manager' || seed.dedupe!=='shift/site/source') invalid();
      expected.push(seed);
    } else if(seed && !g.commands.size) expected.push(g.rules.find(rule=>rule.id===seed.id));
    if(['simulate','review','activate'].includes(op)) {
      if(actor.role!=='operations_manager' || !triggers.includes(trigger)) invalid();
      const history=g.rules.filter(rule=>rule.trigger===trigger);
      const current=active(g,trigger)??(seed?.trigger===trigger?seed:null);
      if(op==='simulate') {
        const revision=(history.at(-1)?.revision??current?.revision??0)+1;
        const dryRun=e.rules.at(-1)?.dryRun;
        if(![5,10,15,30].includes(arg) || ![5,15,30].includes(cooldown) ||
           !['manager','unavailable'].includes(override) || !owner(g,assignee) ||
           !dryRun || dryRun.shiftId!==shiftId || dryRun.requestId!==e.requestId ||
           dryRun.at!==r.at || dryRun.by!==actor.label || typeof dryRun.available!=='boolean' ||
           r.target!==trigger+' v'+revision || r.after!=='draft' ||
           new Set(dryRun.rows.map(row=>row.id)).size!==dryRun.rows.length) invalid();
        for(const row of dryRun.rows) {
          const due=row.sourceAt+arg*minute;
          if(!Number.isSafeInteger(row.sourceAt) || row.due!==due ||
             (row.outcome!=='covered' && row.outcome!==(!row.outstanding?'satisfied':r.at>=due?'escalate':'watch'))) invalid();
        }
        for(const rule of history) if(['draft','reviewed'].includes(rule.state))
          expected.push({...rule,state:'superseded'});
        expected.push({trigger,revision,id:r.target,state:'draft',minutes:arg,cooldown,
          override,owner:assignee,dedupe:'shift/site/source',replaces:current?.revision??null,dryRun});
      } else {
        const rule=history.find(rule=>rule.revision===arg),reviewing=op==='review';
        if(!rule || rule.id!==r.target || rule.dryRun.shiftId!==shiftId || !rule.dryRun.available ||
           rule.state!==(reviewing?'draft':'reviewed') || r.before!==rule.state ||
           r.after!==(reviewing?'reviewed':'active')) invalid();
        if(!reviewing) {
          if(cooldown!==rule.replaces || cooldown!==(current?.revision??null)) invalid();
          if(current) expected.push({...current,state:'retired'});
        }
        expected.push({...rule,state:r.after,[reviewing?'review':'activation']:audit});
      }
    }
    if(!isDeepStrictEqual(expected,e.rules)) invalid();
  }
  if(storage) for(const g of groups) {
    writers.set(g.org,storage.open(g.org,'company',e=>{
      if(e.kind==='patrol-clock') {
        if(!durable || e.actor!=='sla-clock' || !e.audit.every(a=>a.site===g.site && a.org===g.org))
          throw Error('Invalid patrol clock event');
        restorePatrol(g,e.patrol);
        restoreIncidents(g,e);
        g.audit.push(...e.audit);
        return;
      }
      if(e.kind!=='sla-command' || e.receipt.site!==g.site || e.receipt.org!==g.org ||
          !g.actors.some(a=>a.id===e.actor) || g.commands.has(e.key)) throw Error('Invalid SLA history');
      verifyCommand(g,e);
      if(e.patrol) restorePatrol(g,e.patrol);
      for(const rule of e.rules) {
        const index=g.rules.findIndex(r=>r.id===rule.id);
        if(index<0) g.rules.push(rule);
        else g.rules[index]=rule;
      }
      restoreIncidents(g,e);
      g.commands.set(e.key,{payload:e.payload,receipt:e.receipt});
      g.audit.push(...e.audit);
      g.version=Math.max(g.version,e.receipt.version);
    },'sla'));
  }
  if(shift.escalationDemo) for(const g of groups) {
    const now=clock();
    if(active(g,'patrol')) { if(!durable) tick(g,now); continue; }
    const rule={trigger:'patrol',revision:1,id:'patrol v1',state:'active',minutes:5,ackMinutes:5,
      cooldown:5,override:'manager',owner:g.actors[1].id,dedupe:'shift/site/source',replaces:null};
    rule.dryRun={requestId:randomUUID(),by:'Demo fixture',at:now,available:true,rows:forecast(g,rule,now)};
    g.rules.push(rule);
    if(!durable) tick(g,now);
  }
  function tick(g,now,stage=false) {
    if(saving.has(g)) return;
    if(!stage) clearTimeout(timers.get(g));
    let next=Infinity;
    for (const trigger of triggers) {
      if(stage && trigger!=='patrol' && !incidentSources) continue;
      if(incidentSources && trigger==='incident' && !stage) {
        for(const c of g.cases) if(c.trigger==='incident' && c.state==='watching') next=Math.min(next,c.due);
        continue;
      }
      if(durable && trigger==='patrol' && !stage) {
        for(const c of g.cases) if(c.attempts) next=Math.min(next,patrolDeadline(c));
        continue;
      }
      const rule=active(g,trigger);
      if (!rule) continue;
      for (const row of sources(g,trigger)) {
        let item=getCase(g,row.id);
        if (!item && (row.outstanding || (stage && row.state==='Complete'))) {
          // The shift, site and source ID identify one obligation across replacements.
          item=newCase(rule,row.id,row.name,row.sourceAt);
          g.cases.push(item);
          if(shift.escalationDemo && trigger==='patrol') {
            Object.assign(item,{attempts:[],firstVersion:g.version+1,ackMinutes:rule.ackMinutes??5});
          }
          const entry=record(g,now,'trigger',row.id,null,'watching','SLA clock',randomUUID(),rule.id);
          if(incidentSources && trigger==='incident') entry.incident={sourceAt:row.sourceAt,name:row.name};
        }
        if(item?.attempts) {
          const triggered=!!item.kind;
          next=Math.min(next,patrol.tick(g,item,now));
          // A simulated patrol jump changes only the SLA clock. Queue receipts use the shift clock.
          if(!stage && !triggered && item.kind) onPatrol?.(g.org,g.site,item,clock());
          continue;
        }
        if (!item || item.state!=='watching') continue;
        if (!row.outstanding) {
          item.state='satisfied';
          record(g,now,'satisfy',row.id,'watching',item.state);
        } else if (now>=item.due) {
          item.state='escalated';
          item.lastNotice=now;
          record(g,now,'escalate',row.id,'watching',item.state,'SLA clock',randomUUID(),
            owner(g,item.owner)?.enabled?item.owner:'Manual routing required');
        } else next=Math.min(next,item.due);
      }
    }
    if (!stage && Number.isFinite(next)) {
      const timer=setTimeout(()=>{
        if(durable) storage.run(null,()=>{},()=>syncCases(g));
        else tick(g,clock()+g.offset);
      },Math.max(1,Math.min(next-now,2147483647)));
      timer.unref();
      timers.set(g,timer);
    }
  }
  async function publish(g,previous) {
    for(const c of g.cases) if(c.attempts && c.kind && !previous.has(c.source) && c.state==='escalated')
      await onPatrol?.(g.org,g.site,c,clock());
  }
  const notified=g=>new Set(g.cases.filter(c=>c.kind).map(c=>c.source));
  async function syncCases(g) {
    const now=clock()+g.offset;
    const draft=structuredClone({...g,commands:null});
    tick(draft,now,true);
    const state=patrolState(draft);
    if(JSON.stringify(state)!==JSON.stringify(patrolState(g))) {
      const previous=notified(g);
      const ok=await writers.get(g.org)({kind:'patrol-clock',at:clock(),actor:'sla-clock',key:randomUUID(),
        requestId:randomUUID(),patrol:state,audit:draft.audit.slice(g.audit.length)});
      if(!ok) throw Error('Could not save patrol clock');
      await publish(g,previous);
    }
    tick(g,now);
  }
  async function ready() {
    if(!durable) return;
    for(const g of groups) {
      if(incidentSources) {
        const rows=new Map(sources(g,'incident').map(row=>[row.id,row]));
        for(const c of g.cases) if(c.trigger==='incident') {
          const row=rows.get(c.source);
          if(!row || row.name!==c.name || row.sourceAt!==c.sourceAt || (row.outstanding && c.state==='satisfied'))
            throw Error('Incident SLA source mismatch');
        }
      }
      await publish(g,new Set());
      await syncCases(g);
    }
  }
  function syncSite(site) {
    const g=groups.find(r=>r.site===site);
    if(g && durable) return syncCases(g);
    evaluate(site);
  }
  function evaluate(site) {
    const g=groups.find(r=>r.site===site);
    if (g) tick(g,clock()+g.offset);
  }
  function intake(row) {
    const g=groups.find(r=>r.site===row.site);
    if (!g) return;
    created.set(row.id,clock()+g.offset);
    evaluate(row.site);
  }

  async function handle(req,json) {
    const requestId=randomUUID();
    const fail=(status,code)=>json(status,{requestId,code});
    const invalid=()=>fail(400,'INVALID_COMMAND'),deny=()=>fail(403,'UNAVAILABLE');
    const conflict=code=>fail(409,code);
    if (!['GET','POST'].includes(req.method)) return fail(405,'METHOD_UNAVAILABLE');
    const form=req.method==='POST'?await readForm(req,1024):null;
    if (form?.error) return fail(form.status,'INVALID_COMMAND');
    const id=req.headers['x-demo-actor'];
    let g=groups.find(group=>group.actors.some(a=>a.id===id));
    const actor=g?.actors.find(a=>a.id===id);
    if (!actor || !actor.enabled || actor.revoked || actor.org!==g.org || actor.site!==g.site ||
        !['operations_manager','operator'].includes(actor.role)) return deny();
    if(durable) await syncCases(g);
    let now=clock()+g.offset;
    tick(g,now);
    const result=(receipt=null,replay=false)=>json(200,{actor:id,site:g.site,shiftId:shift.shiftId,
      requestId,now,version:g.version,receipt,replay,owners:g.actors.filter(a=>owner(g,a.id)),
      rules:g.rules.map(r=>['draft','reviewed'].includes(r.state)?
        {...r,changes:forecastChanges(g,r,now)}:r),cases:g.cases,audit:g.audit.slice(-40).reverse(),
      patrolHistory:shift.escalationDemo?g.audit.filter(a=>getCase(g,a.target)?.attempts &&
        (durable?a.version>=getCase(g,a.target).firstVersion:a.shiftId===shift.shiftId)):undefined});
    if (!form) return result();
    const b=form.input,key=req.headers['idempotency-key'];
    if (typeof b?.op!=='string'||!Object.hasOwn(commands,b.op)||typeof key!=='string'||!uuid.test(key)) return invalid();
    const {op,trigger}=b;
    const keys=['op','version','site','shiftId',...commands[op]];
    if (Object.keys(b).length!==keys.length || !keys.every(k=>Object.hasOwn(b,k)) ||
        !Number.isSafeInteger(b.version) || (keys.includes('trigger')&&!triggers.includes(trigger))) return invalid();
    const operator=['ack','accept','resolve'].includes(op);
    if(b.site!==g.site || (op!=='offer' && actor.role!==(operator?'operator':'operations_manager'))) return deny();
    const cmd=storage?key.toLowerCase():[g.org,id,shift.escalationDemo?'':op,key].join('/');
    const payload=JSON.stringify([id,...keys.map(k=>b[k])]);
    if (!storage && b.shiftId!==shift.shiftId) return conflict('SHIFT_CHANGED');
    const prior=g.commands.get(cmd);
    if (prior) return prior.payload===payload?result(prior.receipt,true):conflict('KEY_CONFLICT');
    if (b.shiftId!==shift.shiftId) return conflict('SHIFT_CHANGED');
    if (b.version!==g.version) return conflict('REFRESH');
    const live=g;
    if(storage) g=structuredClone({...g,commands:null});
    const target=owner(g,b.owner);
    const current=active(g,trigger);
    const item=getCase(g,b.source);
    if (keys.includes('source') && !item) return deny();
    if (keys.includes('owner') && !target) return deny();
    const log=(subject,before,after,reason)=>record(g,now,op,subject,before,after,actor.label,requestId,reason);
    let receipt;
    if(Object.hasOwn(patrolFields,op)) {
      if(!item?.attempts) return deny();
      const change=patrol.change({g,item,b,actor,target,now,log,staged:durable,deny:()=>({error:403,code:'UNAVAILABLE'}),
        invalid:()=>({error:400,code:'INVALID_COMMAND'}),conflict:code=>({error:409,code})});
      if(change.error) return fail(change.error,change.code);
      receipt=change;
      if(op==='jump') now=receipt.after;
    } else switch(op) {
      case 'simulate': {
        if (![5,10,15,30].includes(b.minutes) || ![5,15,30].includes(b.cooldown) ||
            !['manager','unavailable'].includes(b.override)) return invalid();
        if (g.rules.length>=100) return conflict('FULL');
        const previous=g.rules.filter(r=>r.trigger===trigger);
        const revision=previous.length+1;
        const rule={trigger,revision,id:trigger+' v'+revision,state:'draft',minutes:b.minutes,
          cooldown:b.cooldown,override:b.override,owner:b.owner,dedupe:'shift/site/source',
          replaces:current?.revision??null};
        rule.dryRun={requestId,by:actor.label,at:now,available:target.enabled,rows:forecast(g,rule,now)};
        for (const r of previous) if (['draft','reviewed'].includes(r.state)) r.state='superseded';
        g.rules.push(rule);
        receipt=log(rule.id,null,'draft');
        break;
      }
      case 'review':
      case 'activate': {
        const rule=g.rules.find(r=>r.trigger===trigger && r.revision===b.revision);
        if (!rule) return deny();
        if(storage && rule.dryRun.shiftId!==shift.shiftId) return conflict('SOURCE_CHANGED');
        const reviewing=op==='review';
        if (rule.state!==(reviewing?'draft':'reviewed')) return conflict('RULE_STATE');
        if (!owner(g,rule.owner)?.enabled || !rule.dryRun.available) return conflict('OWNER_DISABLED');
        if (forecastChanges(g,rule,now).length) return conflict('SOURCE_CHANGED');
        if (!reviewing && (b.replace!==(current?.revision??null) || b.replace!==rule.replaces))
          return conflict('RULE_CONFLICT');
        if (!reviewing && current) current.state='retired';
        const next=reviewing?'reviewed':'active';
        receipt=log(rule.id,rule.state,next,reviewing?null:current?.id);
        rule.state=next;
        rule[reviewing?'review':'activation']=receipt;
        break;
      }
      case 'duty':
        if (typeof b.enabled!=='boolean'||target.enabled===b.enabled) return invalid();
        receipt=log(target.label,target.enabled?'on call':'off call',b.enabled?'on call':'off call');
        target.enabled=b.enabled;
        if(!b.enabled && shift.escalationDemo) patrol.offCall(g,target,now);
        break;
      case 'advance': {
        const deadlines=g.cases.map(c=>c.attempts?patrolDeadline(c):c.state==='watching'?c.due:Infinity)
          .filter(Number.isFinite);
        const delta=deadlines.length?Math.min(...deadlines)-now:5*minute;
        g.offset+=delta;
        now+=delta;
        receipt=log('Demo clock',now-delta,now);
        break;
      }
      case 'reroute':
        if(item.attempts) return deny();
        if (!['watching','escalated'].includes(item.state) || item.owner===target.id ||
            (item.override==='unavailable' && owner(g,item.owner)?.enabled)) return deny();
        if (!target.enabled) return conflict('OWNER_DISABLED');
        if (!['Coverage change','Owner unavailable','Shift handover'].includes(b.reason)) return invalid();
        receipt=log(item.source,item.owner,target.id,b.reason);
        item.owner=target.id;
        break;
      case 'replay': {
        if(item.attempts) return deny();
        if (item.state!=='escalated') return conflict('CASE_STATE');
        if (!owner(g,item.owner)?.enabled) return conflict('OWNER_DISABLED');
        const suppressed=now<item.lastNotice+item.cooldown*minute;
        if (!suppressed) {
          item.lastNotice=now;
          item.reminders++;
        }
        receipt=log(item.source,'escalated',suppressed?'duplicate suppressed':'reminder recorded');
        break;
      }
      case 'ack':
        if (item.owner!==id || item.offer) return deny();
        if (item.state!=='escalated') return conflict('CASE_STATE');
        receipt=log(item.source,item.state,'acknowledged');
        item.state='acknowledged';
        item.ack=receipt;
        break;
    }
    if(storage) {
      if(op==='simulate') g.rules.at(-1).dryRun.shiftId=shift.shiftId;
      const rules=g.rules.filter((r,i)=>!live.rules[i] || r.state!==live.rules[i].state ||
        (!live.commands.size && r.id==='patrol v1'));
      const previous=notified(live);
      if(durable) tick(g,now,true);
      const audit=g.audit.slice(live.audit.length);
      saving.add(live);
      let ok;
      try {
        ok=await writers.get(g.org)({kind:'sla-command',at:clock(),actor:id,key:cmd,payload,
          requestId,receipt:{...receipt,actor:id},rules:structuredClone(rules),audit,patrol:durable?patrolState(g):undefined});
        if(ok) Object.assign(live,{actors:g.actors,cases:g.cases,offset:g.offset,version:g.version});
      } finally { saving.delete(live); }
      g=live;
      if(ok && durable) await publish(g,previous);
      tick(g,now);
      return ok?result({...receipt,actor:id}):fail(503,'STORAGE_UNAVAILABLE');
    }
    g.commands.set(cmd,{payload,receipt});
    tick(g,now);
    return result(receipt);
  }
  function openAt(org,site) {
    const g=groups.find(group=>group.org===org && group.site===site);
    if(!g) return [];
    evaluate(site);
    return g.cases.filter(c=>c.state==='escalated' || (c.attempts && c.state==='acknowledged')).map(c=>({
      id:'SLA-'+c.source,name:(c.kind??'Incident escalation')+' · '+c.name,priority:'High',
      state:c.state+(c.offer?' · transfer pending':''),assignee:owner(g,c.owner)?.label,
      version:g.audit.findLast(event=>(durable && (c.attempts || incidentSources) || event.shiftId===shift.shiftId) && event.target===c.source)?.version
    }));
  }
  const offsetAt=(org,site)=>groups.find(g=>g.org===org && g.site===site)?.offset;
  return {handle,intake,evaluate,openAt,ready,syncSite,offsetAt,dispose:()=>timers.forEach(timer=>clearTimeout(timer))};
}
