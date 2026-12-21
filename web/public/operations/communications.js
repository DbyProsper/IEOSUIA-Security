// SEC-032. Drafts belong to this view and one specific site, actor and audience.
const channels = {chat:'Operator chat',bulletin:'Site bulletin',radio:'Radio log'};
const date = new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Johannesburg',day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit'});
const stamp = at => date.format(new Date(at)) + ' SAST';

export function mountCommunications(root,{api,shiftId,storageStatus=()=>{},sites,escapeText:esc,badge,icon,actors}) {
  const get = id => root.querySelector('#cm-' + id);
  let actor = actors[0], site = Number(window.location.hash.split('/')[1])-1, channel = 'chat';
  const scoped=!!actor.org;
  if(scoped) {
    const [,,requested]=window.location.hash.split('/');
    const candidates=actors.filter(a=>a.sites.includes(site));
    if(window.location.hash.includes('/') && (!candidates.length || (requested && !candidates.some(a=>a.id===requested)))) {
      root.innerHTML='<p role="alert">Site communications unavailable. <a href="#communications">Open the demo desk</a></p>';
      return;
    }
    actor=candidates.find(a=>a.id===requested)??candidates[0]??actor;
    site=actor.sites[0];
  } else if (!actor.sites.includes(site)) site = 3;
  let filter='All';
  let data, peer, pending, disposed = false, busy = false, paused = false, polling = false, ticket = 0;
  const drafts = new Map();
  root.innerHTML = `<div class="cm-tools">
    <label>Demo user<select id="cm-user"></select></label>
    <label ${scoped?'hidden':''}>Site<select id="cm-site"></select></label>
    ${scoped?'<strong id="cm-scope"></strong><a id="cm-alerts" class="case-link" href="#alerts">Alert queue →</a>':''}
    <div class="cm-update"><small id="cm-sync"></small><button id="cm-refresh">Refresh</button></div></div>
    <div class="cm-tabs" aria-label="Communication type" role="group">
    ${Object.entries(channels).map(([k,name]) => `<button data-channel="${k}" aria-pressed="${k === channel}">${name}</button>`).join('')}</div>
    <div id="cm-access"></div><div id="cm-feedback" role="status"></div>
    <div class="cm-layout">
      <section class="panel cm-feed" aria-label="Site records">
        <div class="cm-head"><h2 id="cm-heading">Site records</h2><label id="cm-pair">Chat with<select id="cm-peer"></select></label></div>
        <div id="cm-filters"></div><div id="cm-list">Loading records…</div></section>
      <section class="panel cm-write" aria-label="Compose" id="cm-write"></section>
    </div>
    <p class="cm-guide">${icon('shield')} Training only · Use fictional details. All entries stay on this PC. No external messages or radio transmissions.</p>`;
  const user = get('user'), location = get('site'), person = get('peer'), list = get('list');
  const feedback = get('feedback'), refresh = get('refresh'), write = get('write');
  const tabs = [...root.querySelectorAll('[data-channel]')];
  user.replaceChildren(...actors.map(p => new Option(p.label,p.id)));
  if(scoped) get('alerts').onclick=()=>{
    try { sessionStorage.setItem('alerts-'+shiftId,actor.role==='guard'?'operator-'+actor.org:actor.id); } catch {}
  };
  function sitesForActor() {
    if (!actor.sites.includes(site)) site = actor.sites[0];
    location.replaceChildren(...actor.sites.map(i => new Option(sites[i].name,String(i))));
    location.value = String(site);
    user.value=actor.id;
    if(scoped) {
      get('scope').textContent=sites[site].name+' · '+actor.org;
      get('alerts').hidden=actor.role==='guard';
      history.replaceState(null,'','#communications/'+(site+1)+'/'+actor.id);
    }
  }
  function controls() {
    const locked = busy || !!pending;
    refresh.disabled = busy;
    refresh.textContent = pending && !busy ? 'Retry same request' : 'Refresh';
    user.disabled = location.disabled = locked;
    for (const b of [...tabs,person]) b.disabled = locked || !data;
    for (const b of root.querySelectorAll('#cm-access button,.cm-layout button,.cm-write input,.cm-write select,.cm-write textarea'))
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
      · ${esc(e.source)}${e.requestedBy ? ' (simulated by ' + esc(e.requestedBy) + ')' : ''}<small>${stamp(e.at)}${e.requestId?' · '+esc(e.requestId):''}</small></li>`).join('');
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
    const feed = data.rows.filter(r => r.kind === channel &&
      (channel !== 'chat' || r.author.id === peer || r.targets[0].id === peer));
    const matches=(r,value)=>value==='All' || (channel==='radio'?r.direction===value:
      r.targets.some(t=>value==='Pending'?t.state==='Sent':['Failed','Withheld'].includes(t.state)));
    const options=channel==='radio'?['All','Incoming','Outgoing']:['All','Pending','Failed or withheld'];
    if(scoped) get('filters').innerHTML=options.map(f=>`<button data-filter="${f}" aria-pressed="${f===filter}">${f} <b>${feed.filter(r=>matches(r,f)).length}</b></button>`).join('');
    const rows=feed.filter(r=>matches(r,filter));
    get('heading').textContent = channels[channel];
    list.innerHTML = rows.map(entry).join('') || (filter!=='All' ?
      '<div class="cm-empty"><h3>No matching entries</h3><p>Choose All to see this channel.</p></div>' :
      `<div class="cm-empty">${icon(channel === 'radio' ? 'book' : 'chat')}<h3>No entries yet</h3>
      <p>${channel === 'radio' ? 'Recorded radio exchanges appear here.' : 'Your posts and confirmed incoming messages appear here.'}</p></div>`);
    for (const el of list.querySelectorAll('article')) {
      const id = el.dataset.row;
      if (open.includes(id)) el.querySelector('details').open = true;
      if (active === id) el.querySelector('summary').focus({preventScroll:true});
    }
  }
  get('filters').onclick=e=>{
    const value=e.target.closest('[data-filter]')?.dataset.filter;
    if(!value || busy || pending || paused) return;
    filter=value;
    renderList();
    list.scrollTop=0;
    get('filters').querySelector('[aria-pressed=true]').focus({preventScroll:true});
  };
  function renderAccess() {
    const grant=data.guardAccess;
    if(!grant) return;
    const panel=get('access'),expanded=panel.querySelector('details')?.open;
    panel.innerHTML=`<details ${expanded?'open':''}><summary>Guard access drill · ${grant.enabled?'Active':'Revoked'}</summary>
      <p>Only this site’s training mailbox changes. Messages awaiting a guard receipt will stay withheld on a late delivery attempt, even after access returns.</p>
      <button>${grant.enabled?'Revoke demo guard access':'Restore demo guard access'}</button>
      ${grant.changes.map(e=>`<p>${e.enabled?'Restored':'Revoked'} · ${esc(e.source)} · ${stamp(e.at)}</p>`).reverse().join('')}</details>`;
    panel.querySelector('button').onclick=()=>{
      if(busy || pending || paused) return;
      submit({kind:'access',shiftId,target:grant.guard,enabled:!grant.enabled});
    };
  }
  function submit(body,draftKey) {
    const key=crypto.randomUUID();
    if(scoped) Object.assign(body,{commandId:key,org:actor.org,site:site+1,rosterVersion:data.rosterVersion});
    pending={key,draftKey,body};
    update();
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
    const draftKey = JSON.stringify([actor.id,site,channel,data.rosterVersion,bulletin ? data.peers.map(p => p.id) : radio ? '' : peer]);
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
      submit({shiftId,kind:channel,text:text.value,recipients,
        direction:direction?.value ?? '',lost:get('lost')?.checked ?? false},draftKey);
    };
  }
  list.onclick = e => {
    const button = e.target.closest('[data-result]');
    if (!button || paused || pending || busy) return;
    const id = button.closest('article').dataset.row, target = button.closest('.cm-sim').dataset.target;
    const row = data.rows.find(r => r.id === id);
    submit({kind:'receipt',shiftId,id,target,version:row.version,outcome:button.dataset.result});
  };
  function clearView() {
    data = null;
    get('access').replaceChildren();
    get('filters').replaceChildren();
    filter='All';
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
    if (busy) {controls();storageStatus(root,cmd?'Saving':'Loading');}
    try {
      const res = await fetch(api + '/communications/' + (site+1),{method:cmd ? 'POST' : 'GET',
        signal:AbortSignal.timeout(5000),cache:'no-store',headers:{'X-Demo-Actor':actor.id,...(cmd ?
          {'Content-Type':'application/json','Idempotency-Key':cmd.key} : {})},body:cmd ? JSON.stringify(cmd.body) : undefined});
      if (disposed || n !== ticket) return;
      if (res.status === 403 || (cmd && [400,409,413].includes(res.status))) {
        storageStatus(root,'Rejected');
        pending = null;
        paused = true;
        if (res.status === 403) { clearView(); drafts.clear(); list.textContent = 'Access unavailable.'; }
        note('Action unavailable. Refresh and check the site, recipients and history.',true);
        return;
      }
      if(scoped && res.status===503 && (await res.json()).code==='AUDIT_UNAVAILABLE') {
        clearView();
        paused=true;
        storageStatus(root,'Unconfirmed');
        note('Local audit unavailable. No update confirmed. Preserve the site journal for review.',true);
        return;
      }
      if (!res.ok) throw new Error();
      const next = await res.json();
      if (disposed || n !== ticket) return;
      if (next.shiftId !== shiftId || next.site !== site || next.actor !== actor.id ||
          (cmd && next.receipt?.key !== cmd.key)) throw new Error();
      if(scoped && (next.org!==actor.org || (cmd && (next.receipt.actorId!==actor.id ||
        next.receipt.kind!==cmd.body.kind || next.receipt.org!==actor.org || next.receipt.site!==site+1)))) throw new Error();
      if(!background) storageStatus(root,cmd?'Saved':'Ready',next.receipt?.requestId);
      paused = false;
      pending = null;
      const accessChanged=data && next.rosterVersion!==data.rosterVersion;
      const reset = !data || accessChanged || cmd?.draftKey || JSON.stringify(next.peers) !== JSON.stringify(data.peers);
      const changed = JSON.stringify(data?.rows) !== JSON.stringify(next.rows);
      data = next;
      if (cmd?.draftKey) {drafts.delete(cmd.draftKey);filter='All';}
      if(reset) renderAccess();
      if (reset) renderChannel();
      else if (changed || cmd) renderList();
      if(cmd?.body.kind==='access') {
        note('Guard mailbox access '+(next.guardAccess.enabled?'restored.':'revoked.'));
        refocus=get('access').querySelector('button');
      } else if (cmd) {
        note(next.receipt.id + (next.replay?' · Original confirmation recovered.':cmd.body.kind === 'radio' ? ' recorded.' : cmd.body.kind === 'receipt' ?
          ' · Demo receipt recorded.' : ' submitted. Check the delivery status below.'));
        refocus = list.querySelector('article[data-row="' + next.receipt.id + '"] summary');
      } else if(accessChanged) note('Site access changed. Review recipients before continuing.',true);
      else if (!background) note();
      else if (changed) note('Site records updated.');
    } catch {
      if (disposed || n !== ticket) return;
      // A paused poll cannot confirm current mailbox access. Hide the last private
      // snapshot, keeping only the local draft and exact retry command in memory.
      if(scoped) {clearView();list.textContent='Reconnect to check site access.';}
      paused = true;
      storageStatus(root,cmd?'Unconfirmed':'Unavailable');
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
  person.onchange = () => { filter='All'; peer = person.value; renderChannel(); controls(); if (!paused) note(); };
  for (const b of tabs) b.onclick = () => {
    filter='All';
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
