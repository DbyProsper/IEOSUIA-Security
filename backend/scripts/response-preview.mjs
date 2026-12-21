import {randomUUID} from 'node:crypto';
import {responseJournal} from './response-journal.mjs';

// SEC-031 training only. No external adapters or position collection.
const responders = [
  {id:'responder-01',label:'Responder 01',region:'West',delayed:true},
  {id:'responder-02',label:'Responder 02',region:'East'},
  {id:'responder-03',label:'Responder 03',region:'West'},
  {id:'responder-04',label:'Responder 04',region:'West',revoked:true},
];
const regionOf = site => [0,3].includes(site) ? 'West' : 'East';
const progress = {
  REQUESTED:['accept','ACCEPTED'], ACCEPTED:['depart','EN_ROUTE'],
  EN_ROUTE:['arrive','ON_SCENE'], ON_SCENE:['resolve','RESOLVED'],
};
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export function siteResponses(shift,readForm,alerts,clock,path,store) {
  if(!path && !store) throw new Error('Local drill journal path required');
  const boards=new Map();
  shift.responseProfiles=[];
  for(const {org,site} of shift.alertProfiles.filter(p=>p.supervisor)) {
    const queue=alerts.forSite(org,site-1);
    const team=responders.filter(p=>!p.revoked && p.region===regionOf(site-1))
      .map(p=>({...p,id:p.id+'-'+org,label:p.label+' · '+org}));
    const journal=store?{prior:[]}:responseJournal(path+'.responses-'+org+'.jsonl',org,site);
    const board=responsePreview(shift,readForm,queue,{org,site,team,clock,journal,store});
    for(const {id,label} of [...queue.people,...team]) {
      boards.set(id,board);
      shift.responseProfiles.push({id,label,org,site});
    }
  }
  store?.register('dispatch',e=>{
    const board=boards.get(e.actor);
    if(!board) throw new Error('Unknown response actor');
    board.restore(e);
  });
  return {handle(request,json) {
    const board=boards.get(request.headers['x-demo-actor']);
    return board?board.handle(request,json):json(403,{code:'UNAVAILABLE',requestId:randomUUID()});
  }};
}

export function responsePreview(shift,readForm,alerts,scope) {
  shift.responseDrill = true;
  const records = new Map(), receipts = new Map();
  const team = scope?.team ?? responders.filter(p => !p.revoked);
  const clock = scope?.clock ?? Date.now;
  const people = [...alerts.people,...team].map(({id,label}) => ({id,label}));
  let number = 0;
  function available(person,alert) {
    return person.region === regionOf(alert.site) &&
      ![...records.values()].some(r => r.active && r.responder === person.id);
  }
  function permissions(actor,alert,last) {
    const owner = actor.id === alert.owner && !!alert.acknowledgedAt && alert.state !== 'Resolved';
    const reopened = alert.history.some(e => e.action === 'reopen' && e.version > last?.alertVersion);
    const assign = owner && (!last || last.state === 'CANCELLED' || reopened);
    const cancel = !!last?.active && last.state !== 'ON_SCENE' && (owner || !!actor.supervisor);
    const next = last?.responder === actor.id ? progress[last.state]?.[0] : null;
    return {assign,cancel,next:next ?? null};
  }
  function transition(actor,alert,last,action,target) {
    const id=actor.id;
    // Validate against this shift again at commit time, including every status change.
    const {assign,cancel,next} = permissions(actor,alert,last);
    let state, reference = last?.reference;
    if (action === 'assign') {
      const person = team.find(p => p.id === target);
      if (!person || person.region !== regionOf(alert.site) || alert.owner !== id) return 403;
      if (!assign || !available(person,alert)) return 409;
      reference = (scope?'RSP-'+scope.org+'-':'RSP-') + String(number+1).padStart(3,'0');
      state = 'REQUESTED';
    } else if (action === 'cancel') {
      if (!actor.supervisor && alert.owner !== id) return 403;
      if (!cancel) return 409;
      state = 'CANCELLED';
    } else {
      if (!actor.region) return 403;
      if (next !== action) return 409;
      state = progress[last.state][1];
    }
    const responder = target || last.responder;
    return {state,reference,responder};
  }
  function publish(receipt,signature) {
    const {alertId,key,...event}=receipt;
    const {reference,state,responder}=event;
    const last=records.get(alertId),active=!!progress[state];
    if(state==='REQUESTED') number++;
    records.set(alertId,{...event,active,history:[...(last?.history ?? []),event]});
    alerts.publishResponse(alertId,{reference,state,active,version:event.version,
      ...(scope?{at:event.at,responder:team.find(p=>p.id===responder).label}:{})},event);
    receipts.set(key,{signature,receipt});
  }
  function restore(e) {
    const r=e.receipt,actor=[...alerts.people,...team].find(a=>a.id===e.actor);
    const alert=alerts.list().find(a=>a.id===r.alertId),last=records.get(r.alertId);
    if(!actor || !alert || e.org!==scope.org || r.org!==scope.org || r.site!==scope.site ||
       r.key!==e.key || r.actor!==e.actor || r.at!==e.at || r.requestId!==e.requestId ||
       alert.version!==r.alertVersion || (last?.version??0)+1!==r.version ||
       (r.action==='assign'?null:last?.state)!==r.from) throw new Error('Invalid response history');
    const change=transition(actor,alert,last,r.action,r.action==='assign'?r.responder:'');
    if(change.state!==r.state || change.reference!==r.reference || change.responder!==r.responder)
      throw new Error('Invalid dispatch transition');
    publish(r,e.signature);
  }
  async function handle(request,json) {
    const id = request.headers['x-demo-actor'];
    const actor = [...alerts.people,...team].find(p => p.id === id);
    const requestId=randomUUID();
    const fail=(status,code,error)=>json(status,scope?{code,requestId}:{error});
    const deny = () => fail(403,'UNAVAILABLE','Unavailable for this demo user or region.');
    const conflict = () => fail(409,'REVIEW_LATEST','Review the current alert and response status.');
    const invalid = () => fail(400,'INVALID_COMMAND','Invalid response command.');
    if (!actor) return deny();
    const result = (receipt = null,replay=false) => {
      const rows = [];
      for (const alert of alerts.list()) {
        const last = records.get(alert.id);
        if (actor.region ? last?.responder !== id || actor.region !== regionOf(alert.site)
                         : !last && (!alert.acknowledgedAt || alert.state === 'Resolved')) continue;
        const {assign,cancel,next} = permissions(actor,alert,last);
        const history = last?.history.filter(e => !actor.region || e.responder === id) ?? [];
        rows.push({id:alert.id,name:alert.name,priority:alert.priority,site:alert.site,source:alert.source,
          owner:alert.owner,alertState:alert.state,alertVersion:alert.version,region:regionOf(alert.site),
          version:last?.version ?? 0,state:last?.state ?? null,active:!!last?.active,
          responder:last?.responder ?? null,history,assign,cancel,next,
          candidates:assign ? team.filter(p => available(p,alert)).map(p => p.id) : [],
          eta:null,etaSource:team.find(p => p.id === last?.responder)?.delayed ?
            'Delayed sample ignored' : 'No verified source'});
      }
      rows.sort((a,b) => Number(b.active)-Number(a.active) || Number(!b.state)-Number(!a.state) ||
        ['Critical','High','Medium','Low'].indexOf(a.priority)-['Critical','High','Medium','Low'].indexOf(b.priority));
      const archive=scope?.journal.prior.filter(r=>!actor.region || r.responder===id).slice(0,10);
      return json(200,{shiftId:shift.shiftId,revision:alerts.revision,actor:id,people,rows,receipt,
        ...(scope?{org:scope.org,site:scope.site,requestId,replay,archive}:{})});
    };
    if (request.method === 'GET') return result();
    if (request.method !== 'POST') return fail(405,'METHOD_UNAVAILABLE','Method unavailable');
    const {input,status,error} = await readForm(request,2048);
    if (error) return fail(status,'INVALID_COMMAND',error);
    const key = request.headers['idempotency-key'];
    const {shiftId,alertId,alertVersion,version,action,target} = input ?? {};
    if (!uuid.test(key ?? '') || typeof shiftId !== 'string' || typeof alertId !== 'string' ||
        !Number.isSafeInteger(version) || version < 0 || !Number.isSafeInteger(alertVersion) || alertVersion < 1 ||
        !['assign','cancel','accept','depart','arrive','resolve'].includes(action) ||
        typeof target !== 'string' || (action === 'assign') !== !!target || Object.keys(input).length !== (scope?9:6))
      return invalid();
    if(scope && (input.org!==scope.org || input.site!==scope.site)) return deny();
    if(scope && input.commandId!==key) return invalid();
    if (shiftId !== shift.shiftId) return conflict();
    const signature = JSON.stringify([shiftId,id,alertId,alertVersion,version,action,target]);
    const prior = receipts.get(key);
    if (prior) return prior.signature === signature ? result(prior.receipt,true) : conflict();
    const alert = alerts.list().find(a => a.id === alertId);
    const last = records.get(alertId);
    if (!alert || (actor.region && (last?.responder !== id || actor.region !== regionOf(alert.site)))) return deny();
    if (alert.version !== alertVersion || version !== (last?.version ?? 0) || receipts.size >= 2000) return conflict();

    if(scope?.store?.used(scope.org,key)) return conflict();
    const change=transition(actor,alert,last,action,target);
    if(change===403) return deny();
    if(change===409) return conflict();
    const {reference,responder,state}=change;
    const trace=scope?{org:scope.org,site:scope.site,shiftId,requestId,action,
      from:action==='assign'?null:last.state}:{};
    const event = {...trace,reference,responder,actor:id,at:new Date(clock()).toISOString(),state,version:version+1,alertVersion};
    const receipt = {key,alertId,...event};
    if(scope && !scope.store && !scope.journal.append(receipt)) return fail(503,'RECEIPT_UNAVAILABLE');
    if(scope?.store) {
      if(!await scope.store.save(scope.org,{kind:'dispatch',key,actor:id,at:event.at,requestId,signature,receipt}))
        return fail(409,'DEMO_FULL');
    } else publish(receipt,signature);
    return result(receipt);
  }
  return {handle,restore};
}
