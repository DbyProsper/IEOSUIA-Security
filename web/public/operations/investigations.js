// SEC-028 · Demo profiles are selected explicitly. The desk still records follow-up events.
let actor = 'manager-01', filter = 'All cases';
const review = 'Awaiting review';
const steps = {assign:'Investigator assigned',submit:'Conclusion submitted',verify:'Verified and closed',
  return:'Returned for changes',reopen:'Investigation reopened'};

export async function mountInvestigations(root, ctx) {
  const {id,api,readShift,applyShift,incidentLink,evidenceLink,escapeText:esc,badge,tasksFor,
    taskList,bindTasks,actionsLocked,snapshotDate,todaySAST,formatDue} = ctx;
  const url = id ? api + '/incidents/' + encodeURIComponent(id) + '/investigation' : api;
  const read = () => readShift(url,{headers:{'X-Demo-Actor':actor}});
  let pending;
  const stateOf = row => row.investigation?.state ?? 'Unassigned';
  const stage = state => badge(state,state === 'Closed' ? '' : state === 'Unassigned' ? 'neutral' : 'warn');
  const back = '<a class="back-link" href="#investigations">← Investigation queue</a>';
  const reportLink = '<a href="#investigations/report">Follow-up report →</a>';
  if (id === 'report') {
    const {mountReport} = await import('./follow-up-report.js');
    if (root.isConnected) await mountReport(root,ctx,actor,value => { actor = value; });
    return;
  }
  const option = (value,name,selected) => `<option value="${esc(value)}"${selected ? ' selected' : ''}>${esc(name)}</option>`;

  function queue(shift, owner) {
    const cases = shift.incidents;
    const stages = ['All cases','Unassigned','In progress',review,'Closed'];
    root.innerHTML = `<section class="panel">
      <div class="panel-head"><h2>Investigation queue</h2><div class="inv-line"><a href="#follow-ups">All follow-ups →</a>
        ${shift.hasInvestigationReport ? reportLink : ''}</div></div>
      <div class="log-filters"><label>Investigation status<select>
        ${stages.map(s => option(s,s,s === filter)).join('')}</select></label>
        <button id="refresh-shift">Refresh shift</button></div>
      <p class="result-count"></p><div class="inv-rows"></div></section>`;
    const select = root.querySelector('select');
    function update() {
      filter = select.value;
      const rows = cases.filter(r => filter === 'All cases' || (filter === 'In progress' ?
        ['Assigned','Reopened','Returned'].includes(stateOf(r)) : filter === stateOf(r)));
      root.querySelector('.result-count').textContent = rows.length + ' of ' + cases.length + ' incidents · Demo shift';
      root.querySelector('.inv-rows').innerHTML = rows.map(row => {
        const tasks = tasksFor(row), open = tasks.filter(t => !t.closed);
        const due = open.map(task => task.event.due).sort()[0];
        const today = todaySAST();
        const progress = open.length ? open.length + (open.length === 1 ? ' open action' : ' open actions') :
          tasks.length ? 'Actions closed' : 'No actions';
        const deadline = !due ? '' : due < today ? 'Overdue · ' + formatDue(due) :
          due === today ? 'Due today' : 'Due ' + formatDue(due);
        return `<a href="#investigations/${encodeURIComponent(row.id)}">
          <div><span class="meta">${esc(row.id)} · ${esc(shift.sites[row.site].name)}</span>
          <h3>${esc(row.name)}</h3></div>
          <div>${stage(stateOf(row))}<p class="meta">${esc(owner(row))}</p></div>
          <div><strong>${progress}</strong><p class="meta${due && due < today ? ' inv-late' : ''}">${deadline}</p></div>
          <span class="inv-go">${row.investigation ? 'View' : 'Start'} →</span></a>`;
      }).join('') || '<p class="empty-list">No cases match this status.</p>';
    }
    select.onchange = update;
    update();
  }

  function history(events, name) {
    if (!events?.length) return '';
    return `<section class="panel inv-history"><div class="panel-head"><h2>Investigation history</h2>${badge(events.length)}</div>
      <ol>${events.slice().reverse().map(event => `<li>
        <strong>${esc(steps[event.operation])}</strong>
        <p class="meta">${esc(event.actor)} · ${esc(snapshotDate.format(new Date(event.at)))} SAST</p>
        ${event.operation === 'assign' ? '<p>Assigned to ' + esc(name(event.ownerId)) + '</p>' : ''}
        ${event.reason ? '<p>' + esc(event.reason) + '</p>' : ''}
        ${event.conclusion ? `<p>${esc(event.conclusion)}</p><details><summary>Actions at submission (${event.actions.length})</summary>
          ${event.actions.map(a => `<div><strong>${esc(a.title)}</strong><p class="meta">${esc(a.actionId)} · ${esc(a.owner)} · Due ${formatDue(a.due)}</p>
          <p>${esc(a.evidence)}</p></div>`).join('')}</details>` : ''}</li>`).join('')}</ol></section>`;
  }

  function formFor(row, events, profiles, tasks, owner) {
    const status = stateOf(row), manager = actor === 'manager-01';
    if (!events) return row.investigation ? '<p>Select the operations manager or the assigned supervisor to view this investigation.</p>' :
      '<p>Switch Demo user to Operations manager to start an investigation.</p>';
    const note = (label,placeholder) => `<label>${label}<textarea name="note" maxlength="500" rows="3" required placeholder="${placeholder}"></textarea></label>`;
    const button = (op,title) => `<button type="submit" class="primary-action" value="${op}">${title}</button>`;
    if (!row.investigation) return `<h3>Start investigation</h3>
      <p>Assign a supervisor to check the actions and submit a conclusion. The incident status stays separate.</p>
      <form><label>Investigator<select name="supervisor">${profiles.filter(p => p.id !== 'manager-01' && p.sites.includes(row.site))
        .map(p => option(p.id,p.label,false)).join('')}</select></label>${button('assign','Start investigation')}</form>`;
    if (status === 'Closed') return `<h3>Investigation closed</h3><p>The manager verified the submitted conclusion. Reopening keeps the earlier review.</p>
      ${manager ? '<form>' + note('Reason for reopening','Use fictional details only') + button('reopen','Reopen investigation') + '</form>' : ''}`;
    if (status === review) {
      const last = events.at(-1);
      const stale = last.caseVersion !== row.history.length;
      return `<h3>Conclusion for review</h3><blockquote>${esc(last.conclusion)}</blockquote>
        ${stale ? '<p>The incident changed after submission. Return it for another review.</p>' : ''}
        ${manager ? `${stale ? '' : `<form><label class="inv-confirm"><input type="checkbox" required> I reviewed the conclusion and closure evidence.</label>
          ${button('verify','Verify and close')}</form>`}
          <details${stale ? ' open' : ''}><summary>Return for changes</summary><form>${note('Reason for return','What needs another check?')}
          ${button('return','Return to investigator')}</form></details>` :
          '<p>Switch Demo user to Operations manager to review this conclusion.</p>'}`;
    }
    const open = tasks.filter(t => !t.closed).length;
    const reason = events.at(-1)?.reason;
    const next = !tasks.length ? 'Add a follow-up with an owner and due date.' :
      open ? 'Close each open action with evidence before submitting a conclusion.' :
      manager ? 'Switch Demo user to ' + esc(owner) + ' to submit the conclusion.' : '';
    return `<h3>Next step</h3>${reason ? '<blockquote>' + esc(reason) + '</blockquote>' : ''}
      ${next ? '<p>' + next + '</p>' : '<form>' + note('Investigation conclusion','Summarise the verified facts. Use fictional details only.') +
        button('submit','Submit for review') + '</form>'}`;
  }

  function show(shift, message = '') {
    if (!root.isConnected) return;
    const profiles = shift.investigationActors;
    const name = key => profiles.find(p => p.id === key)?.label ?? 'No investigator';
    const owner = r => name(r.investigation?.ownerId);
    const row = shift.incidents.find(r => r.id === id);
    const detail = shift.investigationDetail;
    if (id && (!row || detail?.id !== id || detail.actor !== actor ||
        (detail.events !== null && (!Array.isArray(detail.events) || detail.events.length !== (row.investigation?.version ?? 0))))) {
      throw new Error('Investigation mismatch');
    }
    applyShift(shift);
    if (!id) return queue(shift,owner);
    const tasks = tasksFor(row), closed = tasks.filter(t => t.closed).length;
    const locked = actionsLocked(row), allowed = detail.events !== null;
    root.innerHTML = `<div class="inv-nav">${back}${shift.hasInvestigationReport ? reportLink : ''}</div><section class="panel inv-heading"><div class="panel-head">
      <div><p class="meta">${incidentLink(row.id)} · ${esc(shift.sites[row.site].name)} · Incident ${esc(row.state)}</p>
      <h2>${esc(row.name)}</h2><div class="inv-line">${stage(stateOf(row))} ${esc(owner(row))} ${evidenceLink(row)}</div></div>
      <div class="inv-line"><label>Demo user<select id="inv-user">${profiles.filter(p => p.sites.includes(row.site))
        .map(p => option(p.id,p.label,p.id === actor)).join('')}</select></label>
      <button id="refresh-shift" class="filter">Refresh shift</button></div></div></section>
      <p class="ev-status" role="status" id="inv-status">${esc(message)}</p>
      <div class="inv-columns"><div>
        <section class="panel inv-next">${formFor(row,detail.events,profiles,tasks,owner(row))}</section>
        ${allowed ? `<section class="panel tasks"><div class="panel-head"><div><h2>Case follow-ups</h2>
          <p class="meta">${tasks.length ? closed + ' of ' + tasks.length + ' closed · ' : ''}Recorded by the demo desk</p></div>
          ${locked ? badge('Read only') : '<button class="primary-action" id="add-task">Add follow-up</button>'}</div>
          <p role="status" id="task-status"></p>${taskList(tasks,false,locked)}</section>` : ''}
        </div>${history(detail.events,name) || '<section class="panel inv-empty"><h3>Investigation history</h3><p class="meta">' +
          (allowed ? 'The first entry appears when a supervisor is assigned.' : 'History restricted to the manager and investigator.') + '</p></section>'}</div>`;
    if (allowed && !locked) bindTasks(row);
    const user = root.querySelector('#inv-user');
    user.onchange = async () => {
      actor = user.value;
      pending = null;
      root.textContent = 'Checking access…';
      try {
        show(await read());
        root.querySelector('#inv-user')?.focus();
      } catch { unavailable(); }
    };
    for (const form of root.querySelectorAll('form')) form.onsubmit = async event => {
      event.preventDefault();
      const operation = event.submitter?.value || form.querySelector('button').value;
      const field = form.elements.note || form.elements.supervisor;
      const value = field ? field.value.trim() : 'verified';
      const notice = root.querySelector('#inv-status');
      if (!value) {
        notice.textContent = 'Enter the required details.';
        field.focus();
        return;
      }
      const body = JSON.stringify({shiftId:shift.shiftId,caseVersion:row.history.length,
        version:row.investigation?.version ?? 0,operation,value});
      if (pending?.body !== body) pending = {body,key:crypto.randomUUID()};
      const controls = root.querySelectorAll('select,button,input,textarea');
      for (const control of controls) control.disabled = true;
      notice.textContent = 'Saving…';
      try {
        const result = await readShift(url,{method:'POST',body,headers:{'Content-Type':'application/json',
          'X-Demo-Actor':actor,'Idempotency-Key':pending.key}});
        pending = null;
        show(result,steps[operation] + '.');
        root.querySelector('#inv-user')?.focus();
      } catch (error) {
        if (error.status === 409) {
          try { show(await read(),'The case changed or an action is outstanding. Review the latest details.'); }
          catch { unavailable(); }
        } else {
          for (const control of controls) control.disabled = false;
          notice.textContent = error.status === 403 ? 'Action unavailable for this demo user.' :
            'Save could not be confirmed. Retry the same details or refresh the shift.';
        }
      }
    };
  }
  function unavailable() {
    root.innerHTML = back + '<p role="alert">Investigation unavailable. <button class="filter" id="refresh-shift">Refresh shift</button></p>';
  }
  try { show(await read()); } catch { unavailable(); }
}
