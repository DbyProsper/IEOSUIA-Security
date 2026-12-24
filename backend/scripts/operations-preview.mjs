import { createServer } from 'node:http';
import {responseRegister} from './response-register.mjs';
import {bookAccessError,bookNumber,prepareSiteBooks,redactedBook} from './occurrence-book-preview.mjs';
import {siteHandovers} from './shift-handovers-preview.mjs';
import {incidentDesk} from './incident-desk-preview.mjs';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import createOperationsExample from '../../web/public/operations/example.cjs';
import { evidencePreview } from './evidence-preview.mjs';
import { investigationPreview } from './investigation-preview.mjs';
import { sosPreview } from './sos-preview.mjs';
import {siteSos} from './site-sos-preview.mjs';
import { alertsPreview,siteAlerts,alertRoster } from './alerts-preview.mjs';
import { responsePreview,siteResponses } from './response-preview.mjs';
import { communicationsPreview,siteCommunications } from './communications-preview.mjs';
import { notificationExample, notificationsPreview } from './notifications-preview.mjs';
import {deliveryRegister} from './delivery-register.mjs';
import { outboxPreview } from './outbox-preview.mjs';
import { qrExample,qrPreview,restoreQr } from './qr-preview.mjs';
import {bindPatrolRegister} from './patrol-runs-preview.mjs';
import { checkpointScansPreview } from './checkpoint-scans-preview.mjs';
import { billingPreview,billingExample } from './billing-preview.mjs';
import { timesheetsPreview } from './timesheets-preview.mjs';
import { patrolRoutesPreview } from './patrol-routes-preview.mjs';
import { subscriptionsPreview, subscriptionExample, subscriptionSummary } from './subscriptions-preview.mjs';
import { settingsPreview } from './settings-preview.mjs';
import { customerExample,customersPreview } from './customers-preview.mjs';
import { contractsPreview,contractRegister } from './contracts-preview.mjs';
import { postsPreview,bindPosts,postRegister,operationsManagers } from './posts-preview.mjs';
import { staffingPreview } from './staffing-preview.mjs';
import { schedulePreview } from './schedule-preview.mjs';
import {readBrowserKey,serveGoogleFrame,siteContext} from './google-maps-preview.mjs';
import {linda,lindaPage} from './linda-preview.mjs';
import { mapsPreview,mapsExample } from './maps-preview.mjs';
import { anchors,zonesPreview } from './zones-preview.mjs';
import { offlineExample,offlinePreview } from './offline-preview.mjs';
import {bindHandsets} from './handset-register.mjs';
import { devicesPreview } from './devices-preview.mjs';
import {privacyRegister} from './privacy-register.mjs';
import { privacyExample,privacyPreview } from './privacy-preview.mjs';
import { attendancePreview } from './attendance-preview.mjs';
import { slaPreview } from './sla-preview.mjs';
import { readinessPreview } from './readiness-preview.mjs';
import { eventStreamPreview,siteStreamSessions } from './event-stream-preview.mjs';
import { inspectionsPreview } from './inspections-preview.mjs';
import { visitorsPreview } from './visitors-preview.mjs';
import { equipmentPreview } from './equipment-preview.mjs';
import { vehiclesPreview } from './vehicles-preview.mjs';
import { tripsPreview } from './trips-preview.mjs';
import { leavePreview } from './leave-preview.mjs';
import { staffExample, staffPreview } from './staff-preview.mjs';
import { certificationsPreview } from './certifications-preview.mjs';
import { portalExample } from './client-portal-preview.mjs';
import { analyticsPreview, operationsArchive, operationsScope, reportPath, reportActors, siteAnalytics } from './analytics-preview.mjs';
import {moveDate,serviceDate} from './contract-terms.mjs';

const root = new URL('../../web/public/operations/', import.meta.url);
const api = '/api/preview/operations';
const priorities = ['Low', 'Medium', 'High'];
const priorityReasons = ['New information', 'Impact reassessed', 'Initial priority corrected'];
const reviewOutcomes = ['Issue addressed', 'No further action needed', 'Duplicate report'];
const followUpOwners = ['Operations desk', 'Site supervisor', 'Maintenance lead'];
const desk = 'Operations desk (demo)';

// SEC-026. The desk is the simulated operator. Only the server selects its identity.
function assignIncident(shift, incident, input) {
  const {assigneeId, reason, version} = input;
  if (Object.keys(input).some(key => !['shiftId','version','assigneeId','reason'].includes(key)) ||
      typeof assigneeId !== 'string' || typeof reason !== 'string' || !reason.trim() ||
      reason.length > 160 || /[\x00-\x1f\x7f]/.test(reason)) return 400;
  const member = shift.incidentStaff.find(row => row.id === assigneeId && row.sites.includes(incident.site));
  if (!member) return 403;
  // The shift, case and history index identify the command even after later changes.
  const prior = incident.history[version];
  if (prior?.kind === 'assignment' && prior.assigneeId === assigneeId && prior.reason === reason.trim()) return 200;
  if (incident.history.length !== version || incident.assignee === member.label ||
      !['Acknowledged','Assigned','In review'].includes(incident.state)) return 409;
  const state = incident.state === 'In review' ? 'In review' : 'Assigned';
  incident.history.push({kind:'assignment', assigneeId, from:incident.assignee ?? null, to:member.label,
    previousState:incident.state, state, priority:incident.priority, reason:reason.trim(),
    actor:desk, at:new Date().toISOString()});
  incident.state = state;
  incident.assignee = member.label;
  return 200;
}

// SEC-028 preview. The latest event for an action is its current state.
function changeFollowUp(incident, version, actionId, operation, input) {
  const prior = incident.history[version];
  const creating = !actionId;
  const id = creating ? 'FU-' + (version + 1) : actionId;
  const verb = operation ?? 'create';
  const text = (value, max) => typeof value === 'string' && value.trim().length > 0 &&
    value.length <= max && !/[\x00-\x1f\x7f]/.test(value);
  let fields;
  if (creating) {
    const {title, owner, due} = input;
    const date = typeof due === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(due) ? Date.parse(due) : NaN;
    if (!text(title, 100) || !followUpOwners.includes(owner) || !Number.isFinite(date) ||
        new Date(date).toISOString().slice(0, 10) !== due || due < '2000-01-01') return 400;
    fields = {title: title.trim(), owner, due};
  } else {
    const key = verb === 'close' ? 'evidence' : 'reason';
    if (!text(input[key], 160)) return 400;
    fields = {[key]: input[key].trim()};
  }
  if (prior?.kind === 'followup' && prior.actionId === id && prior.operation === verb &&
      Object.entries(fields).every(([key, value]) => prior[key] === value)) return 200;
  if (incident.history.length !== version) return 409;
  if (['Awaiting review','Closed'].includes(incident.investigation?.state)) return 409;
  if (!creating) {
    const last = incident.history.findLast(event => event.kind === 'followup' && event.actionId === id);
    if (!last) return 404;
    if ((last.operation === 'close') !== (verb === 'reopen')) return 409;
    Object.assign(fields, {title: last.title, owner: last.owner, due: last.due});
  }
  incident.history.push({kind: 'followup', actionId: id, operation: verb, ...fields,
    actor: 'Operations desk (demo)', at: new Date().toISOString()});
  return 200;
}

// SEC-025 local simulation. The actors are fixtures, never authenticated users.
function acknowledgeBriefing(shift, input, briefing) {
  const {staff, records, items} = briefing;
  const {shiftId, actor, step, version, digest, commandId, note = ''} = input ?? {};
  if (!staff.includes(actor) || !['outgoing','incoming'].includes(step) ||
      !Number.isSafeInteger(version) || version < 0 || typeof commandId !== 'string' ||
      !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(commandId) ||
      typeof digest !== 'string' || !/^[a-f0-9]{64}$/.test(digest) ||
      typeof note !== 'string' || note.length > 500 || (step === 'incoming' && note !== '') ||
      input.reviewed !== true) return 400;
  if (shiftId !== shift.shiftId) return 409;
  const prior = records.find(row => row.outgoing.commandId === commandId || row.incoming?.commandId === commandId);
  if (prior) {
    const ack = prior[step];
    return ack?.commandId === commandId && ack.actor === actor && ack.version === version &&
      ack.digest === digest && (step === 'incoming' || prior.note === note) ? 200 : 409;
  }

  const last = records.at(-1);
  const currentVersion = last ? (last.incoming || last.outgoing).version + 1 : 0;
  if (version !== currentVersion) return 409;
  const reviewed = briefing.site === undefined ? items : {site:briefing.site,items};
  const currentDigest = createHash('sha256').update(JSON.stringify(reviewed)).digest('hex');
  if (currentDigest !== digest) return 409;
  const ack = {actor, at:new Date().toISOString(), commandId, version, digest};
  if (step === 'outgoing') {
    // A changed list needs a fresh outgoing review. Keep the earlier receipt.
    if (last && !last.incoming && last.outgoing.digest === digest) return 409;
    if (records.length >= 100) return 409;
    records.push({items, note, outgoing:ack});
  } else {
    if (!last || last.incoming || last.outgoing.actor === actor || last.outgoing.digest !== digest) return 409;
    last.incoming = ack;
  }
  return 200;
}

async function readForm(request, limit = 1024) {
  if (request.headers['content-type'] !== 'application/json') return { status: 415, error: 'JSON required' };
  try {
    const chunks = [];
    let size = 0;
    for await (const chunk of request) {
      size += chunk.length;
      if (size > limit) return { status: 413, error: 'Form too large' };
      chunks.push(chunk);
    }
    return { input: JSON.parse(Buffer.concat(chunks).toString('utf8')) };
  } catch { return { status: 400, error: 'Invalid form' }; }
}
const shiftTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Africa/Johannesburg', hour: '2-digit', minute: '2-digit',
});
const assets = new Map([
  ['index.html', 'text/html'],
  ['workspace.css', 'text/css'],
  ['navigation.css', 'text/css'],
  ['shift-handovers.js','text/javascript'],
  ['shift-handovers.css','text/css'],
  ['incident-desk.js','text/javascript'],
  ['incident-desk.css','text/css'],
  ['site-evidence.js','text/javascript'],
  ['site-investigations.js','text/javascript'],
  ['linda.js', 'text/javascript'],
  ['linda-guides.js', 'text/javascript'],
  ['linda.css', 'text/css'],
  ['workspace.js', 'text/javascript'],
  ['evidence.js', 'text/javascript'],
  ['investigations.js', 'text/javascript'],
  ['follow-up-report.js', 'text/javascript'],
  ['sos.js', 'text/javascript'],
  ['site-sos.js','text/javascript'],
  ['sos.css', 'text/css'],
  ['alerts.js', 'text/javascript'],
  ['alerts.css', 'text/css'],
  ['responses.js', 'text/javascript'],
  ['responses.css', 'text/css'],
  ['communications.js', 'text/javascript'],
  ['communications.css', 'text/css'],
  ['notifications.js', 'text/javascript'],
  ['notifications.css', 'text/css'],
  ['outbox.css', 'text/css'],
  ['outbox.js', 'text/javascript'],
  ['qr.js', 'text/javascript'],
  ['qr.css', 'text/css'],
  ['billing.js', 'text/javascript'],
  ['billing.css', 'text/css'],
  ['subscriptions.js', 'text/javascript'],
  ['subscriptions.css', 'text/css'],
  ['site-map.js','text/javascript'],
  ['maps.js', 'text/javascript'],
  ['maps.css', 'text/css'],
  ['offline.js', 'text/javascript'],
  ['devices.js', 'text/javascript'],
  ['device-proof.js', 'text/javascript'],
  ['devices.css', 'text/css'],
  ['offline.css', 'text/css'],
  ['privacy.js', 'text/javascript'],
  ['privacy.css', 'text/css'],
  ['sla.js', 'text/javascript'],
  ['sla.css', 'text/css'],
  ['readiness.js', 'text/javascript'],
  ['readiness.css', 'text/css'],
  ['settings.js', 'text/javascript'],
  ['settings.css', 'text/css'],
  ['customers.js', 'text/javascript'],
  ['customers.css', 'text/css'],
  ['contracts.js', 'text/javascript'],
  ['contracts.css', 'text/css'],
  ['posts.js', 'text/javascript'],
  ['posts.css', 'text/css'],
  ['staffing.js', 'text/javascript'],
  ['staffing.css', 'text/css'],
  ['schedule.js', 'text/javascript'],
  ['schedule.css', 'text/css'],
  ['swaps.js', 'text/javascript'],
  ['swaps.css', 'text/css'],
  ['attendance.js', 'text/javascript'],
  ['attendance.css', 'text/css'],
  ['corrections.js', 'text/javascript'],
  ['corrections.css', 'text/css'],
  ['timesheets.js', 'text/javascript'],
  ['timesheets.css', 'text/css'],
  ['patrol-routes.js', 'text/javascript'],
  ['patrol-routes.css', 'text/css'],
  ['checkpoint-scans.js', 'text/javascript'],
  ['checkpoint-scans.css', 'text/css'],
  ['patrol-runs.js', 'text/javascript'],
  ['patrol-runs.css', 'text/css'],
  ['patrol-escalations.js', 'text/javascript'],
  ['patrol-escalations.css', 'text/css'],
  ['zones.js', 'text/javascript'],
  ['zones.css', 'text/css'],
  ['event-stream.js', 'text/javascript'],
  ['event-stream.css', 'text/css'],
  ['inspections.js', 'text/javascript'],
  ['inspections.css', 'text/css'],
  ['visitors.js', 'text/javascript'],
  ['visitors.css', 'text/css'],
  ['equipment.js', 'text/javascript'],
  ['equipment.css', 'text/css'],
  ['vehicles.js', 'text/javascript'],
  ['vehicles.css', 'text/css'],
  ['trips.js', 'text/javascript'],
  ['trips.css', 'text/css'],
  ['leave.js', 'text/javascript'],
  ['staff.js', 'text/javascript'],
  ['staff.css', 'text/css'],
  ['certifications.js', 'text/javascript'],
  ['certifications.css', 'text/css'],
  ['leave.css', 'text/css'],
  ['analytics.js', 'text/javascript'],
  ['analytics.css', 'text/css'],
  ['example.cjs', 'text/javascript'],
]);

// A signed correction or status note belongs to its original occurrence.
// Build new arrays for each review so historical receipts cannot grow on append.
function bookThreads(entries) {
  const roots = new Map(), byId = new Map();
  for (const row of entries) {
    const parent = row.correctionOf || row.handoverOf;
    const thread = parent ? byId.get(parent) : {id:row.id, history:[], state:null};
    if (!parent) roots.set(row.id, thread);
    thread.history.push(row);
    if (row.handoverState) thread.state = row.handoverState;
    byId.set(row.id, thread);
  }
  return roots;
}

function shiftBriefing(shift, site, entries, records) {
  const {incidents, sites, handover} = shift;
  const atSite = row => site === undefined || row.site === site;
  const items = createOperationsExample.briefingItems(incidents.filter(atSite), handover.alerts.filter(atSite), sites);
  if (site === undefined) return {staff:handover.staff, records:handover.records, items};
  const staff = shift.bookActors.filter(actor => actor.canWrite && actor.sites.includes(site)).map(actor => actor.label);
  for (const thread of bookThreads(entries).values()) {
    if (thread.state === 'Open') items.push({id:thread.id, site:sites[site].name, state:thread.state,
      name:'Occurrence book', history:thread.history});
  }
  return {site, staff, records, items};
}

// SEC-024. Keep entries and site briefing receipts out of the general shift projection.
// The caller selects a demo fixture. This does not authenticate a person.
function legacyBookActors(shift) {
  return [
    {id:'guard-01', label:'Guard 01', sites:[3], canWrite:true},
    {id:'guard-02', label:'Guard 02', sites:[4], canWrite:true},
    {id:'supervisor-01', label:'Supervisor 01', sites:shift.sites.map((_, i) => i), canWrite:true},
    {id:'supervisor-02', label:'Supervisor 02', sites:shift.sites.map((_, i) => i), canWrite:true},
    {id:'client-01', label:'Client 01', sites:[3], canWrite:false},
  ];
}
function occurrenceBook(shift,clock,access) {
  const books = shift.sites.map(() => []);
  if(shift.bookDemo) prepareSiteBooks(shift,books,clock());
  const store=access.response;
  if(store) {
    const supervisors=shift.bookActors.filter(a=>a.role==='supervisor');
    access.bookSeeds=new Map(supervisors.map(({org,site})=>[org,{site,entries:books[site-1]}]));
    store.register('seed',({org,key,initial:{site,entries}})=>{
      const seed=access.bookSeeds.get(org);
      const shape=rows=>rows.map(({at,...row})=>row);
      if(site!==seed.site || JSON.stringify(shape(entries))!==JSON.stringify(shape(seed.entries)) ||
        entries.some((e,i)=>!Number.isFinite(Date.parse(e.at)) || (i && e.at<entries[i-1].at)))
        throw new Error('Invalid book seed');
      books[site-1]=entries.map(Object.freeze);
      access.alerts.seed(org,site,entries.at(-1).at,key);
    });
  }
  const siteRecords = shift.sites.map(() => []);
  const packages=shift.handoverDemo && siteHandovers(shift,access,siteRecords);
  const receipts = new Map();
  store?.register('book',e=>{
    const {org,location,key,actor,entry,fingerprint}=e;
    const writer=shift.bookActors.find(a=>a.id===actor && a.canWrite && a.org===org && a.site===location);
    const rows=books[location-1];
    const parent=entry.handoverOf && bookThreads(rows).get(entry.handoverOf);
    if(!writer || writer.label!==entry.author || writer.role!==entry.role || entry.period!=='current' ||
      entry.id!==bookNumber(location,rows) || entry.at!==e.at || entry.at<rows.at(-1).at ||
      (entry.correctionOf && !rows.some(r=>r.id===entry.correctionOf)) ||
      (entry.handoverOf && (!parent || parent.history.at(-1).id!==e.lastEntry ||
        entry.handoverState!==(parent.state==='Open'?'Resolved':'Open'))))
      throw new Error('Invalid occurrence history');
    rows.push(Object.freeze(entry));
    receipts.set(org+'/'+key,{id:entry.id,fingerprint,requestId:e.requestId});
  });
  return async function handleBook(request, site, json, suffix) {
    const briefing=suffix==='/briefing';
    const idHeader=request.headers['x-demo-actor'];
    const relief=briefing && shift.handover.relief?.find(row=>row.id===idHeader);
    const actor = relief || shift.bookActors.find(row => row.id === idHeader);
    if (!actor?.sites.includes(site) || !books[site]) return json(403, {error:'Site unavailable'});
    const entries = books[site];
    if (suffix && !briefing && (!shift.bookDemo || actor.role!=='supervisor')) return json(403,{error:'Export unavailable'});
    if (briefing && !actor.canWrite) return json(403, {error:'Staff only'});
    if (request.method!=='GET' && (request.method!=='POST' || (suffix && !briefing)))
      return json(405, {error:'Method unavailable'});
    if (request.method==='POST' && !actor.canWrite) return json(403, {error:'Read only'});
    const command=request.method==='POST' ? await readForm(request,briefing?(packages?32768:4096):8192) : null;
    if (command?.error) return json(command.status, {error:command.error});
    const now=clock();
    if(shift.bookDemo) {
      const code=!relief && bookAccessError(access,actor,request,shift.shiftId,command?.input??null,now);
      if(code) return json(403,{code});
      if(suffix && !briefing) {
        const period=suffix.split('/').at(-1);
        return json(200,{site,period,rows:redactedBook(entries,period)});
      }
    }
    if (briefing) {
      if(store) await access.sos.advance(clock());
      const current = shiftBriefing(shift, site, entries, siteRecords[site]);
      if(packages) return packages(request,json,actor,current,command,now);
      if (command) {
        const input = command.input;
        if (input?.actor !== actor.label || input.site !== site) return json(403, {error:'Invalid staff or site'});
        const status = acknowledgeBriefing(shift, input, current);
        if (status !== 200) return json(status, {error:'Site acknowledgment unavailable'});
      }
      return json(200, {shiftId:shift.shiftId, site, actor:actor.id, ...current});
    }
    const result = (saved,requestId) => ({shiftId:shift.shiftId, site, actor:actor.id, entries, saved, requestId,
      threads:[...bookThreads(entries).values()].map(({id,state,history}) => ({id,state,lastEntry:history.at(-1).id}))});
    if (request.method === 'GET') return json(200, result());
    const key = request.headers['idempotency-key'];
    const {input} = command;
    const {shiftId, text, correctionOf = null, handoverOf = null, handoverState = null} = input ?? {};
    if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(key) ||
        typeof text !== 'string' || !text.trim() || text.length > 1000 ||
        /[\x00-\x09\x0b-\x1f\x7f]/.test(text) ||
        (correctionOf !== null && typeof correctionOf !== 'string') ||
        (handoverOf !== null && typeof handoverOf !== 'string') ||
        (correctionOf !== null && (handoverOf !== null || handoverState !== null)) ||
        (handoverOf !== null ? !['Open','Resolved'].includes(handoverState) :
          handoverState !== null && handoverState !== 'Open') ||
        (handoverOf !== null ? typeof input.lastEntry !== 'string' : input.lastEntry !== undefined) ||
        Object.keys(input).some(field => !['shiftId','text','correctionOf','handoverOf','handoverState','lastEntry'].includes(field))) {
      return json(400, {error:'Invalid entry'});
    }
    if (shiftId !== shift.shiftId) return json(409, {error:'Shift changed'});
    // The database writer serializes validation, numbering and commit.
    const fingerprint = JSON.stringify([actor.id,site,shiftId,text,correctionOf,handoverOf,handoverState,input.lastEntry]);
    const prior = receipts.get(store?actor.org+'/'+key:key);
    if (prior) return prior.fingerprint === fingerprint
      ? json(200, result(prior.id,prior.requestId)) : json(409, {error:'Submission changed'});
    if(store?.used(actor.org,key)) return json(409,{error:'Submission changed'});
    if (correctionOf !== null && !entries.some(row => row.id === correctionOf)) {
      return json(404, {error:'Original unavailable'});
    }
    if (handoverOf !== null) {
      const thread = bookThreads(entries).get(handoverOf);
      if (!thread) return json(404, {error:'Original unavailable'});
      if (handoverState !== (thread.state === 'Open' ? 'Resolved' : 'Open') ||
          input.lastEntry !== thread.history.at(-1).id) return json(409, {error:'Occurrence changed'});
    }
    const id = bookNumber(site+1,entries);
    const at=new Date(Math.max(now,Date.parse(entries.at(-1)?.at) || 0)).toISOString();
    const entry={id, author:actor.label, at, text:text.trim(), correctionOf,
      ...(shift.bookDemo ? {role:actor.role,period:'current'} : {}),
      ...(handoverState ? {handoverOf, handoverState} : {})};
    if(store) {
      const requestId=randomUUID();
      const ok=await store.save(actor.org,{kind:'book',key,requestId,actor:actor.id,at,location:site+1,
        entry,lastEntry:input.lastEntry,fingerprint});
      return ok?json(201,result(id,requestId)):json(409,{error:'Register full',requestId});
    }
    entries.push(Object.freeze(entry));
    receipts.set(key, {id, fingerprint});
    return json(201, result(id));
  };
}

/** One local synthetic shift per server. No database, external services or credentials. */
export async function startOperationsPreview(port = 53309, shift = createOperationsExample(), drillClock = Date.now, sessions, inspectionOptions, sosJournal, storage, planningKey) {
  const creations = new Map();
  shift.shiftId = randomUUID();
  shift.bookActors=legacyBookActors(shift);
  const eligible = new Set(['guard-01','guard-02','supervisor-01','supervisor-02']);
  shift.incidentStaff = shift.bookActors.filter(row => eligible.has(row.id)).map(({id,label,sites}) => ({id,label,sites}));
  const handleEvidence = evidencePreview(shift, readForm);
  const handleInvestigation = investigationPreview(shift, readForm, createOperationsExample.tasksFor);
  shift.priorityReasons = priorityReasons;
  shift.reviewOutcomes = reviewOutcomes;
  shift.followUpOwners = followUpOwners;
  shift.handover = {
    siteBriefings:true,
    staff: ['Guard 01', 'Guard 02', 'Supervisor 01'],
    alerts: [],
    records: [],
  };
  // Keep the sample clock times and bind them to their most recent SAST date.
  const now = new Date();
  for (const incident of shift.incidents) {
    if (incident.loggedAt) continue;
    const reference = incident.history.length ? new Date(incident.history[0].at) : now;
    const [hour, minute] = incident.time.split(':').map(Number);
    const logged = new Date(reference);
    logged.setUTCHours((hour + 24 - 2) % 24, minute, 0, 0);
    if (logged > reference) logged.setUTCDate(logged.getUTCDate() - 1);
    incident.loggedAt = logged.toISOString();
  }
  const managers=operationsManagers();
  const roster=shift.siteAlertDemo ? alertRoster() : undefined;
  const responseStore=responseRegister(storage);
  const stream = eventStreamPreview(shift,readForm,shift.siteStreamDemo
    ? siteStreamSessions(shift.sites,roster,managers) : sessions,responseStore,storage);
  const alerts = shift.siteAlertDemo
    ? siteAlerts(shift,readForm,drillClock,roster,shift.siteStreamDemo ? stream.announce : undefined,responseStore)
    : alertsPreview(shift,readForm,stream.announce);
  const responses = shift.siteResponseDemo ? siteResponses(shift,readForm,alerts,drillClock,sosJournal,responseStore)
    : !shift.siteAlertDemo && responsePreview(shift,readForm,alerts);
  const legacyCommunications = !shift.siteCommunicationDemo && communicationsPreview(shift,readForm);
  const messaging = notificationExample(shift);
  const outbox=storage?deliveryRegister(shift,readForm,drillClock,messaging,storage):
    outboxPreview(shift,readForm,drillClock,messaging);
  const notifications=outbox.notifications??notificationsPreview(shift,readForm,drillClock,messaging);
  const legacyVisitors = !shift.siteVisitorDemo && visitorsPreview(shift,readForm,drillClock);
  const legacyEquipment = !shift.siteEquipmentDemo && equipmentPreview(shift,readForm,drillClock);
  const staffGroups=staffExample(drillClock());
  const certifications=certificationsPreview(shift,readForm,drillClock,staffGroups,undefined,storage);
  const staff = staffPreview(shift,readForm,drillClock,staffGroups,certifications.shiftCheck,storage);
  await staff.ready;
  await certifications.restore();
  const leave = leavePreview(shift,readForm,drillClock,staff,(...args)=>schedule.leaveRoster(...args),
    shift.siteLeaveDemo?staffGroups:undefined,storage);
  const portal = portalExample();
  const directory = customerExample();
  const customers = customersPreview(shift,readForm,drillClock,portal.contracts,directory,storage);
  const register = contractRegister(shift,portal,directory);
  const postRows=postRegister(register);
  // Visitor and equipment journals belong only to the provisioned shift sites.
  // Retain their row references while planning sites are restored separately.
  const shiftPosts=postRows.slice();
  const postStore=await bindPosts(storage,register,postRows,directory);
  const contracts = contractsPreview(shift,readForm,drillClock,portal,directory,register,storage);
  postStore.restoreArchives();
  const staffing=staffingPreview(shift,readForm,drillClock,register,postRows,managers,staffGroups,certifications.assess,leave.onLeave,storage);
  await staffing.restore();
  const reservations = new Map();
  const registerStore=storage??sosJournal;
  const vehicles = vehiclesPreview(shift,readForm,drillClock,reservations,
    shift.siteVehicleDemo?{staffing,path:registerStore}:undefined);
  const trips = tripsPreview(shift,readForm,drillClock,vehicles,reservations,
    shift.siteTripDemo?{staffing,register,path:registerStore}:undefined);
  const inspections = inspectionsPreview(shift,readForm,shift.siteInspectionDemo
    ? {clock:drillClock,staffing,path:registerStore} : inspectionOptions);
  const schedule=schedulePreview(shift,readForm,drillClock,staffing,staffGroups,staff,leave.onLeave,storage);
  const posts = postsPreview(shift,readForm,drillClock,register,directory,managers,postRows,staffing.references,postStore);
  const billingData=billingExample(portal.contracts);
  const billing = billingPreview(shift,readForm,drillClock,portal.contracts,billingData,storage);
  const accounts = subscriptionExample();
  const subscriptions = subscriptionsPreview(shift,readForm,drillClock,accounts,storage);
  const settings = settingsPreview(shift,readForm,org=>subscriptionSummary(accounts,org,drillClock()),undefined,storage);
  const atlas=mapsExample(shift.sites,drillClock());
  const maps = mapsPreview(shift,readForm,drillClock,atlas,storage);
  const zones=zonesPreview(shift,readForm,drillClock,register,managers,atlas,storage);
  const handsets=offlineExample(drillClock());
  const deviceCommands=new Map();
  const devices=devicesPreview(shift,readForm,drillClock,handsets,staffGroups,staff.handsetActive,deviceCommands);
  await bindHandsets(storage,handsets,deviceCommands,staffGroups);
  const offline = offlinePreview(shift,readForm,drillClock,handsets,staff.handsetActive);
  const policies=privacyExample(drillClock());
  const policyStore=privacyRegister(storage,policies,shift,drillClock);
  const privacy=policyStore.wrap(privacyPreview(shift,readForm,drillClock,policies));
  const attendance=attendancePreview(shift,readForm,drillClock,handsets,staffGroups,staff.handsetActive,
    schedule.attendanceRoster,zones.effective,policies,storage);
  const clockAttendance=policyStore.wrap(attendance);
  const timesheets=timesheetsPreview(shift,readForm,drillClock,staffGroups,billingData.actors,
    schedule.timesheetRoster,attendance.timesheetSources,storage);
  // Older demo shifts store the checkpoint counts in their display string.
  shift.patrols.forEach((patrol, index) => {
    const counts = /^(\d+) of (\d+)$/.exec(patrol.progress);
    if (!counts || Number(counts[1]) > Number(counts[2]) || !Number(counts[2])) {
      throw new Error('Invalid demo patrol progress');
    }
    patrol.id ??= 'PAT-' + String(index + 1).padStart(3, '0');
    patrol.completed = Number(counts[1]);
    patrol.total = Number(counts[2]);
  });
  const routes = patrolRoutesPreview(shift,readForm,drillClock,register,postRows,managers);
  await routes.restore(storage);
  const credentials=qrExample(shift,drillClock);
  if(storage) await restoreQr(credentials,storage,drillClock);
  const qr = qrPreview(shift,readForm,drillClock,credentials);
  function advance(patrol,checkpoint,scanId,at) {
    routes.record(patrol,checkpoint,scanId,at);
    patrol.completed=checkpoint;
    patrol.progress=checkpoint+' of '+patrol.total;
    if(checkpoint===patrol.total && !(shift.runDemo && patrol.scanRequired)) patrol.state='Complete';
  }
  const recordPatrol=await bindPatrolRegister(storage,shift,register,advance,drillClock);
  const scans=shift.scanDemo && checkpointScansPreview({shift,readForm,clock:drillClock,handsets,
    active:staff.handsetActive,duty:attendance.patrolDuty,routes,credentials,advance,storage,
    evaluate:site=>sla.syncSite(site)});
  // The desk projection is available once the response journal has restored.
  const incidentSources=storage && shift.incidentDemo && shift.escalationDemo
    ? (org,site)=>access.desk.slaSources(org,site) : undefined;
  const sla = slaPreview(shift,readForm,drillClock,undefined,alerts.patrol,storage,incidentSources);
  const access={storage,response:responseStore,vaultKey:storage?.vaultKey,handsets,active:staff.handsetActive,duty:attendance.patrolDuty,
    alerts,sla,roster:schedule.timesheetRoster};
  const sos=access.sos=shift.siteSosDemo?siteSos(shift,readForm,drillClock,access,sosJournal):
    sosPreview(shift,readForm,drillClock,alerts.escalated);
  const handleBook=occurrenceBook(shift,drillClock,access);
  const visitors = legacyVisitors || visitorsPreview(shift,readForm,drillClock,{
    path:registerStore,postRows:shiftPosts,staffing,active:staff.handsetActive
  });
  const equipment = legacyEquipment || equipmentPreview(shift,readForm,drillClock,{
    path:registerStore,postRows:shiftPosts,staffing,staffGroups
  });
  const communications=legacyCommunications || siteCommunications(shift,readForm,drillClock,sosJournal,responseStore);
  if(shift.incidentDemo) access.desk=incidentDesk(shift,readForm,drillClock,access);
  await access.response?.restore(access.bookSeeds);
  await sla.ready();
  if(storage) await sos.advance(drillClock());
  const archive=shift.siteAnalyticsDemo?null:operationsArchive(portal);
  const actors=archive?.actors??reportActors();
  shift.analyticsActors=Array.from(actors,([id,{label}])=>({id,label}));
  const reportScope=archive?actor=>operationsScope(archive,actor):siteAnalytics({
    actors,staffing,schedule,attendance,scans,desk:access.desk,profiles:shift.deskProfiles,clock:drillClock
  });
  const analytics=analyticsPreview(actor=>settings.reportScope(reportScope(actor)),storage?.analytics);
  const readiness = readinessPreview(shift,readForm,undefined,storage);
  storage?.validateBindings();
  const server = createServer(async (request, response) => {
    const authority = '127.0.0.1:' + server.address().port;
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('X-Frame-Options', 'DENY');
    response.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    function json(status, value) {
      response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      response.end(JSON.stringify(value));
    }
    const cloud=storage?.auth?.cloud;
    if(cloud && !planningKey && !cloud.prepare(request,server.address().port))
      return json(403,{error:'Unexpected preview origin'});
    const dellMaps=!cloud && storage?.auth && server.address().port===53400 && !planningKey;
    // This separate loopback origin serves only the empty renderer. It has no
    // session cookies, keys, site coordinates or access to the workspace DOM.
    if(dellMaps && request.headers.host==='localhost:53400' && request.method==='GET' &&
       request.url==='/google-map-frame')return serveGoogleFrame(response,json,'http://'+authority);
    if (request.headers.host !== authority) return json(403, { error: 'Unexpected host' });
    // Only the fixture builder may use the temporary roster clock.
    if(planningKey && request.headers['x-demo-planning']!==planningKey)
      return json(503,{code:'PREPARING_ROSTER',error:'Preparing the demo roster. Refresh shortly.'});
    if (request.method === 'POST' && request.headers.origin !== 'http://' + authority) {
      return json(403, { error: 'Same origin required' });
    }
    if(storage?.auth && !planningKey) {
      response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy').replace("form-action 'none'","form-action 'self'"));
      try { if(await storage.auth.intercept(request,response)) return; }
      catch {return json(503,{code:'SIGN_IN_UNAVAILABLE'});}
    }
    if(dellMaps && request.url==='/api/preview/linda')return linda(request,json);
    const browserKey=dellMaps && request.method==='GET' && request.headers['x-site-map']?await readBrowserKey():null;
    // An explicit map GET uses the same scoped handler as a regular refresh.
    const mapReply=(status,model)=>{
      const id=request.headers['x-site-map'];
      if(request.method!=='GET' || id===undefined || status!==200)return json(status,model);
      const route=request.url.slice(api.length+1).split('/')[0];
      const context=browserKey && /^[1-9]$/.test(id) && model.actor===request.headers['x-demo-actor']
        ?siteContext(route,model,Number(id),atlas,drillClock()):null;
      return context?json(200,{...context,browserKey}):json(403,{code:'MAP_UNAVAILABLE'});
    };
    const runRegister=handle=>storage?storage.run(request,json,handle):handle();
    if (request.url.startsWith(reportPath)) return runRegister(()=>analytics(request,json));
    if (request.url === api+'/notifications') return runRegister(()=>notifications(request,json));
    if (request.url === api+'/outbox') return runRegister(()=>outbox.handle(request,json));
    if (request.url === api+'/qr-adapter') return runRegister(()=>qr(request,json));
    if (scans && request.url === api+'/checkpoint-scans') return runRegister(()=>scans(request,json));
    if (shift.runDemo && scans && request.url === api+'/patrol-runs') return runRegister(()=>scans(request,json,true));
    if (request.url === api+'/billing-integration') return runRegister(()=>billing(request,json));
    if (request.url === api+'/subscriptions') return runRegister(()=>subscriptions(request,json));
    if (request.url === api+'/maps') return runRegister(()=>maps(request,mapReply));
    if (request.url === api+'/staff') return runRegister(()=>staff.handle(request,json));
    if (request.url === api+'/certifications') return runRegister(()=>certifications.handle(request,json));
    if (request.url === api+'/offline-sync') return runRegister(()=>offline(request,json));
    if (request.url === api+'/devices') return runRegister(()=>devices(request,json));
    if (request.url === api+'/location-policy') return runRegister(()=>privacy(request,json));
    if (request.url === api+'/automation-rules') return runRegister(()=>sla.handle(request,json));
    if (request.url === api+'/readiness') return runRegister(()=>readiness(request,json));
    if (request.url === api+'/settings') return runRegister(()=>settings.handle(request,json));
    if (request.url === api+'/customers') return runRegister(()=>customers(request,json));
    if (request.url === api+'/contracts') return runRegister(()=>contracts(request,json));
    if (request.url === api+'/posts') return runRegister(()=>posts(request,json));
    if (request.url === api+'/patrol-routes') return runRegister(()=>routes.handle(request,mapReply));
    if (request.url === api+'/staffing') return runRegister(()=>staffing.handle(request,json));
    if (request.url === api+'/schedule') return runRegister(()=>schedule.handle(request,json));
    if (request.url === api+'/shift-swaps') return runRegister(()=>schedule.swaps(request,json));
    if (request.url === api+'/attendance') return runRegister(()=>clockAttendance(request,mapReply));
    if (request.url === api+'/attendance-exceptions') return runRegister(()=>attendance.corrections(request,json));
    if (request.url === api+'/timesheets' || request.url === api+'/payroll-exports')
      return runRegister(()=>timesheets(request,json,request.url===api+'/payroll-exports'));
    if (request.url === api+'/zones') return runRegister(()=>zones(request,mapReply));
    if (request.url === api + '/sos-drill') return runRegister(()=>sos.handle(request,json));
    if (request.url === api + '/alerts') return runRegister(()=>alerts.handle(request,json));
    if (storage && access.desk && request.url === api+'/site-overview') return runRegister(()=>access.desk.overview(request,json));
    if (access.desk && request.url === api+'/site-incidents') return runRegister(()=>access.desk.handle(request,json));
    if(access.desk?.investigations && request.url===api+'/site-investigations') return runRegister(()=>access.desk.investigations.handle(request,json));
    const custodyRoute=/^\/api\/preview\/operations\/site-incidents\/(INC-\d{4,})\/evidence$/.exec(request.url);
    if(access.desk?.custody && custodyRoute) return runRegister(()=>access.desk.custody.handle(request,json,custodyRoute[1]));
    if ([api + '/events/history',api + '/events/sample'].includes(request.url)) return runRegister(()=>stream.handle(request,json));
    if (request.url === api + '/response-drill') return responses?runRegister(()=>responses.handle(request,mapReply)):json(404,{error:'Unavailable'});
    const inspectionSite = /^\/api\/preview\/operations\/inspections\/([1-9]\d*)$/.exec(request.url);
    if (inspectionSite) return runRegister(()=>inspections(request,Number(inspectionSite[1])-1,json));
    const visitorPost = /^\/api\/preview\/operations\/visitors\/([1-9]\d*-(?:main|service))$/.exec(request.url);
    if (visitorPost) return runRegister(()=>visitors(request,visitorPost[1],json));
    const equipmentSite = /^\/api\/preview\/operations\/equipment\/([1-9]\d*)$/.exec(request.url);
    if (equipmentSite) return runRegister(()=>equipment(request,Number(equipmentSite[1])-1,json));
    const fleetBranch = /^\/api\/preview\/operations\/vehicles\/([a-z]+)$/.exec(request.url);
    if (fleetBranch) return runRegister(()=>vehicles.handle(request,fleetBranch[1],json));
    const tripBranch = /^\/api\/preview\/operations\/trips\/([a-z]+)$/.exec(request.url);
    if (tripBranch) return runRegister(()=>trips(request,tripBranch[1],mapReply));
    const leaveBranch = /^\/api\/preview\/operations\/leave\/([a-z]+)$/.exec(request.url);
    if (leaveBranch) return runRegister(()=>leave(request,leaveBranch[1],json));
    const channel = /^\/api\/preview\/operations\/communications\/([1-9]\d*)$/.exec(request.url);
    if (channel) return runRegister(()=>communications(request,Number(channel[1])-1,json));
    const evidenceRoute = /^\/api\/preview\/operations\/incidents\/(INC-\d+)\/evidence(?:\/(EV-\d+)\/(preview|download))?$/.exec(request.url);
    if (evidenceRoute) return handleEvidence(request,json,...evidenceRoute.slice(1));
    if (request.url === api + '/investigations/report') return handleInvestigation(request,json,'report');
    const investigationRoute = /^\/api\/preview\/operations\/incidents\/(INC-\d+)\/investigation$/.exec(request.url);
    if (investigationRoute) return handleInvestigation(request,json,investigationRoute[1]);
    const bookRoute = /^\/api\/preview\/operations\/occurrence-book\/([1-9]\d*)(\/briefing|\/export\/(?:current|previous|all))?$/.exec(request.url);
    if (bookRoute) return runRegister(()=>handleBook(request,Number(bookRoute[1])-1,json,bookRoute[2]));
    if (request.method === 'POST') {
      if (request.url === api + '/handovers/acknowledge') {
        if(shift.handoverDemo) return json(403,{error:'Use the site briefing'});
        const {input, status, error} = await readForm(request, 4096);
        if (error) return json(status, {error});
        if (input?.site !== undefined) return json(400, {error:'Use the site briefing'});
        const result = acknowledgeBriefing(shift, input, shiftBriefing(shift));
        return json(result, result === 200 ? shift : {error:'Handover acknowledgment unavailable'});
      }
      const changeRoute = /^\/api\/preview\/operations\/incidents\/(INC-\d+)\/(priority|review|complete-review|follow-ups|assign)(?:\/(FU-[1-9]\d*)\/(close|reopen))?$/.exec(request.url);
      if (changeRoute) {
        const { input, status, error } = await readForm(request);
        if (error) return json(status, { error });
        const [, id, action, actionId, operation] = changeRoute;
        if (actionId && action !== 'follow-ups') return json(404, { error: 'Unknown action' });
        const { priority, reason, version, shiftId, outcome } = input ?? {};
        if (!Number.isSafeInteger(version) || version < 0 || typeof shiftId !== 'string') {
          return json(400, { error: 'Invalid incident revision' });
        }
        const incident = shift.incidents.find(row => row.id === id);
        if (!incident) return json(404, { error: 'Incident not found' });
        if (shiftId !== shift.shiftId) return json(409, { error: 'Shift changed' });
        if (action === 'assign') {
          const result = assignIncident(shift, incident, input);
          return json(result, result === 200 ? shift : {error:'Incident assignment unavailable'});
        }
        if (action === 'follow-ups') {
          const result = changeFollowUp(incident, version, actionId, operation, input);
          return json(result, result === 200 ? shift : {error: 'Follow-up change unavailable'});
        }
        // The append-only history position binds retries to the original change.
        const prior = incident.history[version];
        if (action !== 'priority') {
          const completing = action === 'complete-review';
          if (completing ? !reviewOutcomes.includes(outcome) : outcome !== undefined) {
            return json(400, { error: 'Invalid review outcome' });
          }
          const state = completing ? 'Resolved' : 'In review';
          if (prior && !prior.kind && prior.state === state && prior.outcome === outcome) return json(200, shift);
          const allowed = completing ? ['In review'] : ['Assigned', 'Acknowledged'];
          if (incident.history.length !== version || !allowed.includes(incident.state)) {
            return json(409, { error: 'Review action unavailable' });
          }
          incident.history.push({ state, ...(completing ? { outcome } : {}), actor:desk, at: new Date().toISOString() });
          incident.state = state;
          return json(200, shift);
        }
        if (!priorities.includes(priority) || !priorityReasons.includes(reason)) {
          return json(400, { error: 'Invalid priority change' });
        }
        if (prior?.kind === 'priority' && prior.to === priority && prior.reason === reason) return json(200, shift);
        if (incident.history.length !== version || incident.state === 'Resolved' || incident.priority === priority) {
          return json(409, { error: 'Priority change unavailable' });
        }
        incident.history.push({ kind: 'priority', from: incident.priority, to: priority, reason, actor:desk, at: new Date().toISOString() });
        incident.priority = priority;
        return json(200, shift);
      }
      if (request.url === api + '/incidents') {
        if(access.desk) return json(403,{error:'Use the site incident register'});
        const key = request.headers['idempotency-key'];
        if (typeof key !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(key)) {
          return json(400, { error: 'Invalid submission key' });
        }
        const { input, status, error } = await readForm(request);
        if (error) return json(status, { error });
        const { site, name, priority } = input ?? {};
        if (!Number.isInteger(site) || !shift.sites[site] || !shift.incidentTypes.includes(name) ||
            !priorities.includes(priority)) return json(400, { error: 'Invalid incident details' });
        const prior = creations.get(key);
        if (prior) {
          if (prior.site !== site || prior.name !== name || prior.priority !== priority) {
            return json(409, { error: 'Submission key already used' });
          }
          return json(200, { ...shift, createdIncidentId: prior.id });
        }
        if (creations.size >= 500) return json(409, { error: 'Demo shift is full' });
        const id = 'INC-' + String(shift.incidents.length + 1).padStart(3, '0');
        const loggedAt = new Date();
        const record = { id, site, name, priority, state: 'Open', loggedBy:desk, time: shiftTime.format(loggedAt), loggedAt: loggedAt.toISOString(), history: [] };
        shift.incidents.unshift(record);
        sla.intake(record);
        alerts.intake(record);
        creations.set(key, { id, site, name, priority });
        return json(201, { ...shift, createdIncidentId: id });
      }
      const patrolRoute = /^\/api\/preview\/operations\/patrols\/(PAT-\d+)\/(start|checkpoints\/([1-9]\d*))$/.exec(request.url);
      if (patrolRoute) return runRegister(async()=>{
        const patrol = shift.patrols.find(row => row.id === patrolRoute[1]);
        if (!patrol) return json(404, { error: 'Patrol not found' });
        if (patrol.scanRequired) return json(409,{error:'Use checkpoint verification'});
        if (patrolRoute[2] === 'start') {
          if (patrol.state === 'Scheduled' && !await recordPatrol(patrol,'start'))
            return json(503,{error:'Patrol unavailable'});
          return json(200, shift);
        }
        const checkpoint = Number(patrolRoute[3]);
        if (patrol.state === 'Scheduled' || checkpoint > patrol.total || checkpoint > patrol.completed + 1) {
          return json(409, { error: 'Checkpoint is unavailable' });
        }
        if (checkpoint > patrol.completed) {
          sla.evaluate(patrol.site);
          if(!await recordPatrol(patrol,'checkpoint')) return json(503,{error:'Patrol unavailable'});
          sla.evaluate(patrol.site);
        }
        return json(200, shift);
      });
      const match = /^\/api\/preview\/operations\/incidents\/(INC-\d+)\/(acknowledge|resolve)$/.exec(request.url);
      const incident = match && shift.incidents.find(i => i.id === match[1]);
      if (!incident) return json(404, { error: 'Incident not found' });
      const [from, to] = match[2] === 'resolve' ? ['Acknowledged', 'Resolved'] : ['Open', 'Acknowledged'];
      if (incident.state === to) return json(200, shift);
      if (incident.state !== from) return json(409, { error: 'The incident status has changed' });
      sla.evaluate(incident.site);
      incident.history.push({ state: to, actor:desk, at: new Date().toISOString() });
      incident.state = to;
      sla.evaluate(incident.site);
      return json(200, shift);
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return json(405, { error: 'Method unavailable' });
    if (request.url === api) {
      if(shift.siteAnalyticsDemo) {
        const today=serviceDate(drillClock());
        return json(200,{...shift,analyticsWindow:{from:moveDate(today,-1),to:moveDate(today,1)}});
      }
      return json(200, shift);
    }
    const pathname = request.url.split('?')[0];
    const key = pathname === '/' || pathname === '/operations/' ? 'index.html'
      : pathname.replace(/^\/(?:operations\/)?/, '');
    const mime = assets.get(key);
    if (!mime) return json(404, { error: 'Page not found' });
    try {
      let body = await readFile(new URL(key, root), 'utf8');
      if (key === 'index.html') {
        if(storage?.auth) body=storage.auth.decorate(body);
        if(dellMaps) {
          body=await lindaPage(body);
          const enabled=!!await readBrowserKey();
          if(enabled) response.setHeader('Content-Security-Policy',
            response.getHeader('Content-Security-Policy')+"; frame-src http://localhost:53400");
          body=body.replace('</head>','<meta name="google-site-map" data-sites="'+[...anchors.keys()].join(',')+'" content="'+(enabled?'ready':'off')+
            '"><script type="module" src="/site-map.js"></script></head>');
        }
        if(storage?.portalPort) {
          const portal=cloud?cloud.origin(storage.portalPort):'http://127.0.0.1:'+storage.portalPort;
          body=body.replace('<!-- client-portal -->', '<a target="_blank" rel="noopener noreferrer" href="'+portal+'/">Client portal ↗</a>');
        }
        if(storage) body=body.replace('</head>', '<meta name="device-epoch" content="'+storage.deviceEpoch+'"><meta name="mariadb-registers" content="overview inspections visitors equipment vehicles trips leave analytics notifications outbox qr billing subscriptions maps offline privacy sla readiness settings customers contracts posts zones staff staffing schedule attendance timesheets routes scans runs occurrence-book handover incidents custody investigations follow-ups sos alerts responses communications stream certifications"></head>');
        body = body.replace('</head>', '<meta name="operations-api" content="' + api + '"></head>');
      }
      response.writeHead(200, { 'Content-Type': mime + '; charset=utf-8' });
      response.end(request.method === 'HEAD' ? undefined : body);
    } catch {
      return json(503, { error: 'Preview asset unavailable' });
    }
  });
  if(storage) sos.start();
  server.once('close',sos.dispose);
  if(storage) server.finishPlanning=()=>{leave.finishPlanning();planningKey=null;};
  server.once('close',sla.dispose);
  stream.attach(server,storage?.auth);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  storage?.auth?.register(server.address().port);
  const timer=setInterval(()=>{
    if(planningKey) return;
    policyStore.tick?.();
    outbox.tick();
    certifications.tick();
  },500).unref();
  server.once('close',()=>clearInterval(timer));
  return server;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const server = await startOperationsPreview();
  console.log('Security operations preview at http://127.0.0.1:' + server.address().port + '/');
}
