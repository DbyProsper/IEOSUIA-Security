import { createHash } from 'node:crypto';

// SEC-027 preview. All file bytes originate here. No user files, camera or live scanner.
const hash = text => createHash('sha256').update(text, 'utf8').digest('hex');
const samples = new Map([
  ['summary','Incident summary'],
  ['timeline','Case timeline'],
  ['quarantine','Quarantine test'],
]);
const commandKey = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export function snapshot(incident, site, sample, at) {
  const lines = ['IEOSUIA Security · DEMO ONLY', samples.get(sample), incident.id + ' · ' + incident.name, site, 'Captured ' + at];
  if (sample === 'quarantine') lines.push('Harmless test fixture for a simulated blocked result.');
  if (sample === 'summary') lines.push('Logged ' + incident.loggedAt, 'Priority ' + incident.priority,
    'Status ' + incident.state, 'Assignee ' + (incident.assignee || 'Unassigned'));
  if (sample === 'timeline') {
    lines.push(incident.loggedAt + ' · Logged');
    for (const row of incident.history) {
      const label = row.kind === 'assignment' ? 'Assigned to ' + row.to :
        row.kind === 'priority' ? 'Priority changed to ' + row.to :
        row.kind === 'followup' ? row.actionId + ' · ' + row.operation : row.state;
      lines.push([row.at, label, row.actor].filter(Boolean).join(' · '));
    }
  }
  return lines.join('\n') + '\n';
}

export function evidencePreview(shift, readForm) {
  const files = new Map(), receipts = new Map();
  shift.evidenceActors = shift.incidentStaff.map(({id,label,sites}) => ({
    id,label,sites,canAdd:true,canDownload:id.startsWith('supervisor-'),
  }));
  shift.evidenceActors.push({id:'auditor-01',label:'Auditor 01',sites:shift.sites.map((_,i)=>i),
    canAdd:false,canDownload:false});
  return async (request, json, incidentId, fileId, action) => {
    const unavailable = () => json(403,{error:'Evidence unavailable'});
    const incident = shift.incidents.find(row => row.id === incidentId);
    const actor = shift.evidenceActors.find(row => row.id === request.headers['x-demo-actor']);
    if (!incident || !actor?.sites.includes(incident.site)) return unavailable();
    const listing = () => ({
      shiftId:shift.shiftId, incidentId, actor:actor.id, version:incident.history.length,
      files:Array.from(files.values()).filter(file => file.incidentId === incidentId)
        .map(({text,...metadata}) => metadata).reverse(),
    });
    if (request.method === 'GET' && !fileId) return json(200,listing());
    if (request.method !== 'POST') return json(405,{error:'Method unavailable'});
    if ((!fileId && !actor.canAdd) || (action === 'download' && !actor.canDownload)) return unavailable();
    const key = request.headers['idempotency-key'];
    const {input,error,status} = await readForm(request);
    if (error) return json(status,{error});
    if (!commandKey.test(key || '') || typeof input?.shiftId !== 'string') return json(400,{error:'Invalid command'});
    if (input.shiftId !== shift.shiftId) return json(409,{error:'Shift changed'});
    const {sample,version} = input;
    if (fileId ? Object.keys(input).length !== 1 :
      Object.keys(input).length !== 3 || !samples.has(sample) || !Number.isSafeInteger(version) || version < 0) {
      return json(400,{error:'Invalid demo evidence request'});
    }
    const fingerprint = JSON.stringify([actor.id,incidentId,fileId,action,sample,version]);
    const prior = receipts.get(key);
    if (prior && prior.fingerprint !== fingerprint) return json(409,{error:'Submission changed'});
    if (!prior && receipts.size >= 2000) return json(409,{error:'Session full'});
    const at = new Date().toISOString();
    const event = label => Object.freeze({label,actor:actor.label,at});
    if (!fileId) {
      if (prior) return json(200,{...listing(),saved:prior.id});
      if (version !== incident.history.length || files.size >= 100) return json(409,{error:'Refresh case or check limit'});
      const id = 'EV-' + String(files.size + 1).padStart(3,'0');
      const text = snapshot(incident,shift.sites[incident.site].name,sample,at);
      const bytes = Buffer.byteLength(text);
      if (bytes > 65536) return json(413,{error:'Sample too large'});
      const blocked = sample === 'quarantine';
      const state = blocked ? 'Quarantined' : 'Accepted';
      files.set(id,{id,incidentId,title:samples.get(sample),name:incidentId + '-' + id + '.txt',
        bytes,sha256:hash(text),text,state,events:[event('Sample attached'),event('SHA-256 recorded'),
          Object.freeze({label:blocked ? 'Demo scan · Quarantined' : 'Demo scan · Accepted',actor:'Simulated scanner',at})]});
      receipts.set(key,{fingerprint,id});
      return json(201,{...listing(),saved:id});
    }
    const file = files.get(fileId);
    if (!file || file.incidentId !== incidentId || file.state !== 'Accepted') return unavailable();
    if (hash(file.text) !== file.sha256) return json(409,{error:'Integrity check failed'});
    if (!prior) {
      file.events.push(event(action === 'download' ? 'Download issued' : 'Preview issued'));
      receipts.set(key,{fingerprint,id:fileId});
    }
    return json(200,{...listing(),content:{id:file.id,text:file.text}});
  };
}
