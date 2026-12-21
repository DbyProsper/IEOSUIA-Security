// SEC-030 local control room. Poll complete snapshots and never silently resubmit a stale edit.
const verbs = {new:'Received',claim:'Claimed',acknowledge:'Acknowledged',note:'Note added',
  escalate:'Escalated',reassign:'Reassigned',resolve:'Resolved',reopen:'Reopened'};
export function mountAlerts(root,{api,shiftId,storageStatus=()=>{},sites,escapeText:esc,badge,snapshotDate,icon,updateBriefing,responsesEnabled,profiles,selectHandover,siteComms}) {
  let data, actor = profiles?.[0].id ?? 'operator-01', filter = 'Open', selected, disposed = false;
  const storage = 'alerts-'+shiftId;
  if (profiles) {
    try {
      const saved = sessionStorage.getItem(storage);
      if (profiles.some(p=>p.id===saved)) actor = saved;
      selected = sessionStorage.getItem('alert-target-'+shiftId);
      sessionStorage.removeItem('alert-target-'+shiftId);
    } catch {}
    const [,operator,alertId] = location.hash.split('/');
    const linked = profiles.find(p=>!p.supervisor && p.id===operator);
    if (linked) {
      actor = linked.id;
      selected = alertId?.startsWith('ALT-'+linked.org+'-') ? alertId : undefined;
      try {
        sessionStorage.setItem(storage,actor);
        history.replaceState(null,'','#alerts');
      } catch {}
    }
  }
  const supervisor = () => data.people.some(p => p.id === actor && p.supervisor);
  let busy = false, offline = false, stale = false, pending, serial = 0, polling = false;
  const stamp = at => esc(snapshotDate.format(new Date(at))) + ' SAST';
  const clock = at => esc(new Date(at).toLocaleTimeString('en-GB',{timeZone:'Africa/Johannesburg'}));
  const label = id => data.people.find(p => p.id === id)?.label ?? 'Unassigned';
  const tone = p => ['Critical','High'].includes(p) ? 'high' : p === 'Medium' ? 'warn' : '';
  const byId = id => root.querySelector('#aq-' + id);
  root.innerHTML = `<div class="aq-toolbar">
    <label>Demo user<select id="aq-actor" disabled></select></label>
    <label><input id="aq-offline" type="checkbox" disabled> Simulate offline</label>
    <span id="aq-sync">Connecting…</span><button id="aq-refresh">Refresh queue</button></div>
    <div id="aq-site"></div>
    <div id="aq-message" role="status"></div>
    <div class="aq-layout"><section class="panel aq-inbox" aria-label="Alerts">
      <div id="aq-filters"></div><div id="aq-rows"></div></section>
      <section class="panel aq-detail" id="aq-detail" aria-label="Alert details" tabindex="-1"></section></div>
    <p class="aq-guide">Training only · ${profiles?'Emergency incidents, missed or late patrols and escalated SOS drills appear here. No dispatch.':'New incidents and escalated SOS drills appear here.'} Queue actions leave the original records unchanged. Use fictional notes only.</p>`;
  const user = byId('actor'), check = byId('offline'), sync = byId('sync'), refresh = byId('refresh');
  const detail = byId('detail'), rows = byId('rows'), filters = byId('filters'), notice = byId('message');
  function message(text = '',warning = false) {
    notice.classList.toggle('aq-warning',warning);
    notice.textContent = text;
    if (pending && stale) {
      const retry = document.createElement('button');
      retry.textContent = 'Retry same action';
      retry.onclick = () => send(pending);
      notice.append(' ',retry);
    }
  }
  function controls() {
    const locked = busy || offline || stale || !!pending;
    user.disabled = !data || locked;
    check.disabled = !data || busy || stale || !!pending;
    refresh.disabled = busy || offline || !!pending;
    notice.querySelectorAll('button').forEach(b => b.disabled = busy);
    for (const b of detail.querySelectorAll('button,input,select')) b.disabled = locked;
    const resolve = detail.querySelector('[data-op="resolve"]');
    if (resolve && current()?.response?.active) resolve.disabled = true;
    for (const b of root.querySelectorAll('.aq-inbox button')) b.disabled = busy || !!pending;
    sync.classList.toggle('aq-paused',offline || stale);
    sync.textContent = offline ? 'Offline · Updates paused' : stale ? 'Updates paused' :
      busy ? 'Syncing…' : 'Live demo · Every 3s';
  }
  const current = () => data?.alerts.find(a => a.id === selected);
  function renderSite() {
    const site=byId('site');
    site.innerHTML=`<strong>${esc(sites[data.site-1].name)}</strong>
      <a class="case-link" href="#incidents/new">Log incident →</a>
      <a class="case-link" href="#escalations/${data.org}">Patrol escalations →</a>
      <a class="case-link" href="#sos/supervisor-${data.org}">SOS review →</a>
      ${siteComms?`<a class="case-link" href="#communications/${data.site}/${esc(actor)}">Messages &amp; radio →</a>`:''}
      <a class="case-link" href="#handover">Shift handover →</a>`;
    site.querySelector('[href="#handover"]').onclick=()=>selectHandover(data);
  }
  if(profiles) root.addEventListener('click',event=>{
    if(data && event.target.closest('a[href^="#incidents/"]')) {
      try {sessionStorage.setItem('desk-'+shiftId,(supervisor()?'supervisor-':'operator-')+data.org);} catch {}
    }
  });
  const matching = name => data.alerts.filter(a => name === 'Resolved' ? a.state === 'Resolved' :
    a.state !== 'Resolved' && (name === 'Open' || a.owner === actor));
  function renderList() {
    const visible = matching(filter);
    if (!visible.some(a => a.id === selected)) selected = visible[0]?.id;
    filters.innerHTML = ['Open',...(supervisor() ? [] : ['Mine']),'Resolved'].map(name =>
      `<button data-filter="${name}" aria-pressed="${filter === name}">${name} <b>${matching(name).length}</b></button>`).join('');
    rows.innerHTML = visible.map(a => `<button class="aq-row" data-id="${esc(a.id)}" aria-pressed="${a.id === selected}">
      <span>${badge(a.priority,tone(a.priority))} ${esc(a.id)} <time>${clock(a.at)}</time></span>
      <strong>${esc(a.name)}</strong>${esc(sites[a.site].name)}
      <span class="aq-line">${esc(a.state)} · ${esc(label(a.owner))}</span>
      ${a.response?.responder?`<span class="aq-line">${esc(a.response.responder)} · ${esc(a.response.state.replaceAll('_',' ').toLowerCase())}</span>`:''}</button>`).join('') ||
      '<p class="empty-list">No alerts in this view.</p>';
  }
  function actions(a) {
    const isSupervisor = supervisor();
    const button = (op,text,primary=false) => `<button data-op="${op}" class="${primary ? 'primary-action' : ''}">${text}</button>`;
    const field = title => `<label>${title}<input id="aq-note" maxlength="240" placeholder="Use fictional details only" required></label>`;
    if (a.state === 'Resolved') return isSupervisor ? field('Reason for reopening') + button('reopen','Reopen alert',true) :
      '<p>A supervisor can reopen this alert with a reason.</p>';
    if (!a.owner) return isSupervisor ? '<p>An operator can claim this alert.</p>' : button('claim','Claim alert',true);
    if (isSupervisor) {
      const target = data.people.find(p => !p.supervisor && p.id !== a.owner);
      return field('Reason for reassignment') + button('reassign','Reassign to ' + esc(target.label),true) +
        '<p>The new owner must acknowledge the alert.</p>';
    }
    if (a.owner !== actor) return '<p>Only the owner can act. A supervisor can reassign this alert.</p>';
    if (!a.acknowledgedAt) return button('acknowledge','Acknowledge alert',true);
    return field('Operator note or reason') + `<div class="aq-actions">${button('note','Add note',true)}
      ${a.escalatedAt ? '' : button('escalate','Escalate')}${button('resolve','Resolve alert')}</div>`;
  }
  function showResponse(a) {
    const link = byId('response');
    if (!responsesEnabled || !link || !a || (!a.acknowledgedAt && !a.response)) return;
    const state = a.response ? ' · ' + a.response.state.replaceAll('_',' ').toLowerCase() : '';
    const r=a.response;
    link.innerHTML = (r?.responder?`<p>${esc(r.reference)} · ${esc(r.responder)} · ${clock(r.at)} SAST</p>`:'') +
      '<a class="case-link" href="#responses/' + esc(a.id) + '/' + esc(actor) +
      '">Response drill' + esc(state) + ' →</a>' +
      (r?.active ? '<p>Complete the response before resolving this alert.</p>' : '');
  }
  function renderDetail() {
    const a = current();
    if (!a) {
      detail.innerHTML = '<p class="empty-list">Choose another view to see alerts.</p>';
      return;
    }
    const source = a.source.startsWith('INC-') ? `<a href="#incidents/${esc(a.source)}">${esc(a.source)} ↗</a>` :
      a.source.startsWith('SOS-') ? esc(a.source) + ' · Training drill' : esc(a.source);
    detail.innerHTML = `<div class="aq-heading"><span>${esc(a.id)} · ${source}</span>${badge(a.state,a.escalatedAt && a.state !== 'Resolved' ? 'high' : '')}</div>
      <h2>${esc(a.name)}</h2><p>${esc(sites[a.site].name)} · ${esc(a.priority)} priority</p>
      <div class="aq-owner">${icon('people')}<strong>${esc(label(a.owner))}</strong>
      ${a.acknowledgedAt ? ' · Acknowledged ' + clock(a.acknowledgedAt) : a.owner ? ' · Needs acknowledgement' : ''}</div>
      ${profiles && a.source.startsWith('SOS-') ? '<p class="aq-caution">Acknowledge the drill separately in SOS review. This queue only tracks the alert.</p>' : ''}
      <div class="aq-work">${actions(a)}<div id="aq-response"></div></div>
      <h3>Alert history</h3><ol>${[...a.history].reverse().map(e =>
        `<li><strong>${verbs[e.action]}${e.action === 'reassign' ? ' · ' + esc(label(e.from.owner)) + ' → ' + esc(label(e.to.owner)) : ''}</strong>
        ${e.note ? '<p>' + esc(e.note) + '</p>' : ''}<small>${esc(e.actor)} · ${stamp(e.at)} · v${e.version}</small></li>`
      ).join('')}</ol>`;
    showResponse(a);
    for (const b of detail.querySelectorAll('[data-op]')) b.onclick = () => {
      if (busy || pending || offline || stale || selected !== a.id || a.version !== current()?.version) return;
      const input = byId('note'), action = b.dataset.op;
      if (input && !input.value.trim()) {
        message('Enter a note or reason before saving.',true);
        input.focus();
        return;
      }
      const target = action === 'reassign' ? data.people.find(p => !p.supervisor && p.id !== a.owner).id : '';
      pending = {key:crypto.randomUUID(),body:{shiftId,id:a.id,version:a.version,action,note:input?.value ?? '',target}};
      if(profiles) Object.assign(pending.body,{org:data.org,site:data.site,commandId:pending.key});
      send(pending);
    };
  }
  root.querySelector('.aq-inbox').onclick = e => {
    const b = e.target.closest('button');
    if (!b || busy || pending) return;
    if (b.dataset.filter) { filter = b.dataset.filter; selected = null; }
    else selected = b.dataset.id;
    renderList();
    renderDetail();
    controls();
    if (!offline && !stale) message();
    if (b.dataset.id) detail.focus();
  };
  async function send(cmd = null,background = false) {
    if (disposed || busy || offline) return;
    const ticket = ++serial;
    busy = !background;
    polling = background;
    if (busy) {controls();storageStatus(root,cmd?'Saving':'Loading');}
    try {
      const res = await fetch(api + '/alerts',{method:cmd ? 'POST' : 'GET',cache:'no-store',
        signal:AbortSignal.timeout(5000),headers:{'X-Demo-Actor':actor,...(cmd ?
        {'Content-Type':'application/json','Idempotency-Key':cmd.key} : {})},body:cmd && JSON.stringify(cmd.body)});
      if (ticket !== serial || disposed) return;
      if (cmd && [400,403,409,413].includes(res.status)) {
        pending = null;
        stale = true;
        storageStatus(root,'Rejected');
        message('Action rejected. Refresh the queue and check the owner and history before acting again.',true);
        return;
      }
      if (!res.ok) throw new Error();
      const next = await res.json();
      if (ticket !== serial || disposed) return;
      if (next.shiftId !== shiftId || next.actor !== actor || (cmd && next.receipt?.key !== cmd.key)) throw new Error();
      if(profiles) {
        const profile=profiles.find(p=>p.id===actor);
        if(!profile || next.org!==profile.org || next.site!==profile.site ||
          next.alerts.some(a=>a.site!==profile.site-1) ||
          (cmd && (next.receipt.actorId!==actor || next.receipt.id!==cmd.body.id ||
            next.receipt.org!==profile.org || next.receipt.site!==profile.site))) throw new Error();
      }
      storageStatus(root,cmd?'Saved':'Ready',next.receipt?.requestId);
      const old = data && current(), switched = data?.actor !== actor;
      const changed = switched || data.revision !== next.revision;
      stale = false;
      pending = null;
      if (!changed && !cmd) {
        if (!background) message('Queue up to date.');
        return;
      }
      const draft = byId('note')?.value;
      const incoming = background && data ? next.alerts.filter(a => !data.alerts.some(r => r.id === a.id)) : [];
      data = next;
      if(!profiles) updateBriefing(data.briefingAlerts);
      if (switched) {
        user.replaceChildren(...(profiles??data.people).map(p => new Option(p.label,p.id)));
        user.value = actor;
        if(profiles) {
          renderSite();
          if(current()?.state==='Resolved') filter='Resolved';
        }
      }
      if (cmd) {
        filter = current().state === 'Resolved' ? 'Resolved' : filter === 'Resolved' ? 'Open' : filter;
        message(verbs[cmd.body.action] + ' · ' + cmd.body.id + ' · v' + data.receipt.version);
      } else if (old && !switched && next.alerts.find(a => a.id === old.id)?.state === 'Resolved') {
        filter = 'Resolved';
      } else if (old && !switched && !matching(filter).some(a => a.id === selected)) {
        filter = 'Open';
      }
      renderList();
      // A draft stays attached only to the exact version the operator read.
      const same = old && old.id === selected && old.version === current()?.version && !switched;
      if (!same || cmd) renderDetail();
      else if (old.response?.version !== current()?.response?.version) showResponse(current());
      if (!cmd && old && !same && !switched) {
        message(old.id + ' changed. Review the latest owner and history.' + (draft ? ' Unsaved note discarded.' : ''),true);
      } else if (incoming.length) {
        message('New in Open · ' + incoming.length + ' received · ' + incoming[0].priority + ' priority · ' + incoming[0].id);
      } else if (!cmd && !background) message();
    } catch {
      if (ticket !== serial || disposed) return;
      stale = true;
      storageStatus(root,cmd?'Unconfirmed':'Unavailable');
      message(cmd ? 'No confirmation. Retry with the same request ID.' : 'Queue unavailable. Refresh after reconnecting or reload for a new shift.',true);
    } finally {
      if (ticket === serial && !disposed) { busy = polling = false; controls(); }
    }
  }
  user.onchange = () => {
    actor = user.value;
    if(profiles) {
      try { sessionStorage.setItem(storage,actor); } catch {}
      if(profiles.find(p=>p.id===actor)?.org!==data.org) selected=undefined;
      data=undefined;
      filter='Open';
      byId('site').replaceChildren();
    }
    filter = filter === 'Mine' ? 'Open' : filter;
    detail.replaceChildren();
    rows.replaceChildren();
    filters.replaceChildren();
    message();
    send();
  };
  check.onchange = () => {
    serial++;
    polling = false;
    offline = check.checked;
    if (offline) {
      storageStatus(root,'Unavailable');
      message('Last known queue. Actions are disabled until you reconnect. A supervisor can reassign an alert from another tab.',true);
      controls();
    } else send();
  };
  refresh.onclick = () => send();
  send();
  const interval = setInterval(() => {
    if (!busy && !polling && !offline && !stale && !pending) send(null,true);
  },3000);
  return () => { disposed = true; clearInterval(interval); };
}
