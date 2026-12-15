const stages = {REQUESTED:'Requested',ACCEPTED:'Accepted',EN_ROUTE:'En route',ON_SCENE:'On scene',RESOLVED:'Resolved',CANCELLED:'Cancelled'};
const actions = {accept:'Accept request',depart:'Mark en route',arrive:'Mark on scene',resolve:'Resolve response'};
const date = new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Johannesburg',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',second:'2-digit'});

export function mountResponses(root,{api,shiftId,sites,escapeText:esc,badge,icon,drawMap}) {
  const [,requested,initial] = location.hash.split('/');
  let actor = ['operator-01','operator-02','supervisor-01'].includes(initial) ? initial : 'operator-01';
  let selected = requested, data, pending, disposed = false, busy = false, paused = false, polling = false, serial = 0;
  const byId = id => root.querySelector('#rd-' + id);
  const current = () => data?.rows.find(a => a.id === selected);
  const label = id => esc(data.people.find(p => p.id === id)?.label ?? 'Unassigned');
  const stateOf = row => stages[row.state] ?? 'Ready to assign';
  root.innerHTML = `<div class="rd-tools">
    <label>Demo user<select id="rd-user" disabled></select></label>
    <label>Alert<select id="rd-alert" disabled></select></label>
    <button id="rd-refresh">Refresh</button></div>
    <div class="rd-info">${icon('shield')} Training only · No calls, messages or location tracking.
      <a class="case-link" href="#alerts">Alert queue →</a></div>
    <div id="rd-feedback" role="status"></div>
    <div id="rd-board">Loading drill…</div>
    <dialog aria-labelledby="rd-title"><h2 id="rd-title">Assign demo responder</h2>
      <p id="rd-context"></p><label>Available responder<select id="rd-target" autofocus></select></label>
      <p>Only available responders in this region are listed. This request stays on this PC.</p>
      <div class="rd-buttons"><button id="rd-back">Back</button><button id="rd-submit" class="primary-action">Confirm assignment</button></div>
    </dialog>`;
  const user = byId('user'), picker = byId('alert'), refresh = byId('refresh'), board = byId('board');
  const feedback = byId('feedback'), dialog = root.querySelector('dialog'), target = byId('target');
  function controls() {
    user.disabled = !data || busy || !!pending;
    picker.disabled = user.disabled || data.actor !== actor || !data.rows.length;
    refresh.disabled = busy;
    refresh.textContent = pending && !busy ? 'Retry same request' : 'Refresh';
    board.querySelectorAll('button').forEach(b => b.disabled = paused || busy || !!pending);
  }
  function render() {
    const row = current();
    if (!row) {
      board.innerHTML = `<div class="panel rd-empty"><h2>${actor.startsWith('responder') ?
        'No responses assigned to you' : 'No acknowledged alerts'}</h2><p>${actor.startsWith('responder') ?
        'Choose a demo operator to assign a request.' : 'Claim and acknowledge an alert in the queue to start a drill.'}</p></div>`;
      return;
    }
    const site = sites[row.site];
    const history = [...row.history].reverse().map(e =>
      `<li><strong>${stages[e.state]}</strong> · ${label(e.actor)}
        <small>${esc(e.reference)} · ${esc(date.format(new Date(e.at)))} SAST</small>
        ${e.state === 'REQUESTED' ? '<small>Assigned to ' + label(e.responder) + '</small>' : ''}</li>`).join('');
    let prompt = '', button = '';
    if (row.next) {
      button = `<button class="primary-action" data-action="${row.next}">${actions[row.next]}</button>`;
      prompt = row.state === 'ON_SCENE' ? 'On scene. Only resolution is available now.' : 'Update your simulated status.';
    } else if (row.active) {
      prompt = 'Choose ' + label(row.responder) + ' under Demo user to continue.';
      if (row.cancel) button = '<button data-action="cancel">Cancel response</button>';
    } else if (row.assign) {
      prompt = row.candidates.length ? 'Select an available responder for the ' + esc(row.region) + ' region.' : 'No responders available in this region.';
      if (row.candidates.length) button = '<button class="primary-action" data-action="assign">Assign demo responder</button>';
    } else if (row.state === 'RESOLVED' || row.alertState === 'Resolved') {
      prompt = 'Response closed. The alert and incident have separate histories.';
    } else {
      prompt = 'The current alert owner can assign a responder after acknowledgement.';
    }
    const steps = Object.keys(stages).slice(0,5);
    board.innerHTML = `<article class="panel rd-case">
      <div class="rd-summary"><div class="rd-ref">${badge(row.priority,['Critical','High'].includes(row.priority) ? 'high' : 'warn')}
        ${esc(row.id)} · ${esc(row.source)} · ${esc(row.region)} region</div>
        <h2>${esc(row.name)}</h2><p>${icon('sites')} ${esc(site.name)} · ${esc(row.alertState)} · ${label(row.owner)}</p>
      </div>
      <div class="rd-map" role="img" aria-label="Fictional site map for ${esc(site.name)}">
        <canvas aria-hidden="true"></canvas><span style="left:${site.x}%;top:${site.y}%">${icon('sites')}</span>
        <small>Demo site only</small></div>
      <div class="rd-meta"><div>Responder<strong>${label(row.responder)}</strong></div>
        <div>ETA<strong>Unavailable</strong><small>${esc(row.etaSource)}</small></div></div>
    </article>
    <section class="panel rd-status" aria-label="Response status">
      <div class="rd-ref">${icon('people')} RESPONSE STATUS</div>
      <h2 tabindex="-1" id="rd-state">${stateOf(row)}</h2>
      <ol class="rd-steps">${steps.map((s,i) =>
        `<li class="${i <= steps.indexOf(row.state) ? 'reached' : ''}" ${s === row.state ? 'aria-current="step"' : ''}>${stages[s]}</li>`).join('')}</ol>
      <div class="rd-action"><p>${prompt}</p>${button}</div>
      <div class="rd-history"><h3>Response history</h3>
      ${history ? '<ol class="rd-log">' + history + '</ol>' : '<p>Updates will appear here with the demo user and time.</p>'}</div>
    </section>`;
    drawMap();
    for (const b of board.querySelectorAll('button')) b.onclick = () => {
      if (paused || busy || pending) return;
      if (b.dataset.action === 'assign') {
        byId('context').textContent = row.id + ' · ' + site.name + ' · ' + row.region + ' region';
        target.replaceChildren(...row.candidates.map(id => new Option(label(id),id)));
        dialog.showModal();
      } else submit(row,b.dataset.action);
    };
  }
  function submit(row,action,target = '') {
    pending = {key:crypto.randomUUID(),body:{shiftId,alertId:row.id,alertVersion:row.alertVersion,version:row.version,action,target}};
    update();
  }
  byId('back').onclick = () => dialog.close();
  byId('submit').onclick = () => {
    dialog.close();
    submit(current(),'assign',target.value);
  };
  async function update(background = false) {
    if (disposed || busy) return;
    const ticket = ++serial, command = pending;
    busy = !background;
    polling = background;
    if (busy) controls();
    try {
      const res = await fetch(api + '/response-drill',{method:command ? 'POST' : 'GET',cache:'no-store',
        signal:AbortSignal.timeout(5000),headers:{'X-Demo-Actor':actor,...(command ?
          {'Content-Type':'application/json','Idempotency-Key':command.key} : {})},
        body:command ? JSON.stringify(command.body) : undefined});
      if (disposed || ticket !== serial || dialog.open) return;
      if (command && [400,403,409,413].includes(res.status)) {
        pending = null;
        paused = true;
        feedback.textContent = 'Request rejected. Refresh to review the current owner, availability and status.';
        return;
      }
      if (!res.ok) throw new Error();
      const next = await res.json();
      if (disposed || ticket !== serial || dialog.open) return;
      if (next.shiftId !== shiftId || next.actor !== actor || (command && next.receipt?.key !== command.key)) throw new Error();
      paused = false;
      pending = null;
      if (background && next.revision === data?.revision) return;
      const old = current();
      data = next;
      if (!user.options.length) {
        user.replaceChildren(...data.people.map(p => new Option(p.label,p.id)));
      }
      user.value = actor;
      if (!current()) selected = data.rows[0]?.id;
      picker.replaceChildren(...data.rows.map(r => new Option(r.id + ' · ' + sites[r.site].area + ' · ' + (r.state ? stateOf(r) : 'Ready'),r.id)));
      if (selected) picker.value = selected;
      const changed = JSON.stringify(old) !== JSON.stringify(current());
      if (!background || changed) {
        const hadFocus = board.contains(document.activeElement);
        render();
        if (command || hadFocus) byId('state')?.focus({preventScroll:true});
        feedback.textContent = command ? data.receipt.reference + ' · ' + stages[data.receipt.state] + ' recorded' :
          background ? 'Response board updated.' : '';
      }
    } catch {
      if (disposed || ticket !== serial || dialog.open) return;
      paused = true;
      feedback.textContent = command ? 'Confirmation unavailable. Retry the same request.' : 'Updates paused. Refresh or reload for a new shift.';
    } finally {
      if (!disposed && ticket === serial) {
        busy = polling = false;
        controls();
        if (userWasChanged) user.focus({preventScroll:true});
        userWasChanged = false;
      }
    }
  }
  picker.onchange = () => { selected = picker.value; render(); controls(); if (!paused) feedback.textContent = ''; };
  let userWasChanged = false;
  user.onchange = () => { userWasChanged = true; actor = user.value; board.replaceChildren(); picker.replaceChildren(); update(); };
  refresh.onclick = () => update();
  update();
  const timer = setInterval(() => {
    if (!busy && !paused && !pending && !polling && !dialog.open) update(true);
  },3000);
  return () => { disposed = true; clearInterval(timer); if (dialog.open) dialog.close(); };
}
