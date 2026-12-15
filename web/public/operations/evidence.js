// SEC-027 · Synthetic text samples only. Keep content out of browser storage.
let selectedActor = 'supervisor-01';

export function mountGallery(root, {record,site,actors,api,shiftId,escapeText:esc,badge,icon,snapshotDate}) {
  const url = api + '/incidents/' + encodeURIComponent(record.id) + '/evidence';
  const date = event => esc(snapshotDate.format(new Date(event.at))) + ' SAST';
  const tag = file => badge(file.state,file.state === 'Accepted' ? '' : 'warn');
  root.innerHTML = `
    <section class="panel evidence-tools">
      <div class="panel-head">
        <div><h2>${esc(record.id)} · ${esc(record.name)}</h2><p class="meta">${esc(site)} · Demo files and simulated scan results</p></div>
        <label>Demo user<select id="evidence-actor"></select></label>
      </div>
      <form>
        <label>Demo attachment<select name="sample">
          <option value="summary">Incident summary</option>
          <option value="timeline">Case timeline</option>
          <option value="quarantine">Quarantine test</option>
        </select></label>
        <button class="primary-action" type="submit">Add demo evidence</button>
        <button class="filter" type="button" id="ev-refresh">Refresh</button>
      </form>
      <p class="meta" id="ev-help"></p>
    </section>
    <p role="status" class="ev-status"></p>
    <div id="ev-results"></div>`;
  const actorSelect = root.querySelector('#evidence-actor');
  const form = root.querySelector('form'), sample = form.elements.sample;
  const add = form.querySelector('[type=submit]'), refresh = form.querySelector('#ev-refresh');
  const status = root.querySelector('[role=status]'), results = root.querySelector('#ev-results');
  const help = root.querySelector('#ev-help');
  const profiles = actors.filter(row => row.sites.includes(record.site));
  actorSelect.replaceChildren(...profiles.map(row => new Option(row.label,row.id)));
  if (!profiles.some(row => row.id === selectedActor)) {
    const choose = new Option('Select a user','');
    choose.disabled = true;
    actorSelect.prepend(choose);
    actorSelect.value = '';
  } else actorSelect.value = selectedActor;
  const profile = () => profiles.find(row => row.id === actorSelect.value);
  let data, selected, busy = false, pending;

  function controls() {
    const actor = profile();
    actorSelect.disabled = busy;
    sample.parentElement.hidden = add.hidden = !actor?.canAdd;
    sample.disabled = add.disabled = busy || !data || !actor?.canAdd;
    refresh.disabled = busy || !actor;
    for (const button of results.querySelectorAll('button')) button.disabled = busy;
    help.textContent = !actor ? 'Select a demo user with access to this site.' :
      !actor.canAdd ? 'Review access only. You can inspect accepted samples and custody history.' :
      sample.value === 'quarantine' ? 'A harmless sample will be blocked. Its contents will stay unavailable.' :
      'Creates a text snapshot of this demo case. Only supervisors can download accepted files.';
  }

  function show(preview) {
    if (!data?.files.length) {
      results.innerHTML = '<section class="panel book-empty">' + icon('report') + '<h3>No evidence attached</h3><p>' +
        (profile()?.canAdd ? 'Choose a demo attachment above to start the custody history.' : 'No files available for this incident.') +
        '</p></section>';
      return;
    }
    const file = data.files.find(row => row.id === selected) || data.files[0];
    selected = file.id;
    const accepted = file.state === 'Accepted';
    results.innerHTML = `
      <div class="ev-layout">
        <section class="panel ev-list">
          <div class="panel-head"><h2>Evidence gallery</h2>${badge(data.files.length)}</div>
          ${data.files.map(row => `<button type="button" data-file="${esc(row.id)}" aria-pressed="${row.id === selected}">
            <span class="ev-line"><span class="meta">${esc(row.id)}</span>${tag(row)}</span>
            <strong>${esc(row.title)}</strong>
            <span class="meta">${esc(row.events[0].actor)} · ${row.bytes} bytes</span>
          </button>`).join('')}
        </section>
        <section class="panel ev-detail" aria-label="Selected evidence">
          <div class="ev-line"><h2>${esc(file.title)}</h2>${tag(file)}</div>
          <p class="meta">${esc(file.name)} · ${file.bytes} bytes · ${date(file.events[0])}</p>
          <div class="ev-hash"><strong>SHA-256</strong><code>${esc(file.sha256)}</code></div>
          ${accepted ? `<div class="ev-actions">
            <button class="primary-action" type="button" data-access="${preview === undefined ? 'preview' : 'hide'}">
              ${preview === undefined ? 'Preview file' : 'Hide preview'}</button>
            ${profile().canDownload ? '<button class="filter" type="button" data-access="download">Download .txt</button>' : ''}
          </div>` : '<p class="ev-blocked">Quarantined by the simulated scan. Preview and download are blocked.</p>'}
          ${preview === undefined ? '' : '<pre tabindex="0">' + esc(preview) + '</pre>'}
          <h3>Custody history</h3>
          <ol>${file.events.map(event => `<li><div><strong>${esc(event.label)}</strong>
            <p class="meta">${esc(event.actor)}</p></div><time class="meta">${date(event)}</time></li>`).join('')}</ol>
        </section>
      </div>`;
  }

  async function run(action = 'list') {
    if (busy || !profile()) return;
    const actor = profile(), reading = action === 'list', adding = action === 'add';
    const file = data?.files.find(row => row.id === selected);
    const headers = {'X-Demo-Actor':actor.id};
    const options = {headers,cache:'no-store',signal:AbortSignal.timeout(8000)};
    const path = reading || adding ? url : url + '/' + encodeURIComponent(selected) + '/' + action;
    if (!reading) {
      const body = JSON.stringify(adding ? {shiftId,sample:sample.value,version:data.version} : {shiftId});
      const signature = JSON.stringify([actor.id,path,body]);
      if (pending?.signature !== signature) pending = {signature,key:crypto.randomUUID()};
      headers['Idempotency-Key'] = pending.key;
      headers['Content-Type'] = 'application/json';
      Object.assign(options,{method:'POST',body});
    }
    const focused = document.activeElement;
    busy = true;
    controls();
    status.textContent = reading ? 'Loading evidence…' : 'Checking evidence…';
    try {
      const response = await fetch(path,options);
      if (!response.ok) throw Object.assign(new Error(),{status:response.status});
      const result = await response.json();
      if (!root.isConnected) return;
      if (result.actor !== actor.id || result.shiftId !== shiftId || result.incidentId !== record.id ||
          !Number.isSafeInteger(result.version) || !Array.isArray(result.files) ||
          !result.files.every(row => row.incidentId === record.id && /^EV-\d+$/.test(row.id) &&
            row.name === record.id + '-' + row.id + '.txt' && ['Accepted','Quarantined'].includes(row.state) &&
            Number.isSafeInteger(row.bytes) && /^[a-f0-9]{64}$/.test(row.sha256) &&
            Array.isArray(row.events) && row.events.length && row.events.every(e => Number.isFinite(Date.parse(e.at)))) ||
          (adding && !result.files.some(row => row.id === result.saved))) throw new Error();
      let preview, message = '';
      if (!reading && !adding) {
        const content = result.content;
        if (!file || file.state !== 'Accepted' || content?.id !== file.id || typeof content.text !== 'string' ||
            !result.files.some(row => row.id === file.id && row.state === 'Accepted' && row.sha256 === file.sha256)) throw new Error();
        const bytes = new TextEncoder().encode(content.text);
        const digest = await crypto.subtle.digest('SHA-256',bytes);
        if (!root.isConnected) return;
        if (bytes.length !== file.bytes || Array.from(new Uint8Array(digest),b => b.toString(16).padStart(2,'0')).join('') !== file.sha256) {
          throw Object.assign(new Error(),{integrity:true});
        }
        if (action === 'preview') preview = content.text;
        else {
          const link = document.createElement('a');
          link.href = URL.createObjectURL(new Blob([bytes],{type:'text/plain;charset=utf-8'}));
          link.download = file.name;
          link.click();
          setTimeout(() => URL.revokeObjectURL(link.href),10000);
        }
        message = 'SHA-256 verified · ' + (action === 'preview' ? 'Preview opened.' : 'Download requested.');
      }
      if (adding) {
        selected = result.saved;
        message = selected + ' attached · ' + result.files.find(row => row.id === selected).state + ' by simulated scan.';
      }
      data = result;
      delete data.content;
      pending = null;
      show(preview);
      status.textContent = message;
    } catch (error) {
      if (error.status === 403 || reading || error.integrity || error.status === 409) {
        results.replaceChildren();
        data = null;
      }
      status.textContent = error.integrity ? 'Checksum mismatch. File blocked.' :
        error.status === 409 ? 'The case changed or a limit was reached. Refresh before trying again.' :
        error.status === 403 ? 'Evidence unavailable for this demo user.' :
        'Could not confirm the request. Retry with the same details or refresh.';
    } finally {
      busy = false;
      controls();
      if (root.isConnected && document.activeElement === document.body) {
        if (!data) refresh.focus();
        else if (root.contains(focused)) focused.focus();
        else if (action === 'preview' || action === 'download') {
          results.querySelector(action === 'preview' ? '[data-access="hide"]' : '[data-access="download"]')?.focus();
        }
      }
    }
  }
  actorSelect.onchange = () => {
    selectedActor = actorSelect.value;
    data = pending = null;
    results.replaceChildren();
    run();
  };
  sample.onchange = controls;
  refresh.onclick = () => run();
  form.onsubmit = event => { event.preventDefault(); if (data && profile()?.canAdd) run('add'); };
  results.onclick = event => {
    const button = event.target.closest('button');
    if (!button || busy) return;
    const {file,access} = button.dataset;
    if (file || access === 'hide') {
      selected = file || selected;
      status.textContent = '';
      show();
      results.querySelector(file ? '[aria-pressed="true"]' : '[data-access="preview"]')?.focus();
    } else if (access === 'preview' || access === 'download') run(access);
  };
  controls();
  run();
}
