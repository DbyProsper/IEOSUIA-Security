// Rows are kept oldest first. Only advance the resume position after validating an entire batch.
export function mergeBatch(state,b,s) {
  const require = condition => { if (!condition) throw new Error('Stream position mismatch'); };
  require(b.session === s.session && b.company === s.company && b.site === s.site && b.shiftId === s.shiftId);
  require(Number.isSafeInteger(b.start) && b.start >= 0 && Number.isSafeInteger(b.end) &&
    Array.isArray(b.rows) && b.rows.length <= 6 && b.end === b.start+b.rows.length &&
    typeof b.cursor === 'string' && b.cursor.startsWith(b.end+'.') &&
    (b.start ? typeof b.older === 'string' && b.older.startsWith(b.start+'.') : b.older === null));
  require(b.type === 'ready' || b.rows.length > 0);
  require(!b.sites || ['snapshot','ready'].includes(b.type));
  const history = b.type === 'history';
  if (history) require(state.older && b.cursor === state.older && b.end === state.rows[0].seq-1);
  else if (b.type === 'snapshot') require(!state.cursor);
  else if (b.type === 'ready') require(!b.rows.length && b.end === state.end && (!state.cursor || state.cursor === b.cursor));
  else require(state.cursor && ['replay','update'].includes(b.type) && b.start === state.end &&
    (state.end === 0 || b.older === state.cursor));
  const ids = new Set(state.rows.map(r => r.id));
  for (const [i,r] of b.rows.entries()) {
    require(r.seq === b.start+i+1 && r.id && !ids.has(r.id) && s.sites.includes(r.site) &&
      (s.site === 'all' || s.site === r.site) && Number.isFinite(Date.parse(r.at)) &&
      ['Alert','Response','Training'].includes(r.category));
    ids.add(r.id);
  }
  if (history) return {...state,rows:[...b.rows,...state.rows],older:b.older};
  return {rows:[...state.rows,...b.rows],end:b.end,cursor:b.cursor,older:state.cursor ? state.older : b.older};
}

// A connection may end between replay pages. Only ready commits the pending rows and scope.
export function catchUp(state,scope) {
  let staged = state, pending = scope;
  return b => {
    if (b.type !== 'ready' && b.type !== (state.cursor ? 'replay' : 'snapshot'))
      throw new Error('Unexpected stream packet');
    if (b.type !== 'replay') {
      const ids = b.sites.map(s=>s.id);
      if (!ids.length || ids.some(id=>typeof id !== 'string' || !/^[1-9]\d*$/.test(id)) ||
          (pending.sites.length && ids.join() !== pending.sites.join()) ||
          (scope.site !== 'all' && (ids.length !== 1 || ids[0] !== scope.site)))
        return {unavailable:true};
      pending = {...scope,sites:ids};
    }
    staged = mergeBatch(staged,b,pending);
    if (b.type === 'ready') return {state:staged,scope:pending,caught:staged.end-state.end};
  };
}

const empty = () => ({rows:[],end:0,cursor:null,older:null});
const clock = new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Johannesburg',hour:'2-digit',minute:'2-digit',second:'2-digit'});
const day = new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Johannesburg',day:'numeric',month:'short'});
export function mountStream(root,{api,shiftId,storageStatus=()=>{},escapeText:esc,badge,icon,profiles}) {
  root.innerHTML = `<div class="es-tools">
    <label>Demo session<select id="es-session"></select></label>
    <label>Site<select id="es-site"></select></label>
    <span id="es-status" role="status"></span></div>
    <div class="es-layout">
    <section class="panel es-feed" aria-label="Activity">
      <div class="es-head"><h2>Site activity</h2><span id="es-total"></span></div>
      <div id="es-filters" role="group" aria-label="Filter loaded events"></div>
      <div id="es-warning" role="alert"></div>
      <ol id="es-list"></ol><p id="es-empty"></p>
      <button id="es-older" hidden>Load older events</button>
    </section>
    <aside class="es-side">
      <section class="panel"><h2>${icon('pulse')} Connection</h2>
        <dl><dt>Device</dt><dd>DELL · Local demo</dd><dt>Network</dt><dd id="es-link"></dd>
        <dt>Last contact</dt><dd id="es-stamp"></dd><dt>Last replay</dt><dd id="es-replay"></dd>
        <dt>Last sequence</dt><dd id="es-seq"></dd></dl>
        <button id="es-toggle">Disconnect feed</button>
      </section>
      <section class="panel es-drill"><h2>Test a reconnect</h2>
        <p>Disconnect the feed, add a demo event, then reconnect to see it arrive once.</p>
        <button id="es-add" class="primary-action">Add demo event</button>
        <p id="es-message" role="status"></p></section>
      <p class="es-note">${icon('shield')} Viewing an event leaves the original work unchanged.</p>
      <a id="es-queue" hidden target="_blank" rel="noopener">Open alert queue in new tab ↗</a>
    </aside></div>`;
  const get = id => root.querySelector('#es-'+id);
  const user = get('session'), site = get('site'), toggle = get('toggle'), more = get('older'), add = get('add');
  let scope, state, socket, phase, timer, watchdog, retries, generation = 0, fetching = false;
  user.replaceChildren(...profiles.map(p => new Option('Company ' + p.company + ' · ' +
    p.label.replace(/ · [AB]$/,''),p.id)));
  let filter = 'All';
  const matches = (r,kind) => kind === 'All' || r.category === kind;
  const filters = Object.entries({All:'All',Alert:'Alerts',Response:'Responses',Training:'Training'});
  for (const [kind] of filters) {
    const button = document.createElement('button');
    button.onclick = () => { filter = kind; render(); };
    get('filters').append(button);
  }
  function render() {
    const list = get('list');
    const focused = list.contains(document.activeElement) ? document.activeElement.dataset.event : null;
    filters.forEach(([kind,label],i) => {
      const button = get('filters').children[i];
      button.setAttribute('aria-pressed',String(filter === kind));
      button.textContent = label+' '+state.rows.filter(r=>matches(r,kind)).length;
    });
    const shown = state.rows.filter(r=>matches(r,filter)).reverse();
    list.innerHTML = shown.map(r => {
      const at = new Date(r.at);
      const glyph = r.category === 'Training' ? 'book' : r.category === 'Alert' ? 'bell' : 'people';
      const link = scope.queue && r.category !== 'Training'
        ? `<a href="#alerts/${esc(scope.session)}/${esc(r.detail)}" target="_blank" rel="noopener">${esc(r.detail)} ↗</a>`
        : esc(r.detail);
      return `<li tabindex="-1" data-event="${esc(r.id)}"><time datetime="${at.toISOString()}">${clock.format(at)}<small>${day.format(at)}</small></time>
        <i class="es-${glyph}">${icon(glyph)}</i>
        <div><div class="es-line"><strong>${esc(r.title)}</strong>
        ${r.priority ? badge(r.priority,['Critical','High'].includes(r.priority) ? 'high' : 'warn') : badge('Demo')}</div>
        <p>${esc(r.siteName)} · ${link}</p>
        <small>#${r.seq} · ${r.reference === r.detail ? '' : esc(r.reference)+' · '}v${esc(r.version)} · ${esc(r.actor)}</small></div></li>`;
    }).join('');
    if (focused) [...list.children].find(el => el.dataset.event === focused)?.focus({preventScroll:true});
    get('total').textContent = state.cursor ? state.rows.length + ' of ' + state.end + ' · SAST' : '';
    get('seq').textContent = state.cursor ? '#'+state.end : '—';
    get('empty').textContent = shown.length ? '' : state.rows.length ? 'No matches in the loaded events.' :
      state.cursor ? 'No events for this selection yet.' :
      phase === 'Connecting' ? 'Connecting to the local shift…' : 'No events available.';
    more.hidden = !state.older;
    more.disabled = fetching || phase !== 'Live';
  }
  function status(value,warning = '') {
    phase = value;
    storageStatus(root,value);
    get('queue').hidden = phase !== 'Live' || !scope.queueHref;
    get('status').dataset.live = String(value === 'Live');
    get('status').textContent = value;
    get('warning').textContent = warning;
    get('link').textContent = phase === 'Live' ? 'WebSocket · Live' : value;
    toggle.textContent = phase === 'Live' ? 'Disconnect feed' : 'Reconnect feed';
    toggle.setAttribute('aria-disabled',String(phase === 'Connecting'));
    add.disabled = phase === 'Unavailable';
    more.disabled = fetching || phase !== 'Live';
  }
  function stop() {
    clearTimeout(timer);
    clearTimeout(watchdog);
    const old = socket;
    socket = null;
    old?.close();
  }
  function unavailable() {
    stop();
    generation++;
    state = empty();
    get('stamp').textContent = get('replay').textContent = '—';
    site.replaceChildren(new Option('All assigned sites','all'));
    scope.site = 'all';
    scope.sites = [];
    more.removeAttribute('aria-disabled');
    add.removeAttribute('aria-disabled');
    fetching = false;
    get('message').textContent = '';
    status('Unavailable','Session or shift changed. Select a current demo session or reload the page.');
    render();
  }
  function lost() {
    stop();
    status('Interrupted','Updates interrupted. Displayed events may be stale. ' +
      (retries < 3 ? 'Reconnecting automatically…' : 'Reconnect to try again.'));
    if (retries < 3) timer = setTimeout(connect,1000 * 2**retries++);
  }
  function connect() {
    stop();
    const resume = !!state.cursor;
    const receive = catchUp(state,scope);
    status('Connecting',resume ? 'Checking for missed events…' : '');
    const url = new URL(api + '/events',window.location.href);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    url.search = new URLSearchParams({session:scope.session,site:scope.site,shift:shiftId,after:state.cursor ?? ''});
    const ws = socket = new WebSocket(url);
    function watch() {
      clearTimeout(watchdog);
      watchdog = setTimeout(lost,12000);
    }
    watch();
    ws.onclose = ({code}) => {
      if (socket !== ws) return;
      if (code === 4403 || code === 4409) unavailable();
      else lost();
    };
    ws.onmessage = e => {
      if (socket !== ws) return;
      try {
        const b = JSON.parse(e.data);
        if (b.type === 'heartbeat') {
          if (phase !== 'Live' || b.end !== state.end) return lost();
        } else {
          if (phase === 'Live') {
            if (b.type !== 'update') return lost();
            state = mergeBatch(state,b,scope);
          } else {
            const result = receive(b);
            if (result?.unavailable) return unavailable();
            if (result) {
              const {caught} = result;
              state = result.state;
              scope = result.scope;
              if (scope.site === 'all')
                site.replaceChildren(new Option('All assigned sites','all'),...b.sites.map(s => new Option(s.name,s.id)));
              retries = 0;
              status('Live');
              if (resume) {
                get('replay').textContent = caught + (caught === 1 ? ' event' : ' events');
                get('message').textContent = caught ? 'Reconnected. Missed events restored.' : 'Reconnected. No missed events.';
              }
            }
          }
          if (phase === 'Live') render();
        }
        get('stamp').textContent = clock.format(Date.now()) + ' SAST';
        watch();
      } catch { lost(); }
    };
  }
  function reset(changeSession) {
    stop();
    generation++;
    const p = profiles.find(p => p.id === user.value);
    if (changeSession) site.replaceChildren(new Option('All assigned sites','all'));
    const queueHref = p.queue ? '#alerts/'+p.id : p.queue === undefined && p.company === 'A' ? '#alerts' : '';
    scope = {session:p.id,company:p.company,sites:[],site:site.value,shiftId,queue:p.queue,queueHref};
    get('queue').href = queueHref;
    filter = 'All';
    state = empty();
    retries = 0;
    fetching = false;
    add.removeAttribute('aria-disabled');
    more.removeAttribute('aria-disabled');
    get('message').textContent = '';
    get('stamp').textContent = get('replay').textContent = '—';
    connect();
    render();
  }
  async function request(history) {
    const n = generation;
    const button = history ? more : add;
    if (button.getAttribute('aria-disabled') === 'true') return;
    if (history) fetching = true;
    storageStatus(root,history?'Loading':'Saving');
    button.setAttribute('aria-disabled','true');
    get('message').textContent = '';
    try {
      const res = await fetch(api + '/events/' + (history ? 'history' : 'sample'),{
        method:'POST',headers:{'Content-Type':'application/json','X-Demo-Actor':scope.session,
          ...(!history ? {'Idempotency-Key':crypto.randomUUID()} : {})},
        body:JSON.stringify({shiftId,site:scope.site,...(history ? {before:state.older} : {})}),
        signal:AbortSignal.timeout(5000)});
      if (generation !== n) return;
      if (res.status === 403) return unavailable();
      if (!res.ok) throw new Error();
      const b = await res.json();
      if (generation !== n) return;
      storageStatus(root,phase,b.requestId);
      if (history) {
        if (phase !== 'Live') return;
        if (b.type !== 'history') throw new Error();
        state = mergeBatch(state,b,scope);
        render();
        const first = [...get('list').children].find(el=>b.rows.some(r=>r.id===el.dataset.event));
        (first ?? get('filters').querySelector('[aria-pressed=true]')).focus();
        get('message').textContent = b.rows.length === 1 ? '1 older event loaded.' : b.rows.length + ' older events loaded.';
      } else get('message').textContent = phase === 'Live' ? 'Demo event created.' : 'Demo event created. Reconnect to view it.';
    } catch {
      if (generation === n) storageStatus(root,history?'Unavailable':'Unconfirmed');
      if (generation === n) get('message').textContent = history ? 'Could not load history. Try again.' :
        'Demo event unconfirmed. Check the feed before adding another.';
    } finally {
      if (generation === n) {
        if (history) fetching = false;
        button.removeAttribute('aria-disabled');
        button.disabled = history ? phase !== 'Live' : phase === 'Unavailable';
      }
    }
  }
  user.onchange = () => reset(true);
  site.onchange = () => reset(false);
  toggle.onclick = () => {
    if (phase === 'Connecting') return;
    if (phase === 'Live') {
      stop();
      status('Disconnected','Feed disconnected. Events shown are frozen until you reconnect.');
      get('message').textContent = '';
    } else {
      retries = 0;
      connect();
    }
  };
  more.onclick = () => request(true);
  add.onclick = () => request(false);
  reset(true);
  return () => { generation++; stop(); };
}
