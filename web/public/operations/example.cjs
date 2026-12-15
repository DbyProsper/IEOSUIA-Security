// Shared fictitious seed for file previews and the local API. Each call returns fresh data.
function createOperationsExample() {
  const sites = [
    { name: 'Northbank Exchange', area: 'Northbank', x: 24, y: 27, guards: 6 },
    { name: 'Alder Business Park', area: 'Alder Park', x: 56, y: 23, guards: 4 },
    { name: 'Riverside Offices', area: 'Riverside', x: 73, y: 44, guards: 3 },
    { name: 'Westgate Logistics', area: 'Westgate', x: 18, y: 65, guards: 5 },
    { name: 'Central Arcade', area: 'Central', x: 44, y: 55, guards: 4 },
    { name: 'Southpoint Depot', area: 'Southpoint', x: 63, y: 79, guards: 2 },
  ];
  const incidents = [
    { id: 'INC-001', name: 'Service entrance alarm', site: 3, priority: 'High', time: '14:42', state: 'Open' },
    { id: 'INC-002', name: 'Visitor access query', site: 4, priority: 'Medium', time: '14:18', state: 'In review' },
    { id: 'INC-003', name: 'Perimeter light offline', site: 3, priority: 'Low', time: '13:56', state: 'Assigned', assignee:'Guard 01' },
  ];
  for (const incident of incidents) incident.history = [];
  const patrols = [
    { name: 'North perimeter', site: 0, progress: '4 of 6', time: '15:00', state: 'In progress' },
    { name: 'Warehouse circuit', site: 3, progress: '2 of 5', time: '15:10', state: 'In progress' },
    { name: 'Retail floor walk', site: 4, progress: '5 of 5', time: '14:30', state: 'Complete' },
    { name: 'Office courtyard', site: 2, progress: '0 of 4', time: '15:30', state: 'Scheduled' },
  ];
  const incidentTypes = ['Equipment fault', 'Access query', 'Lighting issue', 'Door alarm'];
  return { sites, incidents, patrols, incidentTypes };
}

// SEC-025. Both preview clients and server compare the exact items shown for review.
function briefingItems(incidents, alerts, sites) {
  const items = [];
  for (const row of [...incidents, ...alerts]) {
    if (row.state === 'Resolved' || row.state === 'Closed') continue;
    items.push({id:row.id, name:row.name, site:sites[row.site].name, state:row.state, priority:row.priority,
      ...(row.assignee ? {assignee:row.assignee} : {})});
  }
  return items;
}

// Shared by the incident register, shift reports and saved handovers.
function tasksFor(record) {
  const latest = new Map();
  for (const event of record.history) {
    if (event.kind === 'followup') latest.set(event.actionId, {record, event, closed: event.operation === 'close'});
  }
  return [...latest.values()];
}

function captureFollowUps(shiftId, incidents, sites) {
  // Retain closed states for comparisons without copying evidence or operator notes.
  const rows = incidents.flatMap(tasksFor).map(({record, event}) => ({
    incident: record.id, site: sites[record.site].name, actionId: event.actionId,
    title: event.title, owner: event.owner, due: event.due, operation: event.operation, at: event.at,
  }));
  rows.sort((a, b) => a.due.localeCompare(b.due) || a.incident.localeCompare(b.incident) || a.actionId.localeCompare(b.actionId));
  return {shiftId, rows};
}

const followUpKey = row => JSON.stringify([row.incident, row.actionId]);
const openFollowUps = capture => capture.rows.filter(row => row.operation !== 'close');
function validFollowUpCapture(capture) {
  if (!capture || typeof capture.shiftId !== 'string' || !capture.shiftId || !Array.isArray(capture.rows)) return false;
  const keys = new Set();
  for (const row of capture.rows) {
    if (!row || !['incident','site','actionId','title','owner','due','at'].every(key => typeof row[key] === 'string' && row[key].trim()) ||
        !/^INC-\d+$/.test(row.incident) || !/^FU-[1-9]\d*$/.test(row.actionId) ||
        !['create','reopen','close'].includes(row.operation) || !Number.isFinite(Date.parse(row.at)) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(row.due) || !Number.isFinite(Date.parse(row.due)) ||
        new Date(row.due).toISOString().slice(0,10) !== row.due || keys.has(followUpKey(row))) return false;
    keys.add(followUpKey(row));
  }
  return true;
}

function compareFollowUps(before, after) {
  if (!before || !after) return {changes: [], notice: 'Follow-ups could not be compared because a capture is missing.'};
  if (before.shiftId !== after.shiftId) return {changes: [], notice: 'Follow-ups belong to different demo shifts and cannot be matched.'};
  const previous = new Map(before.rows.map(row => [followUpKey(row), row]));
  const changes = [];
  for (const row of after.rows) {
    const key = followUpKey(row);
    const prior = previous.get(key);
    previous.delete(key);
    if (row.operation === 'close') {
      if (prior && prior.operation !== 'close') changes.push({prior, row, change: 'Closed'});
    } else if (!prior) changes.push({row, change: 'New'});
    else if (row.operation === 'reopen' && (prior.operation !== 'reopen' || prior.at !== row.at)) {
      changes.push({prior, row, change: 'Reopened'});
    }
  }
  for (const prior of previous.values()) {
    if (prior.operation !== 'close') changes.push({prior, change: 'Unavailable'});
  }
  return {changes, notice: ''};
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = createOperationsExample;
  Object.assign(module.exports, {tasksFor, briefingItems, captureFollowUps, openFollowUps, validFollowUpCapture, compareFollowUps});
}
