// SEC-031. In-memory training state only. No external adapters or position collection.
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

export function responsePreview(shift,readForm,alerts) {
  shift.responseDrill = true;
  const records = new Map(), receipts = new Map();
  const team = responders.filter(p => !p.revoked);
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
  async function handle(request,json) {
    const id = request.headers['x-demo-actor'];
    const actor = [...alerts.people,...team].find(p => p.id === id);
    const deny = () => json(403,{error:'Unavailable for this demo user or region.'});
    const conflict = () => json(409,{error:'Review the current alert and response status.'});
    if (!actor) return deny();
    const result = (receipt = null) => {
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
      return json(200,{shiftId:shift.shiftId,revision:alerts.revision,actor:id,people,rows,receipt});
    };
    if (request.method === 'GET') return result();
    if (request.method !== 'POST') return json(405,{error:'Method unavailable'});
    const {input,status,error} = await readForm(request,2048);
    if (error) return json(status,{error});
    const key = request.headers['idempotency-key'];
    const {shiftId,alertId,alertVersion,version,action,target} = input ?? {};
    if (!uuid.test(key ?? '') || typeof shiftId !== 'string' || typeof alertId !== 'string' ||
        !Number.isSafeInteger(version) || version < 0 || !Number.isSafeInteger(alertVersion) || alertVersion < 1 ||
        !['assign','cancel','accept','depart','arrive','resolve'].includes(action) ||
        typeof target !== 'string' || (action === 'assign') !== !!target || Object.keys(input).length !== 6)
      return json(400,{error:'Invalid response command.'});
    if (shiftId !== shift.shiftId) return conflict();
    const signature = JSON.stringify([shiftId,id,alertId,alertVersion,version,action,target]);
    const prior = receipts.get(key);
    if (prior) return prior.signature === signature ? result(prior.receipt) : conflict();
    const alert = alerts.list().find(a => a.id === alertId);
    const last = records.get(alertId);
    if (!alert || (actor.region && (last?.responder !== id || actor.region !== regionOf(alert.site)))) return deny();
    if (alert.version !== alertVersion || version !== (last?.version ?? 0) || receipts.size >= 2000) return conflict();

    // Validate against this shift again at commit time, including every status change.
    const {assign,cancel,next} = permissions(actor,alert,last);
    let state, reference = last?.reference;
    if (action === 'assign') {
      const person = team.find(p => p.id === target);
      if (!person || person.region !== regionOf(alert.site) || alert.owner !== id) return deny();
      if (!assign || !available(person,alert)) return conflict();
      reference = 'RSP-' + String(++number).padStart(3,'0');
      state = 'REQUESTED';
    } else if (action === 'cancel') {
      if (!actor.supervisor && alert.owner !== id) return deny();
      if (!cancel) return conflict();
      state = 'CANCELLED';
    } else {
      if (!actor.region) return deny();
      if (next !== action) return conflict();
      state = progress[last.state][1];
    }
    const responder = target || last.responder;
    const active = !!progress[state];
    const event = {reference,responder,actor:id,at:new Date().toISOString(),state,version:version+1,alertVersion};
    records.set(alertId,{...event,active,history:[...(last?.history ?? []),event]});
    alerts.publishResponse(alertId,{reference,state,active,version:event.version},event);
    const receipt = {key,alertId,...event};
    receipts.set(key,{signature,receipt});
    return result(receipt);
  }
  return {handle};
}
