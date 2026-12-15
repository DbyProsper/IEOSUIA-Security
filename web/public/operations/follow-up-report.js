// SEC-028 · A read-only action register. Filters operate on one server snapshot.
const statuses = ['Overdue','Due today','Upcoming','Closed'];
const operations = {create:'Added',close:'Closed',reopen:'Reopened'};
const resolvedOpen = row => row.incidentState === 'Resolved' && row.status !== 'Closed';
const reopened = row => row.trail.at(-1).operation === 'reopen';
let selection;

export async function mountReport(root,ctx,actor,setActor) {
  const {api,shiftId,investigationActors,escapeText:esc,badge,metric,snapshotDate,formatDue,incidentLink} = ctx;
  const stamp = at => snapshotDate.format(new Date(at)) + ' SAST';
  const options = items => items.map(([value,label]) => `<option value="${esc(value)}">${esc(label)}</option>`).join('');
  const list = (rows,key,label) => options([['',label],...[...new Set(rows.map(r => r[key]))].sort().map(s => [s,s])]);
  const current = investigationActors.find(p => p.id === actor);
  root.classList.add('action-report');
  root.innerHTML = `<div class="inv-nav"><a href="#investigations">← Investigation queue</a>
    <a href="#follow-ups">Manage follow-ups →</a></div>
    <section class="panel ar-tools"><div class="panel-head"><div><h2>Action register</h2>
      <p class="meta">Loading current actions…</p></div>
      <div class="inv-line"><button class="filter" id="refresh-shift">Refresh report</button>
      <button class="primary-action" disabled id="ar-print">Print report</button></div></div>
      <div class="log-filters"><label>Demo user<select id="ar-user">${options(investigationActors.map(p => [p.id,p.label]))}</select></label>
      <label>Site<select id="ar-site"></select></label><label>Action owner<select id="ar-owner"></select></label>
      <label>Show<select id="ar-status">${options(['All actions','Open',...statuses,'Reopened','Open on resolved incidents'].map(s => [s,s]))}</select></label>
      <button id="ar-reset">Clear filters</button></div></section>
    <div class="ar-body"></div>`;
  const find = id => root.querySelector(id);
  const user = find('#ar-user'), site = find('#ar-site'), owner = find('#ar-owner'), status = find('#ar-status');
  const output = find('.ar-body'), print = find('#ar-print'), note = find('.ar-tools .meta');
  user.value = actor;
  user.onchange = () => {
    setActor(user.value);
    selection = null;
    // Detach the old view, including any in-flight response, before switching scope.
    const replacement = document.createElement('div');
    replacement.className = 'investigations';
    root.replaceWith(replacement);
    mountReport(replacement,ctx,user.value,setActor);
    replacement.querySelector('#ar-user')?.focus();
  };
  for (const field of [site,owner,status,find('#ar-reset')]) field.disabled = true;
  let snapshot;
  try {
    const res = await fetch(api + '/investigations/report',{headers:{'X-Demo-Actor':actor},
      cache:'no-store',signal:AbortSignal.timeout(8000)});
    if (!res.ok) throw new Error();
    snapshot = await res.json();
    if (snapshot.actor !== actor || snapshot.shiftId !== shiftId || !Number.isFinite(Date.parse(snapshot.at)) ||
        !Array.isArray(snapshot.rows) || !snapshot.rows.every(row => /^INC-\d+$/.test(row.id) &&
        statuses.includes(row.status) && Number.isFinite(Date.parse(row.due)) && Array.isArray(row.trail) &&
        row.trail.length && row.trail.every(e => Object.hasOwn(operations,e.operation) && Number.isFinite(Date.parse(e.at))))) throw new Error();
  } catch {
    note.textContent = 'No current snapshot';
    output.innerHTML = '<p role="alert">Report unavailable for this shift. Refresh the report to try again.</p>';
    return;
  }
  if (!root.isConnected) return;
  const {rows,at} = snapshot;
  const scope = actor === 'manager-01' ? 'All incidents' : 'Assigned investigations only';
  note.textContent = scope + ' · ' + stamp(at);
  site.innerHTML = list(rows,'site','All sites');
  owner.innerHTML = list(rows,'owner','All owners');
  if (selection?.actor === actor && selection.shiftId === shiftId) {
    for (const [field,key] of [[site,'site'],[owner,'owner'],[status,'status']]) {
      field.value = selection[key];
      if (field.selectedIndex < 0) field.selectedIndex = 0;
    }
  }

  function entry(row) {
    const last = row.trail.at(-1);
    const tone = {Overdue:'high','Due today':'warn',Upcoming:'neutral',Closed:''}[row.status];
    return `<li><div class="ar-row"><div>
        <p class="meta">${incidentLink(row.id)} · ${esc(row.actionId)} · ${esc(row.site)}</p>
        <h3>${esc(row.title)}</h3><p class="meta">${esc(row.name)} · ${esc(row.incidentState)}</p>
        ${resolvedOpen(row) ? '<p class="ar-warning">Action still open after incident resolution</p>' : ''}
      </div><div><strong>${esc(row.owner)}</strong><p>Due ${formatDue(row.due)}</p></div>
      <div>${badge(row.status,tone)} ${reopened(row) ? badge('Reopened','warn') : ''}
        <p class="meta">${esc(row.investigator)}${row.investigationState === 'Unassigned' ? '' : ' · ' + esc(row.investigationState)}</p>
        <a class="case-link" href="#investigations/${encodeURIComponent(row.id)}">View investigation →</a>
      </div></div>
      ${last.evidence ? `<p class="ar-note"><strong>Closure evidence</strong> ${esc(last.evidence)}</p>` : ''}
      ${last.reason ? `<p class="ar-note"><strong>Reason for reopening</strong> ${esc(last.reason)}</p>` : ''}
      <details><summary>Action history (${row.trail.length})</summary>
      <ol>${row.trail.map(event => `<li><strong>${operations[event.operation]}</strong> · ${esc(event.actor)} · ${stamp(event.at)}
        ${event.evidence || event.reason ? '<p>' + esc(event.evidence || event.reason) + '</p>' : ''}</li>`).join('')}</ol></details></li>`;
  }

  function update() {
    selection = {actor,shiftId,site:site.value,owner:owner.value,status:status.value};
    const matches = rows.filter(r => (!site.value || site.value === r.site) && (!owner.value || owner.value === r.owner) &&
      (status.value === 'All actions' || status.value === r.status ||
      (status.value === 'Open' && r.status !== 'Closed') || (status.value === 'Reopened' && reopened(r)) ||
      (status.value === 'Open on resolved incidents' && resolvedOpen(r))));
    const count = value => matches.filter(r => r.status === value).length;
    const closed = count('Closed');
    const printed = [current.label,scope,site.value || 'All sites',owner.value || 'All owners',status.value,stamp(at)].map(esc).join(' · ');
    output.innerHTML = `<p class="ar-print-scope">Demo shift · ${printed}</p>
      <div class="metrics">
      ${metric('Open actions',matches.length - closed,matches.filter(resolvedOpen).length + ' on resolved incidents','tasks')}
      ${metric('Due today',count('Due today'),'South African time','calendar')}
      ${metric('Overdue',count('Overdue'),'Past the due date','alert')}
      ${metric('Closed',closed,'With closure evidence','report')}</div>
      <section class="panel"><div class="panel-head"><h2>Follow-ups by due date</h2>
      <p class="meta" role="status">${matches.length} of ${rows.length} ${rows.length === 1 ? 'action' : 'actions'} · Open first</p></div>
      ${matches.length ? '<ul class="ar-list">' + matches.map(entry).join('') + '</ul>' :
        '<p class="empty-list">' + (rows.length ? 'No actions match these filters.' :
          actor === 'manager-01' ? 'No follow-ups yet. Add one from Manage follow-ups.' : 'No actions on your assigned investigations.') + '</p>'}</section>`;
    print.disabled = !matches.length;
  }
  for (const field of [site,owner,status,find('#ar-reset')]) field.disabled = false;
  site.onchange = owner.onchange = status.onchange = update;
  find('#ar-reset').onclick = () => {
    site.selectedIndex = owner.selectedIndex = status.selectedIndex = 0;
    update();
  };
  print.onclick = () => window.print();
  update();
}
