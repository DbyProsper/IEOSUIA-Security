import {randomUUID} from 'node:crypto';

// SEC-029 isolated exercise. No location collection, messaging or dispatch.
const profiles = [
  {id:'guard-01',label:'Guard 01'},
  {id:'operator-01',label:'Operator 01'},
  {id:'supervisor-01',label:'Supervisor 01'},
];
const allowed = new Map([
  ['raise','guard-01'],['acknowledge','operator-01'],
  ['escalate','operator-01'],['resolve','supervisor-01'],
]);
const outcomes = ['Drill completed','Accidental activation confirmed'];
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const deadlineMs = 30_000;
const iso = n => new Date(n).toISOString();

export function sosPreview(shift,readForm,clock = Date.now,onEscalated = () => {}) {
  const site = shift.sites[3].name;
  const receipts = new Map(), sessions = [];
  let timer;
  shift.sosDrill = true;
  const current = () => sessions.at(-1);
  function append(row,actor,action,time,key,reason) {
    row.events.push({actor,action,at:iso(time),key,...(reason ? {reason} : {})});
    row.version++;
    if (action === 'acknowledge') row.acknowledgedAt = iso(time);
    if (action === 'escalate') row.escalatedAt = iso(time);
    if (action === 'resolve') row.outcome = reason;
    row.state = row.outcome ? 'Resolved' : row.escalatedAt ? 'Escalated' :
      row.acknowledgedAt ? 'Acknowledged' : 'Received';
    if (action === 'escalate') onEscalated(row);
  }
  // The request path also checks elapsed time if a callback was delayed.
  function advance(now) {
    clearTimeout(timer);
    const row = current();
    if (!row || row.acknowledgedAt || row.escalatedAt) return;
    const remaining = Date.parse(row.deadline) - now;
    if (remaining <= 0) {
      append(row,'Demo timer','escalate',now,randomUUID(),'Acknowledgement overdue');
    } else {
      timer = setTimeout(() => advance(clock()),remaining);
      timer.unref();
    }
  }
  async function handle(request,json) {
    const actor = profiles.find(p => p.id === request.headers['x-demo-actor']);
    const deny = () => json(403,{error:'Drill unavailable'});
    const conflict = () => json(409,{error:'Refresh the drill'});
    const invalid = () => json(400,{error:'Invalid drill action'});
    if (!actor) return deny();
    const result = (receiptId = null) => json(200,{
      shiftId:shift.shiftId,actor:actor.id,profiles,site,post:'Service entrance',guard:profiles[0].label,
      now:iso(clock()),timeoutSeconds:deadlineMs/1000,outcomes,receiptId,
      drill:current() ?? null,previous:sessions.slice(0,-1).reverse().slice(0,5),
    });
    if (request.method === 'GET') {
      advance(clock());
      return result();
    }
    if (request.method !== 'POST') return json(405,{error:'Method unavailable'});
    const {input,status,error} = await readForm(request,1024);
    if (error) return json(status,{error});
    const now = clock();
    advance(now);
    const key = request.headers['idempotency-key'];
    const {shiftId,id,version,action,value} = input ?? {};
    if (!uuid.test(key ?? '') || !allowed.has(action) || typeof shiftId !== 'string' ||
        !Number.isSafeInteger(version) || version < 0 || typeof id !== 'string' ||
        typeof value !== 'string' || Object.keys(input).length !== 5) return invalid();
    if (shiftId !== shift.shiftId) return conflict();
    if (allowed.get(action) !== actor.id) return deny();
    const signature = JSON.stringify([actor.id,action,id,version,value]);
    const saved = receipts.get(key);
    if (saved) return saved.signature === signature ? result(saved.id) : conflict();
    let row = current();
    if (receipts.size >= 2000) return conflict();
    if (action === 'raise') {
      const created = Date.parse(value);
      if (!Number.isFinite(created) || iso(created) !== value || created > now + 5000) return invalid();
      // Bind a tap to the last drill the guard actually saw, including a delayed offline tap.
      if ((row?.id ?? '') !== id || (row?.version ?? 0) !== version || (row && !row.outcome) ||
          sessions.length >= 100) return conflict();
      row = {id:'SOS-' + String(sessions.length + 1).padStart(3,'0'),version:0,createdAt:value,
        receivedAt:iso(now),deadline:iso(now + deadlineMs),events:[]};
      sessions.push(row);
      append(row,actor.label,action,now,key);
    } else {
      if (!row || row.id !== id || row.version !== version || row.outcome) return conflict();
      if (action === 'resolve' ? !outcomes.includes(value) : value !== '') return invalid();
      if (action === 'acknowledge' && row.acknowledgedAt) return conflict();
      if (action === 'escalate' && (!row.acknowledgedAt || row.escalatedAt)) return conflict();
      if (action === 'resolve' && (!row.acknowledgedAt || !row.escalatedAt)) return conflict();
      append(row,actor.label,action,now,key,value);
    }
    receipts.set(key,{signature,id:row.id});
    advance(now);
    return result(row.id);
  }
  function openAt(site) {
    if(site!==3) return [];
    advance(clock());
    const row=current();
    if(!row || row.outcome) return [];
    return [{id:row.id,name:'Open SOS drill',priority:'Critical',state:row.state,version:row.version,sos:true}];
  }
  return {handle,openAt,dispose:() => clearTimeout(timer)};
}
