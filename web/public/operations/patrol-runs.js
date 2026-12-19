// SEC-022. Render only the plan and outcomes returned for this patrol.
export function renderRun(m,actor,pending,{esc,stamp,action,controls,evidence}) {
  const {points,changes}=m.execution,[start,end]=changes;
  const remaining=m.total-m.completed,percent=Math.round(m.completed*100/m.total);
  const supervisor=actor.role==='supervisor',missed=end?.missed.length??0;
  const next=points.find(p=>p.state==='Next');
  function guide() {
    if(m.state==='Cancelled') return '<h2>Patrol cancelled</h2><p>The supervisor cancelled this scheduled patrol.</p>';
    if(!supervisor && pending) return controls();
    if(end) return `<h2>${missed?'Patrol incomplete':'Patrol complete'}</h2>
      <p>Finished at ${stamp(end.at)} SAST · ${esc(m.guard)}</p>
      ${missed?`<div class="run-alert"><strong>${missed} missed</strong>
        <p>${esc(end.reason)}</p>${points.filter(p=>p.state==='Missed').map(p=>esc(p.label)).join(' · ')}</div>`:
      '<p>All checkpoints verified against the assigned route.</p>'}
      <a href="#patrols">View shift register →</a>`;
    if(supervisor) return `<h2>Supervisor review</h2><p>Read-only · updates every 5 seconds.</p>
      <p>${!start?'Waiting for the guard to start.':next?'Next checkpoint · '+esc(next.label):'All stops recorded. Waiting for the guard to finish.'}</p>
      ${start && !m.session?'<p class="sf-warn">No active duty on the assigned handset.</p>':''}`;
    if(!m.session) return start?'<h2>Duty unavailable</h2><p>The original duty is no longer active. This patrol remains unfinished.</p><a href="#attendance">Check attendance →</a>':
      `<h2>Clock in to start</h2><p>Open attendance as ${esc(m.guard)}. Allow simulated GPS for this duty, select At the gate and clock in.</p>
        <div class="sf-actions"><a class="scan-start" href="#attendance">Open attendance →</a></div>`;
    if(!start) return `<h2>Ready to start</h2><p>Begin at ${esc(points[0].label)}. Follow the assigned order and verify each stop with ${m.nfc?'QR or NFC':'QR'}.</p>
      ${action('start','Start patrol')}`;
    if(!remaining) return `<h2>All checkpoints recorded</h2><p>Finish the patrol to close this run in the shift register.</p>
      ${action('finish','Finish patrol')}`;
    return `${controls()}<details class="run-early"><summary>End patrol early</summary>
      <p>This will close the patrol as incomplete and mark ${remaining} remaining ${remaining===1?'checkpoint':'checkpoints'} as missed. You cannot reopen it.</p>
      <form id="run-early"><label>Reason for ending early<input required maxlength="160" name="reason" placeholder="Explain why the patrol must stop"></label>
      <button class="sf-danger" type="submit">Finish as incomplete</button></form></details>`;
  }
  function stop(p) {
    return `<li data-state="${p.state}"><span class="run-number">${p.state==='Recorded'?'✓':p.number}</span>
      <div><strong>${esc(p.label)}</strong>
      ${p.receipt?`<small>${p.method} · ${stamp(p.at)}</small>`:''}</div>
      <span class="run-stage">${p.state}</span></li>`;
  }
  return `<section class="scan-banner run-banner">
    <div class="run-ring" role="progressbar" aria-label="Checkpoints recorded" aria-valuenow="${m.completed}" aria-valuemax="${m.total}">
      <svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="44"/>
      <circle cx="50" cy="50" r="44" pathLength="100" stroke-dasharray="${percent} 100"/></svg><b>${percent}%</b></div>
    <div><small>${esc(m.siteName)} · ${esc(m.patrol)} · Route v${m.version}</small>
      <h2>${esc(m.name)}</h2><small>${esc(m.guard)} · ${esc(m.device)}</small></div>
    <div class="run-count"><span>${m.state}</span><strong>${m.completed} of ${m.total} recorded</strong>
      <small>${!end?remaining+' remaining':missed+' missed'}</small></div>
    </section>
    <div class="sf-grid run-grid"><section class="panel run-guide">${guide()}</section>
    <section class="panel run-plan"><div class="sf-line"><h2>Patrol timeline</h2><small>SAST</small></div>
    <p>${start?'Started at '+stamp(start.at):'Scheduled · '+points.length+' checkpoints'}</p>
    <ol>${points.map(stop).join('')}</ol>
    ${end?`<p>Finished at ${stamp(end.at)} · ${end.after}</p>`:''}</section>
    <aside class="panel"><h2>Scan history · ${m.events.length}</h2>
    ${m.events.map(evidence).join('')||'<p>Scan receipts will appear here.</p>'}</aside></div>`;
}
