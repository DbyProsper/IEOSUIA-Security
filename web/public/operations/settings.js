// SEC-005. Company settings for the synthetic operations workspace.
const endpoint='/api/preview/operations/settings';
const names={heading:'Report heading',target:'Coverage target',notices:'Coverage notices',csv:'CSV exports',limit:'Row limit'};
const display=(key,v)=>typeof v==='boolean'?(v?'On':'Off'):v+(key==='target'?'%':'');
const changes=(a,b)=>Object.keys(names).filter(k=>a[k]!==b[k]);
const time=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Johannesburg',day:'numeric',month:'short',
  hour:'2-digit',minute:'2-digit',second:'2-digit'});
const errors={STALE:'Settings changed in another tab. Refresh to load the latest version before editing.',
  SHIFT_CHANGED:'The preview restarted. Reload this page.',UNAVAILABLE:'Settings unavailable for this profile.',
  LIMIT:'Choose a row limit from 1 to 2,000.',INVALID_SETTINGS:'Check the heading and numeric limits.',
  FULL:'This demo company has reached 100 changes.',
  UNCHANGED:'No changes to save.',KEY_CONFLICT:'This request was already used. Refresh and review the history.'};

export function mountSettings(root,actors,shiftId,esc,initial,remember,storageStatus) {
  if (!document.querySelector('#settings-style')) {
    const link=document.createElement('link');
    link.id='settings-style';
    link.rel='stylesheet';
    link.href=new URL('./settings.css',import.meta.url);
    document.head.append(link);
  }
  const $=q=>root.querySelector(q);
  root.innerHTML=`<div class="cs-tools"><label>Demo profile<select id="cs-actor">${actors.map(a=>
    `<option value="${esc(a.id)}">${esc(a.label)}</option>`).join('')}</select></label>
    <button id="cs-refresh">Refresh</button><small>Local preview · ${storageStatus?'Changes saved by company':'Changes reset on restart'}</small></div>
    <p tabindex="-1" role="status"></p><div id="cs-body"></div>`;
  const actor=$('#cs-actor'),body=$('#cs-body'),refresh=$('#cs-refresh'),status=$('[role=status]');
  if (actors.some(a=>a.id===initial)) actor.value=initial;
  let current;
  function message(text,warn=false) {
    status.textContent=text;
    status.classList.toggle('cs-warn',warn);
    if (text) status.focus();
  }
  function entry(r) {
    const keys=changes(r.before,r.after);
    return `<details><summary><b>v${r.version}</b> ${keys.map(k=>names[k]).join(' · ')}
      <small>${esc(r.by)} · ${time.format(r.at)} SAST</small></summary>
      ${keys.map(k=>`<p><b>${names[k]}</b> · ${esc(display(k,r.before[k]))} → ${esc(display(k,r.after[k]))}</p>`).join('')}
      <small>Request ${esc(r.requestId)}</small></details>`;
  }
  function render(model) {
    const {owner,values:v,org,version,history,plan}=model;
    const disabled=owner?'':'disabled';
    function toggle(k,help,lock='') {
      return `<label class="cs-toggle"><span>${names[k]}<small>${help}</small></span>
        <input id="cs-${k}" type="checkbox" role="switch" aria-label="${names[k]}" ${model.flags[k]?'checked':''} ${lock}></label>`;
    }
    body.innerHTML=`<div class="cs-grid"><form>
      <div class="cs-company"><span aria-hidden="true">${org}</span><div><small>COMPANY ${org} · VERSION ${version}</small>
        <h2>${esc(v.heading)}</h2></div></div>
      <div class="cs-edit">
        <h2>Analytics preferences</h2>
        <p>These settings apply to internal Analytics reports for Company ${org}.</p>
        <div class="cs-fields"><label>Report heading<input id="cs-heading" required maxlength="48" value="${esc(v.heading)}"></label>
          <label>Coverage target (%)<input id="cs-target" required type="number" min="1" max="100" value="${v.target}"></label></div>
        ${toggle('notices','Show a notice in Analytics when shift coverage falls below target.')}
        ${toggle('csv','Allow authorized users to export the report as a CSV file.',disabled)}
        <label class="cs-limit">Row limit per export<input id="cs-limit" type="number" required min="1" max="2000" value="${v.limit}" ${disabled}></label>
        <small>${owner?'1–2,000 rows across both periods. Reports over the limit stay on screen.':'Only company owners can change CSV access and the row limit.'}</small>
        <div class="cs-actions"><small id="cs-count" aria-live="polite"></small>
          <button type="button" id="cs-reset">Discard</button><button class="cs-save">Save changes</button></div>
        ${owner?`<a id="cs-open" href="#analytics/${org}">View report in Analytics →</a>`:''}
      </div></form>
      <div class="cs-side"><section><h2>Restricted features</h2><p>Locked off in this preview.</p>
        ${[['tracking','Live tracking'],['dispatch','Dispatch'],['externalMessaging','External messaging']].map(([k,name])=>
          `<div class="cs-line">${name}<span>${model.flags[k]?'On':'Off'}</span></div>`).join('')}</section>
        ${owner?`<section><h2>Subscription</h2><p>${plan?esc(plan.plan??'No current plan')+' · '+esc(plan.access.toLowerCase()):'Plan unavailable'}</p>
          <a href="#subscriptions/${org}">Manage demo plan →</a></section>`:''}
        <section><h2>Change history</h2>${history.length?history.map(entry).join(''):'<p>Saved changes will appear here.</p>'}</section>
      </div></div>`;
    const form=$('form'),save=$('.cs-save'),reset=$('#cs-reset'),heading=$('#cs-heading');
    const draft=()=>({heading:heading.value.trim(),target:$('#cs-target').valueAsNumber,
      notices:$('#cs-notices').checked,csv:$('#cs-csv').checked,limit:$('#cs-limit').valueAsNumber});
    function update() {
      const values=draft(),n=changes(v,values).length;
      heading.setCustomValidity(!values.heading || /[\p{Cc}\p{Cf}\p{Cs}<>]/u.test(values.heading)?
        'Enter a short heading without angle brackets or control characters.':'');
      $('#cs-count').textContent=n?n+' unsaved change'+(n===1?'':'s'):'Up to date';
      save.disabled=reset.disabled=!n;
    }
    form.oninput=()=>{message('');update();};
    reset.onclick=()=>{form.reset();update();message('Draft discarded.');};
    form.onsubmit=e=>{
      e.preventDefault();
      if (body.inert || save.disabled) return;
      load({org,version,shiftId,values:draft()});
    };
    update();
  }
  async function load(input) {
    current?.abort();
    const controller=current=new AbortController(),id=actor.value;
    const profile=actors.find(a=>a.id===id);
    remember(id);
    const active=()=>root.isConnected && current===controller && actor.value===id;
    if (!input) body.replaceChildren();
    refresh.disabled=true;
    actor.disabled=body.inert=!!input;
    status.textContent=input?'Saving…':'Loading…';
    try {
      const res=await fetch(endpoint,{signal:controller.signal,cache:'no-store',method:input?'POST':'GET',
        headers:{'X-Demo-Actor':id,...(input?{'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()}:{})},
        body:input?JSON.stringify(input):undefined});
      const model=await res.json();
      if (!active()) return;
      if (!res.ok) {
        storageStatus?.(root,input?'Unconfirmed':'Unavailable');
        if (['STALE','SHIFT_CHANGED','UNAVAILABLE'].includes(model.code)) body.replaceChildren();
        message(errors[model.code]??'Request refused. Refresh the preview.',true);
        return;
      }
      if (model.actor!==id || model.org!==profile.org || model.shiftId!==shiftId ||
          (input && model.receipt?.version!==input.version+1)) throw new Error();
      render(model);
      storageStatus?.(root,input?(model.replay?'Recovered':'Saved'):'local demo',model.receipt?.requestId);
      message(input?'Company '+model.org+' settings saved · Version '+model.version+'.':'');
    } catch {
      if (!active()) return;
      body.replaceChildren();
      storageStatus?.(root,input?'Unconfirmed':'Unavailable');
      message(input?'Save unconfirmed. Refresh and check change history.':'Unable to read settings. Reload the preview.',true);
    } finally {
      if (active()) actor.disabled=refresh.disabled=body.inert=false;
    }
  }
  actor.onchange=refresh.onclick=()=>load();
  load();
  return ()=>current?.abort();
}
