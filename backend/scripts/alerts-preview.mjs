import { randomUUID } from 'node:crypto';

// SEC-030. Identities are selectable fixtures in the local preview.
const demoPeople = [
  {id:'operator-01',label:'Operator 01'},
  {id:'operator-02',label:'Operator 02'},
  {id:'supervisor-01',label:'Supervisor 01',supervisor:true},
];
const severity = ['Critical','High','Medium','Low'];
const operations = ['claim','acknowledge','note','escalate','reassign','resolve','reopen'];
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function alertRoster() {
  return [['A',0],['B',3]].map(([org,index])=>({org,index,people:[
      {id:'operator-'+org,label:'Operator 1 · '+org},
      {id:'operator2-'+org,label:'Operator 2 · '+org},
      {id:'supervisor-'+org,label:'Supervisor · '+org,supervisor:true}
  ]}));
}

// Bind the publisher to the queue's own scope, never the caller's request.
export function siteAlerts(shift,readForm,clock,roster=alertRoster(),announce) {
  const queues=new Map(),actors=new Map();
  shift.alertProfiles=[];
  for(const {org,index,people} of roster) {
    const publish=announce && ((row,response)=>announce(row,response,org));
    const queue=alertsPreview(shift,readForm,publish,{org,index,people,clock});
    queues.set(org,{index,queue});
    for(const person of people) {
      actors.set(person.id,queue);
      shift.alertProfiles.push({...person,org,site:index+1});
    }
  }
  function forSite(org,index) {
    const entry=queues.get(org);
    if(!entry || entry.index!==index) throw new Error('Invalid alert source scope');
    return entry.queue;
  }
  return {
    forSite,
    handle(request,json) {
      const queue=actors.get(request.headers['x-demo-actor']);
      return queue?queue.handle(request,json):json(403,{code:'UNAVAILABLE',requestId:randomUUID()});
    },
    sos({id,org,site,escalatedAt}) {
      forSite(org,site-1).intake({id,site:site-1,name:'SOS drill escalation',priority:'Critical',loggedAt:escalatedAt});
    },
    patrol(org,index,item,at) {
      forSite(org,index).intake({id:item.source,site:index,name:item.kind,priority:'High',loggedAt:new Date(at).toISOString()});
    }
  };
}

export function alertsPreview(shift,readForm,announce = () => {},scope) {
  const people=scope?.people??demoPeople,clock=scope?.clock??Date.now;
  const rows = new Map(), receipts = new Map(), sources = new Map();
  shift.alertQueue = true;
  let revision = 0;
  function add(source,name,site,priority,at,standalone) {
    if(scope && site!==scope.index) throw new Error('Invalid alert site');
    if (sources.has(source)) return sources.get(source);
    const id = (scope?'ALT-'+scope.org+'-':'ALT-') + String(rows.size+1).padStart(3,'0');
    const row = {id,source,name,site,priority,at,version:1,state:'New',owner:null,
      acknowledgedAt:null,escalatedAt:null,history:[]};
    row.history.push({key:randomUUID(),version:1,action:'new',actor:'Demo feed',at,from:null,to:snapshot(row)});
    rows.set(id,row);
    sources.set(source,id);
    // The incident itself already appears in the shift briefing.
    if (standalone && !scope) shift.handover.alerts.push({id,name,site,priority,state:'New'});
    revision++;
    announce(row);
    return id;
  }
  function snapshot({state,owner,acknowledgedAt,escalatedAt}) {
    return {state,owner,acknowledgedAt,escalatedAt};
  }
  function intake(incident) {
    return add(incident.id,incident.name,incident.site,incident.priority,incident.loggedAt,false);
  }
  function escalated(drill) {
    add(drill.id,'SOS drill escalation',3,'Critical',drill.escalatedAt,true);
  }
  add('Patrol','Checkpoint reader offline',scope?.index??0,'Medium',new Date(clock()).toISOString(),true);
  if(!scope) for (const row of shift.incidents) if (row.state === 'Open') intake(row);

  async function handle(request,json) {
    const actor = people.find(p => p.id === request.headers['x-demo-actor']);
    const requestId=randomUUID();
    const fail=(status,code,error)=>json(status,scope?{code,requestId}:{error});
    const deny = () => fail(403,'UNAVAILABLE','Alert queue unavailable');
    const conflict = () => fail(409,'REVIEW_LATEST','Review the latest alert before continuing');
    const invalid = () => fail(400,'INVALID_COMMAND','Invalid alert command');
    if (!actor) return deny();
    const result = (receipt = null,replay=false) => json(200,{
      shiftId:shift.shiftId,revision,actor:actor.id,people,receipt,
      alerts:[...rows.values()].sort((a,b) => severity.indexOf(a.priority)-severity.indexOf(b.priority)
        || a.at.localeCompare(b.at) || a.id.localeCompare(b.id)),
      ...(scope?{org:scope.org,site:scope.index+1,requestId,replay}:{briefingAlerts:shift.handover.alerts}),
    });
    if (request.method === 'GET') return result();
    if (request.method !== 'POST') return fail(405,'METHOD_UNAVAILABLE','Method unavailable');
    const {input,status,error} = await readForm(request,2048);
    if (error) return fail(status,'INVALID_COMMAND',error);
    const key = request.headers['idempotency-key'];
    const {shiftId,id,version,action,note,target} = input ?? {};
    if (!uuid.test(key ?? '') || !operations.includes(action) || typeof id !== 'string' ||
        typeof shiftId !== 'string' || !Number.isSafeInteger(version) || version < 1 ||
        typeof note !== 'string' || note.length > 240 || /[\x00-\x1f\x7f]/.test(note) ||
        typeof target !== 'string' || Object.keys(input).length !== (scope?9:6) ||
        (action !== 'reassign' && target) ||
        (['claim','acknowledge'].includes(action) ? note !== '' : !note.trim())) return invalid();
    if(scope && (input.org!==scope.org || input.site!==scope.index+1)) return deny();
    if(scope && input.commandId!==key) return invalid();
    if (shiftId !== shift.shiftId) return conflict();
    const signature = JSON.stringify([shiftId,actor.id,id,version,action,note,target]);
    const original = receipts.get(key);
    if (original) return original.signature === signature ? result(original.receipt,true) : conflict();
    const row = rows.get(id);
    if (!row) return deny();
    if (row.version !== version || receipts.size >= 2000) return conflict();

    // No await between version check and publication. Each revision contains its own audit entry.
    const next = {...row};
    const at = new Date(clock()).toISOString();
    if (action === 'reopen') {
      if (!actor.supervisor) return deny();
      if (row.state !== 'Resolved') return conflict();
      Object.assign(next,{state:'New',owner:null,acknowledgedAt:null,escalatedAt:null});
    } else if (row.state === 'Resolved') return conflict();
    else if (action === 'claim') {
      if (actor.supervisor) return deny();
      if (row.owner) return conflict();
      next.owner = actor.id;
      next.state = 'Assigned';
    } else if (action === 'reassign') {
      if (!actor.supervisor || !people.some(p => !p.supervisor && p.id === target)) return deny();
      if (!row.owner || target === row.owner) return conflict();
      next.owner = target;
      next.acknowledgedAt = null;
      next.state = row.escalatedAt ? 'Escalated' : 'Assigned';
    } else {
      if (actor.id !== row.owner) return deny();
      if (scope && action==='note' && !row.acknowledgedAt) return conflict();
      if (action === 'acknowledge') {
        if (row.acknowledgedAt) return conflict();
        next.acknowledgedAt = at;
        next.state = row.escalatedAt ? 'Escalated' : 'Acknowledged';
      }
      if (action === 'escalate') {
        if (!row.acknowledgedAt || row.escalatedAt) return conflict();
        next.escalatedAt = at;
        next.state = 'Escalated';
      }
      if (action === 'resolve') {
        if (!row.acknowledgedAt || row.response?.active) return conflict();
        next.state = 'Resolved';
      }
    }
    next.version++;
    const trace=scope?{requestId,actorId:actor.id,org:scope.org,site:scope.index+1}:{};
    const event = {...trace,key,version:next.version,action,actor:actor.label,at,note:note.trim(),
      from:snapshot(row),to:snapshot(next)};
    next.history = [...row.history,event];
    const receipt = {...trace,key,id,version:next.version,action,at};
    rows.set(id,next);
    const shared = !scope && shift.handover.alerts.find(a => a.id === id);
    if (shared) {
      shared.state = next.state;
      if (next.owner) shared.assignee = people.find(p => p.id === next.owner).label;
      else delete shared.assignee;
    }
    receipts.set(key,{signature,receipt});
    revision++;
    announce(next);
    return result(receipt);
  }
  return {handle,intake,escalated,people,
    list:() => [...rows.values()],
    get revision() { return revision; },
    publishResponse(id,response,event) {
      rows.set(id,{...rows.get(id),response});
      revision++;
      announce(rows.get(id),event);
    },
  };
}
