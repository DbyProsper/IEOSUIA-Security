// SEC-029 · One fictional post in a local, isolated training shift.
const titles = {raise:'Drill received',acknowledge:'Operator acknowledged',escalate:'Escalated to supervisor',resolve:'Drill resolved'};
const storageKey = 'operations.sos.pending.v1';
let pending;

export function mountDrill(root,{api,shiftId,escapeText:esc,badge,snapshotDate,icon}) {
  const stamp = time => esc(snapshotDate.format(new Date(time))) + ' SAST';
  const byId = id => root.querySelector('#drill-' + id);
  let offline = false, busy = false, disposed = false, data, synced, interval, stale = false;
  let storage = true, polling = false, generation = 0;
  try {
    const stored = JSON.parse(sessionStorage.getItem(storageKey));
    if (stored?.body?.shiftId === shiftId && stored.body.action === 'raise' && stored.key) pending = stored;
  } catch { storage = false; }
  if (pending?.body.shiftId !== shiftId) pending = null;
  let actor = pending?.actor ?? 'guard-01';
  function remember(command) {
    pending = command;
    try {
      if (command?.body.action === 'raise') sessionStorage.setItem(storageKey,JSON.stringify(command));
      else sessionStorage.removeItem(storageKey);
    } catch { storage = false; }
  }

  root.innerHTML = `<div class="drill-banner">${icon('alert')}<div><strong>Training only</strong>
    <p>Fictional location. No emergency call, message or dispatch. Data resets when the preview stops.</p></div></div>
    <div class="drill-tools"><label>Demo user<select id="drill-user" disabled></select></label>
    <label class="drill-switch"><input id="drill-offline" type="checkbox" disabled> Simulate offline</label>
    <button class="filter" id="drill-refresh">Refresh drill</button></div>
    <div id="drill-notice" role="status"></div><div id="drill-view"></div>`;
  const user = byId('user'), toggle = byId('offline'), refresh = byId('refresh');
  const notice = byId('notice'), view = byId('view');

  function controls() {
    user.disabled = !data || busy || offline || Boolean(pending) || stale;
    toggle.disabled = !data || busy || actor !== 'guard-01' || stale;
    refresh.disabled = busy || offline;
    for (const b of view.querySelectorAll('button,select')) b.disabled = busy || stale || Boolean(pending);
    const retry = byId('retry');
    if (retry) retry.disabled = offline || busy;
  }
  function message(text = '') {
    const fallback = offline || stale || pending;
    notice.innerHTML = `${text ? '<p>' + esc(text) + '</p>' : ''}
      ${fallback ? `<div class="drill-alert" role="alert">
        <strong>${offline ? 'Offline simulation' : 'Connection or action unconfirmed'}</strong>
        <p>${pending ? 'No confirmed receipt for this action. ' : ''}Do not rely on this demo for help.
        In an emergency, use your site’s approved backup channel.</p>
        ${pending?.body.action === 'raise' ? `<p>Created ${stamp(pending.body.value)} · ${storage ? 'Saved in this tab' : 'In memory only'}.
          ${offline ? 'Turn off Simulate offline to retry.' : 'Retry uses the original request ID.'}</p>` : ''}
        ${pending ? '<button class="filter" id="drill-retry">Retry same action</button>' : ''}
      </div>` : ''}`;
    if (pending) byId('retry').onclick = () => send(pending);
    controls();
  }
  function history(row) {
    return `<ol class="drill-events">
      <li><strong>Created on device</strong><p>${esc(data.guard)} · ${stamp(row.createdAt)}</p></li>
      ${row.events.map(e => `<li><strong>${esc(titles[e.action])}</strong><p>${esc(e.actor)} · ${stamp(e.at)}</p>
        ${e.reason ? '<p>' + esc(e.reason) + '</p>' : ''}</li>`).join('')}</ol>`;
  }
  function action(row) {
    const button = (op,label) => `<button class="primary-action" data-op="${op}">${label}</button>`;
    if (!row || row.outcome) return actor === 'guard-01' ?
      `<button class="drill-raise" data-op="raise">${icon('alert')} Start SOS drill</button>
       <p>Creates one simulated signal at the assigned demo post.</p>` : '<p>Switch to Guard 01 to start a drill.</p>';
    if (!row.acknowledgedAt) return actor === 'operator-01' ? button('acknowledge','Acknowledge drill') :
      '<p>Switch to Operator 01 to acknowledge the drill.' + (row.escalatedAt ? ' Acknowledgement is still required.' : '') + '</p>';
    if (!row.escalatedAt) return actor === 'operator-01' ? button('escalate','Escalate to supervisor') :
      '<p>Switch to Operator 01 to escalate this drill.</p>';
    if (actor !== 'supervisor-01') return '<p>Switch to Supervisor 01 to review and resolve the drill.</p>';
    return `<form><label>Outcome<select required><option value="">Choose an outcome</option>
      ${data.outcomes.map(o => `<option>${esc(o)}</option>`).join('')}</select></label>
      <button class="primary-action" type="submit">Resolve drill</button></form>`;
  }
  function tick() {
    if (disposed || !data || !root.isConnected) return;
    const counter = byId('countdown');
    const elapsed = performance.now() - synced;
    if (counter) {
      const left = Math.ceil((Date.parse(data.drill.deadline) - Date.parse(data.now) - elapsed)/1000);
      counter.textContent = stale || offline ? 'Last known status' : left > 0 ? left + 's to acknowledge' : 'Checking escalation…';
      if (left <= 0 && !busy && !offline && !stale && !pending && !polling) send(null,true);
    }
    if (!busy && !offline && !stale && !pending && !polling && elapsed > 4000) send(null,true);
  }
  function render() {
    const row = data.drill;
    const unconfirmed = pending?.body.action === 'raise' && (!row || row.outcome);
    const state = unconfirmed ? 'Unconfirmed' : row?.state ?? 'Ready';
    const awaiting = row && !row.acknowledgedAt && !row.escalatedAt;
    user.replaceChildren(...data.profiles.map(p => new Option(p.label,p.id)));
    user.value = actor;
    view.innerHTML = `<div class="drill-grid"><div>
      <section class="panel drill-card"><div class="drill-heading"><h2>${row && !unconfirmed ? esc(row.id) : 'Guard drill'}</h2>
      ${badge(state,state === 'Escalated' ? 'high' : awaiting || unconfirmed ? 'warn' : '')}</div>
      <h3>${esc(data.site)}</h3><p>${esc(data.post)} · ${esc(data.guard)} on duty</p>
      <div class="drill-stage">${unconfirmed ? 'Waiting for a receipt' : awaiting ? '<strong id="drill-countdown"></strong>' :
        row?.outcome ? esc(row.outcome) : row?.escalatedAt ? 'Supervisor review requested' :
        row?.acknowledgedAt ? 'Acknowledged by Operator 01' : 'No active signal'}</div>
      ${unconfirmed ? '<p>The countdown starts when the local server receives the drill. Retry the same action to confirm delivery.</p>' : action(row)}</section>
      <section class="panel drill-policy"><h2>Demo escalation policy</h2>
      <p>The operator has ${data.timeoutSeconds} seconds from receipt to acknowledge. A missed deadline sends the drill to the supervisor view automatically.</p>
      <p>After acknowledgement, the operator can escalate manually. The supervisor records the outcome.</p></section>
      </div><div><section class="panel"><div class="panel-head"><h2>${unconfirmed && row ? 'Last resolved drill' : 'Drill timeline'}</h2>${row ? badge(row.id) : ''}</div>
      ${row ? history(row) : '<p class="empty-list">Receipt, acknowledgement and escalation will appear here.</p>'}</section>
      ${data.previous.length ? `<section class="panel drill-past"><h2>Previous drills</h2>
      ${data.previous.map(item => `<details><summary>${esc(item.id)} · ${esc(item.outcome)}</summary>${history(item)}</details>`).join('')}</section>` : ''}
      </div></div>`;
    for (const b of view.querySelectorAll('[data-op]')) b.onclick = () => command(b.dataset.op);
    const form = view.querySelector('form');
    if (form) form.onsubmit = e => { e.preventDefault(); command('resolve',form.querySelector('select').value); };
    tick();
  }
  function command(action,value = '') {
    if (busy || pending || stale) return;
    const body = {shiftId,id:data.drill?.id ?? '',version:data.drill?.version ?? 0,action,
      value:action === 'raise' ? new Date().toISOString() : value};
    remember({body,key:crypto.randomUUID(),actor});
    if (offline) { render(); message(); }
    else send(pending);
  }
  async function send(cmd = null,background = false) {
    if (disposed || busy || offline) return;
    const ticket = ++generation;
    polling = background;
    busy = !background;
    if (!background) controls();
    try {
      const res = await fetch(api + '/sos-drill',{cache:'no-store',signal:AbortSignal.timeout(4500),
        method:cmd ? 'POST' : 'GET',headers:{'X-Demo-Actor':actor,...(cmd ?
          {'Content-Type':'application/json','Idempotency-Key':cmd.key} : {})},
        body:cmd && JSON.stringify(cmd.body)});
      if (disposed || ticket !== generation) return;
      if (cmd && [400,403,409].includes(res.status)) {
        remember(null);
        stale = true;
        view.replaceChildren();
        message('The drill action was rejected. Refresh the current shift before continuing.');
        return;
      }
      if (!res.ok) throw new Error();
      const response = await res.json();
      if (disposed || ticket !== generation) return;
      if (response.actor !== actor || response.shiftId !== shiftId || (cmd && !response.receiptId)) throw new Error();
      const changed = !data || response.drill?.id !== data.drill?.id || response.drill?.version !== data.drill?.version;
      if (cmd) remember(null);
      data = response;
      synced = performance.now();
      stale = false;
      if (changed || !background) {
        render();
        message(cmd ? titles[cmd.body.action] + ' · ' + response.receiptId : '');
      }
    } catch {
      if (disposed || ticket !== generation) return;
      stale = true;
      if (data && pending?.body.action === 'raise') render();
      message('Could not confirm the current drill. Refresh after reconnecting.');
    } finally {
      if (!disposed && ticket === generation) {
        busy = polling = false;
        controls();
      }
    }
  }
  user.onchange = () => {
    actor = user.value;
    view.replaceChildren();
    send();
  };
  toggle.onchange = () => {
    generation++;
    polling = false;
    offline = toggle.checked;
    message();
    if (!offline && !pending) send();
  };
  refresh.onclick = () => send();
  send();
  interval = setInterval(tick,500);
  return () => { disposed = true; clearInterval(interval); };
}
