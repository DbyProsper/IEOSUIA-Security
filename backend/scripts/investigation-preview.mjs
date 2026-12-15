// SEC-028. Only the queue summary is shared with the desk. Conclusions stay in the scoped view.
const states = new Map([
  ['assign','Assigned'], ['submit','Awaiting review'], ['verify','Closed'],
  ['return','Returned'], ['reopen','Reopened'],
]);

export function investigationPreview(shift, readForm, tasksFor) {
  const histories = new Map(), receipts = new Map();
  const staff = shift.incidentStaff.filter(row => row.id.startsWith('supervisor-'));
  const manager = {id:'manager-01',label:'Operations manager',sites:shift.sites.map((_,i) => i)};
  shift.investigationActors = [manager,...staff];
  shift.hasInvestigationReport = true;

  // Project only the action trail. Case notes and investigation conclusions stay out of this response.
  function report(actor) {
    const at = new Date().toISOString();
    const today = new Intl.DateTimeFormat('sv-SE',{timeZone:'Africa/Johannesburg'}).format(new Date(at));
    const rows = [];
    for (const record of shift.incidents) {
      const inv = record.investigation;
      if (!actor.sites.includes(record.site) || (actor !== manager && actor.id !== inv?.ownerId)) continue;
      const investigator = staff.find(member => member.id === inv?.ownerId)?.label ?? 'Unassigned';
      const trails = new Map();
      for (const e of record.history) {
        if (e.kind !== 'followup') continue;
        if (!trails.has(e.actionId)) trails.set(e.actionId,[]);
        trails.get(e.actionId).push({operation:e.operation,actor:e.actor,at:e.at,
          ...(e.operation === 'close' ? {evidence:e.evidence} : e.operation === 'reopen' ? {reason:e.reason} : {})});
      }
      for (const {event,closed} of tasksFor(record)) {
        const {actionId,title,owner,due} = event;
        rows.push({id:record.id,name:record.name,site:shift.sites[record.site].name,incidentState:record.state,
          investigationState:inv?.state ?? 'Unassigned',investigator,actionId,title,owner,due,
          status:closed ? 'Closed' : due < today ? 'Overdue' : due === today ? 'Due today' : 'Upcoming',
          trail:trails.get(actionId)});
      }
    }
    rows.sort((a,b) => Number(a.status === 'Closed') - Number(b.status === 'Closed') ||
      a.due.localeCompare(b.due) || a.id.localeCompare(b.id) || a.actionId.localeCompare(b.actionId,'en',{numeric:true}));
    return {actor:actor.id,shiftId:shift.shiftId,at,rows};
  }

  return async (request, json, id) => {
    const deny = () => json(403,{error:'Investigation unavailable'});
    const conflict = () => json(409,{error:'Check the investigation and its follow-ups'});
    const invalid = () => json(400,{error:'Invalid investigation command'});
    const actor = shift.investigationActors.find(row => row.id === request.headers['x-demo-actor']);
    if (!actor) return deny();
    if (id === 'report') {
      if (request.method !== 'GET') return json(405,{error:'Method unavailable'});
      return json(200,report(actor));
    }
    const record = shift.incidents.find(row => row.id === id);
    if (!record || !actor.sites.includes(record.site)) return deny();
    const canRead = () => actor === manager || actor.id === record.investigation?.ownerId;
    const result = () => json(200,{...shift,investigationDetail:{
      id,actor:actor.id,events:canRead() ? histories.get(id) ?? [] : null,
    }});
    if (request.method === 'GET') return result();
    if (request.method !== 'POST') return json(405,{error:'Method unavailable'});
    const {input,error,status} = await readForm(request,4096);
    if (error) return json(status,{error});
    const key = request.headers['idempotency-key'];
    const {shiftId,version,caseVersion,operation,value} = input ?? {};
    if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(key ?? '') ||
        typeof shiftId !== 'string' || ![version,caseVersion].every(n => Number.isSafeInteger(n) && n >= 0) ||
        !states.has(operation) || Object.keys(input).length !== 5 || typeof value !== 'string' ||
        !value.trim() || value.length > 500 || /[\x00-\x09\x0b-\x1f\x7f]/.test(value)) return invalid();
    if (shiftId !== shift.shiftId) return conflict();
    if (operation === 'submit' ? actor.id !== record.investigation?.ownerId : actor !== manager) return deny();
    const fingerprint = JSON.stringify([id,actor.id,operation,caseVersion,version,value]);
    if (receipts.has(key)) return receipts.get(key) === fingerprint ? result() : conflict();
    const events = histories.get(id) ?? [];
    if (receipts.size >= 2000 || version !== events.length || caseVersion !== record.history.length) return conflict();
    const last = events.at(-1);
    let ownerId = record.investigation?.ownerId;
    const tasks = tasksFor(record);
    const complete = tasks.length > 0 && tasks.every(t => t.closed && t.event.evidence?.trim());
    switch (operation) {
      case 'assign':
        if (last) return conflict();
        if (!staff.some(row => row.id === value && row.sites.includes(record.site))) return invalid();
        ownerId = value;
        break;
      case 'submit':
        if (!['assign','return','reopen'].includes(last?.operation) || !complete) return conflict();
        break;
      case 'verify':
        if (last?.operation !== 'submit' || last.caseVersion !== caseVersion || !complete) return conflict();
        if (value !== 'verified') return invalid();
        break;
      case 'return':
        if (last?.operation !== 'submit') return conflict();
        break;
      case 'reopen':
        if (last?.operation !== 'verify') return conflict();
        break;
    }
    const state = states.get(operation);
    const event = {operation,actor:actor.label,at:new Date().toISOString(),from:last?.state ?? 'Unassigned',
      state,caseVersion,ownerId,commandId:key};
    if (operation === 'submit') {
      event.conclusion = value.trim();
      // Preserve the reviewed evidence even if the investigation and its tasks later reopen.
      event.actions = tasks.map(t => ({...t.event}));
    }
    if (operation === 'reopen' || operation === 'return') event.reason = value.trim();
    events.push(Object.freeze(event));
    histories.set(id,events);
    receipts.set(key,fingerprint);
    record.investigation = {state,ownerId,version:events.length};
    return result();
  };
}
