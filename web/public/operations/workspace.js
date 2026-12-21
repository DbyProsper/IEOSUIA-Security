const api = document.querySelector('meta[name=operations-api]')?.content;
const databaseRegisters=document.querySelector('meta[name="mariadb-registers"]')?.content.split(' ');
function storageStatus(root,state,requestId) {
  if(!databaseRegisters || (root && !root.isConnected)) return;
  const badge=document.querySelector('.preview');
  const view=document.body.dataset.view;
  const section=custodyProfiles && /^#incidents\/INC-\d{4,}\/evidence$/.test(location.hash)?'custody':
    view==='incidents' && !/^#incidents(?:\/(?:new|INC-\d{4,}))?$/.test(location.hash)?'examples':view;
  const persistent=databaseRegisters.includes(view==='escalations'?'sla':view==='patrols'?'runs':view==='devices'?'offline':view==='swaps'?'schedule':view==='corrections'?'attendance':section);
  badge.classList.toggle('database-register',persistent);
  badge.lastChild.textContent=persistent?'MariaDB · '+state:'Local API · demo';
  badge.classList.toggle('storage-warning',persistent && ['Unconfirmed','Unavailable','Rejected'].includes(state));
  badge.title=persistent ? 'Local demo on DELL'+(requestId?' · Receipt '+requestId:'') : '';
  badge.setAttribute('role','status');
}
let { sites, incidents, patrols } = api ? { sites: [], incidents: [], patrols: [] } : createOperationsExample();
let loadState = api ? 'loading' : 'ready';
let incidentTypes = [];
let deskProfiles,custodyProfiles,investigationProfiles;
let shiftId, priorityReasons, reviewOutcomes, followUpOwners, handover, bookActors, incidentStaff;
let evidenceActors, investigationActors, hasInvestigationReport;
let sosEnabled,unmountDrill,sosProfiles;
let alertsEnabled,alertProfiles,unmountAlerts;
let responsesEnabled,responseProfiles,unmountResponses;
let communicationActors,unmountCommunications;
let streamProfiles,unmountStream;
let inspectionActors;
let visitorActors;
let equipmentActors;
let fleetActors;
let tripActors,unmountTrips;
let leaveActors,leaveProfile;
let staffActors,unmountStaff,staffProfile;
let certificationActors,unmountCertifications,certificationProfile,selectedGuard;
let analyticsActors,analyticsWindow,unmountAnalytics;
let notificationActors,unmountNotifications;
let unmountOutbox,messagingProfile;
let qrActors,unmountQr;
let billingActors,unmountBilling;
let subscriptionActors,unmountSubscriptions;
let mapActors,unmountMaps;
let offlineActors,unmountOffline;
let deviceActors,unmountDevices,deviceProfile,selectedDevice,queueProfile;
let privacyActors,unmountPrivacy;
let slaActors,unmountSla;
let readinessActors,unmountReadiness;
let settingsActors,unmountSettings,settingsProfile;
let customerActors,unmountCustomers,customerProfile;
let contractActors,unmountContracts,contractProfile;
let postActors,unmountPosts,postProfile;
let staffingActors,unmountStaffing,staffingProfile;
let scheduleActors,unmountSchedule,scheduleProfile;
let attendanceActors,unmountAttendance,attendanceProfile,privacyProfile;
let correctionActors,correctionProfile;
let timesheetActors,timesheetProfile;
let routeActors,routeSelection={};
let scanActors,runDemo,escalationDemo;
const outstandingPatrol=p=>!['Complete','Cancelled'].includes(p.state);
let zoneActors,unmountZones,zoneProfile;
const paths = {
  scans:'<path d="M3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5M3 12h18M8 7v2m4-2v2m4-2v2M8 15v2m4-2v2m4-2v2"/>',
  schedule:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18M8 15l3 3 5-5"/>',
  swaps:'<path d="M3 7h17l-4-4m4 4-4 4M21 17H4l4-4m-4 4 4 4"/>',
  attendance:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  corrections:'<path d="M15 4H5v16h14v-6M10 11l8-8 3 3-8 8-4 1z"/>',
  timesheets:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m-13 5 3 3 5-5"/>',
  zones: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2"/><path d="M12 1v6m0 10v6M1 12h6m10 0h6"/>',
  certificate:'<circle cx="12" cy="9" r="6"/><path d="M8 14 6 22l6-3 6 3-2-8M9 9l2 2 4-4"/>',
  phone:'<rect x="5" y="2" width="14" height="20" rx="3"/><path d="M10 18h4M9 10l2 2 4-4"/>',
  posts: '<path d="M3 21h18M6 21V8h12v13M3 8l3-5h12l3 5H3ZM6 14h12M12 8v6"/>',
  staffing:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18M7 14h3m4 0h3M7 17h3"/>',
  settings: '<path d="M3 6h4m4 0h10M3 12h10m4 0h4M3 18h4m4 0h10"/><circle cx="9" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="9" cy="18" r="2"/>',
  customers: '<path d="M4 5h16v16H4zM8 5V2m8 3V2M8 18c0-4 8-4 8 0"/><circle cx="12" cy="10.5" r="2.5"/>',
  contracts: '<path d="M5 3h10l4 4v14H5zM14 3v5h5M8 11h8M8 15h5M8 18h3"/>',
  sla: '<circle cx="12" cy="14" r="8"/><path d="M12 10v4l3 2M9 2h6M12 2v4M18 8l2-2"/>',
  readiness: '<path d="M12 2 3 6v6c0 4 4 8 9 10 5-2 9-6 9-10V6zM8 12l3 3 5-6"/>',
  privacy: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/>',
  qr: '<path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h4m-7 0v4m4 0h3m0-7v-1"/>',
  billing: '<path d="M5 3h14v18l-3.5-2-3.5 2-3.5-2L5 21zM9 8h6M9 12h6"/>',
  subscriptions: '<path d="M3 6h18v13H3zM3 10h18M7 15h4"/>',
  maps: '<path d="m2 6 7-3 6 3 7-3v15l-7 3-6-3-7 3zM9 3v15m6-12v15"/>',
  offline: '<path d="M7 17H6a5 5 0 1 1 1-10 6 6 0 0 1 11 2 4 4 0 0 1 0 8h-1M12 12v10m-4-4 4 4 4-4"/>',
  notifications: '<path d="M21 3 3 10l8 3 3 8 7-18ZM11 13 21 3"/>',
  outbox: '<path d="M3 13h5l2 3h4l2-3h5v7H3zM12 12V3m-4 4 4-4 4 4"/>',
  analytics: '<path d="M3 3v18h18M8 16v-5m5 5V4m5 12V8"/>',
  vehicles: '<path d="m4 10 2-5h12l2 5 2 2v6H2v-6l2-2Zm0 0h16M5 14h2m10 0h2M4 18v2h2v-2m12 0v2h2v-2"/>',
  equipment: '<path d="m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5"/>',
  pass: '<rect x="2" y="5" width="20" height="15" rx="2"/><circle cx="8" cy="11" r="2"/><path d="M5 16q3-4 6 0m3-6h5m-5 4h3"/>',
  inspect: '<path d="M8 5H4v16h16V5h-4M8 3h8v4H8zM8 13l3 3 5-6"/>',
  pulse: '<path d="M2 12h5l3-9 4 18 3-9h5"/>',
  chat: '<path d="M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6 4V6a2 2 0 0 1 2-2ZM8 9h8m-8 4h5"/>',
  bell: '<path d="M18 9a6 6 0 0 0-12 0c0 5-2 6-2 8h16c0-2-2-3-2-8M10 21h4"/>',
  investigate: '<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6M7 10h6m-3-3v6"/>',
  book: '<path d="M5 3h15v18H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM3 17h17M7 3v14m4-9h5m-5 4h3"/>',
  tasks: '<rect x="4" y="4" width="16" height="17" rx="2"/><path d="M9 2h6v4H9zM8 13l3 3 5-6"/>',
  board: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16m6-16v16M5 8h2m4 0h2m4 0h2"/>',
  report: '<path d="M5 3h10l4 4v14H5zM14 3v5h5M8 12h8m-8 4h8"/>',
  activity: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  shield: '<path d="m12 2 8 3v6c0 5-4.1 8.7-8 11-3.9-2.3-8-6-8-11V5z"/><path d="m7.5 12 4.5-5 4.5 5m-9 4 4.5-5 4.5 5"/>',
  dashboard: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  sites: '<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  alert: '<path d="m10.3 4.6-8 14A1.6 1.6 0 0 0 3.7 21h16.6a1.6 1.6 0 0 0 1.4-2.4l-8-14a2 2 0 0 0-3.4 0ZM12 9v4m0 4v.1"/>',
  route: '<circle cx="5" cy="6" r="2.5"/><circle cx="19" cy="18" r="2.5"/><path d="M8 6h8a3 3 0 0 1 0 6H8a3 3 0 0 0 0 6h8"/>',
  people: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m1-14a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',
  handover: '<path d="M3 7h16m-4-4 4 4-4 4M21 17H5m4-4-4 4 4 4"/>',
};
const icon = key => '<svg aria-hidden="true" viewBox="0 0 24 24">' + paths[key] + '</svg>';
const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeText = value => String(value).replace(/[&<>"']/g, char => entities[char]);
const badge = (text, tone = '') => '<span class="pill ' + tone + '">' + escapeText(text) + '</span>';
const isActive = row => row.state !== 'Resolved';
const attention = index => incidents.some(row => row.site === index && isActive(row));
const siteState = index => attention(index) ? 'Needs attention' : 'Normal';
const labels = { overview: 'Overview', sites: 'Sites', incidents: 'Incident log', board: 'Incident board', activity: 'Incident activity', patrols: 'Patrols', handover: 'Shift handover', report: 'Shift report' };
labels['follow-ups'] = 'Follow-ups';
labels.investigations = 'Investigations';
labels.sos = 'SOS drill';
labels.alerts = 'Alert queue';
labels.responses = 'Response drill';
labels.communications = 'Messages & radio';
labels.notifications = 'SMS & push';
labels.outbox = 'Notification outbox';
labels.qr = 'QR credentials';
labels.billing = 'Client billing';
labels.subscriptions = 'Platform subscription';
labels.maps = 'Site map';
labels.offline = 'Offline queue';
labels.devices = 'Device enrollment';
labels.privacy = 'Location privacy';
labels.sla = 'SLA automation';
labels.readiness = 'Release readiness';
labels.settings = 'Company settings';
labels.customers = 'Customers & contacts';
labels.contracts = 'Service contracts & SLAs';
labels.posts = 'Sites, buildings & guard posts';
labels.staffing = 'Post staffing';
labels.schedule = 'Shift schedule';
labels.swaps = 'Shift swaps';
labels.attendance = 'Attendance';
labels.corrections = 'Attendance corrections';
labels.timesheets = 'Timesheets';
labels.routes = 'Patrol routes';
labels.scans = 'Checkpoint scanner';
labels.runs = 'Patrol execution';
labels.escalations = 'Patrol escalations';
labels.zones = 'Geofences & location zones';
labels.stream = 'Live activity feed';
labels.inspections = 'Site inspections';
labels.visitors = 'Visitor & contractor log';
labels.equipment = 'Equipment custody';
labels.vehicles = 'Vehicle register';
labels.trips = 'Vehicle trips';
labels.leave = 'Leave & availability';
labels.staff = 'Guard profiles';
labels.certifications = 'Licences & training';
labels.analytics = 'Operational analytics';
labels['occurrence-book'] = 'Occurrence book';
const content = document.querySelector('#content');
const dialog = document.querySelector('#detail');
document.querySelectorAll('[data-icon]').forEach(el => { el.innerHTML = icon(el.dataset.icon); });

function workspaceNavigation() {
  const rail=document.querySelector('.rail');
  const menu=rail.querySelector('.drill-menu');
  const nav=rail.querySelector('nav');
  const search=rail.querySelector('#find-page');
  const groups=[...nav.querySelectorAll('.nav-group')];
  const overview=nav.querySelector('[data-view="overview"]');
  // Scroll the menu alone, including its newly revealed pages when they fit.
  function reveal(node) {
    if(!node || !nav.clientHeight) return;
    const box=node.getBoundingClientRect(),area=nav.getBoundingClientRect();
    if(box.top<area.top || box.height>area.height) nav.scrollTop+=box.top-area.top;
    else if(box.bottom>area.bottom) nav.scrollTop+=box.bottom-area.bottom;
  }
  const expand=(group,open)=>{
    group.firstElementChild.setAttribute('aria-expanded',String(open));
    group.lastElementChild.hidden=!open;
  };
  function update() {
    const query=search.value.trim().toLowerCase();
    const matches=node=>node.textContent.toLowerCase().includes(query);
    overview.hidden=!matches(overview);
    let found=!overview.hidden;
    for(const group of groups) {
      const heading=group.firstElementChild;
      const selected=group.querySelector('a[aria-current]');
      const links=[...group.querySelectorAll('a')];
      for(const link of links) link.classList.toggle('filtered',!matches(heading) && !matches(link));
      group.hidden=!links.some(a=>!a.hidden && !a.classList.contains('filtered'));
      if(!group.hidden) found=true;
      heading.classList.toggle('selected',!!selected);
      if(selected) document.querySelector('.intro .label').textContent=heading.textContent.toUpperCase();
      expand(group,!group.hidden && (!!query || !!selected));
    }
    if(overview.hasAttribute('aria-current')) document.querySelector('.intro .label').textContent='CONTROL ROOM';
    rail.querySelector('#no-pages').hidden=found;
  }
  function closeMenu() {
    menu.setAttribute('aria-expanded','false');
    if(search.value) { search.value=''; update(); }
  }
  menu.onclick=()=>{
    if(menu.getAttribute('aria-expanded')==='true') return closeMenu();
    menu.setAttribute('aria-expanded','true');
    reveal(nav.querySelector('a[aria-current]'));
  };
  search.oninput=()=>{update();nav.scrollTop=0;};
  rail.addEventListener('keydown',event=>{
    if(event.key!=='Escape') return;
    if(search.value) { search.value=''; update(); search.focus(); }
    else if(menu.getAttribute('aria-expanded')==='true') { closeMenu(); menu.focus(); }
  });
  rail.addEventListener('click',event=>{
    if(event.target.closest('a')) closeMenu();
    const heading=event.target.closest('.nav-group button');
    if(!heading) return;
    const open=heading.getAttribute('aria-expanded')!=='true';
    if(!search.value) for(const group of groups) expand(group,false);
    expand(heading.parentNode,open);
    if(open) reveal(heading.parentNode);
  });
  document.addEventListener('click',e=>{if(!rail.contains(e.target) && menu.getAttribute('aria-expanded')==='true') closeMenu();});
  let previous;
  return view=>{
    if(previous===view) return;
    previous=view;
    closeMenu();
    update();
    const current=nav.querySelector('a[aria-current]');
    reveal(current);
  };
}
const syncNavigation=workspaceNavigation();

function metric(label, value, note, symbol) {
  return '<article class="metric"><div>' + label + '</div><i>' + icon(symbol) + '</i><strong>' + value + '</strong><small>' + note + '</small></article>';
}
function head(label, link = '', text = '') {
  return '<div class="panel-head"><h2>' + label + '</h2>' + (link ? '<a href="#' + link + '">' + text + ' →</a>' : '') + '</div>';
}
function table(headers, rows) {
  return '<div class="table-wrap"><table><thead><tr>' + headers.map(h => '<th scope="col">' + h + '</th>').join('') + '</tr></thead><tbody>' +
    rows.map(cells => '<tr>' + cells.map(c => '<td>' + c + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>';
}
function itemButton(group, index, title) {
  return '<button class="table-btn" data-group="' + group + '" data-index="' + index + '">' + escapeText(title) + '</button>';
}
function patrolTable(matches = () => true, emptyMessage = 'No patrols scheduled for this shift.') {
  const rows = patrols.flatMap((p, i) => !matches(p) ? [] : [[
    itemButton('patrols', i, p.name), escapeText(sites[p.site].name), escapeText(p.progress), badge(p.state, p.state === 'Scheduled' ? 'warn' : ''), escapeText(p.time),
  ]]);
  return rows.length ? table(['Patrol', 'Site', 'Checkpoints', 'Status', 'Due'], rows) :
    '<p class="empty-list">' + emptyMessage + '</p>';
}
function incidentLink(id, label = id) {
  return '<a class="case-link" href="#incidents/' + escapeText(encodeURIComponent(id)) + '">' + escapeText(label) + '</a>';
}
function ownerLabel(record) {
  return '<span class="incident-owner' + (record.assignee ? '' : ' vacant') + '">' +
    (record.assignee ? icon('people') + escapeText(record.assignee) : 'Unassigned') + '</span>';
}
function canAssign(record) {
  return incidentStaff && ['Acknowledged', 'Assigned', 'In review'].includes(record.state) &&
    incidentStaff.some(member => member.sites.includes(record.site) && member.label !== record.assignee);
}
function incidentTable(matches, emptyMessage) {
  const rows = incidents.flatMap((r,i) => !matches(r) ? [] : [[
    itemButton('incidents',i,r.name), incidentLink(r.id), escapeText(sites[r.site].name),
    badge(r.priority,r.priority === 'High' ? 'high' : r.priority === 'Medium' ? 'warn' : ''), escapeText(r.state),
    ...(incidentStaff ? [ownerLabel(r)] : []), escapeText(r.time),
  ]]);
  return rows.length ? table(['Incident','Reference','Site','Priority','Status',...(incidentStaff ? ['Assignee'] : []),'Logged'], rows) :
    '<p class="empty-list">' + emptyMessage + '</p>';
}
let patrolSite = '';
let patrolStatus = '';
function renderPatrolRegister() {
  content.innerHTML = '<section class="panel">' + head('Shift patrol register',routeActors?'routes':'','Manage patrol routes') +
    '<div class="log-filters"><label>Patrol site<select id="patrol-site"></select></label>' +
    '<label>Patrol status<select id="patrol-status"></select></label>' +
    '<button type="button" id="clear-patrol-filters">Clear filters</button>' +
    (api ? '<button type="button" id="refresh-shift">Refresh shift</button>' : '') +
    '</div><p class="result-count" role="status"></p><div id="patrol-results"></div></section>';
  const site = content.querySelector('#patrol-site');
  const status = content.querySelector('#patrol-status');
  const clear = content.querySelector('#clear-patrol-filters');
  site.add(new Option('All sites', ''));
  sites.forEach((s, i) => site.add(new Option(s.name, String(i))));
  site.value = sites[patrolSite] ? patrolSite : '';
  function updateResults() {
    patrolSite = site.value;
    const atSite = patrol => !patrolSite || String(patrol.site) === patrolSite;
    const scoped = patrols.filter(atSite);
    const states = new Set(['Scheduled', 'In progress', 'Complete', ...patrols.map(p => p.state)]);
    status.replaceChildren(new Option('All statuses (' + scoped.length + ')', ''));
    for (const state of states) {
      const count = scoped.filter(p => p.state === state).length;
      status.add(new Option(state + ' (' + count + ')', state));
    }
    if (!states.has(patrolStatus)) patrolStatus = '';
    status.value = patrolStatus;
    const matches = patrol => atSite(patrol) && (!patrolStatus || patrol.state === patrolStatus);
    const total = scoped.filter(matches).length;
    content.querySelector('.result-count').textContent = total + ' of ' + patrols.length + ' shift patrols';
    content.querySelector('#patrol-results').innerHTML = patrolTable(matches,
      patrols.length ? 'No patrols match these filters.' : 'No patrols scheduled for this shift.');
    clear.disabled = !patrolSite && !patrolStatus;
  }
  site.addEventListener('change', updateResults);
  status.addEventListener('change', () => { patrolStatus = status.value; updateResults(); });
  clear.addEventListener('click', () => {
    site.value = patrolStatus = '';
    updateResults();
    site.focus();
  });
  updateResults();
}
const logFilters = { query: '', status: '', priority: '', assignee: '' };
async function renderSiteInvestigations(requested) {
  const root=document.createElement('div');
  content.replaceChildren(root);
  try {
    const {mountSiteInvestigations}=await import('./site-investigations.js');
    if(root.isConnected) mountSiteInvestigations(root,{api,shiftId,storageStatus,persistent:databaseRegisters?.includes('investigations'),requested,profiles:investigationProfiles,
      escapeText,badge,snapshotDate,formatDue});
  } catch {
    root.innerHTML='<p role="alert">Investigations unavailable. Refresh the page to try again.</p>';
  }
}
async function renderSiteCustody(id) {
  const root=document.createElement('div');
  content.replaceChildren(root);
  document.querySelector('#title').textContent='Evidence & custody';
  document.title=id+' · Evidence & custody · IEOSUIA Security';
  try {
    const {mountCustody}=await import('./site-evidence.js');
    if(root.isConnected) mountCustody(root,{api,shiftId,id,storageStatus,persistent:databaseRegisters?.includes('custody'),profiles:custodyProfiles,investigationProfiles,escapeText,badge,
      bookProof,showBookDenial,snapshotDate});
  } catch {
    root.innerHTML='<p role="alert">Evidence unavailable. Refresh the page to try again.</p>';
  }
}
async function renderSiteIncidents(requested) {
  const root=document.createElement('div');
  content.replaceChildren(root);
  try {
    const {mountDesk}=await import('./incident-desk.js');
    if(root.isConnected) mountDesk(root,{api,shiftId,storageStatus,selectDeskSite,persistent:databaseRegisters?.includes('incidents'),profiles:deskProfiles,requested,escapeText,badge,
      bookProof,showBookDenial,snapshotDate,selectBook:actor=>{
        bookActorId=actor.role==='operator'?'supervisor-'+actor.org:actor.id;
        briefingScope=actor.site-1;
        saveBookPreference();
      }});
  } catch {
    root.innerHTML='<p role="alert">Site incidents unavailable. Refresh the page to try again.</p>';
  }
}
function renderIncidentLog() {
  content.innerHTML = '<section class="panel">' + head('Current incidents', 'activity', 'View activity') +
    '<form class="log-filters" role="search" aria-label="Find incidents">' +
    '<label>Search incidents<input type="search" name="query" placeholder="Reference, site or incident name"></label>' +
    '<label>Status<select name="status"></select></label><label>Priority<select name="priority"></select></label>' +
    (incidentStaff ? '<label>Assignee<select name="assignee"></select></label>' : '') +
    '<button type="reset">Clear filters</button></form>' +
    '<p class="result-count" role="status"></p><div id="log-results"></div></section>';
  const filters = content.querySelector('.log-filters');
  const { query, status, priority, assignee } = filters.elements;
  query.value = logFilters.query;
  for (const [select, label, choices] of [
    [status, 'All statuses', ['Open', 'In review', 'Assigned', 'Acknowledged', 'Resolved']],
    [priority, 'All priorities', ['High', 'Medium', 'Low']],
    ...(assignee ? [[assignee, 'All assignees', ['Unassigned', ...incidentStaff.map(member => member.label)]]] : []),
  ]) {
    select.add(new Option(label, ''));
    for (const choice of choices) select.add(new Option(choice, choice));
    select.value = logFilters[select.name];
  }
  function updateResults() {
    Object.assign(logFilters, { query: query.value, status: status.value, priority: priority.value, assignee:assignee?.value || '' });
    const term = query.value.trim().toLowerCase();
    const matches = incident => (!status.value || status.value === incident.state) &&
      (!assignee?.value || (incident.assignee || 'Unassigned') === assignee.value) &&
      (!priority.value || priority.value === incident.priority) &&
      [incident.id, incident.name, sites[incident.site].name].some(value => value.toLowerCase().includes(term));
    const count = incidents.filter(matches).length;
    content.querySelector('.result-count').textContent = count + ' of ' + incidents.length + ' incidents';
    content.querySelector('#log-results').innerHTML = incidentTable(matches, 'No incidents match these filters.');
  }
  filters.addEventListener('submit', event => event.preventDefault());
  filters.addEventListener('input', updateResults);
  filters.addEventListener('reset', event => {
    event.preventDefault();
    query.value = status.value = priority.value = '';
    if (assignee) assignee.value = '';
    updateResults();
    query.focus();
  });
  updateResults();
}
const followPrefix = 'ieosuia.operations.follow.v1.';
const caseNotePrefix = 'ieosuia.operations.case-note.v1.';
const noteDrafts = new Map();
function incidentIdentity(record) {
  return JSON.stringify([record.id, sites[record.site].name, record.name, record.time]);
}
function followKey(record) {
  return followPrefix + incidentIdentity(record);
}
function isFollowed(record) {
  try { return localStorage.getItem(followKey(record)) === '1'; }
  catch { return null; }
}
function renderIncidentBoard() {
  const followingOnly = api && location.hash === '#board/following';
  let followedCount = 0, storageUnavailable = false;
  const lanes = new Map([['Awaiting acknowledgement', []], ['In progress', []], ['Resolved', []]]);
  const priorityRank = { High: 0, Medium: 1, Low: 2 };
  incidents.forEach((record, index) => {
    const followed = api ? isFollowed(record) : false;
    if (followed) followedCount++;
    if (followed === null) storageUnavailable = true;
    if (followingOnly && !followed) return;
    const lane = record.state === 'Open' ? 'Awaiting acknowledgement' : record.state === 'Resolved' ? 'Resolved' : 'In progress';
    lanes.get(lane).push({ record, index, followed });
  });
  const controls = api ? '<div class="board-tools"><nav aria-label="Incident board filter">' +
    '<a href="#board"' + (!followingOnly ? ' aria-current="page"' : '') + '>All incidents</a>' +
    '<a href="#board/following"' + (followingOnly ? ' aria-current="page"' : '') + '>Following (' + followedCount + ')</a></nav>' +
    '<button class="filter" id="refresh-shift">Refresh shift</button></div>' : '';
  if (followingOnly && !followedCount) {
    content.innerHTML = controls + '<section class="panel">' + head(storageUnavailable ? 'Browser storage unavailable' : 'No followed incidents') +
      '<p class="empty-list">' + (storageUnavailable ? 'Allow browser storage to use Following.' :
        'Open a card under All incidents and select Follow incident to add it here.') + '</p></section>';
    return;
  }
  content.innerHTML = controls +
    '<div class="incident-board">' + Array.from(lanes, ([title, cards]) => {
      cards.sort((a, b) => priorityRank[a.record.priority] - priorityRank[b.record.priority]);
      const items = cards.map(({ record, index, followed }) => {
        const tone = record.priority === 'High' ? 'high' : record.priority === 'Medium' ? 'warn' : '';
        return '<li><button class="board-card" data-group="incidents" data-index="' + index + '">' +
          '<span class="board-card-top"><span>' + escapeText(record.id) + (followed ? ' · Following' : '') + '</span>' + badge(record.priority, tone) + '</span>' +
          '<strong>' + escapeText(record.name) + '</strong><span>' + escapeText(sites[record.site].name) + '</span>' +
          (incidentStaff ? ownerLabel(record) : '') +
          '<span class="board-card-status">' + escapeText(record.state) + ' · ' + escapeText(record.time) + ' SAST</span></button></li>';
      }).join('');
      return '<section class="board-lane" aria-label="' + title + '"><h2>' + title + ' <span>' + cards.length + '</span></h2>' +
        (items ? '<ul>' + items + '</ul>' : '<p class="empty-list">No incidents here.</p>') + '</section>';
    }).join('') + '</div>';
}
let activitySite = '';
let activityKind = 'all';
function renderIncidentActivity() {
  content.innerHTML = '<section class="panel">' + head('Shift activity', 'incidents', 'Incident log') +
    '<div class="log-filters"><label>Filter by site<select id="activity-site"></select></label>' +
    (api ? '<label>Activity type<select id="activity-kind"><option value="all">All activity</option>' +
      '<option value="status">Status changes</option><option value="priority">Priority changes</option>' +
      (incidentStaff ? '<option value="assignment">Assignments</option>' : '') +
      (followUpOwners ? '<option value="followup">Follow-ups</option>' : '') +
      '<option value="notes">Case notes</option></select></label>' +
      '<button type="button" id="refresh-shift">Refresh shift</button>' : '') +
    '</div><p class="result-count" role="status"></p><div id="activity-results"></div></section>';
  const select = content.querySelector('#activity-site');
  select.add(new Option('All sites', ''));
  sites.forEach((site, index) => select.add(new Option(site.name, String(index))));
  select.value = sites[Number(activitySite)] ? activitySite : '';
  const kind = content.querySelector('#activity-kind');
  if (kind) kind.value = activityKind;
  function updateActivity() {
    activitySite = select.value;
    activityKind = kind?.value ?? 'status';
    const events = [];
    const noteOwners = new Map();
    incidents.forEach((record, index) => {
      if (activitySite && String(record.site) !== activitySite) return;
      if (activityKind !== 'notes') {
        for (const event of [...(record.history ?? [])].reverse()) {
          const type = event.kind ?? 'status';
          if (activityKind !== 'all' && activityKind !== type) continue;
          events.push({at: event.at, index, detail: historyChange(event, true)});
        }
      }
      if (activityKind === 'all' || activityKind === 'notes') noteOwners.set(caseNoteKeyPrefix(record), index);
    });
    let issue = '';
    if (noteOwners.size) {
      const result = readCaseNotes(noteOwners);
      issue = result.issue;
      for (const note of result.notes) {
        events.push({at: note.at, index: noteOwners.get(note.prefix), detail: badge('Case note') +
          '<p class="activity-note">' + escapeText(note.text) + '</p>'});
      }
    }
    events.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
    content.querySelector('.result-count').textContent = events.length + (events.length === 1 ? ' entry' : ' entries') +
      ' · Newest first' + (issue ? ' · ' + issue : '');
    content.querySelector('#activity-results').innerHTML = events.length ? table(
      ['When (SAST)', 'Activity', 'Incident', 'Reference', 'Site'],
      events.map(({at, detail, index}) => [snapshotDate.format(new Date(at)), detail,
        itemButton('incidents', index, incidents[index].name), incidentLink(incidents[index].id), escapeText(sites[incidents[index].site].name)])
    ) : issue ? '' : '<p class="empty-list">No matching activity' + (activitySite ? ' for this site.' : ' this shift.') + '</p>';
  }
  select.addEventListener('change', updateActivity);
  if (kind) kind.addEventListener('change', updateActivity);
  updateActivity();
}
const siteFilters = { status: '', work: '' };
function renderSiteDirectory() {
  content.innerHTML = '<section class="panel">' + head('Site directory',postActors?'posts':'','Manage guard posts') +
    '<div class="log-filters"><label>Site status<select name="status" aria-label="Filter sites by status">' +
    '<option value="">All sites</option><option>Needs attention</option><option>Normal</option></select></label>' +
    '<label>Work to follow up<select name="work"><option value="">All work</option>' +
    '<option value="high">High-priority incidents</option><option value="patrol">Unfinished patrols</option>' +
    '<option value="clear">No outstanding work</option></select></label>' +
    '<button type="button" id="clear-sites">Clear filters</button>' +
    (api ? '<button type="button" id="refresh-shift">Refresh shift</button>' : '') +
    '</div><p class="result-count" role="status"></p><div id="site-table"></div></section>';
  const status = content.querySelector('[name=status]');
  const work = content.querySelector('[name=work]');
  const clear = content.querySelector('#clear-sites');
  status.value = siteFilters.status;
  work.value = siteFilters.work;
  const workload = sites.map(() => ({active: 0, high: 0, unfinished: 0}));
  for (const incident of incidents.filter(isActive)) {
    workload[incident.site].active++;
    if (incident.priority === 'High') workload[incident.site].high++;
  }
  for (const patrol of patrols) {
    if (outstandingPatrol(patrol)) workload[patrol.site].unfinished++;
  }
  function update() {
    Object.assign(siteFilters, {status: status.value, work: work.value});
    const rows = [];
    sites.forEach((s, i) => {
      const {active, high, unfinished} = workload[i];
      const state = active ? 'Needs attention' : 'Normal';
      if (status.value && status.value !== state) return;
      if (work.value === 'high' && !high || work.value === 'patrol' && !unfinished ||
          work.value === 'clear' && (active || unfinished)) return;
      rows.push(['<a class="table-btn" href="#sites/' + (i + 1) + '">' + escapeText(s.name) + '</a>',
        escapeText(s.area), s.guards, active, high, unfinished, badge(state, active ? 'warn' : '')]);
    });
    content.querySelector('#site-table').innerHTML = rows.length ?
      table(['Site', 'District', 'Guards on duty', 'Active incidents', 'High priority', 'Unfinished patrols', 'Status'], rows) :
      '<p class="empty-list">No sites match these filters.</p>';
    content.querySelector('.result-count').textContent = rows.length + ' of ' + sites.length + ' sites';
    clear.disabled = !status.value && !work.value;
  }
  status.onchange = work.onchange = update;
  clear.onclick = () => { status.value = work.value = ''; update(); status.focus(); };
  update();
}
let overviewActor,overviewAbort,overviewSlaSite;
function selectDeskSite(site) {
  overviewActor=deskProfiles.find(p=>p.role==='operator' && p.site===site);
}
function openDeskFromSla(index) {
  selectDeskSite(index+1);
  rememberOverviewDesk();
}
function renderSiteOverview() {
  const people=deskProfiles.filter(p=>p.role==='operator');
  const controller=overviewAbort=new AbortController();
  let saved;
  try {saved=sessionStorage.getItem('desk-'+shiftId);} catch {}
  const previous=deskProfiles.find(p=>p.id===saved);
  overviewActor=people.find(p=>p.id===overviewActor?.id)??people.find(p=>p.org===previous?.org)??people[0];
  content.innerHTML=`<div class="overview-tools">
    <label>Incident desk<select aria-label="Incident desk">${people.map(p=>
      '<option value="'+escapeText(p.id)+'">'+escapeText(p.label+' · '+sites[p.site-1].name)+'</option>').join('')}</select></label>
    <button class="filter" type="button">Refresh overview</button></div>
    <div data-site-summary aria-live="polite"></div>
    <details class="overview-examples"><summary>Control room examples · Sample map and shift</summary>
      ${overview()}</details>`;
  const select=content.querySelector('.overview-tools select');
  const refresh=content.querySelector('.overview-tools button');
  const root=content.querySelector('[data-site-summary]');
  select.value=overviewActor.id;
  content.querySelector('.overview-examples').ontoggle=drawMap;
  function renderSummary(m) {
    const rows=m.cases.map(c=>`<a class="incident" href="#incidents/${encodeURIComponent(c.id)}">
      ${badge(c.priority,['High','Critical'].includes(c.priority)?'high':c.priority==='Medium'?'warn':'')}
      <strong>${escapeText(c.id)} · ${escapeText(c.name)}</strong>
      <span class="meta">${escapeText(c.state)} · ${escapeText(c.assignee||'Unassigned')}</span></a>`).join('');
    const tasks=m.obligations.map(c=>`<div class="incident">${badge(c.state,c.state==='escalated'?'high':'warn')}
      <strong>${escapeText(c.id)} · ${escapeText(c.name)}</strong>
      <span class="meta">${escapeText(c.assignee||'Unassigned')}</span></div>`).join('');
    root.innerHTML='<div class="metrics">'+
      metric('Active incidents',m.active,m.awaiting+' awaiting closure','alert')+
      metric('Awaiting triage',m.untriaged,'New reports','activity')+
      metric('High priority',m.urgent,'High or critical · active','alert')+
      metric('Open SLA tasks',m.total,'Incidents and patrols','route')+
      '</div><div class="columns"><section class="panel">'+head('Latest open reports','incidents','View all')+
      '<div class="incident-list">'+(rows||'<p class="empty-list">No open reports at this site.</p>')+'</div></section>'+
      '<section class="panel">'+head('SLA tasks','sla','View inbox')+'<div class="incident-list">'+
      (tasks||'<p class="empty-list">No outstanding escalations.</p>')+'</div></section></div>';
  }
  async function load() {
    const actor=overviewActor=people.find(p=>p.id===select.value);
    refresh.disabled=select.disabled=true;
    root.textContent='Loading site records…';
    storageStatus(root,'Loading');
    try {
      const response=await fetch(api+'/site-overview',{headers:{'X-Demo-Actor':actor.id},signal:controller.signal});
      if(!response.ok) throw Error();
      const m=await response.json();
      if(controller.signal.aborted || !root.isConnected) return;
      if(m.shiftId!==shiftId || m.actor!==actor.id || m.site!==actor.site || m.org!==actor.org) throw Error();
      renderSummary(m);
      storageStatus(root,'Ready');
    } catch {
      if(controller.signal.aborted) return;
      root.textContent='Site records unavailable. Refresh the overview or reload to sign in again.';
      storageStatus(root,'Unavailable');
    } finally {refresh.disabled=select.disabled=false;}
  }
  root.onclick=event=>{
    const a=event.target.closest('a');
    if(a?.hash==='#sla') overviewSlaSite=overviewActor.site-1;
    else if(a) rememberOverviewDesk();
  };
  select.onchange=refresh.onclick=load;
  load();
}
function rememberOverviewDesk() {
  if(overviewActor) {
    try {sessionStorage.setItem('desk-'+shiftId,overviewActor.id);} catch {}
  }
}
function overview() {
  const pins = sites.map((s, i) => '<button class="pin ' + (attention(i) ? 'attention' : '') + '" style="left:' + s.x + '%;top:' + s.y + '%" aria-label="' + escapeText(s.name) + ', ' + siteState(i) + '" data-group="sites" data-index="' + i + '">' + (i+1) + '</button>').join('');
  const latest = incidents.slice(0, 4).map((r, i) => '<button class="incident" data-group="incidents" data-index="' + i + '">' + badge(r.priority, r.priority === 'High' ? 'high' : r.priority === 'Medium' ? 'warn' : '') +
    '<strong>' + escapeText(r.name) + '</strong><span class="meta">' + escapeText(sites[r.site].name) + ' · ' + escapeText(r.time) + ' · ' + escapeText(r.state) + '</span></button>').join('');
  return '<div class="metrics">' +
    metric('Monitored sites', sites.length, 'Districts covered: ' + new Set(sites.map(s => s.area)).size, 'sites') +
    metric('Guards on duty', sites.reduce((n,s) => n+s.guards,0), 'Current shift', 'people') +
    metric('Active incidents', incidents.filter(isActive).length, incidents.filter(r => isActive(r) && r.priority === 'High').length + ' high priority', 'alert') +
    metric('Patrols in progress', patrols.filter(p => p.state === 'In progress').length, patrols.length + ' planned this shift', 'route') +
    '</div><div class="columns"><section class="panel">' + head('Site coverage','sites','View sites') +
    '<div class="map"><canvas aria-hidden="true"></canvas>' + pins + '</div><div class="map-key"><span><i class="dot"></i>Normal</span><span><i class="dot amber"></i>Needs attention</span></div>' +
    (mapActors?'<a class="link" href="#maps">Open site map →</a>':'')+'</section>' +
    '<section class="panel">' + head('Incident log','incidents','View all') + '<div class="incident-list">' + latest + '</div></section></div>' +
    '<section class="panel below">' + head('Shift patrols','patrols','View patrols') + patrolTable() + '</section>';
}
function sitePage(i) {
  const site = sites[i];
  const active = incidents.filter(row => row.site === i && isActive(row));
  return '<a class="back-link" href="#sites">← Site directory</a><div class="metrics site-metrics">' +
    metric('Guards on duty',site.guards,escapeText(site.area) + ' district','people') +
    metric('Active incidents',active.length,active.filter(r => r.priority === 'High').length + ' high priority','alert') +
    metric('Shift patrols',patrols.filter(row => row.site === i).length,'Current shift','route') +
    '</div><section class="panel">' + head('Site incidents') + incidentTable(row => row.site === i, 'No incidents logged for this site.') + '</section>' +
    '<section class="panel below">' + head('Site patrols', 'report/' + (i + 1), 'View shift report') + patrolTable(row => row.site === i) + '</section>' +
    (postActors ? '<section class="panel below">' + head('Buildings &amp; guard posts','posts/' + (i + 1),'View posts') + '</section>' : '') +
    (mapActors ? '<section class="panel below">' + head('Site map','maps/' + (i + 1),'View map') + '</section>' : '') +
    (communicationActors?.some(a=>a.sites.includes(i)) ? '<section class="panel below">' + head('Site communications','communications/' + (i + 1),'Messages &amp; radio') + '</section>' : '') +
    (inspectionActors?.some(a=>a.sites.includes(i)) ? '<section class="panel below">' + head('Site inspections','inspections/' + (i + 1),'View inspections') + '</section>' : '') +
    (visitorActors?.some(a=>a.gates.some(g=>g.id===(i+1)+'-main')) ? '<section class="panel below">' + head('Visitor &amp; contractor log','visitors/' + (i + 1) + '-main','Open visitor log') + '</section>' : '') +
    (equipmentActors?.some(a=>a.sites.includes(i)) ? '<section class="panel below">' + head('Equipment custody','equipment/' + (i + 1),'View equipment') + '</section>' : '');
}
function shiftFollowUps(records) {
  return followUpOwners ? captureFollowUps(shiftId, records, sites) : undefined;
}
function followUpMetric(rows) {
  if (!rows) return '';
  const today = todaySAST();
  return metric('Open follow-ups', rows.length, rows.filter(row => row.due < today).length + ' overdue · ' +
    rows.filter(row => row.due === today).length + ' due today', 'tasks');
}
function taskBadge(due, day) {
  return due < day ? badge('Overdue','high') : due === day ? badge('Due today','warn') : badge('Open');
}
function followUpRegister(rows, capturedAt) {
  if (!rows.length) return '<p class="empty-list">No open follow-ups.</p>';
  const day = todaySAST(capturedAt);
  return '<ul class="shift-actions">' + rows.map(row =>
    '<li><div><strong>' + escapeText(row.title) + '</strong><div class="meta">' +
    (capturedAt ? escapeText(row.incident) : incidentLink(row.incident)) + ' · ' + escapeText(row.actionId) + ' · ' +
    escapeText(row.site) + '</div></div><span>' + escapeText(row.owner) + '</span>' +
    '<span>Due ' + formatDue(row.due) + '</span>' + taskBadge(row.due, day) + '</li>').join('') + '</ul>';
}
function followUpPanel(rows, handover = false) {
  if (!rows) return '';
  return '<section class="panel below">' + (handover ? head('Open follow-ups', 'follow-ups', 'Manage follow-ups') :
    head('Open follow-ups')) + followUpRegister(rows) + '</section>';
}
function renderShiftReport(route) {
  const allSites = route === 'report';
  const match = /^report\/([1-9]\d*)$/.exec(route);
  const siteIndex = match ? Number(match[1]) - 1 : -1;
  if (!allSites && !sites[siteIndex]) {
    content.innerHTML = '<section class="panel">' + head('Site unavailable', 'report', 'View all sites') + '</section>';
    return;
  }
  const inScope = row => allSites || row.site === siteIndex;
  const selectedIncidents = incidents.filter(inScope);
  const actions = followUpOwners && openFollowUps(shiftFollowUps(selectedIncidents));
  const active = selectedIncidents.filter(isActive);
  const selectedPatrols = patrols.filter(p=>inScope(p) && p.state!=='Cancelled');
  const completed = selectedPatrols.filter(row => row.state === 'Complete').length;
  const scope = allSites ? 'All sites' : sites[siteIndex].name;
  content.innerHTML = '<div class="report-tools log-filters"><label>Report site<select id="report-site"></select></label>' +
    (api ? '<button type="button" id="refresh-shift">Refresh shift</button>' : '') +
    '<button type="button" id="print-report">Print report</button></div>' +
    '<h2 class="report-scope">' + escapeText(scope) + '</h2><div class="metrics site-metrics">' +
    metric('Logged incidents', selectedIncidents.length, (selectedIncidents.length - active.length) + ' resolved', 'alert') +
    metric('Unresolved incidents', active.length, active.filter(row => row.priority === 'High').length + ' high priority', 'activity') +
    metric('Completed patrols', completed + ' of ' + selectedPatrols.length, (selectedPatrols.length - completed) + ' unfinished', 'route') +
    followUpMetric(actions) +
    '</div><section class="panel">' + head('Incident register') + incidentTable(inScope, 'No incidents logged for this selection.') + '</section>' +
    followUpPanel(actions) +
    '<section class="panel below">' + head('Patrol register') + patrolTable(inScope, 'No patrols scheduled for this selection.') + '</section>';
  const select = content.querySelector('#report-site');
  select.add(new Option('All sites', 'report'));
  sites.forEach((site, i) => select.add(new Option(site.name, 'report/' + (i + 1))));
  select.value = route;
  select.addEventListener('change', () => {
    history.replaceState(null, '', '#' + select.value);
    renderShiftReport(select.value);
    content.querySelector('#report-site').focus();
  });
  content.querySelector('#print-report').addEventListener('click', () => window.print());
}
// SEC-025 acknowledgments are recorded by the local demo API. Browser snapshots
// below remain separate and cannot advance a briefing.
function briefingState(scope) {
  const last = (scope || handover).records.at(-1);
  const items = scope ? scope.items : briefingItems(incidents, handover.alerts, sites);
  const changed = last && JSON.stringify(last.items) !== JSON.stringify(items);
  const stale = changed && !last.incoming;
  const step = last && !last.incoming && !stale ? 'incoming' : 'outgoing';
  return {items, last, stale, changed, step, version:last ? (last.incoming || last.outgoing).version + 1 : 0};
}
function occurrenceItem(item, link) {
  return '<li class="briefing-occurrence"><div><strong>' + escapeText(item.id) + ' · Occurrence book</strong>' +
    (link ? '<button class="book-link" data-open-entry="' + escapeText(item.id) + '">View in book →</button>' : '') +
    item.history.map(row => '<div class="briefing-entry"><span class="meta">' +
      escapeText((row.correctionOf ? 'Correction to ' + row.correctionOf + ' · ' : row.handoverOf ?
        (row.handoverState === 'Open' ? 'Handover note · ' : 'Resolution · ') : '') +
        row.id + ' · ' + row.author + ' · ' + snapshotDate.format(new Date(row.at)) + ' SAST') +
      '</span><p>' + escapeText(row.text) + '</p></div>').join('') + '</div></li>';
}
function briefingList(items, note, link = false) {
  return (note ? '<p class="briefing-message">' + escapeText(note) + '</p>' : '') +
    (items.length ? '<ul class="briefing-list">' + items.map(item => item.history ? occurrenceItem(item, link) :
      '<li><div><strong>' + escapeText(item.id + ' · ' + item.name) + '</strong><p class="meta">' +
      escapeText(item.site + ' · ' + item.state) + '</p>' + (item.response?'<p>'+escapeText(item.response)+'</p>':'') +
      (item.assignee ? ownerLabel(item) : '') + '</div>' +
      badge(item.priority, item.priority === 'High' ? 'high' : item.priority === 'Medium' ? 'warn' : '') + '</li>').join('') +
      '</ul>' : '<p class="meta">No open items for this briefing.</p>');
}
function briefingReceipt(ack) {
  return escapeText(ack.actor) + ' · ' + snapshotDate.format(new Date(ack.at)) + ' SAST';
}
function briefingPanel(scope) {
  if (!handover) return '';
  const {items, last, stale, changed, step} = briefingState(scope);
  const {records} = scope || handover;
  const waiting = step === 'incoming';
  const completed = Boolean(last?.incoming);
  const closed = completed && !changed;
  const status = stale ? 'Review changes' : closed ? 'Acknowledged by both shifts' :
    completed ? 'New review needed' : waiting ? 'Awaiting incoming shift' : 'Awaiting outgoing shift';
  const stage = (label, ack, pending) => '<div class="briefing-stage' + (ack ? ' signed' : '') + '">' +
    '<i aria-hidden="true">' + (ack ? '✓' : label === 'Outgoing' ? '1' : '2') + '</i><div><strong>' + label +
    '</strong><p class="meta">' + (ack ? briefingReceipt(ack) : pending) + '</p></div></div>';
  const alertCount = items.filter(item => item.id.startsWith('ALT-')).length;
  const occurrences = items.filter(item => item.history);
  const incidentCount = items.length - alertCount - occurrences.length;
  const review = stale ? 'Open items changed. Review the updated list and acknowledge again. The previous receipt is retained.' :
    closed ? 'Both shifts reviewed the same list. Open items remain on the register.' :
    completed ? 'Open items changed after the last completed handover. Start a new review for the current list.' :
    'Review ' + (scope ? occurrences.length + ' open book ' + (occurrences.length === 1 ? 'entry, ' : 'entries, ') : '') +
      incidentCount + ' open incident' + (incidentCount === 1 ? '' : 's') + ' and ' +
      alertCount + ' open alert' + (alertCount === 1 ? '' : 's') + ' with two different demo staff members.';
  const label = stale ? 'Review updated briefing' : completed ? 'Start next handover' : waiting ? 'Acknowledge incoming' : 'Acknowledge outgoing';
  return '<section class="panel briefing"><div class="panel-head"><h2>' +
    (scope ? escapeText(sites[scope.site].name) + ' briefing' : 'Shift briefing') + '</h2>' + badge(status, closed ? '' : 'warn') + '</div>' +
    '<div class="briefing-body"><p>' + review + '</p>' +
    (scope ? '<div class="book-brief"><div class="briefing-tools"><strong>Open occurrence book entries · ' +
      occurrences.length + '</strong><a class="case-link" href="#occurrence-book">Open book →</a></div>' +
      (occurrences.length ? briefingList(occurrences, '', true) :
        '<p class="meta">Use “Carry into handover” in the book to include an unresolved entry.</p>') + '</div>' : '') +
    '<div class="briefing-progress">' +
    stage('Outgoing', changed ? null : last?.outgoing, changed ? 'Review required' : 'Review open items') +
    stage('Incoming', changed ? null : last?.incoming, waiting ? 'Confirm receipt' : 'After outgoing review') + '</div>' +
    '<div class="briefing-tools"><small>Demo identities · Records last for this server session</small>' +
    '<button id="review-briefing" class="primary-action">' + label + '</button></div><p id="briefing-status" role="status"></p></div>' +
    records.slice().reverse().map((record, index) => '<details><summary>Briefing #' + (records.length-index) + ' · ' +
      (record.incoming ? 'Complete' : index ? 'Superseded' : stale ? 'Review required' : 'Pending') + ' · ' +
      record.items.length + (record.items.length === 1 ? ' item' : ' items') + '</summary><p>Outgoing · ' + briefingReceipt(record.outgoing) + '</p>' +
      (record.incoming ? '<p>Incoming · ' + briefingReceipt(record.incoming) + '</p>' : '') +
      briefingList(record.items, record.note, true) + '</details>').join('') + '</section>';
}

function siteBriefingUrl(site) {
  return api + '/occurrence-book/' + (site + 1) + '/briefing';
}
async function bookProof(actor,body,key) {
  if(actor.role!=='guard') return {};
  const {appProof}=await import('./device-proof.js');
  return appProof(shiftId,actor,body??null,key);
}
function showBookDenial(view,actor,code) {
  const duty=actor.role==='guard' && code==='DUTY_REQUIRED';
  view.innerHTML='<div class="book-empty" role="alert"><h3>'+(duty?'Clock in to open this site’s records':'Access unavailable')+'</h3><p>'+
    (duty?'Use your assigned demo handset and active shift.':'Check the site profile and device before refreshing.')+'</p>'+
    (duty?'<a class="case-link" href="#attendance">Open attendance →</a>':'')+'</div>';
  if(duty) view.querySelector('a').onclick=()=>{attendanceProfile=actor.id;};
}
async function fetchBriefing(site,actor,command) {
  const panel=content.querySelector('#briefing-panel');
  storageStatus(panel,command?'Saving':'Loading');
  try {
    const data=await readBriefing(site,actor,command);
    storageStatus(panel,command?'Saved':'Ready',data.receipt?.requestId);
    return data;
  } catch(error) {
    storageStatus(panel,error.status<500?'Rejected':command?'Unconfirmed':'Unavailable');
    throw error;
  }
}
async function readBriefing(site, actor, command) {
  const options = {headers:{'X-Demo-Actor':actor.id}, cache:'no-store', signal:AbortSignal.timeout(8000)};
  if (command) {
    options.method = 'POST';
    options.headers['Content-Type'] = 'application/json';
    options.headers['Idempotency-Key'] = command.commandId;
    options.body = JSON.stringify(command);
  }
  Object.assign(options.headers,await bookProof(actor,command,command?.commandId));
  const response = await fetch(siteBriefingUrl(site), options);
  if (!response.ok) throw Object.assign(new Error('Site briefing unavailable'), {status:response.status,code:(await response.json()).code});
  const result = await response.json();
  if (result.shiftId !== shiftId || result.site !== site || result.actor !== actor.id ||
      !Array.isArray(result.items) || !Array.isArray(result.records) || !result.staff?.includes(actor.label)) {
    throw new Error('Unexpected site briefing');
  }
  return result;
}

function setupBriefings() {
  const controls = content.querySelector('#briefing-filters');
  if (!controls) return;
  const profile = controls.querySelector('#briefing-profile');
  const locationField = controls.querySelector('#briefing-site');
  const panel = content.querySelector('#briefing-panel');
  const profiles=[...bookActors,...(handover.relief??[])];
  profiles.forEach(row => profile.add(new Option(row.label,row.id)));
  profile.value = (profiles.find(row => row.id === bookActorId) || profiles[0]).id;
  function selectProfile() {
    bookActorId = profile.value;
    const actor = profiles.find(row => row.id === bookActorId);
    locationField.replaceChildren(...actor.sites.map(site => new Option(sites[site].name,site)));
    locationField.disabled=Boolean(handover.relief);
    const allowAll=actor.canWrite && !actor.role;
    if (allowAll) locationField.add(new Option('All sites · incidents and alerts only','all'));
    if (!actor.sites.includes(briefingScope) && !(allowAll && briefingScope === 'all')) {
      briefingScope = actor.sites[0];
    }
    locationField.value = String(briefingScope);
    load();
  }
  async function load() {
    const actor = profiles.find(row => row.id === profile.value);
    const site = locationField.value === 'all' ? 'all' : Number(locationField.value);
    briefingScope = site;
    saveBookPreference();
    const view = document.createElement('div');
    panel.replaceChildren(view);
    if (!actor.canWrite) {
      view.innerHTML = '<p class="panel empty-list" role="status">Only guards and supervisors can review handovers. Choose a staff profile.</p>';
      return;
    }
    if (site === 'all') {
      view.innerHTML = briefingPanel();
      view.querySelector('#review-briefing').onclick = () => reviewBriefing();
      return;
    }
    bookSite = site;
    view.innerHTML = '<p role="status">Loading site briefing…</p>';
    try {
      const scope = await fetchBriefing(site, actor);
      if (!view.isConnected) return;
      view.addEventListener('click', event => {
        const button = event.target.closest('[data-open-entry]');
        if (button) {
          bookTarget = button.dataset.openEntry;
          location.hash = 'occurrence-book';
        }
      });
      if(handover.relief) {
        const {mountHandover}=await import('./shift-handovers.js');
        if(view.isConnected) mountHandover(view,scope,actor,{persistent:databaseRegisters?.includes("handover"),
          escapeText,briefingList,occurrenceItem,badge,snapshotDate,siteName:sites[site].name,
          submit:command=>fetchBriefing(site,actor,command),
          switchUser:id=>{profile.value=id;selectProfile();},
          reload:load
        });
        if(sosProfiles) {
          const link=view.querySelector('a[href="#sos"]');
          if(link) link.onclick=()=>{
            const target=sosProfiles.find(p=>p.site===site+1 && p.role==='supervisor');
            if(target) link.href='#sos/'+target.id;
          };
        }
        return;
      }
      view.innerHTML = briefingPanel(scope);
      view.querySelector('#review-briefing').onclick = () => reviewBriefing(scope);
      if (briefingNotice?.site === site && briefingNotice.actor === actor.id) {
        view.querySelector('#briefing-status').textContent = briefingNotice.message;
        view.querySelector('#review-briefing').focus();
      }
      briefingNotice = null;
    } catch (error) {
      if(error.status===403) return showBookDenial(view,actor,error.code);
      view.innerHTML = '<p class="panel empty-list" role="alert">Site briefing unavailable. Refresh the shift before reviewing.</p>';
    }
  }
  locationField.onchange = load;
  profile.onchange = selectProfile;
  selectProfile();
}

let briefingNotice;
function reviewBriefing(scope) {
  const {items, last, step, version} = briefingState(scope);
  const incoming = step === 'incoming';
  const editor = document.querySelector('#briefing-editor');
  const form = editor.querySelector('form'), fields = form.querySelector('fieldset');
  const cancel = editor.querySelector('button'), select = form.querySelector('select');
  const status = form.querySelector('[role=status]'), note = form.querySelector('textarea');
  const originalShift = shiftId;
  let commandId = crypto.randomUUID();
  form.reset();
  editor.querySelector('h2').textContent = (incoming ? 'Incoming acknowledgment' : 'Outgoing acknowledgment') +
    (scope ? ' · ' + sites[scope.site].name : '');
  editor.querySelector('#briefing-context').textContent = incoming ?
    'Handed over by ' + last.outgoing.actor + '. Choose a different demo staff member.' :
    'These items will stay open for the incoming shift. Use a demo identity.';
  editor.querySelector('#briefing-items').innerHTML = briefingList(items, incoming ? last.note : '');
  editor.querySelector('#briefing-role').textContent = incoming ? 'Incoming staff' : 'Outgoing staff';
  editor.querySelector('#briefing-note').hidden = note.disabled = incoming;
  select.replaceChildren(new Option('Choose demo staff',''), ...(scope || handover).staff.filter(actor =>
    !incoming || actor !== last.outgoing.actor).map(actor => new Option(actor, actor)));
  if (scope && !incoming) select.value = bookActors.find(row => row.id === scope.actor).label;
  editor.onclose = () => {
    editor.querySelector('#briefing-items').replaceChildren();
    form.reset();
    form.onsubmit = null;
  };
  status.textContent = '';
  cancel.onclick = () => editor.close();
  editor.oncancel = event => { if (fields.disabled) event.preventDefault(); };
  form.oninput = () => { commandId = crypto.randomUUID(); };
  form.onsubmit = async event => {
    event.preventDefault();
    if (fields.disabled) return;
    const body = {shiftId:originalShift, step, version, commandId, actor:select.value, reviewed:form.querySelector('input').checked,
      note:incoming ? '' : note.value.trim()};
    fields.disabled = cancel.disabled = true;
    status.textContent = 'Recording acknowledgment…';
    try {
      const reviewed = scope ? {site:scope.site,items} : items;
      const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(reviewed)));
      body.digest = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2,'0')).join('');
      let message = incoming ? 'Incoming acknowledgment recorded.' : 'Outgoing acknowledgment recorded.';
      try {
        const signer = scope && bookActors.find(row => row.label === body.actor);
        const response = scope ? await fetchBriefing(scope.site, signer, {...body,site:scope.site}) :
          await readShift(api + '/handovers/acknowledge', {
          method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body),
        });
        if (response.shiftId !== originalShift || !(scope ? response : response.handover)?.records.some(record =>
          record[step]?.commandId === commandId && record[step].actor === body.actor)) throw new Error('Receipt unavailable');
        if (scope) bookActorId = signer.id;
        else applyShift(response);
      } catch (error) {
        if (error.status !== 409) throw error;
        applyShift(await readShift(api));
        message = 'Acknowledgment declined. Review the latest shift and acknowledgments before continuing.';
      }
      editor.close();
      if (scope) briefingNotice = {message,site:scope.site,actor:bookActorId};
      render();
      const receipt = content.querySelector('#briefing-status');
      if (receipt) receipt.textContent = message;
      content.querySelector('#review-briefing')?.focus();
    } catch {
      status.textContent = 'Could not confirm acknowledgment. Retry unchanged or refresh the shift to check the receipt.';
    } finally {
      fields.disabled = cancel.disabled = false;
    }
  };
  editor.showModal();
}
let handoverDraft = '';
let handoverSearch = '';
const handoverNoteLimit = 1000;
function handoverPage() {
  const active = incidents.filter(isActive);
  const unfinished = patrols.filter(outstandingPatrol);
  const actions = followUpOwners && openFollowUps(shiftFollowUps(incidents));
  const withActions = new Set((actions || []).map(row => row.incident));
  const outstanding = incidents.filter(row => isActive(row) || withActions.has(row.id));
  const alerts = handover?.alerts.filter(row => !['Resolved','Closed'].includes(row.state)) ?? [];
  const siteCount = new Set([...outstanding, ...unfinished, ...alerts].map(row => row.site)).size;
  const summary = '<div class="metrics site-metrics">' +
    metric('Unresolved incidents', active.length, active.filter(row => row.priority === 'High').length + ' high priority', 'alert') +
    metric('Unfinished patrols', unfinished.length, unfinished.filter(row => row.state === 'In progress').length + ' in progress', 'route') +
    followUpMetric(actions) +
    metric('Sites with outstanding work', siteCount, 'Across this shift', 'sites') + '</div>';
  const briefing = handover?.siteBriefings ? '<section class="panel log-filters" id="briefing-filters">' +
    '<label>Briefing scope<select id="briefing-site"></select></label>' +
    '<label>Demo user<select id="briefing-profile"></select></label><button id="refresh-shift">Refresh shift</button></section>' +
    '<div id="briefing-panel"></div>' + (handover.relief?'':'<h2 class="shift-wide">All sites · operations snapshot</h2>') : briefingPanel();
  if(handover?.relief) return briefing;
  return summary + briefing + (api ? '<div class="panel handover-editor"><label for="operator-note">Operator note <small>(optional · browser snapshot only)</small></label>' +
    '<textarea id="operator-note" rows="3" maxlength="' + handoverNoteLimit + '" aria-describedby="note-limit" placeholder="What should the next shift follow up on?"></textarea>' +
    '<div class="handover-tools"><small id="note-limit">' + (handover?.siteBriefings ? 'Excludes site briefings and book entries' :
      'Up to 1,000 characters') + '</small>' + (handover?.siteBriefings ? '' : '<button class="filter" id="refresh-shift">Refresh shift</button>') +
    '<button class="primary-action" id="save-handover">Save handover</button></div><p id="handover-status" role="status"></p></div>' : '') +
    followUpPanel(actions, true) +
    '<section class="panel below">' + head('Unresolved incidents', 'incidents', 'Full incident log') +
    incidentTable(isActive, 'All incidents have been resolved.') + '</section>' +
    '<section class="panel below">' + head('Unfinished patrols', 'patrols', 'All patrols') +
    patrolTable(outstandingPatrol, 'No outstanding patrols.') + '</section>' +
    (api ? '<section class="panel below">' + head('Saved handovers') +
      '<p class="handover-note">Snapshots of the displayed shift are saved in this browser.</p>' +
      '<div class="log-filters" role="search" aria-label="Saved handovers"><label>Search saved handovers' +
      '<input id="handover-search" type="search" placeholder="Note, site, incident, patrol, action or owner" aria-controls="saved-handovers"></label>' +
      '<button type="button" id="clear-handover-search">Clear search</button></div>' +
      '<p id="handover-count" class="result-count" role="status"></p><div id="saved-handovers"></div></section>' +
      '<section class="panel below">' + head('Compare saved handovers') + '<div id="handover-comparison"></div></section>' : '');
}
const snapshotPrefix = 'ieosuia.operations.handover.v1.';
const snapshotDate = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Africa/Johannesburg', dateStyle: 'medium', timeStyle: 'medium',
});
const incidentSnapshotRow = row => [row.id, row.name, sites[row.site].name, row.priority, row.state, row.time];
const patrolSnapshotRow = row => [row.name, sites[row.site].name, row.progress, row.state, row.time];

function handoverChanges(item, current, comparingSnapshots = false) {
  const changes = [];
  function compare(saved, current, key, name, site, status, finished) {
    const previous = new Map(saved.map(row => [key(row), row]));
    for (const row of current) {
      const id = key(row);
      const before = previous.get(id);
      previous.delete(id);
      if (!before && finished(row)) continue;
      if (before && status(before) === status(row)) continue;
      const change = !before ? 'New' : finished(row) ? 'Finished' : 'Updated';
      changes.push([name(row), site(row), change, before ? status(before) : '—', status(row)]);
    }
    for (const row of previous.values()) {
      changes.push([name(row), site(row), comparingSnapshots ? 'No longer listed' : 'Unavailable', status(row),
        comparingSnapshots ? '—' : 'Missing from current shift']);
    }
  }
  // The original snapshot format identifies a patrol by its route and site.
  compare(item.incidents, current.incidents, row => JSON.stringify([row[0], row[1], row[2], row[5]]),
    row => row[0] + ' · ' + row[1], row => row[2], row => row[4] + ' · ' + row[3], row => row[4] === 'Resolved');
  if (item.alerts && current.alerts) {
    compare(item.alerts, current.alerts, row => row[0], row => row[0] + ' · ' + row[1], row => row[2],
      row => row[4] + ' · ' + row[3], row => ['Resolved','Closed'].includes(row[4]));
  }
  compare(item.patrols, current.patrols, row => JSON.stringify([row[0], row[1]]),
    row => row[0], row => row[1], row => row[3] + ' · ' + row[2], row => !outstandingPatrol({state:row[3]}));
  const tasks = compareFollowUps(item.followUps, current.followUps);
  const describe = task => !task ? '—' : task.operation === 'close' ? 'Closed' :
    'Open · ' + task.owner + ' · Due ' + formatDue(task.due);
  for (const {prior, row, change} of tasks.changes) {
    const task = row || prior;
    changes.push([task.incident + ' · ' + task.actionId + ' · ' + task.title, task.site, change, describe(prior), describe(row)]);
  }
  const alertNotice = Boolean(item.alerts) !== Boolean(current.alerts) ? 'Open alerts were captured on only one side of this comparison.' : '';
  return {rows: changes, notice: [tasks.notice, alertNotice].filter(Boolean).join(' ')};
}

const alertSnapshotRow = row => [row.id, row.name, sites[row.site].name, row.priority, row.state];
function saveHandover() {
  const receipt = document.querySelector('#handover-status');
  const field = document.querySelector('#operator-note');
  const note = field.value.trim();
  const snapshot = {
    at: new Date().toISOString(),
    followUps: shiftFollowUps(incidents),
    alerts: handover?.alerts.filter(row => !['Resolved','Closed'].includes(row.state)).map(alertSnapshotRow),
    incidents: incidents.filter(isActive).map(incidentSnapshotRow),
    patrols: patrols.filter(outstandingPatrol).map(patrolSnapshotRow),
  };
  if (note) snapshot.note = note;
  try {
    localStorage.setItem(snapshotPrefix + crypto.randomUUID(), JSON.stringify(snapshot));
  } catch {
    receipt.textContent = 'Could not save this handover. Check browser storage and try again.';
    return;
  }
  field.value = handoverDraft = '';
  receipt.textContent = 'Handover saved.';
  comparedHandovers.earlier = comparedHandovers.later = '';
  showSavedHandovers();
}
function readSavedHandover(key) {
  const item = JSON.parse(localStorage.getItem(key));
  const validRows = (rows, length) => Array.isArray(rows) && rows.every(row =>
    Array.isArray(row) && row.length === length && row.every(cell => typeof cell === 'string'));
  if (!item || typeof item.at !== 'string' || !Number.isFinite(Date.parse(item.at)) ||
      (item.followUps !== undefined && !validFollowUpCapture(item.followUps)) ||
      (item.alerts !== undefined && !validRows(item.alerts, 5)) ||
      (item.note !== undefined && (typeof item.note !== 'string' || item.note.length > handoverNoteLimit)) ||
      !validRows(item.incidents, 6) || !validRows(item.patrols, 5)) throw new Error('Invalid handover');
  return item;
}
function snapshotSection(title, columns, rows, empty) {
  return '<h3>' + title + '</h3>' +
    (rows.length ? table(columns, rows.map(row => row.map(escapeText))) : '<p class="empty-list">' + empty + '</p>');
}
function snapshotNote(item) {
  return item.note ? '<h3>Operator note</h3><p class="saved-operator-note">' + escapeText(item.note) + '</p>' : '';
}
function snapshotRegisters(item) {
  return (item.followUps ? '<h3>Open follow-ups at handover</h3>' + followUpRegister(openFollowUps(item.followUps), item.at) :
    '<p class="handover-note">Follow-ups were not captured in this handover.</p>') +
    snapshotSection('Unresolved incidents at handover', ['Reference','Incident','Site','Priority','Status','Logged'], item.incidents, 'No unresolved incidents.') +
    (item.alerts ? snapshotSection('Open alerts at handover', ['Reference','Alert','Site','Priority','Status'], item.alerts, 'No open alerts.') :
      '<p class="handover-note">Alerts were not captured in this handover.</p>') +
    snapshotSection('Unfinished patrols at handover', ['Patrol','Site','Checkpoints','Status','Due'], item.patrols, 'No unfinished patrols.');
}
function renderSavedReport(id) {
  const back = '<a class="back-link" href="#handover">← Shift handover</a>';
  let item;
  try {
    item = readSavedHandover(snapshotPrefix + decodeURIComponent(id));
  } catch {
    content.innerHTML = back + '<p role="status">This saved handover could not be read in this browser.</p>';
    return;
  }
  content.innerHTML = '<div class="board-tools report-tools">' + back +
    '<button class="filter" type="button" id="print-handover">Print handover</button></div>' +
    '<article class="panel saved-report">' + head(snapshotDate.format(new Date(item.at)) + ' SAST') +
    snapshotNote(item) + snapshotRegisters(item) + '</article>';
  content.querySelector('#print-handover').onclick = () => window.print();
}
const comparedHandovers = { earlier: '', later: '' };
function renderHandoverComparison(snapshots) {
  const panel = content.querySelector('#handover-comparison');
  if (snapshots.length < 2) {
    panel.innerHTML = '<p class="empty-list">Two readable saved handovers are needed for a comparison.</p>';
    return;
  }
  panel.innerHTML = '<div class="log-filters"><label>Earlier handover<select name="earlier"></select></label>' +
    '<label>Later handover<select name="later"></select></label></div>' +
    '<p class="result-count" role="status"></p><div class="comparison-results"></div>';
  const earlier = panel.querySelector('[name=earlier]');
  const later = panel.querySelector('[name=later]');
  const option = (item, index) => new Option(snapshotDate.format(new Date(item.at)) +
    ' SAST · #' + (snapshots.length - index), item.id);
  snapshots.slice(0, -1).forEach((item, i) => later.add(option(item, i)));
  if (snapshots.slice(0, -1).some(item => item.id === comparedHandovers.later)) later.value = comparedHandovers.later;
  function display() {
    const before = snapshots.find(item => item.id === earlier.value);
    const after = snapshots[later.selectedIndex];
    Object.assign(comparedHandovers, { earlier: before.id, later: after.id });
    const {rows, notice} = handoverChanges(before, after, true);
    panel.querySelector('.result-count').textContent = (rows.length === 0 ? 'No changes in the items compared.' :
      rows.length + (rows.length === 1 ? ' work item changed.' : ' work items changed.')) + (notice ? ' ' + notice : '');
    panel.querySelector('.comparison-results').innerHTML = rows.length ?
      table(['Work item', 'Site', 'Change', 'Earlier handover', 'Later handover'], rows.map(row => row.map(escapeText))) : '';
  }
  function chooseEarlier() {
    const start = later.selectedIndex + 1;
    earlier.replaceChildren(...snapshots.slice(start).map((item, offset) => option(item, start + offset)));
    if (snapshots.slice(start).some(item => item.id === comparedHandovers.earlier)) earlier.value = comparedHandovers.earlier;
    display();
  }
  earlier.onchange = display;
  later.onchange = chooseEarlier;
  chooseEarlier();
}
function showSavedHandovers() {
  const list = document.querySelector('#saved-handovers');
  if (!list) return;
  const search = document.querySelector('#handover-search');
  const clear = document.querySelector('#clear-handover-search');
  const count = document.querySelector('#handover-count');
  search.value = handoverSearch;
  const snapshots = [];
  let unreadable = 0;
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(snapshotPrefix)) continue;
      try {
        snapshots.push({...readSavedHandover(key), id: key.slice(snapshotPrefix.length)});
      } catch { unreadable++; }
    }
  } catch {
    search.disabled = clear.disabled = true;
    count.textContent = '';
    list.textContent = 'Saved handovers could not be read from this browser.';
    content.querySelector('#handover-comparison').textContent = 'Saved handovers are unavailable.';
    return;
  }
  snapshots.sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || a.id.localeCompare(b.id));
  renderHandoverComparison(snapshots);
  const current = {incidents: incidents.map(incidentSnapshotRow), alerts: handover?.alerts.map(alertSnapshotRow),
    patrols: patrols.map(patrolSnapshotRow), followUps: shiftFollowUps(incidents)};
  list.innerHTML = snapshots.map(item => {
    const {rows, notice} = handoverChanges(item, current);
    return '<details class="saved-handover"><summary>' +
    snapshotDate.format(new Date(item.at)) + ' SAST · Incidents (' + item.incidents.length + ') · Patrols (' + item.patrols.length + ')' +
    (item.followUps ? ' · Open follow-ups (' + openFollowUps(item.followUps).length + ')' : '') + '</summary>' +
    '<p class="handover-note"><a class="table-btn" href="#handover/' + escapeText(encodeURIComponent(item.id)) + '">Open print view</a></p>' +
    snapshotNote(item) +
    snapshotSection('Changes since handover', ['Work item','Site','Change','At handover','Current shift'],
      rows, 'No changes in the items compared.') +
    (notice ? '<p class="handover-note">' + escapeText(notice) + '</p>' : '') +
    snapshotRegisters(item) +
    '</details>';
  }).join('') || (unreadable ? '' : '<p class="empty-list">No handovers saved yet.</p>');
  if (unreadable) list.insertAdjacentHTML('beforeend', '<p class="empty-list">Some saved handovers could not be read.</p>');
  // Search the captured rows, excluding changes from the current shift.
  const normalize = text => text.toLowerCase().replace(/\s+/g, ' ').trim();
  const entries = Array.from(list.querySelectorAll('details'), (detail, i) => {
    const item = snapshots[i];
    const fields = [item.note ?? '', snapshotDate.format(new Date(item.at)), ...item.incidents.flat(), ...item.patrols.flat()];
    if (item.alerts) fields.push(...item.alerts.flat());
    if (item.followUps) {
      for (const row of openFollowUps(item.followUps)) fields.push(row.incident, row.actionId, row.site, row.title, row.owner, row.due, formatDue(row.due));
    }
    return {detail, fields: fields.map(normalize)};
  });
  function filterSaved() {
    handoverSearch = search.value;
    const term = normalize(handoverSearch);
    let matches = 0;
    for (const {detail, fields} of entries) {
      detail.hidden = Boolean(term) && !fields.some(field => field.includes(term));
      if (!detail.hidden) matches++;
    }
    clear.disabled = !handoverSearch;
    count.textContent = '';
    if (term && entries.length) {
      count.textContent = matches ? 'Showing ' + matches + ' of ' + entries.length + ' saved' +
        (entries.length === 1 ? ' handover.' : ' handovers.') : 'No saved handovers match your search.';
    }
  }
  search.disabled = false;
  search.oninput = filterSaved;
  clear.onclick = () => { search.value = ''; filterSaved(); search.focus(); };
  filterSaved();
}
window.addEventListener('storage', event => {
  if ((!event.key || event.key.startsWith(caseNotePrefix)) && (activityKind === 'all' || activityKind === 'notes') && content.querySelector('#activity-kind')) renderIncidentActivity();
  const notes = content.querySelector('#case-note-list');
  if (notes && (!event.key || event.key.startsWith(notes.dataset.prefix))) refreshCaseNotes(notes);
  if (!event.key || event.key.startsWith(snapshotPrefix)) showSavedHandovers();
  if ((!event.key || event.key.startsWith(followPrefix)) && api && loadState === 'ready') {
    if (dialog.open && dialog.dataset.group === 'incidents') updateFollowButton();
    if (document.body.dataset.view === 'board') renderIncidentBoard();
  }
});
// SEC-024. A site book has its own read boundary and never enters shift snapshots.
let bookActorId, bookSite, bookTarget, briefingScope;
// Remember only the demo selectors in this tab. Never persist site content here.
function saveBookPreference() {
  try {
    sessionStorage.setItem('demo-book-scope',JSON.stringify({shiftId,bookActorId,briefingScope}));
  } catch { /* In-memory selection still works if tab storage is disabled. */ }
}
function renderOccurrenceBook() {
  if (!bookActors) {
    content.innerHTML = '<p role="status">The occurrence book requires a newer local preview.</p>';
    return;
  }
  if(handover?.relief?.some(row=>row.id===bookActorId)) {
    content.innerHTML='<p class="panel empty-list" role="status">Relief supervisors can review the site briefing only. '+
      '<a class="case-link" href="#handover">Change demo user in shift handover →</a></p>';
    return;
  }
  const periods=Boolean(bookActors[0].role);
  content.innerHTML = '<section class="panel book"><div class="panel-head"><h2>'+(periods?'Site journal':'Current shift')+'</h2>' +
    '<button class="primary-action" id="add-entry" hidden>Add entry</button></div>' +
    '<div class="log-filters"><label>Site<select id="book-site"></select></label>' +
    '<label>Demo user<select id="book-actor"></select></label>' +
    (periods?'<label>Shift<select id="book-period"><option value="all">All shifts</option><option value="current">Current shift</option><option value="previous">Previous shift</option></select></label>':'') +
    '<button id="book-refresh">Refresh book</button></div>' +
    '<div id="book-results"></div></section>';
  const actorField = content.querySelector('#book-actor');
  const siteField = content.querySelector('#book-site');
  const period = content.querySelector('#book-period');
  const add = content.querySelector('#add-entry');
  const results = content.querySelector('#book-results');
  bookActors.forEach(actor => actorField.add(new Option(actor.label, actor.id)));
  actorField.value = (bookActors.find(actor => actor.id === bookActorId) || bookActors[0]).id;
  function selectActor() {
    bookActorId = actorField.value;
    const actor = bookActors.find(row => row.id === bookActorId);
    if (!actor.sites.includes(bookSite)) bookSite = actor.sites[0];
    siteField.replaceChildren(...actor.sites.map(index => new Option(sites[index].name, index)));
    siteField.value = String(bookSite);
    siteField.disabled = actor.sites.length === 1;
    loadBook();
  }
  function loadBook() {
    bookSite = Number(siteField.value);
    briefingScope = bookSite;
    saveBookPreference();
    const actor = bookActors.find(row => row.id === bookActorId);
    // Replace the result node immediately. Late responses can only reach their own view.
    const view = document.createElement('div');
    results.replaceChildren(view);
    add.hidden = true;
    add.onclick = null;
    showBook(view, add, actor, bookSite, period);
  }
  actorField.onchange = selectActor;
  siteField.onchange = loadBook;
  if(period) period.onchange=loadBook;
  content.querySelector('#book-refresh').onclick = loadBook;
  selectActor();
}

async function showBook(view, add, actor, site, period) {
  const url = api + '/occurrence-book/' + (site + 1);
  const headers = {'X-Demo-Actor':actor.id};
  const currentShift = shiftId;
  const siteName = sites[site].name;
  async function requestBook(command,key) {
    storageStatus(view,command?'Saving':'Loading');
    try {
      const data=await fetchBook(command,key);
      storageStatus(view,command?'Saved':'Ready',data.requestId);
      return data;
    } catch(error) {
      storageStatus(view,error.status<500?'Rejected':command?'Unconfirmed':'Unavailable');
      throw error;
    }
  }
  async function fetchBook(command, key) {
    const options = command ? {method:'POST', body:JSON.stringify(command),
      headers:{...headers, 'Content-Type':'application/json', 'Idempotency-Key':key}} : {headers:{...headers}};
    Object.assign(options.headers,await bookProof(actor,command,key));
    const response = await fetch(url, {...options, cache:'no-store', signal:AbortSignal.timeout(8000)});
    if (!response.ok) throw Object.assign(new Error('Book unavailable'), {status:response.status,code:(await response.json()).code});
    const result = await response.json();
    if (result.shiftId !== currentShift || result.actor !== actor.id || result.site !== site ||
        !Array.isArray(result.entries) || (command && !result.entries.some(row => row.id === result.saved))) {
      throw new Error('Unexpected book response');
    }
    return result;
  }
  function draw({entries, saved, threads}) {
    if (!view.isConnected) return;
    if(period && (bookTarget || (saved && period.value==='previous'))) period.value='all';
    const visible=period && period.value!=='all'?entries.filter(row=>row.period===period.value):entries;
    const roots = new Map(threads?.map(row => [row.id,row]));
    const openCount = threads?.filter(row => row.state === 'Open').length;
    const corrections = new Map();
    for (const row of entries) {
      const parent=row.correctionOf || row.handoverOf;
      if (!parent) continue;
      if (!corrections.has(parent)) corrections.set(parent, []);
      corrections.get(parent).push(row.id);
    }
    const jump = id => '<button class="book-link" data-jump="' + escapeText(id) + '">' + escapeText(id) + '</button>';
    view.innerHTML = '<div class="book-summary"><span role="status">' +
      (saved ? escapeText(saved) + ' saved · ' : '') + visible.length + (visible.length === 1 ? ' entry' : ' entries') +
      ' · Oldest first · SAST</span>' + badge(actor.canWrite ? 'Read and append' : 'Read only') +
      (actor.role==='supervisor'?'<button class="filter" data-export>Redacted export</button>':'') +
      (actor.canWrite && threads ? '<a class="case-link" href="#handover">View shift handover · ' + openCount + ' open →</a>' : '') + '</div>' +
      '<div class="book-export" hidden></div>'+
      (visible.length ? '<ol>' + visible.map(row => {
        const index=entries.indexOf(row);
        const links = corrections.get(row.id);
        const root = roots.get(row.id);
        const open = root?.state === 'Open';
        return '<li tabindex="-1" id="entry-' + escapeText(row.id) + '"><div class="book-stamp"><strong>' +
          escapeText(row.id) + '</strong><time datetime="' + escapeText(row.at) + '">' +
          snapshotDate.format(new Date(row.at)) + '</time>' +
          (period?'<span class="book-period '+row.period+'">'+(row.period==='current'?'Current shift':'Previous shift')+'</span>':'')+
          '</div><div><strong>' + escapeText(row.author) + '</strong>' +
          (row.correctionOf ? '<span class="book-parent">Correction to ' + jump(row.correctionOf) + '</span>' : '') +
          (row.handoverOf ? '<span class="book-parent">' + (row.handoverState === 'Open' ? 'Added to handover' : 'Resolution') +
            ' · ' + jump(row.handoverOf) + '</span>' : '') +
          (root?.state ? ' ' + badge(open ? 'Open for handover' : 'Resolved', open ? 'warn' : '') : '') +
          '<p>' + escapeText(row.text) + '</p>' +
          (links ? '<div class="meta">Follow-ups · ' + links.map(jump).join(', ') + '</div>' : '') + '</div>' +
          (actor.canWrite ? '<div class="book-actions">' + (root ? '<button class="filter" data-transfer="' + index + '">' +
            (open ? 'Record resolution' : 'Add to handover') + '</button>' : '') +
            '<button class="filter" data-correct="' + index + '" aria-label="Append correction to ' +
            escapeText(row.id) + '">Append correction</button></div>' : '') + '</li>';
      }).join('') + '</ol>' : '<div class="book-empty">' + icon('book') + '<h3>No entries for ' +
        escapeText(siteName) + '</h3><p>' + (actor.canWrite ? 'Add the first entry to start this shift’s record.' :
          'Entries will appear here once a guard or supervisor records them.') + '</p></div>') +
      (databaseRegisters?.includes('occurrence-book') ?
        '<p class="book-foot">Entries are saved in MariaDB. Corrections keep the original entry.</p>' :
        '<p class="book-foot">Demo entries stay in this local session until the preview server restarts.</p>');
    add.hidden = !actor.canWrite;
    add.textContent=period?.value==='previous'?'Add to current shift':'Add entry';
    add.onclick = actor.canWrite ? () => edit() : null;
    view.onclick = event => {
      const button = event.target.closest('button');
      if (button?.dataset.jump) {
        const linked=document.getElementById('entry-' + button.dataset.jump);
        if(linked) linked.focus();
        else {
          bookTarget=button.dataset.jump;
          draw({entries,threads});
        }
      }
      if(button?.hasAttribute('data-export')) previewExport(button,visible);
      if (actor.canWrite && button?.hasAttribute('data-correct')) edit(entries[Number(button.dataset.correct)]);
      if (actor.canWrite && button?.hasAttribute('data-transfer')) {
        const row = entries[Number(button.dataset.transfer)];
        edit(row, roots.get(row.id));
      }
    };
    const target = saved || bookTarget;
    bookTarget = null;
    if (target) document.getElementById('entry-' + target)?.focus();
  }
  async function previewExport(button,visible) {
    const panel=view.querySelector('.book-export');
    if(!panel.hidden) {
      panel.hidden=true;
      panel.replaceChildren();
      button.textContent='Redacted export';
      return;
    }
    const filter=period.value;
    button.disabled=true;
    panel.hidden=false;
    panel.textContent='Preparing redacted entries…';
    try {
      const response=await fetch(url+'/export/'+filter,{headers,cache:'no-store',signal:AbortSignal.timeout(8000)});
      const result=await response.json();
      if(!panel.isConnected) return;
      if(!response.ok || result.site!==site || result.period!==filter || result.rows.length!==visible.length ||
        result.rows.some((r,i)=>r.id!==visible[i].id || r.at!==visible[i].at)) throw new Error('Book changed');
      const columns=['Entry','Shift','Signed at (UTC)','Role','Action','Related entry'];
      const rows=result.rows.map(r=>[r.id,r.period,r.at,r.role,r.action,r.related??'']);
      const cells=(tag,values)=>values.map(v=>'<' + tag + '>'+escapeText(v)+'</'+tag+'>').join('');
      panel.innerHTML='<div class="panel-head"><div><h3>Redacted export · '+escapeText(period.selectedOptions[0].textContent)+
        '</h3><p>Names, site names and entry text are excluded. Times are in UTC.</p></div>'+
        '<button class="primary-action">Download CSV</button></div>'+
        '<div class="table-wrap" tabindex="0"><table><thead><tr>'+cells('th',columns)+'</tr></thead><tbody>'+
        rows.map(row=>'<tr>'+cells('td',row)+'</tr>').join('')+'</tbody></table></div>';
      panel.querySelector('button').onclick=()=>{
        const csv=[columns,...rows].map(row=>row.join(',')+'\r\n').join('');
        const link=document.createElement('a');
        link.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
        link.download='occurrence-book-'+(site+1)+'-'+filter+'-redacted.csv';
        link.click();
        setTimeout(()=>URL.revokeObjectURL(link.href),30000);
      };
    } catch {
      panel.textContent='Export unavailable. Refresh the book to check for new entries.';
    } finally {
      button.disabled=false;
      button.textContent='Close export';
    }
  }
  function edit(original, transfer) {
    // Discard draft text and quoted entries when the dialog closes or the user navigates.
    const editor = document.querySelector('#book-form').content.firstElementChild.cloneNode(true);
    document.body.append(editor);
    editor.onclose = () => editor.remove();
    const field = editor.querySelector('textarea');
    const fields = editor.querySelector('fieldset');
    const cancel = editor.querySelector('.icon-button');
    const status = editor.querySelector('[role=status]');
    const quote = editor.querySelector('blockquote');
    const resolving = transfer?.state === 'Open';
    const carry = editor.querySelector('.carry-check');
    carry.hidden = Boolean(original) || !handover?.siteBriefings;
    editor.querySelector('h2').textContent = transfer ? (resolving ? 'Resolve ' : 'Hand over ') + original.id :
      original ? 'Correct ' + original.id : 'Add entry';
    if (transfer) {
      field.placeholder = resolving ? 'How was this resolved?' : 'What needs attention on the next shift?';
      editor.querySelector('#book-help').textContent = 'This adds a signed note. ' + (resolving ?
        'The item leaves future briefings. Previous receipts stay unchanged.' :
        'The item stays in site briefings until someone records a resolution.');
    }
    editor.querySelector('.meta').textContent = siteName + ' · ' + actor.label + (period?' · Current shift':'');
    quote.hidden = !original;
    quote.textContent = original?.text ?? '';
    field.value = status.textContent = '';
    field.setCustomValidity('');
    let key = crypto.randomUUID();
    field.oninput = () => { field.setCustomValidity(''); key = crypto.randomUUID(); status.textContent = ''; };
    cancel.onclick = () => editor.close();
    editor.oncancel = event => { if (fields.disabled) event.preventDefault(); };
    editor.querySelector('form').onsubmit = async event => {
      event.preventDefault();
      if (fields.disabled || !view.isConnected) return;
      if (!field.value.trim()) {
        field.setCustomValidity('Enter a description before signing.');
        field.reportValidity();
        return;
      }
      fields.disabled = cancel.disabled = true;
      status.textContent = 'Saving…';
      try {
        const change = transfer ? {handoverOf:original.id, handoverState:resolving ? 'Resolved' : 'Open', lastEntry:transfer.lastEntry} :
          original ? {correctionOf:original.id} : carry.querySelector('input').checked ? {handoverState:'Open'} : {};
        const result = await requestBook({shiftId:currentShift, text:field.value, ...change}, key);
        if (view.isConnected && editor.open) {
          editor.close();
          draw(result);
        }
      } catch (error) {
        if(error.status===403 && view.isConnected) {
          editor.close();
          add.hidden=true;
          return showBookDenial(view,actor,error.code);
        }
        status.textContent = error.status === 409 ? 'The shift or entry changed. Close this form and refresh the book.' :
          error.status === 400 ? 'Check the entry for unsupported control characters.' :
          'Save unconfirmed. Retry with the same details to avoid a duplicate.';
      } finally {
        fields.disabled = cancel.disabled = false;
      }
    };
    editor.showModal();
    field.focus();
  }
  view.innerHTML = '<p class="empty-list" role="status">Loading entries…</p>';
  try { draw(await requestBook()); }
  catch(error) {
    if(error.status===403) return showBookDenial(view,actor,error.code);
    view.innerHTML = '<p class="empty-list" role="alert">Book unavailable. Refresh the book or reload the shift.</p>';
  }
}

function routedSite() {
  const match = /^#sites\/([1-9]\d*)$/.exec(location.hash);
  return match && sites[Number(match[1])-1] ? Number(match[1])-1 : null;
}
function render() {
  overviewAbort?.abort();
  unmountCertifications?.();
  unmountCertifications=undefined;
  unmountStaff?.();
  unmountStaff=undefined;
  document.querySelector('#book-editor[open]')?.close();
  document.querySelector('#briefing-editor[open]')?.close();
  unmountDrill?.();
  unmountDrill = undefined;
  unmountAlerts?.();
  unmountAlerts = undefined;
  unmountResponses?.();
  unmountResponses = undefined;
  unmountCommunications?.();
  unmountCommunications = undefined;
  unmountNotifications?.();
  unmountNotifications = undefined;
  unmountOutbox?.();
  unmountOutbox = undefined;
  unmountQr?.();
  unmountQr = undefined;
  unmountBilling?.();
  unmountBilling = undefined;
  unmountSubscriptions?.();
  unmountSubscriptions = undefined;
  unmountMaps?.();
  unmountMaps = undefined;
  unmountOffline?.();
  unmountOffline = undefined;
  unmountDevices?.();
  unmountDevices = undefined;
  unmountPrivacy?.();
  unmountPrivacy = undefined;
  unmountSla?.();
  unmountSla = undefined;
  unmountReadiness?.();
  unmountReadiness = undefined;
  unmountSettings?.();
  unmountSettings = undefined;
  unmountCustomers?.();
  unmountCustomers = undefined;
  unmountContracts?.();
  unmountContracts = undefined;
  unmountPosts?.();
  unmountPosts = undefined;
  unmountStaffing?.();
  unmountStaffing=undefined;
  unmountSchedule?.();
  unmountSchedule=undefined;
  unmountAttendance?.();
  unmountAttendance=undefined;
  unmountZones?.();
  unmountZones=undefined;
  unmountStream?.();
  unmountStream = undefined;
  unmountTrips?.();
  unmountTrips = undefined;
  unmountAnalytics?.();
  unmountAnalytics = undefined;
  const requested = sosProfiles && /^#sos\/supervisor-[AB]$/.test(location.hash) ? 'sos' :
    /^#(analytics|subscriptions|escalations)\/[AB]$/.test(location.hash) ? location.hash.slice(1,-2) :
    /^#contracts\/SVC-\d+$/.test(location.hash) ? 'contracts' :
    /^#posts\/\d+$/.test(location.hash) ? 'posts' :
    /^#staffing\/\d+$/.test(location.hash) ? 'staffing' :
    /^#schedule\/\d+\/\d{4}-\d{2}-\d{2}$/.test(location.hash) ? 'schedule' :
    /^#zones\/\d+$/.test(location.hash) ? 'zones' :
    location.hash.startsWith('#maps/') ? 'maps' :
    location.hash.startsWith('#equipment/') ? 'equipment' :
    location.hash.startsWith('#visitors/') ? 'visitors' :
    location.hash.startsWith('#inspections/') ? 'inspections' :
    location.hash.startsWith('#communications/') ? 'communications' :
    alertProfiles && /^#alerts\/operator2?-[AB](\/ALT-[AB]-\d+)?$/.test(location.hash) ? 'alerts' :
    location.hash.startsWith('#responses/') ? 'responses' : location.hash.slice(1);
  const siteIndex = routedSite();
  const savedReport = api && requested.startsWith('handover/');
  const casePage = requested.startsWith('incidents/');
  const view = requested.startsWith('investigations/') ? 'investigations' : casePage ? 'incidents' : savedReport ? 'handover' : requested === 'board/following' ? 'board' : requested.startsWith('report/') ? 'report' : requested.startsWith('sites/') ? 'sites' : Object.hasOwn(labels, requested) ? requested : 'overview';
  document.body.dataset.view = view;
  storageStatus(null,'local demo');
  document.querySelector('.drill-menu')?.setAttribute('aria-expanded','false');
  document.body.classList.toggle('printing-handover', Boolean(savedReport));
  document.body.classList.toggle('printing-actions', requested === 'investigations/report');
  document.querySelector('#new-incident').hidden = !(api && loadState === 'ready' && !casePage && (['overview','incidents','board'].includes(view) || siteIndex !== null));
  document.querySelector('#crumb').textContent = labels[view];
  if (view === 'subscriptions') document.querySelector('#crumb').textContent = 'Subscription';
  document.querySelector('#title').textContent = view === 'overview' ? 'Operations overview' : labels[view];
  if (siteIndex !== null) document.querySelector('#title').textContent = sites[siteIndex].name;
  if (savedReport) document.querySelector('#title').textContent = 'Saved shift handover';
  if (casePage) document.querySelector('#title').textContent = 'Incident case';
  const scopedDesk=deskProfiles && (requested==='incidents' || /^incidents\/(new|INC-\d{4,})$/.test(requested));
  if(scopedDesk) {
    document.querySelector('#title').textContent=requested==='incidents/new'?'Log incident':'Site incidents';
    if(requested!=='incidents/new') document.querySelector('#new-incident').hidden=false;
  }
  if(deskProfiles && requested==='incidents/samples') document.querySelector('#title').textContent='Control room examples';
  if (requested === 'investigations/report') document.querySelector('#title').textContent = 'Follow-up report';
  document.title = document.querySelector('#title').textContent + ' · IEOSUIA Security';
  document.querySelectorAll('#nav a[data-view]').forEach(link => {
    if (link.dataset.view === view) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  });
  syncNavigation(view+'-'+loadState);
  if (savedReport) {
    renderSavedReport(requested.slice('handover/'.length));
    return;
  }
  if (loadState !== 'ready') {
    content.innerHTML = loadState === 'loading' ? '<p role="status">Loading shift…</p>'
      : '<section class="panel panel-head"><p role="alert">The local shift could not be loaded.</p><button id="retry">Retry</button></section>';
    return;
  }
  if (view === 'overview') {
    if (deskProfiles && databaseRegisters?.includes('overview')) renderSiteOverview();
    else content.innerHTML=overview();
  }
  if (view === 'sos') renderDrill();
  if (view === 'alerts') renderAlerts();
  if (view === 'responses') renderResponses();
  if (view === 'communications') renderCommunications();
  if (view === 'notifications') renderNotifications();
  if (view === 'outbox') renderOutbox();
  if (view === 'qr') renderQr();
  if (view === 'billing') renderBilling();
  if (view === 'subscriptions') renderSubscriptions();
  if (view === 'maps') renderMaps();
  if (view === 'offline') renderOffline();
  if (view === 'devices') renderDevices();
  if (view === 'privacy') renderPrivacy();
  if (view === 'sla') renderSla();
  if (view === 'readiness') renderReadiness();
  if (view === 'settings') renderSettings();
  if (view === 'customers') renderCustomers();
  if (view === 'contracts') renderContracts();
  if (view === 'posts') renderPosts();
  if (view === 'staffing') renderStaffing();
  if (view === 'schedule' || view === 'swaps') renderSchedule(view==='swaps');
  if (view === 'attendance') renderAttendance();
  if (view === 'corrections') renderCorrections();
  if (view === 'timesheets') renderTimesheets();
  if (view === 'routes') renderPatrolRoutes();
  if (view === 'scans' || view === 'runs') renderCheckpointScans(view);
  if (view === 'escalations') renderEscalations();
  if (view === 'zones') renderZones();
  if (view === 'stream') renderStream();
  if (view === 'inspections') renderInspections();
  if (view === 'visitors') renderVisitors();
  if (view === 'equipment') renderEquipment();
  if (view === 'vehicles') renderVehicles();
  if (view === 'trips') renderTrips();
  if (view === 'leave') renderLeave();
  if (view === 'staff') renderStaff();
  if (view === 'certifications') renderCertifications();
  if (view === 'analytics') renderAnalytics();
  if (siteIndex !== null) content.innerHTML = sitePage(siteIndex);
  else if (view === 'sites') renderSiteDirectory();
  const gallery = evidenceActors && /^incidents\/(INC-\d+)\/evidence$/.exec(requested);
  if (scopedDesk) renderSiteIncidents(requested);
  else if(custodyProfiles && gallery && gallery[1].length>=8) renderSiteCustody(gallery[1]);
  else if(deskProfiles && requested==='incidents/samples') renderIncidentLog();
  else if (gallery) renderEvidencePage(gallery[1]);
  else if (casePage) renderIncidentCase(requested.slice('incidents/'.length));
  else if (view === 'incidents') renderIncidentLog();
  if (view === 'board') renderIncidentBoard();
  if (view === 'activity') renderIncidentActivity();
  if(investigationProfiles && /^(follow-ups|investigations(\/(report|INC-\d{4,}))?)$/.test(requested)) renderSiteInvestigations(requested);
  else if (view === 'follow-ups') renderFollowUps();
  else if (view === 'investigations') renderInvestigations(requested.slice('investigations/'.length));
  if (view === 'occurrence-book') renderOccurrenceBook();
  if (view === 'report') renderShiftReport(requested);
  if (view === 'patrols') renderPatrolRegister();
  if (view === 'handover') {
    content.innerHTML = handoverPage();
    setupBriefings();
    const field = content.querySelector('#operator-note');
    if (field) {
      field.value = handoverDraft;
      field.addEventListener('input', () => {
        handoverDraft = field.value;
        content.querySelector('#handover-status').textContent = '';
      });
    }
    showSavedHandovers();
  }
  drawMap();
}
function drawMap() {
  const canvas = content.querySelector('canvas');
  if (!canvas) return;
  const w = canvas.clientWidth, h = canvas.clientHeight, scale = window.devicePixelRatio || 1;
  if (!w || !h) return;
  canvas.width = Math.round(w*scale); canvas.height = Math.round(h*scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(canvas.width / 660, canvas.height / 275);
  ctx.fillStyle = '#e8ecdf'; ctx.fillRect(0,0,660,275);
  // Fictitious street blocks, green spaces and river, drawn locally at each display size.
  ctx.save(); ctx.translate(-30,-80); ctx.rotate(-0.19);
  for(let row=0;row<18;row++) for(let col=0;col<23;col++) {
    const x=col*36+(row%3)*3, y=row*26;
    ctx.fillStyle = (row*7+col*11)%13<2 ? '#c3d7ba' : ['#d5ddcf','#dce2d4','#d1dbcd'][(row+col)%3];
    ctx.fillRect(x,y,30,20);
    if((row+col)%4) { ctx.fillStyle='#c9d1c4';ctx.fillRect(x+4,y+4,11,5);ctx.fillRect(x+18,y+10,8,6); }
  }
  ctx.restore();
  function line(points,color,width) {
    ctx.beginPath();ctx.moveTo(points[0],points[1]);ctx.bezierCurveTo(...points.slice(2,8));ctx.bezierCurveTo(...points.slice(8));
    ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke();
  }
  const river=[442,-25,360,40,590,83,505,147,454,194,453,218,565,299];
  line(river,'#c7dbc9',34);line(river,'#a9c9c0',20);
  const roads=[[-20,212,100,138,160,195,268,141,410,73,480,122,690,56],[62,-35,115,24,167,119,227,149,309,191,333,245,384,295],[-20,56,166,79,264,30,360,63,480,126,512,179,692,208]];
  roads.forEach(r=>{line(r,'#c0c9b9',9);line(r,'#faf9ec',6);});
  ctx.font='600 10px Segoe UI, sans-serif';ctx.textAlign='center';ctx.fillStyle='#536c5d';
  if (!canvas.closest('.maps,.tr-scoped')) sites.forEach(site=>ctx.fillText(site.area.toUpperCase(),site.x*6.6,site.y*2.75+24));
}
const incidentActions = new Map([
  ['Open', { route: 'acknowledge', label: 'Acknowledge incident' }],
  ['Acknowledged', { route: 'resolve', label: 'Resolve incident' }],
]);
const startReview = { route: 'review', label: 'Start review' };
const completeReview = { route: 'complete-review', label: 'Complete review' };
const historyDate = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Africa/Johannesburg', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
});
function historyChange(event, useBadge = false) {
  if (event.kind === 'assignment') {
    const label = event.from ? event.from + ' → ' + event.to : 'Assigned to ' + event.to;
    return '<span class="history-change task-history"><strong>' + escapeText(label) +
      '</strong><small>' + escapeText(event.reason) + '</small><small>' + escapeText(event.actor) + '</small></span>';
  }
  if (event.kind === 'followup') {
    const verb = {create: 'added', close: 'closed', reopen: 'reopened'}[event.operation];
    const detail = event.evidence ?? event.reason ?? (event.owner + ' · Due ' + formatDue(event.due));
    return '<span class="history-change task-history"><strong>Follow-up ' + verb + ' · ' + escapeText(event.actionId) +
      '</strong><small>' + escapeText(event.title) + ' — ' + escapeText(detail) + '</small><small>' + escapeText(event.actor) + '</small></span>';
  }
  const priority = event.kind === 'priority';
  const title = priority ? 'Priority ' + event.from + ' → ' + event.to : event.state;
  const label = useBadge && !priority ? badge(title) : '<strong>' + escapeText(title) + '</strong>';
  const detail = priority ? event.reason : event.outcome;
  return '<span class="history-change">' + label + (detail ? '<small>' + escapeText(detail) + '</small>' : '') +
    (event.actor ? '<small>' + escapeText(event.actor) + '</small>' : '') + '</span>';
}
function incidentHistory(record, fullDates = false) {
  const formatter = fullDates ? snapshotDate : historyDate;
  const logged = record.loggedAt ? formatter.format(new Date(record.loggedAt)) : escapeText(record.time);
  const entries = ['<li><span class="history-change"><strong>Logged</strong>' +
    (record.loggedBy ? '<small>' + escapeText(record.loggedBy) + '</small>' : '') +
    '</span><time>' + logged + ' SAST</time></li>'];
  for (const event of record.history ?? []) {
    const label = historyChange(event);
    entries.push('<li>' + label + '<time>' + formatter.format(new Date(event.at)) + ' SAST</time></li>');
  }
  return '<section class="incident-history"><h3>Case history</h3><ol>' + entries.join('') + '</ol></section>';
}
const caseNoteLimit = 1000;
function caseNoteKeyPrefix(record) {
  return caseNotePrefix + incidentIdentity(record) + '.';
}
function readCaseNotes(prefixes) {
  const notes = [];
  let unreadable = false;
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(caseNotePrefix)) continue;
      const prefix = key.slice(0, key.lastIndexOf('.') + 1);
      if (!prefixes.has(prefix)) continue;
      try {
        const note = JSON.parse(localStorage.getItem(key));
        if (!note || typeof note.text !== 'string' || !note.text.trim() || note.text.length > caseNoteLimit ||
            typeof note.at !== 'string' || !Number.isFinite(Date.parse(note.at))) throw new Error('Invalid note');
        notes.push({at: note.at, text: note.text, prefix});
      } catch { unreadable = true; }
    }
  } catch {
    return {notes: [], issue: 'Case notes could not be read from this browser.'};
  }
  return {notes, issue: unreadable ? 'Some saved notes could not be read.' : ''};
}
function refreshCaseNotes(list) {
  const {notes, issue} = readCaseNotes(new Set([list.dataset.prefix]));
  notes.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  list.innerHTML = notes.length ? '<ol>' + notes.map(note => '<li><time>' +
    snapshotDate.format(new Date(note.at)) + ' SAST</time><p>' + escapeText(note.text) + '</p></li>').join('') + '</ol>' :
    (issue ? '' : '<p>No notes saved for this incident.</p>');
  if (issue) list.insertAdjacentHTML('beforeend', '<p>' + issue + '</p>');
}
function setupCaseNotes(record) {
  const keyPrefix = caseNoteKeyPrefix(record);
  const list = content.querySelector('#case-note-list');
  const form = content.querySelector('#case-note-form');
  const field = form.elements.note;
  const save = form.querySelector('button');
  const receipt = form.querySelector('[role=status]');
  list.dataset.prefix = keyPrefix;
  field.value = noteDrafts.get(keyPrefix) ?? '';
  function updateButton() {
    save.disabled = !field.value.trim() || field.value.length > caseNoteLimit;
  }
  field.oninput = () => {
    if (field.value) noteDrafts.set(keyPrefix, field.value);
    else noteDrafts.delete(keyPrefix);
    receipt.textContent = '';
    updateButton();
  };
  form.onsubmit = event => {
    event.preventDefault();
    if (save.disabled) return;
    try {
      localStorage.setItem(keyPrefix + crypto.randomUUID(), JSON.stringify({at: new Date().toISOString(), text: field.value.trim()}));
    } catch {
      receipt.textContent = 'Could not save this note. Your draft is still here.';
      return;
    }
    field.value = '';
    noteDrafts.delete(keyPrefix);
    updateButton();
    refreshCaseNotes(list);
    receipt.textContent = 'Note saved.';
    field.focus();
  };
  updateButton();
  refreshCaseNotes(list);
}
const dueDate = new Intl.DateTimeFormat('en-GB', {timeZone: 'Africa/Johannesburg', dateStyle: 'medium'});
const sastCalendar = new Intl.DateTimeFormat('sv-SE', {timeZone: 'Africa/Johannesburg'});
const todaySAST = (at = Date.now()) => sastCalendar.format(new Date(at));
const formatDue = date => dueDate.format(new Date(date + 'T00:00:00+02:00'));
function validTaskEvent(e) {
  return ['create','close','reopen'].includes(e.operation) &&
    ['title','owner','actor','actionId','due'].every(key => typeof e[key] === 'string') &&
    /^FU-[1-9]\d*$/.test(e.actionId) && /^\d{4}-\d{2}-\d{2}$/.test(e.due) && Number.isFinite(Date.parse(e.due)) &&
    (e.operation !== 'close' || typeof e.evidence === 'string') && (e.operation !== 'reopen' || typeof e.reason === 'string');
}
const actionsLocked = record => ['Awaiting review','Closed'].includes(record.investigation?.state);
function investigationLink(record) {
  return '<a class="case-link" href="#investigations/' + encodeURIComponent(record.id) + '">Investigation · ' +
    escapeText(record.investigation?.state ?? 'Unassigned') + ' →</a>';
}
async function renderCertifications() {
  content.innerHTML='<section class="certs"><p role="status">Loading certification register…</p></section>';
  const root=content.firstElementChild;
  try {
    if(!certificationActors) throw new Error();
    const {mountCertifications}=await import('./certifications.js');
    if(root.isConnected) unmountCertifications=mountCertifications(root,certificationActors,shiftId,escapeText,
      certificationProfile,selectedGuard,(actor,id,openProfile)=>{
        certificationProfile=actor;
        selectedGuard=id;
        if(openProfile) staffProfile=actor;
      },databaseRegisters?.includes('certifications')?storageStatus:null);
  } catch {
    root.innerHTML='<p role="alert">Certification register unavailable. Reload the preview.</p>';
  }
}
async function renderStaff() {
  content.innerHTML='<section class="staff"><p role="status">Loading guard profiles…</p></section>';
  const root=content.firstElementChild;
  try {
    if(!staffActors) throw new Error();
    const {mountStaff}=await import('./staff.js');
    if(root.isConnected) unmountStaff=mountStaff(root,staffActors,shiftId,escapeText,staffProfile,
      id=>{staffProfile=id;},selectedGuard,(actor,id)=>{certificationProfile=actor;selectedGuard=id;},handset=>{
        const guard=offlineActors.find(a=>a.device===handset && a.role==='guard');
        selectedDevice=handset;
        deviceProfile=queueProfile=guard.id;
      },databaseRegisters?.includes('staff')?storageStatus:null);
  } catch {
    root.innerHTML='<p role="alert">Guard profiles unavailable. Reload the preview.</p>';
  }
}

async function renderZones() {
  content.innerHTML='<section class="zones"><p role="status">Loading geofences…</p></section>';
  const root=content.firstElementChild;
  try {
    if(!zoneActors) throw new Error();
    const {mountZones}=await import('./zones.js');
    if(root.isConnected) unmountZones=mountZones(root,zoneActors,shiftId,escapeText,zoneProfile,
      id=>{
        zoneProfile=id;
        if(postActors?.some(a=>a.id===id)) postProfile=id;
      },Number(location.hash.split('/')[1]),databaseRegisters?.includes('zones')?storageStatus:null);
  } catch {
    root.innerHTML='<p role="alert">Geofences unavailable. Reload the preview.</p>';
  }
}

async function renderEscalations() {
  content.innerHTML='<section class="staffing patrol-sla"><p role="status">Loading patrol inbox…</p></section>';
  const root=content.firstElementChild;
  if(!escalationDemo) {
    root.textContent='Open the patrol escalation demo to view this inbox.';
    return;
  }
  try {
    const {mountEscalations}=await import('./patrol-escalations.js');
    const org=location.hash.split('/')[1]??scanActors.find(a=>a.id===attendanceProfile)?.org??'A';
    if(root.isConnected) unmountAttendance=mountEscalations(root,slaActors,shiftId,sites,escapeText,org,
      company=>{attendanceProfile='supervisor-'+company;},databaseRegisters?.includes('sla')?storageStatus:null);
  } catch {
    root.innerHTML='<p role="alert">Patrol inbox unavailable. Reload the preview.</p>';
  }
}

async function renderCheckpointScans(view) {
  content.innerHTML='<section class="staffing checkpoint-scans"><p role="status">Loading scanner…</p></section>';
  const root=content.firstElementChild;
  if(!scanActors?.length || (view==='runs' && !runDemo)) {
    root.innerHTML='<p>Open the checkpoint verification demo to use the scanner.</p>';
    return;
  }
  try {
    const {mountScans}=await import('./checkpoint-scans.js');
    const renderRun=runDemo?(await import('./patrol-runs.js')).renderRun:null;
    if(root.isConnected) unmountAttendance=mountScans(root,scanActors,shiftId,escapeText,attendanceProfile,
      id=>{attendanceProfile=id;},renderRun,escalationDemo,databaseRegisters?.includes('scans')?storageStatus:null);
  } catch {
    root.innerHTML='<p role="alert">Scanner unavailable. Reload the preview.</p>';
  }
}

async function renderPatrolRoutes() {
  content.innerHTML='<section class="staffing patrol-routes"><p role="status">Loading patrol routes…</p></section>';
  const root=content.firstElementChild;
  try {
    const {mountRoutes}=await import('./patrol-routes.js');
    if(root.isConnected) unmountAttendance=mountRoutes(root,routeActors,shiftId,escapeText,routeSelection,databaseRegisters?.includes('routes')?storageStatus:null);
  } catch {
    root.innerHTML='<p role="alert">Patrol routes unavailable. Reload the local preview.</p>';
  }
}

async function renderTimesheets() {
  content.innerHTML='<section class="staffing timesheets"><p role="status">Loading timesheets…</p></section>';
  const root=content.firstElementChild;
  try {
    const {mountTimesheets}=await import('./timesheets.js');
    if(root.isConnected) unmountAttendance=mountTimesheets(root,timesheetActors,shiftId,escapeText,
      timesheetProfile,actor=>{
        timesheetProfile=actor.id;
        correctionProfile=correctionActors.find(c=>c.role==='hr' && c.org===actor.org)?.id;
      },databaseRegisters?.includes('timesheets')?storageStatus:null);
  } catch {
    root.innerHTML='<p role="alert">Timesheets unavailable. Reload the local preview.</p>';
  }
}

async function renderCorrections() {
  content.innerHTML='<section class="staffing corrections"><p role="status">Loading corrections…</p></section>';
  const root=content.firstElementChild;
  try {
    if(!correctionActors) throw new Error();
    const {mountCorrections}=await import('./corrections.js');
    if(root.isConnected) unmountAttendance=mountCorrections(root,correctionActors,shiftId,escapeText,
      correctionProfile,actor=>{
        correctionProfile=actor.id;
        timesheetProfile=timesheetActors?.find(p=>p.org===actor.org && p.role==='hr')?.id;
        attendanceProfile=attendanceActors.find(a=>a.org===actor.org && a.role==='supervisor')?.id;
      },databaseRegisters?.includes('attendance')?storageStatus:null);
  } catch {
    root.innerHTML='<p role="alert">Corrections unavailable. Reload the local preview.</p>';
  }
}

async function renderAttendance() {
  content.innerHTML='<section class="staffing attendance"><p role="status">Loading attendance…</p></section>';
  const root=content.firstElementChild;
  try {
    if(!attendanceActors) throw new Error();
    const {mountAttendance}=await import('./attendance.js');
    if(root.isConnected) unmountAttendance=mountAttendance(root,attendanceActors,shiftId,escapeText,
      attendanceProfile,id=>{
        attendanceProfile=id;
        if(bookActors?.some(actor=>actor.role && actor.id===id)) bookActorId=id;
        const a=attendanceActors.find(row=>row.id===id);
        correctionProfile=correctionActors?.find(c=>c.org===a.org && c.role==='supervisor')?.id;
        selectedDevice=a.device;
        deviceProfile=deviceActors?.find(d=>d.org===a.org && d.role===a.role)?.id;
        privacyProfile=a.role==='guard'?'guard-'+a.org:undefined;
        if(a.role==='guard') scheduleProfile='roster-'+a.member;
      },databaseRegisters?.includes('attendance')?storageStatus:null);
  } catch {
    root.innerHTML='<p role="alert">Attendance unavailable. Reload the local preview.</p>';
  }
}

async function renderSchedule(swaps=false) {
  content.innerHTML='<section class="staffing schedule"><p role="status">Loading schedule…</p></section>';
  const root=content.firstElementChild;
  try {
    if(!scheduleActors) throw new Error();
    const mount=swaps?(await import('./swaps.js')).mountSwaps:(await import('./schedule.js')).mountSchedule;
    if(root.isConnected) unmountSchedule=mount(root,scheduleActors,shiftId,escapeText,scheduleProfile,
      location.hash.split('/'),id=>{
        scheduleProfile=id;
        attendanceProfile=attendanceActors?.find(a=>a.role==='guard' && 'roster-'+a.member===id)?.id;
        if(staffingActors?.some(a=>a.id===id)) staffingProfile=id;
        if(postActors?.some(a=>a.id===id)) postProfile=id;
      },leaveActors?.[0]?.org?(org,branch)=>{
        leaveProfile=leaveActors.find(a=>a.role==='operations_manager' && a.org===org && a.branch===branch.toLowerCase())?.id;
      }:undefined,databaseRegisters?.includes("schedule")?storageStatus:null);
  } catch {
    root.innerHTML='<p role="alert">Schedule unavailable. Reload the local preview.</p>';
  }
}

async function renderStaffing() {
  content.innerHTML='<section class="staffing"><p role="status">Loading staffing requirements…</p></section>';
  const root=content.firstElementChild;
  try {
    if(!staffingActors) throw new Error();
    const {mountStaffing}=await import('./staffing.js');
    if(root.isConnected) unmountStaffing=mountStaffing(root,staffingActors,shiftId,escapeText,staffingProfile,
      Number(location.hash.split('/')[1]),id=>{
        staffingProfile=id;
        if(scheduleActors?.some(a=>a.id===id)) scheduleProfile=id;
        if(postActors?.some(a=>a.id===id)) postProfile=id;
      },databaseRegisters?.includes('staffing')?storageStatus:null);
  } catch {
    root.innerHTML='<p role="alert">Staffing unavailable. Reload the local preview.</p>';
  }
}

async function renderPosts() {
  content.innerHTML='<section class="posts"><p role="status">Loading guard posts…</p></section>';
  const root=content.firstElementChild;
  try {
    if(!postActors) throw new Error();
    const {mountPosts}=await import('./posts.js');
    if(root.isConnected) unmountPosts=mountPosts(root,postActors,shiftId,escapeText,postProfile,
      id=>{
        postProfile=id;
        if(staffingActors?.some(a=>a.id===id)) staffingProfile=id;
        if(zoneActors?.some(a=>a.id===id)) zoneProfile=id;
      },id=>{customerProfile=id;},Number(location.hash.split('/')[1]),databaseRegisters?.includes('posts')?storageStatus:null);
  } catch {
    root.innerHTML='<p role="alert">Guard posts unavailable. Reload the preview.</p>';
  }
}

async function renderContracts() {
  content.innerHTML='<section class="contracts"><p role="status">Loading service contracts…</p></section>';
  const root=content.firstElementChild;
  try {
    if(!contractActors) throw new Error();
    const {mountContracts}=await import('./contracts.js');
    const number=location.hash.split('/')[1];
    if(root.isConnected) unmountContracts=mountContracts(root,contractActors,shiftId,escapeText,
      number?customerProfile:contractProfile,id=>{contractProfile=id;},number,databaseRegisters?.includes('contracts')?storageStatus:null);
  } catch {
    root.innerHTML='<p role="alert">Contracts unavailable. Reload the preview.</p>';
  }
}

async function renderCustomers() {
  content.innerHTML='<section class="customers"><p role="status">Loading customers…</p></section>';
  const root=content.firstElementChild;
  try {
    if (!customerActors) throw new Error();
    const {mountCustomers}=await import('./customers.js');
    if(root.isConnected) unmountCustomers=mountCustomers(root,customerActors,shiftId,escapeText,
      customerProfile,id=>{customerProfile=id;},databaseRegisters?.includes('customers')?storageStatus:null);
  } catch {
    root.innerHTML='<p role="alert">Customers unavailable. Reload the preview.</p>';
  }
}

async function renderSettings() {
  content.innerHTML='<section class="settings"><p role="status">Loading company settings…</p></section>';
  const root=content.firstElementChild;
  try {
    if (!settingsActors) throw new Error();
    const {mountSettings}=await import('./settings.js');
    if (root.isConnected) unmountSettings=mountSettings(root,settingsActors,shiftId,escapeText,
      settingsProfile,id=>{settingsProfile=id;},databaseRegisters?.includes('settings')?storageStatus:null);
  } catch {
    root.innerHTML='<p role="alert">Settings unavailable. Reload the preview.</p>';
  }
}

async function renderReadiness() {
  content.innerHTML='<section class="readiness"><p role="status">Loading readiness evidence…</p></section>';
  const root=content.firstElementChild;
  try {
    if (!readinessActors) throw new Error();
    const {mountReadiness}=await import('./readiness.js');
    if (root.isConnected) unmountReadiness=mountReadiness(root,readinessActors,shiftId,escapeText,databaseRegisters?.includes('readiness')?storageStatus:null);
  } catch {
    root.innerHTML='<p role="alert">Readiness unavailable. Reload the local preview.</p>';
  }
}

async function renderSla() {
  content.innerHTML='<section class="sla"><p role="status">Loading SLA rules…</p></section>';
  const root=content.firstElementChild;
  try {
    if (!slaActors) throw new Error();
    const {mountSla}=await import('./sla.js');
    if (root.isConnected) unmountSla=mountSla(root,slaActors,shiftId,sites,escapeText,databaseRegisters?.includes('sla')?storageStatus:null,overviewSlaSite,openDeskFromSla);
    overviewSlaSite=undefined;
  } catch {
    root.innerHTML='<p role="alert">SLA rules unavailable. Reload the local preview.</p>';
  }
}

async function renderPrivacy() {
  content.innerHTML='<section class="privacy"><p role="status">Loading location notice…</p></section>';
  const root=content.firstElementChild;
  try {
    if (!privacyActors) throw new Error();
    const {mountPrivacy}=await import('./privacy.js');
    if (root.isConnected) unmountPrivacy=mountPrivacy(root,privacyActors,shiftId,sites,escapeText,privacyProfile,storageStatus);
  } catch {
    root.innerHTML='<p role="alert">Location notice unavailable. Reload the local preview.</p>';
  }
}

async function renderDevices() {
  content.innerHTML='<section class="devices"><p role="status">Loading device register…</p></section>';
  const root=content.firstElementChild;
  try {
    if(!deviceActors) throw new Error();
    const {mountDevices}=await import('./devices.js');
    if(root.isConnected) unmountDevices=mountDevices(root,deviceActors,shiftId,sites,escapeText,
      deviceProfile,selectedDevice,(id,device,queue)=>{
        deviceProfile=id;
        selectedDevice=device;
        queueProfile=queue;
      },databaseRegisters?.includes('offline')?storageStatus:null);
  } catch {
    root.innerHTML='<p role="alert">Register unavailable. Reload the local preview.</p>';
  }
}

async function renderOffline() {
  content.innerHTML='<section class="offline"><p role="status">Loading offline queue…</p></section>';
  const root=content.firstElementChild;
  try {
    if (!offlineActors) throw new Error();
    const {mountOffline}=await import('./offline.js');
    if (root.isConnected) unmountOffline=mountOffline(root,offlineActors,shiftId,sites,escapeText,queueProfile,a=>{
      queueProfile=a.id;
      selectedDevice=a.device;
      deviceProfile=deviceActors?.find(d=>d.role===a.role && d.org===a.org)?.id;
    },databaseRegisters?.includes('offline')?storageStatus:null);
  } catch {
    root.innerHTML='<p role="alert">Queue unavailable. Reload the local preview.</p>';
  }
}

async function renderMaps() {
  content.innerHTML='<section class="maps"><p role="status">Loading site map…</p></section>';
  const root=content.firstElementChild;
  try {
    if (!mapActors) throw new Error();
    const {mountMaps}=await import('./maps.js');
    if (root.isConnected) unmountMaps=mountMaps(root,mapActors,drawMap,escapeText,databaseRegisters?.includes("maps")?storageStatus:null);
  } catch {
    root.innerHTML='<p role="alert">Map unavailable. Reload the local preview.</p>';
  }
}

async function renderSubscriptions() {
  content.innerHTML='<section class="subscriptions"><p role="status">Loading subscription…</p></section>';
  const root=content.firstElementChild;
  try {
    if (!subscriptionActors) throw new Error();
    const {mountSubscriptions}=await import('./subscriptions.js');
    if(root.isConnected) unmountSubscriptions=mountSubscriptions(root,subscriptionActors,location.hash.split('/')[1],databaseRegisters?.includes('subscriptions')?storageStatus:null);
  } catch {
    root.innerHTML='<p role="alert">Subscription unavailable. Reload the local preview.</p>';
  }
}

async function renderBilling() {
  content.innerHTML='<section class="billing"><p role="status">Loading charges…</p></section>';
  const root=content.firstElementChild;
  try {
    if (!billingActors) throw new Error();
    const {mountBilling}=await import('./billing.js');
    if(root.isConnected) unmountBilling=mountBilling(root,billingActors,databaseRegisters?.includes('billing')?storageStatus:null);
  } catch {
    root.innerHTML='<p role="alert">Billing unavailable. Reload the local preview.</p>';
  }
}

async function renderQr() {
  content.innerHTML='<section class="qr"><p role="status">Loading credentials…</p></section>';
  const root=content.firstElementChild;
  try {
    if (!qrActors) throw new Error();
    const {mountQr}=await import('./qr.js');
    if(root.isConnected) unmountQr=mountQr(root,qrActors,storageStatus);
  } catch {
    root.innerHTML='<p role="alert">Credentials unavailable. Reload the local preview.</p>';
  }
}

async function renderOutbox() {
  content.innerHTML='<section class="outbox"><p role="status">Loading outbox…</p></section>';
  const root=content.firstElementChild;
  try {
    if (!notificationActors) throw new Error();
    const {mountOutbox}=await import('./outbox.js');
    if(root.isConnected) unmountOutbox=mountOutbox(root,notificationActors,escapeText,messagingProfile,id=>{messagingProfile=id;},databaseRegisters?.includes("outbox")?storageStatus:null);
  } catch {
    root.innerHTML='<p role="alert">Outbox unavailable. Reload the local preview.</p>';
  }
}

async function renderNotifications() {
  content.innerHTML='<section class="notify"><p role="status">Loading notifications…</p></section>';
  const root=content.firstElementChild;
  try {
    if (!notificationActors) throw new Error();
    const {mountNotifications}=await import('./notifications.js');
    if(root.isConnected) unmountNotifications=mountNotifications(root,notificationActors,messagingProfile,id=>{messagingProfile=id;},databaseRegisters?.includes("notifications")?storageStatus:null);
  } catch {
    root.innerHTML='<p role="alert">Notifications unavailable. Reload the local preview.</p>';
  }
}

async function renderAnalytics() {
  content.innerHTML = '<section class="analytics"><p role="status">Loading analytics…</p></section>';
  const root=content.firstElementChild;
  try {
    if (!analyticsActors) throw new Error();
    const {mountAnalytics}=await import('./analytics.js');
    if(root.isConnected) unmountAnalytics=mountAnalytics(root,{storageStatus,actors:analyticsActors,org:location.hash.split('/')[1],analyticsWindow});
  } catch {
    root.innerHTML='<p role="alert">Analytics unavailable. Reload the local preview.</p>';
  }
}

async function renderLeave() {
  content.innerHTML = '<div class="leave"><p role="status">Loading leave calendar…</p></div>';
  const root = content.firstElementChild;
  try {
    if (!leaveActors) throw new Error();
    const {mountLeave} = await import('./leave.js');
    if (root.isConnected) mountLeave(root,{storageStatus,persistent:databaseRegisters?.includes('leave'),api,shiftId,escapeText,badge,icon,actors:leaveActors,initial:leaveProfile,
      remember:id=>{leaveProfile=id;},openRoster:actor=>{scheduleProfile='ops-'+actor.org;leaveProfile=actor.id;}});
  } catch {
    root.innerHTML = '<p role="alert">Leave unavailable. Reload the local preview.</p>';
  }
}

async function renderTrips() {
  content.innerHTML = '<div class="trips"><p role="status">Loading trips…</p></div>';
  const root = content.firstElementChild;
  try {
    if (!tripActors) throw new Error();
    const {mountTrips} = await import('./trips.js');
    if (root.isConnected) unmountTrips = mountTrips(root,{storageStatus,api,shiftId,sites,escapeText,badge,icon,drawMap,actors:tripActors});
  } catch {
    root.innerHTML = '<p role="alert">Vehicle trips unavailable. Reload the local preview.</p>';
  }
}

async function renderVehicles() {
  content.innerHTML = '<div class="fleet"><p role="status">Loading vehicles…</p></div>';
  const root = content.firstElementChild;
  try {
    if (!fleetActors) throw new Error();
    const {mountVehicles} = await import('./vehicles.js');
    if (root.isConnected) mountVehicles(root,{storageStatus,api,shiftId,escapeText,badge,icon,actors:fleetActors,hasTrips:!!tripActors});
  } catch {
    root.innerHTML = '<p role="alert">Vehicle register unavailable. Reload the local preview.</p>';
  }
}

async function renderEquipment() {
  content.innerHTML = '<div class="equipment"><p role="status">Loading equipment…</p></div>';
  const root = content.firstElementChild;
  try {
    if (!equipmentActors) throw new Error();
    const {mountEquipment} = await import('./equipment.js');
    if (root.isConnected) mountEquipment(root,{storageStatus,api,shiftId,sites,escapeText,badge,icon,actors:equipmentActors});
  } catch {
    root.innerHTML = '<p role="alert">Equipment requires the local preview server. Reload the shift to continue.</p>';
  }
}

async function renderVisitors() {
  content.innerHTML = '<div class="visitors"><p role="status">Loading visitor log…</p></div>';
  const root = content.firstElementChild;
  try {
    if (!visitorActors) throw new Error();
    const {mountVisitors} = await import('./visitors.js');
    if (root.isConnected) mountVisitors(root,{storageStatus,api,shiftId,sites,escapeText,badge,icon,actors:visitorActors});
  } catch {
    root.textContent = 'Visitor log unavailable in this preview.';
  }
}

async function renderInspections() {
  content.innerHTML = '<div class="inspections"><p role="status">Loading inspections…</p></div>';
  const root = content.firstElementChild;
  try {
    if (!inspectionActors) throw new Error();
    const {mountInspections} = await import('./inspections.js');
    if (root.isConnected) mountInspections(root,{storageStatus,api,shiftId,sites,escapeText,badge,icon,actors:inspectionActors});
  } catch {
    root.textContent = 'Inspections unavailable in this preview.';
  }
}

async function renderStream() {
  content.innerHTML = '<div class="stream"><p role="status">Loading event stream…</p></div>';
  const root = content.firstElementChild;
  try {
    if (!streamProfiles) throw new Error();
    const {mountStream} = await import('./event-stream.js');
    if (root.isConnected) unmountStream = mountStream(root,{api,shiftId,storageStatus,escapeText,badge,icon,profiles:streamProfiles});
  } catch {
    root.innerHTML = '<p role="alert">Live feed unavailable. <button class="filter" id="refresh-shift">Retry</button></p>';
  }
}
async function renderCommunications() {
  content.innerHTML = '<div class="comms"><p role="status">Loading site communications…</p></div>';
  const root = content.firstElementChild;
  try {
    if (!communicationActors) throw new Error();
    const {mountCommunications} = await import('./communications.js');
    if (root.isConnected) unmountCommunications = mountCommunications(root,{api,shiftId,storageStatus,sites,escapeText,badge,icon,actors:communicationActors});
  } catch {
    root.innerHTML = '<p role="alert">Communications unavailable. <button class="filter" id="refresh-shift">Retry</button></p>';
  }
}
async function renderResponses() {
  content.innerHTML = '<div class="responses"><p role="status">Loading response drill…</p></div>';
  const root = content.firstElementChild;
  try {
    if (!responsesEnabled) throw new Error();
    const {mountResponses} = await import('./responses.js');
    if (root.isConnected) unmountResponses = mountResponses(root,{api,shiftId,storageStatus,sites,escapeText,badge,icon,drawMap,profiles:responseProfiles});
  } catch {
    root.innerHTML = '<p role="alert">Response drill unavailable. <button class="filter" id="refresh-shift">Retry</button></p>';
  }
}
async function renderAlerts() {
  content.innerHTML = '<div class="alerts"><p role="status">Loading alert queue…</p></div>';
  const root = content.firstElementChild;
  try {
    if (!alertsEnabled) throw new Error();
    const {mountAlerts} = await import('./alerts.js');
    if (root.isConnected) unmountAlerts = mountAlerts(root,{api,shiftId,storageStatus,sites,escapeText,badge,snapshotDate,icon,
      profiles:alertProfiles,responsesEnabled,siteComms:!!communicationActors?.[0]?.org,updateBriefing:rows => { handover.alerts = rows; },
      selectHandover:actor=>{
        bookActorId='supervisor-'+actor.org;
        briefingScope=bookSite=actor.site-1;
        saveBookPreference();
      }});
  } catch {
    root.innerHTML = '<p role="alert">Alert queue unavailable. <button class="filter" id="refresh-shift">Retry</button></p>';
  }
}
async function renderDrill() {
  content.innerHTML = '<div class="sos"><p role="status">Loading local drill…</p></div>';
  const root = content.firstElementChild;
  try {
    if (!sosEnabled) throw new Error();
    if(sosProfiles) {
      const {mountSiteSos}=await import('./site-sos.js');
      if(root.isConnected) unmountDrill=mountSiteSos(root,{api,shiftId,storageStatus,persistent:databaseRegisters?.includes('sos'),profiles:sosProfiles,
        escapeText,badge,icon,bookProof,selectAttendance:id=>{attendanceProfile=id;},
        selectHandover:actor=>{
          bookActorId='supervisor-'+actor.org;
          briefingScope=bookSite=actor.site-1;
          saveBookPreference();
        }});
      return;
    }
    const {mountDrill} = await import('./sos.js');
    if (root.isConnected) unmountDrill = mountDrill(root,{api,shiftId,escapeText,badge,snapshotDate,icon});
  } catch {
    root.innerHTML = '<p role="alert">Drill unavailable. No emergency contact is made. <button class="filter" id="refresh-shift">Retry</button></p>';
  }
}
async function renderInvestigations(id) {
  content.innerHTML = '<div class="investigations"><p role="status">Loading investigations…</p></div>';
  const root = content.firstElementChild;
  try {
    if (!investigationActors || (id === 'report' ? !hasInvestigationReport : id && !incidents.some(r => r.id === id))) throw new Error();
    const {mountInvestigations} = await import('./investigations.js');
    if (root.isConnected) await mountInvestigations(root,{id,api,readShift,applyShift,incidentLink,evidenceLink,
      escapeText,badge,tasksFor,taskList,bindTasks,actionsLocked,snapshotDate,todaySAST,formatDue,metric,investigationActors,shiftId});
  } catch {
    root.innerHTML = '<p role="alert">Investigation unavailable. <a class="case-link" href="#incidents">Return to incidents</a></p>';
  }
}
function taskList(tasks, showCase, readOnly = false) {
  if (!tasks.length) return '<p class="empty-list">' + (showCase ? 'No matching follow-ups.' : 'No follow-ups yet. Add an action for the next shift.') + '</p>';
  const today = todaySAST();
  tasks.sort((a,b) => Number(a.closed) - Number(b.closed) || a.event.due.localeCompare(b.event.due));
  return '<ul class="task-list">' + tasks.map(({record, event, closed}) => {
    const flag = closed ? badge('Closed') : taskBadge(event.due, today);
    const context = showCase ? incidentLink(record.id) + ' · ' + escapeText(sites[record.site].name) + ' · ' : '';
    const detail = closed ? 'Evidence: ' + event.evidence : event.reason ? 'Reopened: ' + event.reason : '';
    return '<li><div><div class="task-ref">' + flag + context + escapeText(event.actionId) + '</div>' +
      '<h3>' + escapeText(event.title) + '</h3><p>' + escapeText(event.owner) + ' · Due ' + formatDue(event.due) + '</p>' +
      (detail ? '<p class="task-detail">' + escapeText(detail) + '</p>' : '') +
      '</div>' + (readOnly ? '' : actionsLocked(record) ? investigationLink(record) :
        '<button class="filter" data-incident="' + escapeText(record.id) + '" data-task="' + escapeText(event.actionId) +
        '">' + (closed ? 'Reopen follow-up' : 'Close follow-up') + '</button>') + '</li>';
  }).join('') + '</ul>';
}
let taskFilter = 'all', taskOwner = '';
function renderFollowUps() {
  if (!followUpOwners) {
    content.innerHTML = '<p role="status">Follow-ups are unavailable in this preview.</p>';
    return;
  }
  const tasks = incidents.flatMap(tasksFor);
  const active = tasks.filter(task => !task.closed);
  const today = todaySAST();
  const late = active.filter(task => task.event.due < today).length;
  content.innerHTML = '<div class="metrics site-metrics">' +
    metric('Open follow-ups', active.length, active.filter(task => task.event.due === today).length + ' due today', 'tasks') +
    metric('Overdue', late, 'Past the due date in SAST', 'activity') +
    metric('Closed', tasks.length - active.length, 'With closure evidence', 'report') +
    '</div><section class="panel tasks"><div class="panel-head"><h2>Incident follow-ups</h2>' +
    '<div class="inv-line">' + (hasInvestigationReport ? '<a href="#investigations/report">Follow-up report →</a>' : '') +
    '<button class="primary-action" id="add-task"' + (incidents.every(actionsLocked) ? ' disabled' : '') + '>Add follow-up</button></div></div>' +
    '<div class="log-filters"><label>Owner<select id="task-owner"></select></label>' +
    '<label>Status<select id="task-filter"><option value="all">All follow-ups</option><option value="open">Open</option>' +
    '<option value="late">Overdue</option><option value="closed">Closed</option></select></label>' +
    '<button id="refresh-shift">Refresh shift</button></div><p role="status" id="task-status"></p><div id="task-list"></div></section>';
  const owner = content.querySelector('#task-owner'), filter = content.querySelector('#task-filter');
  owner.replaceChildren(new Option('All owners',''), ...followUpOwners.map(item => new Option(item,item)));
  owner.value = taskOwner;
  filter.value = taskFilter;
  function update() {
    taskOwner = owner.value;
    taskFilter = filter.value;
    const matches = tasks.filter(({closed,event}) => (!taskOwner || taskOwner === event.owner) &&
      (taskFilter === 'all' || (taskFilter === 'closed' ? closed : !closed && (taskFilter === 'open' || event.due < today))));
    content.querySelector('#task-list').innerHTML = tasks.length ? taskList(matches, true) :
      '<p class="empty-list">Add a follow-up to track work on an open or resolved incident.</p>';
  }
  owner.onchange = filter.onchange = update;
  update();
  bindTasks();
}
function bindTasks(record) {
  content.querySelector('#add-task')?.addEventListener('click', () => editTask(record));
  content.querySelector('.tasks').onclick = event => {
    const button = event.target.closest('[data-task]');
    if (!button) return;
    const incident = incidents.find(row => row.id === button.dataset.incident);
    const task = incident && tasksFor(incident).find(item => item.event.actionId === button.dataset.task);
    if (task) editTask(incident, task);
  };
}
function editTask(record, task) {
  const editor = document.querySelector('#follow-up-editor');
  const form = editor.querySelector('form'), fields = form.querySelector('fieldset');
  const cancel = editor.querySelector('.icon-button'), status = form.querySelector('[role=status]');
  const {incident, title, owner, due, detail} = form.elements;
  const originalShift = shiftId, records = incidents.filter(row => !actionsLocked(row));
  const closing = task && !task.closed;
  const heading = !task ? 'Add follow-up' : closing ? 'Close follow-up' : 'Reopen follow-up';
  form.reset();
  editor.querySelector('h2').textContent = heading;
  editor.querySelector('#follow-up-context').textContent = task ? record.id + ' · ' + task.event.title :
    'Follow-ups are tracked separately from incident status.';
  form.querySelector('#new-task').hidden = Boolean(task);
  title.disabled = owner.disabled = due.disabled = Boolean(task);
  incident.disabled = Boolean(record);
  incident.replaceChildren(new Option('Choose an incident',''), ...records.map(row => new Option(row.id + ' · ' + row.name,row.id)));
  if (record) incident.value = record.id;
  owner.replaceChildren(new Option('Choose an owner',''), ...followUpOwners.map(item => new Option(item,item)));
  due.value = todaySAST();
  detail.disabled = form.querySelector('#task-detail').hidden = !task;
  form.querySelector('#task-detail span').textContent = closing ? 'Closure evidence' : 'Reason for reopening';
  form.querySelector('[type=submit]').textContent = task ? heading : 'Save follow-up';
  status.textContent = '';
  cancel.onclick = () => editor.close();
  editor.oncancel = event => { if (fields.disabled) event.preventDefault(); };
  form.onsubmit = async event => {
    event.preventDefault();
    if (fields.disabled) return;
    const selected = record ?? records.find(row => row.id === incident.value);
    const text = task ? detail : title;
    if (!selected || !text.value.trim()) {
      status.textContent = 'Enter the required details before saving.';
      text.focus();
      return;
    }
    const body = {version: selected.history.length, shiftId: originalShift};
    let path = api + '/incidents/' + encodeURIComponent(selected.id) + '/follow-ups';
    if (task) {
      path += '/' + task.event.actionId + (closing ? '/close' : '/reopen');
      body[closing ? 'evidence' : 'reason'] = text.value.trim();
    } else {
      Object.assign(body, {title: text.value.trim(), owner: owner.value, due: due.value});
    }
    fields.disabled = cancel.disabled = true;
    status.textContent = 'Saving…';
    try {
      let message = !task ? 'Follow-up added.' : closing ? 'Follow-up closed.' : 'Follow-up reopened.';
      try {
        applyShift(await readShift(path, {method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(body)}));
        if (!task) { taskOwner = ''; taskFilter = 'all'; }
      } catch (error) {
        if (![404,409].includes(error.status)) throw error;
        applyShift(await readShift(api));
        message = 'The case changed. Check its latest history before trying again.';
      }
      editor.close();
      if (document.body.dataset.view === 'investigations') {
        await renderInvestigations(location.hash.slice('#investigations/'.length));
      } else render();
      const receipt = content.querySelector('#task-status');
      if (receipt) receipt.textContent = message;
      content.querySelector('#add-task')?.focus();
    } catch (error) {
      status.textContent = error.status === 400 ? 'Check the details and due date.' : 'Save could not be confirmed. Retry with the same details or refresh the shift.';
    } finally {
      fields.disabled = cancel.disabled = false;
    }
  };
  editor.showModal();
}
function evidenceLink(record) {
  return evidenceActors ? '<a class="case-link evidence-link" href="#incidents/' +
    encodeURIComponent(record.id) + '/evidence">View evidence →</a>' : '';
}
async function renderEvidencePage(id) {
  const record = incidents.find(row => row.id === id);
  if (!record) return renderIncidentCase(id);
  document.querySelector('#title').textContent = 'Incident evidence';
  document.title = id + ' · Incident evidence · IEOSUIA Security';
  content.innerHTML = '<a class="back-link" href="#incidents/' + encodeURIComponent(id) +
    '">← Back to ' + escapeText(id) + '</a><div class="evidence">Loading evidence…</div>';
  const root = content.querySelector('.evidence');
  try {
    const {mountGallery} = await import('./evidence.js');
    if (root.isConnected) mountGallery(root,{record,site:sites[record.site].name,actors:evidenceActors,
      api,shiftId,escapeText,badge,icon,snapshotDate});
  } catch {
    root.innerHTML = '<p role="alert">Evidence unavailable. Refresh the page to try again.</p>';
  }
}
function renderIncidentCase(encodedId) {
  const index = incidents.findIndex(row => encodeURIComponent(row.id) === encodedId);
  const back = '<a class="back-link" href="#incidents">← Incident log</a>';
  if (index < 0) {
    content.innerHTML = back + '<p role="status">This incident is unavailable in the current shift.</p>';
    return;
  }
  const record = incidents[index];
  document.querySelector('#title').textContent = record.id + ' · ' + record.name;
  document.title = record.id + ' · ' + record.name + ' · IEOSUIA Security';
  content.innerHTML = back + '<section class="panel case-sheet"><div class="panel-head"><h2>Case details</h2>' + evidenceLink(record) + '</div>' +
    '<dl><dt>Site</dt><dd><a class="case-link" href="#sites/' + (record.site + 1) + '">' + escapeText(sites[record.site].name) + '</a></dd>' +
    '<dt>Priority</dt><dd>' + escapeText(record.priority) + '</dd><dt>Status</dt><dd>' + escapeText(record.state) + '</dd>' +
    (incidentStaff ? '<dt>Assignee</dt><dd>' + escapeText(record.assignee || 'Unassigned') + '</dd>' : '') +
    (investigationActors ? '<dt>Investigation</dt><dd>' + investigationLink(record) + '</dd>' : '') +
    '<dt>Logged</dt><dd>' + escapeText(record.time) + ' SAST</dd></dl>' + incidentHistory(record, true) +
    (incidentStaff && record.state === 'Open' ? '<p class="meta">Use Manage incident to acknowledge this case before assigning it.</p>' : '') +
    (api ? '<div class="case-tools"><button class="filter" data-group="incidents" data-index="' + index + '">Manage incident</button>' +
      (canAssign(record) ? '<button class="primary-action" id="assign-case">' + assignmentLabel(record) + '</button>' : '') +
      (isActive(record) && priorityReasons ? '<button class="filter" id="change-priority">Change priority</button>' : '') +
      '<button class="filter" id="refresh-shift">Refresh shift</button></div><p id="priority-status" role="status"></p>' : '') + '</section>' +
    (followUpOwners ? '<section class="panel below case-sheet tasks"><div class="panel-head"><h2>Follow-ups</h2>' +
      (actionsLocked(record) ? '<span class="meta">Return or reopen the investigation to edit actions.</span>' :
        '<button class="primary-action" id="add-task">Add follow-up</button>') + '</div><p role="status" id="task-status"></p>' +
      taskList(tasksFor(record), false) + '</section>' : '') +
    (api ? '<section class="panel below case-sheet">' + head('Case notes') +
      '<form id="case-note-form" class="handover-editor"><label for="case-note">Add a note</label>' +
      '<textarea id="case-note" name="note" rows="2" maxlength="' + caseNoteLimit + '" aria-describedby="case-note-help"></textarea>' +
      '<div class="handover-tools"><small id="case-note-help">Saved in this browser · Up to 1,000 characters</small>' +
      '<button class="primary-action" type="submit">Save note</button></div><p role="status"></p></form>' +
      '<div id="case-note-list"></div></section>' : '');
  if (api) setupCaseNotes(record);
  if (followUpOwners) bindTasks(record);
  content.querySelector('#change-priority')?.addEventListener('click', () => editPriority(record));
  content.querySelector('#assign-case')?.addEventListener('click', () => editAssignment(record));
}

function assignmentLabel(record) {
  return record.assignee ? 'Reassign incident' : 'Assign incident';
}

function editAssignment(record) {
  const editor = document.querySelector('#assignment-editor');
  const form = editor.querySelector('form'), fields = form.querySelector('fieldset');
  const cancel = editor.querySelector('button'), status = form.querySelector('[role=status]');
  const {assigneeId, reason} = form.elements;
  const version = record.history.length, originalShift = shiftId;
  const route = location.hash;
  const choices = incidentStaff.filter(member => member.sites.includes(record.site) && member.label !== record.assignee);
  editor.querySelector('h2').textContent = assignmentLabel(record);
  editor.querySelector('#assignment-context').textContent = record.id + ' · ' + record.name + ' · ' +
    sites[record.site].name + ' · ' + (record.assignee ? 'Currently assigned to ' + record.assignee : 'Unassigned');
  assigneeId.replaceChildren(new Option('Choose staff member', ''), ...choices.map(member => new Option(member.label, member.id)));
  reason.value = status.textContent = '';
  cancel.onclick = () => editor.close();
  editor.oncancel = event => { if (fields.disabled) event.preventDefault(); };
  editor.onclose = () => { form.reset(); form.onsubmit = null; };
  form.onsubmit = async event => {
    event.preventDefault();
    if (fields.disabled) return;
    if (!reason.value.trim()) {
      status.textContent = 'Enter a reason for the assignment.';
      reason.focus();
      return;
    }
    const input = {shiftId:originalShift, version, assigneeId:assigneeId.value, reason:reason.value.trim()};
    fields.disabled = cancel.disabled = true;
    status.textContent = 'Saving assignment…';
    try {
      let message;
      try {
        const shift = await readShift(api + '/incidents/' + encodeURIComponent(record.id) + '/assign', {
          method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(input),
        });
        const updated = shift.incidents.find(row => row.id === record.id);
        const receipt = updated?.history[version];
        if (shift.shiftId !== originalShift || receipt?.kind !== 'assignment' ||
            receipt.assigneeId !== input.assigneeId || receipt.reason !== input.reason) throw new Error('Missing assignment');
        message = updated.assignee === receipt.to ? 'Assigned to ' + receipt.to + ' for this demo shift.' :
          'This assignment was recorded earlier. The case now has a different assignee.';
        applyShift(shift);
      } catch (error) {
        if (![403,404,409].includes(error.status)) throw error;
        applyShift(await readShift(api));
        message = 'Assignment unavailable. Check the current case and eligible staff before trying again.';
      }
      editor.close();
      render();
      if (dialog.open && dialog.dataset.record === record.id) {
        const index = incidents.findIndex(row => row.id === record.id);
        if (index < 0 || shiftId !== originalShift) { dialog.close(); return; }
        showDetails('incidents', index);
        document.querySelector('#action-status').textContent = message;
        dialog.querySelector('#assign-detail:not([hidden]), #acknowledge:not([hidden]), #follow-incident')?.focus();
      } else if (route === location.hash) {
        const receipt = content.querySelector('#priority-status');
        if (receipt) receipt.textContent = message;
        content.querySelector('#assign-case, #refresh-shift')?.focus();
      }
    } catch {
      status.textContent = 'Save could not be confirmed. Retry with the same details or refresh the shift.';
    } finally {
      fields.disabled = cancel.disabled = false;
    }
  };
  editor.showModal();
}

function editPriority(record) {
  const editor = document.querySelector('#priority-editor');
  const form = editor.querySelector('form');
  const controls = form.querySelector('fieldset');
  const cancel = editor.querySelector('#cancel-priority');
  const status = form.querySelector('[role=status]');
  const version = record.history.length;
  const originalShift = shiftId;
  editor.querySelector('#priority-context').textContent = record.id + ' · ' + record.name + ' · Current priority ' + record.priority;
  form.elements.priority.replaceChildren(new Option('Choose a priority', ''),
    ...['High', 'Medium', 'Low'].filter(level => level !== record.priority).map(level => new Option(level, level)));
  form.elements.reason.replaceChildren(new Option('Choose a reason', ''), ...priorityReasons.map(reason => new Option(reason, reason)));
  status.textContent = '';
  cancel.onclick = () => editor.close();
  editor.oncancel = event => { if (controls.disabled) event.preventDefault(); };
  form.onsubmit = async event => {
    event.preventDefault();
    if (controls.disabled) return;
    const input = { ...Object.fromEntries(new FormData(form)), version, shiftId: originalShift };
    controls.disabled = cancel.disabled = true;
    status.textContent = 'Saving…';
    try {
      let message = 'Priority change recorded for this demo shift.';
      try {
        applyShift(await readShift(api + '/incidents/' + encodeURIComponent(record.id) + '/priority', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input),
        }));
      } catch (error) {
        if (error.status !== 409 && error.status !== 404) throw error;
        applyShift(await readShift(api));
        message = 'The case changed. Check its current details before changing priority.';
      }
      editor.close();
      render();
      const receipt = content.querySelector('#priority-status');
      if (receipt) receipt.textContent = message;
      content.querySelector('#change-priority, #refresh-shift')?.focus();
    } catch {
      status.textContent = 'Save could not be confirmed. Retry with the same details or refresh the shift.';
    } finally {
      controls.disabled = cancel.disabled = false;
    }
  };
  editor.showModal();
}
function detailAction(group, record) {
  if (!api || !record.id) return null;
  if (group === 'incidents') {
    if (reviewOutcomes && record.state === 'Assigned') return startReview;
    if (reviewOutcomes && record.state === 'In review') return completeReview;
    return incidentActions.get(record.state);
  }
  if (record.scanRequired) return null;
  if (record.state === 'Scheduled') return { route: 'start', label: 'Start demo patrol' };
  if (record.state === 'In progress' && Number.isSafeInteger(record.completed) && record.completed < record.total) {
    const number = record.completed + 1;
    return { route: 'checkpoints/' + number, label: 'Record demo checkpoint ' + number };
  }
  return null;
}
const primaryButton = dialog.querySelector('#acknowledge');
const assignButton = dialog.querySelector('#assign-detail');
const reviewButton = dialog.querySelector('#start-review');
const outcomeField = dialog.querySelector('#review-outcome');
function showDetails(group, i) {
  const record = ({sites,incidents,patrols})[group][i];
  const facts = group === 'incidents' ? [['Reference',record.id],['Site',sites[record.site].name],['Priority',record.priority],['Status',record.state],['Logged',record.time+' SAST']] :
    [['Site',sites[record.site].name],['Checkpoints',record.progress],['Status',record.state],['Due',record.time+' SAST']];
  if (group === 'incidents' && incidentStaff) facts.push(['Assignee', record.assignee || 'Unassigned']);
  assignButton.hidden = !(group === 'incidents' && canAssign(record));
  assignButton.disabled = false;
  assignButton.textContent = assignmentLabel(record);
  assignButton.onclick = () => editAssignment(record);
  document.querySelector('#detail-type').textContent = ({sites:'SITE',incidents:'INCIDENT',patrols:'PATROL'})[group];
  document.querySelector('#detail-title').textContent = record.name;
  document.querySelector('#detail-body').innerHTML = '<dl>' + facts.map(([key,value])=>'<dt>'+key+'</dt><dd>'+escapeText(value)+'</dd>').join('') + '</dl>' +
    (group === 'incidents' ? (incidentStaff && record.state === 'Open' ?
      '<p class="meta">Acknowledge this incident to assign it to site staff.</p>' : '') + incidentHistory(record) +
      (location.hash.startsWith('#incidents/') ? '' : incidentLink(record.id, 'Open incident case')) + evidenceLink(record) : record.total ?
      '<progress class="patrol-progress" aria-label="Completed checkpoints" value="' + Number(record.completed) +
      '" max="' + Number(record.total) + '"></progress>' +
      (record.routeVersion?'<p class="meta">Patrol follows route v'+Number(record.routeVersion)+'</p>':'') +
      (record.scanRequired?(runDemo?'<a class="case-link" href="#runs">Patrol execution →</a>':
        '<a class="case-link" href="#scans">Checkpoint scanner →</a>'):'') : '');
  if(record.scanRequired) dialog.querySelector('a.case-link').onclick=()=>{
    const role=scanActors.find(a=>a.id===attendanceProfile)?.role??'guard';
    attendanceProfile=scanActors.find(a=>a.role===role && a.site===record.site+1)?.id;
  };
  const next = detailAction(group, record);
  primaryButton.hidden = !next;
  if (next) primaryButton.textContent = next.label;
  reviewButton.hidden = !(reviewOutcomes && next?.route === 'resolve');
  dialog.querySelector('#review-fields').hidden = next !== completeReview;
  outcomeField.replaceChildren();
  if (next === completeReview) {
    outcomeField.replaceChildren(new Option('Choose an outcome', ''), ...reviewOutcomes.map(value => new Option(value, value)));
  }
  outcomeField.disabled = next !== completeReview;
  primaryButton.disabled = reviewButton.disabled = false;
  dialog.dataset.group = group;
  dialog.dataset.record = record.id ?? '';
  updateFollowButton();
}
const followButton = document.querySelector('#follow-incident');
function updateFollowButton() {
  const record = incidents.find(row => row.id === dialog.dataset.record);
  followButton.hidden = !api || dialog.dataset.group !== 'incidents' || !record;
  if (followButton.hidden) return;
  const followed = isFollowed(record);
  followButton.disabled = followed === null;
  followButton.textContent = followed === null ? 'Following unavailable' : followed ? 'Unfollow incident' : 'Follow incident';
}
followButton.addEventListener('click', () => {
  const record = incidents.find(row => row.id === dialog.dataset.record);
  if (!record || dialog.dataset.group !== 'incidents') return;
  const status = document.querySelector('#action-status');
  try {
    const key = followKey(record);
    if (localStorage.getItem(key) === '1') {
      localStorage.removeItem(key);
      status.textContent = 'Removed from Following.';
    } else {
      localStorage.setItem(key, '1');
      status.textContent = 'Following this incident in this browser.';
    }
  } catch {
    status.textContent = 'Could not update Following. Check browser storage and try again.';
  }
  updateFollowButton();
  if (document.body.dataset.view === 'board') renderIncidentBoard();
});
content.addEventListener('click', event => {
  if (event.target.closest('#review-briefing') && !handover?.siteBriefings) { reviewBriefing(); return; }
  if (event.target.closest('#save-handover')) { saveHandover(); return; }
  if (event.target.closest('#retry, #refresh-shift')) { loadShift(); return; }
  const button = event.target.closest('button[data-group]');
  if (!button) return;
  const i = Number(button.dataset.index), group = button.dataset.group;
  if (group === 'sites') {
    location.hash = 'sites/' + (i + 1);
    return;
  }
  showDetails(group, i);
  document.querySelector('#action-status').textContent = '';
  dialog.showModal();
});

async function readShift(url, options) {
  const response = await fetch(url, { ...options, cache: 'no-store', signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw Object.assign(new Error('Shift request failed'), {status: response.status});
  const shift = await response.json();
  const hasText = (row, fields) => row && fields.every(key => typeof row[key] === 'string');
  const position = n => Number.isFinite(n) && n >= 0 && n <= 100;
  const atSite = row => Number.isInteger(row.site) && row.site >= 0 && row.site < shift.sites.length;
  if (!Array.isArray(shift.incidentTypes) || !shift.incidentTypes.every(type => typeof type === 'string') ||
      !Array.isArray(shift.sites) || !Array.isArray(shift.incidents) || !Array.isArray(shift.patrols)
      || !shift.sites.every(s => hasText(s, ['name','area']) && position(s.x) && position(s.y) && Number.isSafeInteger(s.guards) && s.guards >= 0)
      || !shift.incidents.every(r => hasText(r, ['id','name','priority','state','time']) && atSite(r) &&
        (r.loggedAt === undefined || (typeof r.loggedAt === 'string' && Number.isFinite(Date.parse(r.loggedAt)))) &&
        (r.assignee === undefined || typeof r.assignee === 'string') &&
        Array.isArray(r.history) && r.history.every(e => hasText(e, ['at']) && Number.isFinite(Date.parse(e.at)) &&
          (e.kind === 'assignment' ? hasText(e,['assigneeId','to','actor','reason','state']) && (e.from === null || typeof e.from === 'string') :
           e.kind === 'followup' ? validTaskEvent(e) : e.kind === 'priority' ? hasText(e, ['from','to','reason']) : hasText(e, ['state']) &&
            (e.outcome === undefined || (e.state === 'Resolved' && typeof e.outcome === 'string')))))
      || (shift.reviewOutcomes !== undefined && (!Array.isArray(shift.reviewOutcomes) || !shift.reviewOutcomes.length ||
        !shift.reviewOutcomes.every(value => typeof value === 'string' && value.trim()) || typeof shift.shiftId !== 'string'))
      || (shift.followUpOwners !== undefined && (!Array.isArray(shift.followUpOwners) || !shift.followUpOwners.length ||
        !shift.followUpOwners.every(value => typeof value === 'string' && value.trim()) || typeof shift.shiftId !== 'string'))
      || (shift.priorityReasons !== undefined && (!Array.isArray(shift.priorityReasons) ||
        !shift.priorityReasons.every(reason => typeof reason === 'string') || typeof shift.shiftId !== 'string'))
      || !shift.patrols.every(p => hasText(p, ['name','progress','time','state']) && atSite(p))) throw new Error('Invalid shift');
  if (shift.investigationActors !== undefined && (!Array.isArray(shift.investigationActors) ||
      !shift.investigationActors.some(member => member.id === 'manager-01') ||
      !shift.investigationActors.every(member => hasText(member,['id','label']) && Array.isArray(member.sites) &&
        member.sites.every(site => atSite({site}))))) throw new Error('Invalid investigation profiles');
  if (shift.evidenceActors !== undefined && (!Array.isArray(shift.evidenceActors) || !shift.evidenceActors.length ||
      !shift.evidenceActors.every(member => hasText(member,['id','label']) && Array.isArray(member.sites) &&
        member.sites.every(site => atSite({site})) && typeof member.canAdd === 'boolean' &&
        typeof member.canDownload === 'boolean'))) throw new Error('Invalid evidence profiles');
  if (shift.incidentStaff !== undefined && (typeof shift.shiftId !== 'string' || !Array.isArray(shift.incidentStaff) ||
      !shift.incidentStaff.every(member => hasText(member,['id','label']) && Array.isArray(member.sites) &&
        member.sites.every(site => atSite({site}))))) throw new Error('Invalid incident staff');
  if (shift.bookActors !== undefined && (typeof shift.shiftId !== 'string' ||
      !Array.isArray(shift.bookActors) || !shift.bookActors.length ||
      !shift.bookActors.every(actor => hasText(actor,['id','label']) && typeof actor.canWrite === 'boolean' &&
        Array.isArray(actor.sites) && actor.sites.length && actor.sites.every(site => atSite({site}))))) {
    throw new Error('Invalid occurrence book profiles');
  }
  if (shift.handover !== undefined) {
    const {staff, alerts, records} = shift.handover ?? {};
    const validAck = ack => hasText(ack, ['actor','at','commandId','digest']) && staff.includes(ack.actor) &&
      Number.isFinite(Date.parse(ack.at)) && Number.isSafeInteger(ack.version);
    const itemFields = ['id','name','priority','state'];
    if (typeof shift.shiftId !== 'string' || !Array.isArray(staff) || staff.length < 2 ||
        !staff.every(actor => typeof actor === 'string' && actor.trim()) || new Set(staff).size !== staff.length ||
        !Array.isArray(alerts) || !alerts.every(row => hasText(row,itemFields) && atSite(row)) ||
        !Array.isArray(records) || !records.every(record => hasText(record,['note']) && validAck(record.outgoing) &&
          (!record.incoming || (validAck(record.incoming) && record.incoming.actor !== record.outgoing.actor &&
            record.incoming.digest === record.outgoing.digest)) &&
          Array.isArray(record.items) && record.items.every(row => hasText(row,[...itemFields,'site'])))) {
      throw new Error('Invalid demo handover');
    }
  }
  return shift;
}
function applyShift(shift) {
  if (shift.handover?.siteBriefings && shift.shiftId !== shiftId) {
    try {
      const saved = JSON.parse(sessionStorage.getItem('demo-book-scope'));
      const actor = [...shift.bookActors,...(shift.handover.relief??[])].find(row => row.id === saved?.bookActorId);
      if (actor && saved.shiftId === shift.shiftId) {
        bookActorId = actor.id;
        briefingScope = saved.briefingScope;
        if (actor.sites.includes(briefingScope)) bookSite = briefingScope;
      }
    } catch { /* Default to the first demo profile. */ }
  }
  ({ sites, incidents, patrols, incidentTypes, shiftId, priorityReasons, reviewOutcomes, followUpOwners, handover, bookActors, incidentStaff, evidenceActors } = shift);
  document.querySelector('a[data-view="occurrence-book"]').hidden = !bookActors;
  deskProfiles=shift.deskProfiles;
  custodyProfiles=shift.custodyProfiles;
  investigationProfiles=shift.investigationProfiles;
  if(deskProfiles && !document.querySelector('#desk-styles')) {
    const link=document.createElement('link');
    link.id='desk-styles';
    link.rel='stylesheet';
    link.href='./incident-desk.css';
    document.head.append(link);
  }
  document.querySelector('a[data-view="occurrence-book"]').toggleAttribute('data-duty',Boolean(shift.bookDemo));
  if(shift.handover?.relief && !document.querySelector('#handover-styles')) {
    const link=document.createElement('link');
    link.id='handover-styles';
    link.rel='stylesheet';
    link.href='./shift-handovers.css';
    document.head.append(link);
  }
  document.querySelector('a[data-view="follow-ups"]').hidden = !followUpOwners;
  investigationActors = shift.investigationActors;
  hasInvestigationReport = shift.hasInvestigationReport === true;
  sosEnabled = shift.sosDrill === true;
  sosProfiles=shift.sosProfiles;
  if(sosProfiles && !document.querySelector('.sos-shortcut')) {
    document.querySelector('.top').insertAdjacentHTML('beforeend','<a class="sos-shortcut" href="#sos">SOS drill</a>');
  }
  alertsEnabled = shift.alertQueue === true;
  alertProfiles = shift.alertProfiles;
  responsesEnabled = shift.responseDrill === true;
  responseProfiles = shift.responseProfiles;
  communicationActors = shift.communicationActors;
  streamProfiles = shift.streamProfiles;
  inspectionActors = shift.inspectionActors;
  visitorActors = shift.visitorActors;
  equipmentActors = shift.equipmentActors;
  fleetActors = shift.fleetActors;
  tripActors = shift.tripActors;
  leaveActors = shift.leaveActors;
  staffActors=shift.staffActors;
  certificationActors=shift.certificationActors;
  document.querySelector('a[data-view="certifications"]').hidden=!certificationActors;
  document.querySelector('a[data-view="staff"]').hidden=!staffActors;
  analyticsActors = shift.analyticsActors;
  analyticsWindow = shift.analyticsWindow;
  notificationActors = shift.notificationActors;
  document.querySelector('a[data-view="outbox"]').hidden = !notificationActors;
  qrActors = shift.qrActors;
  billingActors = shift.billingActors;
  subscriptionActors = shift.subscriptionActors;
  mapActors = shift.mapActors;
  offlineActors = shift.offlineActors;
  deviceActors = shift.deviceActors;
  privacyActors = shift.privacyActors;
  slaActors = shift.slaActors;
  readinessActors = shift.readinessActors;
  settingsActors = shift.settingsActors;
  customerActors = shift.customerActors;
  contractActors = shift.contractActors;
  postActors = shift.postActors;
  staffingActors = shift.staffingActors;
  scheduleActors = shift.scheduleActors;
  attendanceActors = shift.attendanceActors;
  correctionActors = shift.correctionActors;
  timesheetActors = shift.timesheetActors;
  routeActors = shift.routeActors;
  scanActors = shift.scanActors;
  runDemo=!!shift.runDemo;
  escalationDemo=!!shift.escalationDemo;
  document.querySelector('a[data-view="escalations"]').hidden=!escalationDemo;
  document.querySelector('a[data-view="runs"]').hidden=!runDemo;
  document.querySelector('a[data-view="scans"]').hidden=!scanActors || runDemo;
  document.querySelector('a[data-view="routes"]').hidden=!routeActors;
  document.querySelector('a[data-view="timesheets"]').hidden=!timesheetActors;
  document.querySelector('a[data-view="corrections"]').hidden=!correctionActors;
  document.querySelector('a[data-view="attendance"]').hidden=!attendanceActors;
  document.querySelector('a[data-view="schedule"]').hidden=!scheduleActors;
  document.querySelector('a[data-view="swaps"]').hidden=!scheduleActors;
  document.querySelector('a[data-view="staffing"]').hidden = !staffingActors;
  zoneActors=shift.zoneActors;
  document.querySelector('a[data-view="zones"]').hidden=!zoneActors;
  document.querySelector('a[data-view="posts"]').hidden = !postActors;
  document.querySelector('a[data-view="contracts"]').hidden = !contractActors;
  document.querySelector('a[data-view="customers"]').hidden = !customerActors;
  document.querySelector('a[data-view="settings"]').hidden = !settingsActors;
  document.querySelector('a[data-view="readiness"]').hidden = !readinessActors;
  document.querySelector('a[data-view="sla"]').hidden = !slaActors;
  document.querySelector('a[data-view="privacy"]').hidden = !privacyActors;
  document.querySelector('a[data-view="offline"]').hidden = !offlineActors;
  document.querySelector('a[data-view="devices"]').hidden = !deviceActors;
  document.querySelector('a[data-view="maps"]').hidden = !mapActors;
  document.querySelector('a[data-view="subscriptions"]').hidden = !subscriptionActors;
  document.querySelector('a[data-view="billing"]').hidden = !billingActors;
  document.querySelector('a[data-view="qr"]').hidden = !qrActors;
  document.querySelector('a[data-view="notifications"]').hidden = !notificationActors;
  document.querySelector('a[data-view="analytics"]').hidden = !analyticsActors;
  document.querySelector('a[data-view="leave"]').hidden = !leaveActors;
  if (leaveActors && !document.querySelector('#leave-style')) {
    const link = document.createElement('link');
    link.id = 'leave-style';
    link.rel = 'stylesheet';
    link.href = './leave.css';
    document.head.append(link);
  }
  document.querySelector('a[data-view="trips"]').hidden = !tripActors;
  if (tripActors && !document.querySelector('#trips-style')) {
    const link = document.createElement('link');
    link.id = 'trips-style';
    link.rel = 'stylesheet';
    link.href = './trips.css';
    document.head.append(link);
  }
  document.querySelector('a[data-view="vehicles"]').hidden = !fleetActors;
  if (fleetActors && !document.querySelector('#fleet-style')) {
    const link = document.createElement('link');
    link.id = 'fleet-style';
    link.rel = 'stylesheet';
    link.href = './vehicles.css';
    document.head.append(link);
  }
  document.querySelector('a[data-view="equipment"]').hidden = !equipmentActors;
  if (equipmentActors && !document.querySelector('#equipment-style')) {
    const link = document.createElement('link');
    link.id = 'equipment-style';
    link.rel = 'stylesheet';
    link.href = './equipment.css';
    document.head.append(link);
  }
  document.querySelector('a[data-view="visitors"]').hidden = !visitorActors;
  if (visitorActors && !document.querySelector('#visitors-style')) {
    const link = document.createElement('link');
    link.id = 'visitors-style';
    link.rel = 'stylesheet';
    link.href = './visitors.css';
    document.head.append(link);
  }
  document.querySelector('a[data-view="inspections"]').hidden = !inspectionActors;
  if (inspectionActors && !document.querySelector('#inspections-style')) {
    const link = document.createElement('link');
    link.id = 'inspections-style';
    link.rel = 'stylesheet';
    link.href = './inspections.css';
    document.head.append(link);
  }
  document.querySelector('a[data-view="stream"]').hidden = !streamProfiles;
  if (streamProfiles && !document.querySelector('#stream-style')) {
    const link = document.createElement('link');
    link.id = 'stream-style';
    link.rel = 'stylesheet';
    link.href = './event-stream.css';
    document.head.append(link);
  }
  document.querySelector('a[data-view="communications"]').hidden = !communicationActors;
  if (communicationActors && !document.querySelector('#communications-style')) {
    const link = document.createElement('link');
    link.id = 'communications-style';
    link.rel = 'stylesheet';
    link.href = './communications.css';
    document.head.append(link);
  }
  document.querySelector('a[data-view="responses"]').hidden = !responsesEnabled;
  if (responsesEnabled && !document.querySelector('#response-style')) {
    const link = document.createElement('link');
    link.id = 'response-style';
    link.rel = 'stylesheet';
    link.href = './responses.css';
    document.head.append(link);
  }
  document.querySelector('a[data-view="alerts"]').hidden = !alertsEnabled;
  if (alertsEnabled && !document.querySelector('#alert-style')) {
    const link = document.createElement('link');
    link.id = 'alert-style';
    link.rel = 'stylesheet';
    link.href = './alerts.css';
    document.head.append(link);
  }
  document.querySelector('a[data-view="sos"]').hidden = !sosEnabled;
  if (sosEnabled && !document.querySelector('#drill-style')) {
    const link = document.createElement('link');
    link.id = 'drill-style';
    link.rel = 'stylesheet';
    link.href = './sos.css';
    document.head.append(link);
  }
  document.querySelector('a[data-view="investigations"]').hidden = !investigationActors;
}
async function loadShift() {
  loadState = 'loading';
  render();
  try {
    applyShift(await readShift(api));
    loadState = 'ready';
  } catch { loadState = 'error'; }
  render();
}
async function saveDetailAction(event) {
  const {group, record: id} = dialog.dataset;
  const button = event.currentTarget;
  const records = () => group === 'incidents' ? incidents : patrols;
  const record = records().find(row => row.id === id);
  if (!api || !record || !dialog.open || button.hidden || button.disabled) return;
  const action = button === reviewButton ? startReview : detailAction(group, record);
  if (!action || (action === completeReview && !outcomeField.reportValidity())) return;
  const options = {method: 'POST'};
  if (action === startReview || action === completeReview) {
    const change = {shiftId, version: record.history.length};
    if (action === completeReview) change.outcome = outcomeField.value;
    options.headers = {'Content-Type': 'application/json'};
    options.body = JSON.stringify(change);
  }
  primaryButton.disabled = reviewButton.disabled = outcomeField.disabled = assignButton.disabled = true;
  const status = document.querySelector('#action-status');
  status.textContent = 'Saving…';
  try {
    let message = 'Status saved for this local session.';
    try {
      applyShift(await readShift(api + '/' + group + '/' + encodeURIComponent(id) + '/' + action.route, options));
      if (action === completeReview) message = 'Review complete. Incident resolved for this local session.';
    } catch (error) {
      if (error.status !== 409) throw error;
      applyShift(await readShift(api));
      message = 'The shift changed. Its current status is shown.';
    }
    if (dialog.open && dialog.dataset.record === id && dialog.dataset.group === group) {
      const index = records().findIndex(r => r.id === id);
      if (index < 0) dialog.close();
      else {
        showDetails(group, index);
        status.textContent = message;
        if (!outcomeField.disabled) outcomeField.focus();
        else if (!assignButton.hidden) assignButton.focus();
        else if (group === 'incidents') dialog.querySelector('#close').focus();
      }
    }
    render();
  } catch {
    if (dialog.open && dialog.dataset.record === id && dialog.dataset.group === group) {
      status.textContent = 'Save could not be confirmed. Retry to check the current status.';
      primaryButton.disabled = reviewButton.disabled = assignButton.disabled = false;
      outcomeField.disabled = action !== completeReview;
    }
  }
}
primaryButton.addEventListener('click', saveDetailAction);
reviewButton.addEventListener('click', saveDetailAction);
document.querySelector('#close').addEventListener('click',()=>dialog.close());
dialog.addEventListener('click', event => {
  if (event.target.closest('a.case-link') && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) dialog.close();
});
const intake = document.querySelector('#intake');
const form = document.querySelector('#intake-form');
const fields = form.querySelector('fieldset');
const intakeStatus = document.querySelector('#intake-status');
let draftKey;
document.querySelector('#new-incident').addEventListener('click', () => {
  if(deskProfiles) {
    if(content.querySelector('[data-site-summary]')) rememberOverviewDesk();
    location.hash='incidents/new';
    return;
  }
  form.reset();
  form.elements.site.replaceChildren(new Option('Choose a site', ''), ...sites.map((site, i) => new Option(site.name, String(i))));
  const siteIndex = routedSite();
  if (siteIndex !== null) form.elements.site.value = String(siteIndex);
  form.elements.namedItem('name').replaceChildren(new Option('Choose an incident type', ''), ...incidentTypes.map(type => new Option(type, type)));
  draftKey = crypto.randomUUID();
  intakeStatus.textContent = '';
  intake.showModal();
});
form.addEventListener('change', () => { draftKey = crypto.randomUUID(); });
const closeIntake = document.querySelector('#cancel-intake');
closeIntake.addEventListener('click', () => intake.close());
intake.addEventListener('cancel', event => { if (fields.disabled) event.preventDefault(); });
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (fields.disabled) return;
  const input = Object.fromEntries(new FormData(form));
  input.site = Number(input.site);
  fields.disabled = closeIntake.disabled = true;
  intakeStatus.textContent = 'Saving…';
  try {
    const shift = await readShift(api + '/incidents', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': draftKey }, body: JSON.stringify(input),
    });
    const index = shift.incidents.findIndex(row => row.id === shift.createdIncidentId);
    if (index < 0) throw new Error('Missing incident');
    applyShift(shift);
    render();
    intake.close();
    showDetails('incidents', index);
    document.querySelector('#action-status').textContent = 'Incident logged · ' + shift.createdIncidentId;
    dialog.showModal();
  } catch (error) {
    intakeStatus.textContent = error.status === 409 ? 'The demo could not accept this submission.' :
      'Save could not be confirmed. Retry with the same details.';
  } finally {
    fields.disabled = closeIntake.disabled = false;
  }
});
window.addEventListener('hashchange',event => {
  window.scrollTo(0,0);
  // The live queue can see an incident created after this tab loaded its shift.
  if (api && ['#scans','#runs','#escalations'].includes(new URL(event.oldURL).hash.split('/')[0])) loadShift();
  else if (api && alertsEnabled && new URL(event.oldURL).hash === '#alerts' &&
      location.hash.startsWith('#incidents/')) loadShift();
  else render();
});
window.addEventListener('resize',drawMap);
if (api) {
  document.querySelector('.date').lastChild.textContent = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Johannesburg', dateStyle: 'medium',
  }).format(new Date());
  document.querySelector('.preview').lastChild.textContent = 'Local API · demo';
  loadShift();
} else render();

// Bind the busy indicator to the module's real loading and write messages.
function updateProgress(el){
  if(!el?.matches?.('[role="status"],[aria-live="polite"],.preview'))return;
  const active=/^(?:MariaDB · )?(?:Loading|Saving|Checking|Submitting|Recovering|Refreshing|Sending|Updating|Starting)(?:…|\.{3}| [^.!?]{1,80}(?:…|\.{3})|$)/i.test(el.textContent.trim());
  el.classList.toggle('show-progress',active);
}
const busyNodes='[role="status"],[aria-live="polite"],.preview';
new MutationObserver(entries=>{
  for(const e of entries){
    updateProgress(e.target.nodeType===3?e.target.parentElement:e.target);
    for(const node of e.addedNodes)if(node.nodeType===1){
      updateProgress(node);node.querySelectorAll(busyNodes).forEach(updateProgress);
    }
  }
}).observe(document.body,{subtree:true,childList:true,characterData:true});
document.querySelectorAll(busyNodes).forEach(updateProgress);
