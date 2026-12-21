// SEC-032. Local training mailboxes only. No outbound adapter or real credentials.
import {randomUUID} from 'node:crypto';
import {siteJournal} from './site-journal.mjs';
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const exact = (input,fields) => Object.keys(input).length === fields.length && fields.every(k => Object.hasOwn(input,k));

export function siteCommunications(shift,readForm,clock,path,store) {
  if(!path && !store) throw new Error('Local communications journal path required');
  const boards=new Map(),replay=new Map();
  store?.register('communication',e=>{
    const restore=replay.get(e.org);
    if(!restore) throw new Error('Unknown mailbox');
    restore(e);
  });
  shift.communicationActors=[];
  for(const {org,site} of shift.alertProfiles.filter(p=>p.supervisor)) {
    const guard=shift.bookActors.find(p=>p.org===org && p.site===site && p.role==='guard');
    const people=shift.alertProfiles.filter(p=>p.org===org && p.site===site);
    const staff=[people[0],guard,...people.slice(1)].map(p=>({
      id:p.id,label:p===guard?'Guard · '+org:p.label,organization:org,sites:[site-1],
      role:p===guard?'guard':p.supervisor?'supervisor':'operator'
    }));
    const board=communicationsPreview(shift,readForm,{org,site,clock,staff,guard:guard.id,store,replay,path:path+'.messages-'+org+'.jsonl'});
    boards.set(site-1,board);
    shift.communicationActors.push(...staff.map(({id,label,sites,role})=>({id,label,sites,role,org})));
  }
  return (req,index,json)=>boards.has(index)?boards.get(index)(req,index,json):
    json(403,{code:'UNAVAILABLE',requestId:randomUUID()});
}

export function communicationsPreview(shift,readForm,scope) {
  const organization=scope?.org??'demo-company-a';
  const staff = scope?.staff ?? [
    {id:'operator-01',label:'Operator 01',sites:shift.sites.map((_,i) => i)},
    ...shift.bookActors.filter(p => ['guard-01','guard-02','supervisor-01'].includes(p.id)),
  ].map(p => ({...p,organization}));
  // A second demo company reuses the same site index. It must never appear in this shift.
  if(!scope) {
    staff.push({id:'company-b-guard',label:'Guard B',sites:[3],organization:'demo-company-b'});
    shift.communicationActors = staff.filter(p => p.organization === organization).map(({id,label,sites}) => ({id,label,sites}));
  }
  const entries = new Map(), commands = new Map();
  let access=true,rosterVersion=1;
  const changes=[];
  const member = (id,site) => staff.find(p => p.organization === organization && p.id === id &&
    p.sites.includes(site) && (access || id!==scope?.guard));
  const canPublish = p => scope ? ['operator','supervisor'].includes(p.role) : ['operator-01','supervisor-01'].includes(p.id);
  // Rebuild only the site records and the demo access setting. Old shift commands stay invalid.
  function apply({row,change}) {
    if(change) {
      if(change.version!==rosterVersion+1 || change.enabled===access) throw new Error();
      changes.push(change);
      rosterVersion=change.version;
      access=change.enabled;
    } else {
      if(row.organization!==organization || row.site!==scope.site-1 ||
          row.version!==(entries.get(row.id)?.version??0)+1) throw new Error();
      entries.set(row.id,row);
    }
  }
  const store=scope?.store;
  if(store) scope.replay.set(organization,({actor,requestId,key,at,record,confirmation,signature})=>{
    const entry=record.change??record.row.events.at(-1);
    if(!member(actor,scope.site-1) || entry.actorId!==actor || entry.at!==at ||
       entry.requestId!==requestId || confirmation.key!==key || confirmation.requestId!==requestId ||
       confirmation.site!==scope.site || confirmation.org!==organization || commands.has(key) ||
       confirmation.version!==(record.change??record.row).version)
      throw new Error('Invalid communication history');
    apply(record);
    commands.set(key,{signature,receipt:confirmation});
  });
  const save=scope && !store && siteJournal(scope.path,organization,scope.site,apply,'communications');
  function project(row,actor) {
    if (row.organization !== actor.organization) return [];
    const {id,kind,text,author,at,direction,targets,version} = row;
    const events = row.events.map(({key,...event}) => event);
    const base = {id,kind,text,author,at,direction};
    if (kind === 'radio' || author.id === actor.id) return [{...base,targets,events,version}];
    // Only the recipient's confirmed copy and their own receipt are visible.
    const own = targets.find(t => t.id === actor.id && t.state === 'Delivered');
    if (!own) return [];
    return [{...base,targets:[own],events:events.filter(e => !e.recipient || e.recipient === actor.id)}];
  }
  return async function handle(request,site,json) {
    const requestId=randomUUID();
    const fail=(status,code,error)=>json(status,scope?{code,requestId}:{error});
    const post = request.method === 'POST';
    if (!post && request.method !== 'GET') return fail(405,'METHOD_UNAVAILABLE','Method unavailable');
    const form = post && await readForm(request,4096);
    if (form?.error) return fail(form.status,'INVALID_COMMAND',form.error);
    const deny = () => fail(403,'UNAVAILABLE','Communication unavailable');
    const invalid = () => fail(400,'INVALID_COMMAND','Invalid communication');
    const conflict = () => fail(409,'REVIEW_LATEST','Review the current site and delivery history');
    const actor = member(request.headers['x-demo-actor'],site);
    if (!actor) return deny();
    const peers = staff.filter(p => p.id !== actor.id && member(p.id,site) === p)
      .map(({id,label}) => ({id,label}));
    const result = (receipt = null,replay=false) => json(200,{shiftId:shift.shiftId,site,actor:actor.id,peers,
      ...(scope?{org:organization,requestId,replay,rosterVersion,
        ...(actor.role==='supervisor'?{guardAccess:{enabled:access,guard:scope.guard,changes:changes.slice(-10)}}:{})}:{}),
      canPublish:canPublish(actor),receipt,
      rows:[...entries.values()].filter(r => r.site === site).flatMap(r => project(r,actor)).reverse()});
    if (!post) return result();
    const key = request.headers['idempotency-key'];
    let input = form.input;
    if (!uuid.test(key ?? '') || !input || typeof input !== 'object' || Array.isArray(input)) return invalid();
    if (input.shiftId !== shift.shiftId) return conflict();
    const signature = JSON.stringify([organization,site,actor.id,...Object.keys(input).sort().map(k => [k,input[k]])]);
    if(scope) {
      const {org,site:siteNumber,commandId,rosterVersion:version,...body}=input;
      if(org!==organization || siteNumber!==scope.site) return deny();
      if(commandId!==key || !Number.isSafeInteger(version)) return invalid();
      input=body;
    }
    const {kind,text,recipients,direction,lost,id,version,target,outcome} = input;
    if(scope && kind==='access') {
      if(actor.role!=='supervisor' || target!==scope.guard) return deny();
      if(!exact(input,['shiftId','kind','target','enabled']) || typeof input.enabled!=='boolean') return invalid();
    } else if (kind === 'receipt') {
      if (!exact(input,['shiftId','kind','id','version','target','outcome']) ||
          typeof id !== 'string' || !Number.isSafeInteger(version) || typeof target !== 'string' ||
          !['deliver','fail'].includes(outcome)) return invalid();
    } else if (!exact(input,['shiftId','kind','text','recipients','direction','lost']) ||
        !['chat','bulletin','radio'].includes(kind) || typeof text !== 'string' || !text.trim() ||
        text.length > 500 || /[\x00-\x09\x0b-\x1f\x7f]/.test(text) || typeof lost !== 'boolean' ||
        !Array.isArray(recipients) || !recipients.length || recipients.some(t => typeof t !== 'string') ||
        new Set(recipients).size !== recipients.length || (kind !== 'bulletin' && recipients.length !== 1) ||
        (kind === 'radio' ? !['Incoming','Outgoing'].includes(direction) || lost : direction !== '')) return invalid();

    const prior = commands.get(key);
    if (prior) return signature === prior.signature ? result(prior.receipt,true) : conflict();
    if (store?.used(organization,key) || commands.size >= 2000 || (scope && kind!=='receipt' && form.input.rosterVersion!==rosterVersion)) return conflict();
    // Check site rights and version again at the simulated receipt boundary. The database register serializes validation and publication.
    let next,change;
    const at = new Date(scope?scope.clock():Date.now()).toISOString();
    const trace=scope?{requestId,actorId:actor.id,shiftId:shift.shiftId}:{};
    if(kind==='access') {
      if(input.enabled===access) return conflict();
      change={...trace,at,source:actor.label,target,enabled:input.enabled,version:rosterVersion+1};
    } else if (kind === 'receipt') {
      const row = entries.get(id);
      if (!row || row.site !== site || row.organization !== actor.organization ||
          row.author.id !== actor.id || row.kind === 'radio') return deny();
      const recipient = row.targets.find(t => t.id === target);
      if (!recipient) return deny();
      if (row.version !== version || recipient.state !== 'Sent') return conflict();
      // A new grant cannot release an older pending message to a previously revoked guard.
      const withdrawn=scope && target===scope.guard && row.rosterVersion!==rosterVersion;
      const state = !member(target,site) || withdrawn ? 'Withheld' : outcome === 'deliver' ? 'Delivered' : 'Failed';
      const event = {...trace,state,at,source:'Demo provider',recipient:target,requestedBy:actor.label,key,outcome};
      next = {...row,version:version+1,events:[...row.events,event],
        targets:row.targets.map(t => t === recipient ? {...t,state} : t)};
    } else {
      if (kind === 'bulletin' && !canPublish(actor)) return deny();
      if (recipients.some(t => !peers.some(p => p.id === t))) return deny();
      if (kind === 'bulletin' && recipients.length !== peers.length) return conflict();
      const state = kind === 'radio' ? 'Recorded' : 'Sent';
      const reference = (kind === 'radio' ? 'RAD-' : 'MSG-') + (scope?organization+'-':'') + String(entries.size+1).padStart(3,'0');
      const targets = peers.filter(p => recipients.includes(p.id)).map(p => ({...p,state}));
      next = {organization,site,id:reference,version:1,kind,at,text:text.trim(),direction,
        ...(scope?{rosterVersion}:{}),author:{id:actor.id,label:actor.label},targets,events:[{...trace,state,at,source:actor.label,key}]};
    }
    const receipt = {key,id:change?'ACCESS-'+organization:next.id,version:change?.version??next.version,at,
      ...(scope?{...trace,kind,org:organization,site:scope.site}:{})};
    if(store) {
      const ok=await store.save(organization,{kind:'communication',key,actor:actor.id,requestId,at,
        signature,confirmation:receipt,record:change?{change}:{row:next}});
      if(!ok) return fail(409,'DEMO_FULL');
    } else {
      if(scope) {
        if(!save({at,row:next,change})) return fail(503,'AUDIT_UNAVAILABLE');
      } else entries.set(next.id,next);
      commands.set(key,{signature,receipt});
    }
    // Exercise an ambiguous response only on first publication. Exact replay returns the stored receipt.
    if (lost) return fail(503,'CONFIRMATION_LOST','Simulated confirmation loss');
    return result(receipt);
  };
}
