import { randomUUID } from 'node:crypto';

// SEC-030. One synthetic company per preview shift. Identities are selectable fixtures.
const people = [
  {id:'operator-01',label:'Operator 01'},
  {id:'operator-02',label:'Operator 02'},
  {id:'supervisor-01',label:'Supervisor 01',supervisor:true},
];
const severity = ['Critical','High','Medium','Low'];
const operations = ['claim','acknowledge','note','escalate','reassign','resolve','reopen'];
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function alertsPreview(shift,readForm,announce = () => {}) {
  const rows = new Map(), receipts = new Map(), sources = new Set();
  shift.alertQueue = true;
  let revision = 0;
  function add(source,name,site,priority,at,standalone) {
    if (sources.has(source)) return;
    const id = 'ALT-' + String(rows.size+1).padStart(3,'0');
    const row = {id,source,name,site,priority,at,version:1,state:'New',owner:null,
      acknowledgedAt:null,escalatedAt:null,history:[]};
    row.history.push({key:randomUUID(),version:1,action:'new',actor:'Demo feed',at,from:null,to:snapshot(row)});
    rows.set(id,row);
    sources.add(source);
    // The incident itself already appears in the shift briefing.
    if (standalone) shift.handover.alerts.push({id,name,site,priority,state:'New'});
    revision++;
    announce(row);
  }
  function snapshot({state,owner,acknowledgedAt,escalatedAt}) {
    return {state,owner,acknowledgedAt,escalatedAt};
  }
  function intake(incident) {
    add(incident.id,incident.name,incident.site,incident.priority,incident.loggedAt,false);
  }
  function escalated(drill) {
    add(drill.id,'SOS drill escalation',3,'Critical',drill.escalatedAt,true);
  }
  add('Patrol','Checkpoint reader offline',0,'Medium',new Date().toISOString(),true);
  for (const row of shift.incidents) if (row.state === 'Open') intake(row);

  async function handle(request,json) {
    const actor = people.find(p => p.id === request.headers['x-demo-actor']);
    const deny = () => json(403,{error:'Alert queue unavailable'});
    const conflict = () => json(409,{error:'Review the latest alert before continuing'});
    const invalid = () => json(400,{error:'Invalid alert command'});
    if (!actor) return deny();
    const result = (receipt = null) => json(200,{
      shiftId:shift.shiftId,revision,actor:actor.id,people,receipt,
      alerts:[...rows.values()].sort((a,b) => severity.indexOf(a.priority)-severity.indexOf(b.priority)
        || a.at.localeCompare(b.at) || a.id.localeCompare(b.id)),
      briefingAlerts:shift.handover.alerts,
    });
    if (request.method === 'GET') return result();
    if (request.method !== 'POST') return json(405,{error:'Method unavailable'});
    const {input,status,error} = await readForm(request,2048);
    if (error) return json(status,{error});
    const key = request.headers['idempotency-key'];
    const {shiftId,id,version,action,note,target} = input ?? {};
    if (!uuid.test(key ?? '') || !operations.includes(action) || typeof id !== 'string' ||
        typeof shiftId !== 'string' || !Number.isSafeInteger(version) || version < 1 ||
        typeof note !== 'string' || note.length > 240 || /[\x00-\x1f\x7f]/.test(note) ||
        typeof target !== 'string' || Object.keys(input).length !== 6 ||
        (action !== 'reassign' && target) ||
        (['claim','acknowledge'].includes(action) ? note !== '' : !note.trim())) return invalid();
    if (shiftId !== shift.shiftId) return conflict();
    const signature = JSON.stringify([shiftId,actor.id,id,version,action,note,target]);
    const original = receipts.get(key);
    if (original) return original.signature === signature ? result(original.receipt) : conflict();
    const row = rows.get(id);
    if (!row) return deny();
    if (row.version !== version || receipts.size >= 2000) return conflict();

    // No await between version check and publication. Each revision contains its own audit entry.
    const next = {...row};
    const at = new Date().toISOString();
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
    const event = {key,version:next.version,action,actor:actor.label,at,note:note.trim(),
      from:snapshot(row),to:snapshot(next)};
    next.history = [...row.history,event];
    const receipt = {key,id,version:next.version,action,at};
    rows.set(id,next);
    const shared = shift.handover.alerts.find(a => a.id === id);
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
