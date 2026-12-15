// SEC-032. Drafts belong to this view and one specific site, actor and audience.
const channels = {chat:'Operator chat',bulletin:'Site bulletin',radio:'Radio log'};
const date = new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Johannesburg',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',second:'2-digit'});
const stamp = at => date.format(new Date(at)) + ' SAST';

export function mountCommunications(root,{api,shiftId,sites,escapeText:esc,badge,icon,actors}) {
  const get = id => root.querySelector('#cm-' + id);
  let actor = actors[0], site = Number(window.location.hash.split('/')[1])-1, channel = 'chat';
  if (!actor.sites.includes(site)) site = 3;
  let data, peer, pending, disposed = false, busy = false, paused = false, polling = false, ticket = 0;
  const drafts = new Map();
  root.innerHTML = `<div class="cm-tools">
    <label>Demo user<select id="cm-user"></select></label>
    <label>Site<select id="cm-site"></select></label>
    <div class="cm-update"><small id="cm-sync"></small><button id="cm-refresh">Refresh</button></div></div>
    <div class="cm-tabs" aria-label="Communication type" role="group">
    ${Object.entries(channels).map(([k,name]) => `<button data-channel="${k}" aria-pressed="${k === channel}">${name}</button>`).join('')}</div>
    <div id="cm-feedback" role="status"></div>
    <div class="cm-layout">
      <section class="panel cm-feed" aria-label="Site records">
        <div class="cm-head"><h2 id="cm-heading">Site records</h2><label id="cm-pair">Chat with<select id="cm-peer"></select></label></div>
        <div id="cm-list">Loading records…</div></section>
      <section class="panel cm-write" aria-label="Compose" id="cm-write"></section>
    </div>
    <p class="cm-guide">${icon('shield')} Training only · Use fictional details. All entries stay on this PC. No external messages or radio transmissions.</p>`;
  const user = get('user'), location = get('site'), person = get('peer'), list = get('list');
  const feedback = get('feedback'), refresh = get('refresh'), write = get('write');
  const tabs = [...root.querySelectorAll('[data-channel]')];
  user.replaceChildren(...actors.map(p => new Option(p.label,p.id)));
  function sitesForActor() {
    if (!actor.sites.includes(site)) site = actor.sites[0];
    location.replaceChildren(...actor.sites.map(i => new Option(sites[i].name,String(i))));
    location.value = String(site);
  }
  function controls() {
    const locked = busy || !!pending;
    refresh.disabled = busy;
    refresh.textContent = pending && !busy ? 'Retry same request' : 'Refresh';
    user.disabled = location.disabled = locked;
    for (const b of [...tabs,person]) b.disabled = locked || !data;
    for (const b of root.querySelectorAll('.cm-layout button,.cm-write input,.cm-write select,.cm-write textarea'))
      b.disabled = locked || paused;
    get('sync').textContent = busy ? 'Updating…' : paused ? 'Updates paused' : 'Local demo · Every 3s';
  }
  function note(message = '',warning = false) {
    feedback.classList.toggle('cm-warning',warning);
    feedback.textContent = message;
  }
  function entry(row) {
    const own = row.author.id === actor.id, radio = row.kind === 'radio';
    const name = id => esc(row.targets.find(t => t.id === id)?.label);
    const who = radio ? esc(row.author.label) + ' · ' + esc(row.direction) + ' · ' + esc(row.targets[0].label) :
      own ? 'You · ' + esc(row.author.label) : esc(row.author.label);
    const details = row.events.map(e => `<li><strong>${esc(e.state)}</strong>${e.recipient ? ' · ' + name(e.recipient) : ''}
      · ${esc(e.source)}${e.requestedBy ? ' (simulated by ' + esc(e.requestedBy) + ')' : ''}<small>${stamp(e.at)}</small></li>`).join('');
    const statuses = radio ? badge('Recorded') : row.targets.map(t => {
      const tone = t.state === 'Sent' ? 'warn' : t.state === 'Delivered' ? '' : 'high';
      const status = t.state === 'Sent' ? 'Sent · Awaiting receipt' : t.state === 'Withheld' ? 'Withheld · Access changed' : t.state;
      return `<div class="cm-receipt">${row.kind === 'bulletin' ? esc(t.label) : ''} ${badge(status,tone)}
        ${own && t.state === 'Sent' ? `<div class="cm-sim" data-target="${esc(t.id)}">
        <button data-result="deliver" aria-label="Simulate delivery to ${esc(t.label)} for ${esc(row.id)}">Simulate delivery</button>
        <button data-result="fail" aria-label="Simulate failure for ${esc(t.label)} on ${esc(row.id)}">Simulate failure</button></div>` : ''}</div>`;
    }).join('');
    return `<article data-row="${esc(row.id)}" class="${own ? 'cm-own' : ''}">
      <div class="cm-line"><strong>${who}</strong><time>${stamp(row.at)}</time></div>
      <p>${esc(row.text)}</p>${statuses}
      <details><summary>${esc(row.id)} · Audit history (${row.events.length})</summary><ol>${details}</ol></details></article>`;
  }
  function renderList() {
    const open = [...list.querySelectorAll('details[open]')].map(d => d.closest('article').dataset.row);
    const focused = document.activeElement, active = focused?.closest('article')?.dataset.row;
    const rows = data.rows.filter(r => r.kind === channel &&
      (channel !== 'chat' || r.author.id === peer || r.targets[0].id === peer));
    get('heading').textContent = channels[channel];
    list.innerHTML = rows.map(entry).join('') ||
      `<div class="cm-empty">${icon(channel === 'radio' ? 'book' : 'chat')}<h3>No entries yet</h3>
      <p>${channel === 'radio' ? 'Recorded radio exchanges appear here.' : 'Your posts and confirmed incoming messages appear here.'}</p></div>`;
    for (const el of list.querySelectorAll('article')) {
      const id = el.dataset.row;
      if (open.includes(id)) el.querySelector('details').open = true;
      if (active === id) el.querySelector('summary').focus({preventScroll:true});
    }
  }
  function renderChannel() {
    for (const b of tabs) b.setAttribute('aria-pressed',String(b.dataset.channel === channel));
    get('pair').hidden = channel !== 'chat';
    // Keep past conversations accessible to their participants when the current roster changes.
    const conversations = new Map(data.peers.map(p => [p.id,p.label]));
    for (const row of data.rows) {
      if (row.kind !== 'chat') continue;
      const other = row.author.id === actor.id ? row.targets[0] : row.author;
      if (!conversations.has(other.id)) conversations.set(other.id,other.label + ' · History only');
    }
    if (!conversations.has(peer)) peer = conversations.keys().next().value;
    person.replaceChildren(...Array.from(conversations,([id,label]) => new Option(label,id)));
    person.value = peer;
    renderList();
    list.scrollTop = 0;
    const bulletin = channel === 'bulletin', radio = channel === 'radio';
    if (channel === 'chat' && peer && !data.peers.some(p => p.id === peer)) {
      write.innerHTML = '<h2>History only</h2><p>This person is no longer available at this site.</p>';
      return;
    }
    if (bulletin && !data.canPublish || !data.peers.length) {
      write.innerHTML = '<h2>Read only</h2><p>' + (bulletin && !data.canPublish ?
        'Operators and supervisors can post a site bulletin.' : 'No other staff available at this site.') + '</p>';
      return;
    }
    const audience = bulletin ? data.peers.map(p => p.label).join(', ') : person.selectedOptions[0].text;
    const draftKey = JSON.stringify([actor.id,site,channel,bulletin ? data.peers.map(p => p.id) : radio ? '' : peer]);
    const draft = drafts.get(draftKey);
    write.innerHTML = `<h2>${radio ? 'Record exchange' : bulletin ? 'New bulletin' : 'New message'}</h2>
      ${radio ? `<label>Direction<select id="cm-direction"><option>Incoming</option><option>Outgoing</option></select></label>
        <label>Other party<select id="cm-party"></select></label>` : `<p>To <strong>${esc(audience)}</strong></p>`}
      <label>${radio ? 'Radio entry' : bulletin ? 'Bulletin' : 'Message'}<textarea id="cm-text" maxlength="500" rows="4" placeholder="Fictional details only"></textarea></label>
      <small id="cm-count"></small>
      ${radio ? '' : '<label class="cm-lost"><input type="checkbox" id="cm-lost"> Simulate lost confirmation</label>'}
      <button id="cm-post" class="primary-action">${radio ? 'Record radio entry' : bulletin ? 'Post demo bulletin' : 'Send demo message'}</button>
      <p>${radio ? 'Recorded entries are visible to staff with site access.' : 'Sent means submitted. Simulate a receipt to change delivery status.'}</p>`;
    const text = get('text'), direction = get('direction'), party = get('party');
    if (radio) {
      party.replaceChildren(...data.peers.map(p => new Option(p.label,p.id)));
      if (draft) {
        direction.value = draft.direction;
        party.value = draft.party;
      }
    }
    text.value = draft?.text ?? '';
    function remember() {
      get('count').textContent = (text.value ? 'Draft · ' : '') + text.value.length + ' / 500';
      drafts.set(draftKey,{text:text.value,direction:direction?.value,party:party?.value});
    }
    remember();
    text.oninput = remember;
    if (radio) direction.onchange = party.onchange = remember;
    get('post').onclick = () => {
      if (paused || pending || busy) return;
      if (!text.value.trim() || radio && !party.value) {
        note('Enter fictional details and choose a valid audience.',true);
        text.focus();
        return;
      }
      const recipients = bulletin ? data.peers.map(p => p.id) : [radio ? party.value : peer];
      pending = {key:crypto.randomUUID(),draftKey,body:{shiftId,kind:channel,text:text.value,recipients,
        direction:direction?.value ?? '',lost:get('lost')?.checked ?? false}};
      update();
    };
  }
  list.onclick = e => {
    const button = e.target.closest('[data-result]');
    if (!button || paused || pending || busy) return;
    const id = button.closest('article').dataset.row, target = button.closest('.cm-sim').dataset.target;
    const row = data.rows.find(r => r.id === id);
    pending = {key:crypto.randomUUID(),body:{kind:'receipt',shiftId,id,target,version:row.version,outcome:button.dataset.result}};
    update();
  };
  function clearView() {
    data = null;
    list.textContent = 'Loading records…';
    person.replaceChildren();
    write.replaceChildren();
    get('pair').hidden = true;
    note();
  }
  async function update(background = false,refocus = null) {
    if (busy || disposed) return;
    const n = ++ticket, cmd = pending;
    busy = !background;
    polling = background;
    if (busy) controls();
    try {
      const res = await fetch(api + '/communications/' + (site+1),{method:cmd ? 'POST' : 'GET',
        signal:AbortSignal.timeout(5000),cache:'no-store',headers:{'X-Demo-Actor':actor.id,...(cmd ?
          {'Content-Type':'application/json','Idempotency-Key':cmd.key} : {})},body:cmd ? JSON.stringify(cmd.body) : undefined});
      if (disposed || n !== ticket) return;
      if (res.status === 403 || (cmd && [400,409,413].includes(res.status))) {
        pending = null;
        paused = true;
        if (res.status === 403) { clearView(); list.textContent = 'Access unavailable.'; }
        note('Action unavailable. Refresh and check the site, recipients and history.',true);
        return;
      }
      if (!res.ok) throw new Error();
      const next = await res.json();
      if (disposed || n !== ticket) return;
      if (next.shiftId !== shiftId || next.site !== site || next.actor !== actor.id ||
          (cmd && next.receipt?.key !== cmd.key)) throw new Error();
      paused = false;
      pending = null;
      const reset = !data || cmd?.draftKey || JSON.stringify(next.peers) !== JSON.stringify(data.peers);
      const changed = JSON.stringify(data?.rows) !== JSON.stringify(next.rows);
      data = next;
      if (cmd?.draftKey) drafts.delete(cmd.draftKey);
      if (reset) renderChannel();
      else if (changed || cmd) renderList();
      if (cmd) {
        note(next.receipt.id + (cmd.body.kind === 'radio' ? ' recorded.' : cmd.body.kind === 'receipt' ?
          ' · Demo receipt recorded.' : ' submitted. Check the delivery status below.'));
        refocus = list.querySelector('article[data-row="' + next.receipt.id + '"] summary');
      } else if (!background) note();
      else if (changed) note('Site records updated.');
    } catch {
      if (disposed || n !== ticket) return;
      paused = true;
      note(cmd ? 'Confirmation unavailable. Retry the same request to check it without duplicating the entry.' :
        'Updates paused. Refresh to reconnect or reload for a new shift.',true);
      if (cmd) refocus = refresh;
    } finally {
      if (!disposed && n === ticket) {
        busy = polling = false;
        controls();
        refocus?.focus();
      }
    }
  }
  function loadScope(control) {
    peer = undefined;
    clearView();
    sitesForActor();
    update(false,control);
  }
  user.onchange = () => { actor = actors.find(p => p.id === user.value); loadScope(user); };
  location.onchange = () => { site = Number(location.value); loadScope(location); };
  person.onchange = () => { peer = person.value; renderChannel(); controls(); if (!paused) note(); };
  for (const b of tabs) b.onclick = () => {
    channel = b.dataset.channel;
    renderChannel();
    controls();
    if (!paused) note();
  };
  refresh.onclick = () => update(false,refresh);
  loadScope();
  const timer = setInterval(() => {
    if (!busy && !paused && !polling && !pending) update(true);
  },3000);
  return () => { disposed = true; clearInterval(timer); drafts.clear(); };
}
