const endpoint='/api/preview/operations/certifications';
const actions={submit:'Submit for review',verify:'Verify',reject:'Reject',revoke:'Revoke'};
const confirmations={submit:'Submit for review',verify:'Confirm verification',reject:'Confirm rejection',revoke:'Confirm revocation'};
const outcomes={submit:'Submitted for supervisor review',verify:'Verified',reject:'Rejected',revoke:'Revoked'};
const errors={STALE:'The record or date changed. Refresh before continuing.',EVIDENCE:'Sample details changed. Refresh before submitting.',
  EXPIRED:'This evidence expired. Reject it and request a new sample.',TERMINATED:'This staff record is closed.',
  INVALID_COMMAND:'Check the date or reason.',FULL:'The demo history limit was reached.'};
const stamp=new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Africa/Johannesburg'});
const date=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
const fmt=d=>date.format(new Date(d));
const tag=state=>`<span class="ct-tag" data-state="${state}">${state}</span>`;
const decision=c=>tag(c.allowed?'Eligible':'Blocked');

export function mountCertifications(root,actors,shiftId,esc,initial,selected,remember,storageStatus) {
  if(!document.querySelector('#ct-style')) {
    const css=document.createElement('link');
    css.id='ct-style';
    css.rel='stylesheet';
    css.href=new URL('./certifications.css',import.meta.url);
    document.head.append(css);
  }
  root.innerHTML=`<div class="ct-bar"><label>Demo profile<select id="ct-actor">${actors.map(a=>
    `<option value="${esc(a.id)}">${esc(a.label)}</option>`).join('')}</select></label>
    <button id="ct-refresh">Refresh</button><small>Fictional evidence only · SAST</small></div>
    <p role="status" tabindex="-1" id="ct-status"></p><div id="ct-work"></div>`;
  const find=q=>root.querySelector(q);
  const profile=find('#ct-actor'),work=find('#ct-work'),status=find('#ct-status'),refresh=find('#ct-refresh');
  if(initial) profile.value=initial;
  let model,current,busy=false,controller,filter='All guards',lastCheck;
  const hasAlert=r=>r.items.some(i=>i.alert);
  const pending=r=>r.items.some(i=>i.pending) && r.state!=='Terminated';
  const filters={'All guards':()=>true,'Expiry alerts':hasAlert,'Awaiting review':pending,'Shift blocked':r=>!r.check.allowed};
  const evidence=s=>`<small>${esc(s.source)}<br>${fmt(s.from)} – ${fmt(s.until)}</small>`;
  function history(r) {
    return `<section class="ct-history"><h3>Register history (${r.history.length})</h3>${r.history.map(h=>{
      const source=h.before?.pending && ['verify','reject'].includes(h.op)?h.before.pending:
        h.op==='submit'?h.after.pending:h.before?.current;
      return `<details><summary>${h.check?'Shift check · '+(h.check.allowed?'Eligible':'Blocked'):
        outcomes[h.op]+' · '+r.items.find(i=>i.type===h.type).label} <small>${stamp.format(h.at)} SAST</small></summary>
        <p>${esc(h.by)} · Staff v${h.staffVersion} · Register v${h.version}</p>
        ${h.check?`<p>${fmt(h.check.date)} · ${model.shifts[h.check.slot]} · ${esc(h.check.reasons.join(', ')||'Requirements met')}</p>`:
          evidence(source)}
        ${h.reason?`<p>${esc(h.reason)}</p>`:''}<small>${h.requestId}</small></details>`;
    }).join('')||'<p>No changes recorded.</p>'}</section>`;
  }
  function item(i) {
    const {type,label,required,current:c,pending:p,state,alert}=i;
    const hr=model.role==='hr',closed=current.state==='Terminated';
    const action=(op,title=actions[op])=>`<button type="button" data-op="${op}" data-type="${type}"
      aria-label="${title} ${label}" class="${op==='submit'||op==='verify'?'ct-main':'ct-danger'}">${title}</button>`;
    return `<article><div class="ct-line"><h3>${label}</h3><small>${required?'Required':'Optional'}</small>${tag(state)}</div>
      ${c?`<p>${fmt(c.from)} – ${fmt(c.until)} · ${esc(c.verifiedBy)}</p><small>${esc(c.source)}</small>`:
        '<p>No verified record</p>'}
      ${alert?`<p class="ct-alert">${state==='Expired'?'Expired':'Renewal reminder'} · ${fmt(alert.due)} · ${required?'Required for shifts':'Advisory only'}</p>`:''}
      ${p?`<div class="ct-pending"><b>${c?'Renewal pending':'Awaiting verification'}</b>${evidence(p)}
        ${hr && !closed?`<small>Review as Supervisor · ${model.org} · ${current.branch}</small>`:''}</div>`:''}
      ${closed?'':`<div class="ct-line">${hr?
        (!p?action('submit',c?'Renew':'Add evidence for'):'')+(c&&!c.revoked?action('revoke'):''):
        p?action('verify')+action('reject'):''}</div>`}
      <div id="ct-${type}"></div></article>`;
  }
  function detail() {
    const r=current;
    if(!r) return '<p class="ct-pad">No matching guards. Choose another filter.</p>';
    const c=lastCheck??r.check;
    return `<header><div class="ct-line"><h2>${esc(r.name)}</h2>${tag(r.state)}</div>
      <small>${r.id} · ${r.branch} · Company ${model.org}</small>
      ${model.role==='hr'?'<a href="#staff">Guard profile →</a>':''}</header>
      <section class="ct-check"><h3>Assignment check</h3>
      <form class="ct-line" data-op="check">
        <label>Shift date<input name="date" type="date" value="${c.date}" min="${model.today}" required></label>
        <label>Shift<select name="slot">${Object.entries(model.shifts).map(([k,v])=>
          `<option value="${k}" ${k===c.slot?'selected':''}>${v}</option>`).join('')}</select></label>
        <button class="ct-main">Check shift</button></form>
      <div id="ct-result" tabindex="-1" role="status" data-blocked="${!c.allowed}"><b>${c.allowed?'Eligible':'Blocked'} · ${fmt(c.date)} · ${model.shifts[c.slot]}</b>
        <p>${esc(c.reasons.join(' • ')||'All requirements met')}</p></div>
      <small>Checks the full shift without scheduling it. Dates include the last valid day.</small></section>
      ${r.items.map(item).join('')}${history(r)}`;
  }
  function draw(id) {
    const rows=model.rows.filter(filters[filter]);
    current=rows.find(r=>r.id===id)??rows[0];
    remember(profile.value,current?.id);
    work.innerHTML=`<div class="ct-policy"><b>Company ${model.org} · Required for shifts</b> ${model.required.join(' + ')}
      <small>Expiry reminders start ${model.reminderDays} days before the last valid day.</small></div>
      <div class="ct-filters">${Object.entries(filters).map(([name,match])=>`<button data-filter="${name}"
        aria-pressed="${filter===name}">${name}<strong>${model.rows.filter(match).length}</strong></button>`).join('')}</div>
      <div class="ct-grid"><section class="panel ct-list"><h2>Certification register</h2><small>Eligibility for today’s day shift</small>
      <label>Guard<select id="ct-guard">${rows.map(r=>`<option value="${r.id}" ${r===current?'selected':''}>${esc(r.name)} · ${r.id}</option>`).join('')}</select></label>
      <div>${rows.map(r=>`<button data-guard="${r.id}" aria-pressed="${r===current}"><span class="ct-line"><b>${esc(r.name)}</b>${decision(r.check)}</span>
        <small>${r.id} · ${r.branch}</small>${r.items.filter(i=>i.alert||i.pending).map(i=>
          `<small class="ct-note">${i.label} · ${i.pending?'Pending':i.state}</small>`).join('')}</button>`).join('')||'<p class="ct-pad">No matches</p>'}</div>
      </section><section class="panel ct-detail" aria-label="Credential details">${detail()}</section></div>`;
    find('#ct-guard').onchange=e=>select(e.target.value);
    const choice=find('[data-guard][aria-pressed=true]');
    if(choice) choice.parentElement.scrollTop=choice.offsetTop-choice.parentElement.offsetTop;
    const form=find('[data-op=check]');
    if(form) form.oninput=()=>{find('#ct-result').textContent='Run the check for this shift.';find('#ct-result').removeAttribute('data-blocked');};
  }
  function select(id) {
    lastCheck=null;
    status.textContent='';
    draw(id);
  }
  function showForm(op,type) {
    const i=current.items.find(i=>i.type===type);
    const sample=op==='submit'?i.sample:op==='revoke'?i.current:i.pending;
    const title=op==='submit'?'Attach sample':actions[op];
    const target=find('#ct-'+type);
    for(const form of work.querySelectorAll('article form')) form.remove();
    target.innerHTML=`<form class="ct-review" data-op="${op}" data-type="${type}">
      <h3>${title} · ${i.label}</h3><p>${esc(current.name)} · ${current.id}</p>${evidence(sample)}
      ${op==='submit'?'<p>This demo uses a prefilled sample. A supervisor must verify it before it counts.</p>':
        `<label>${op==='verify'?'Verification notes':'Reason'}<input name="reason" maxlength="120" required placeholder="Fictional details only"></label>`}
      <div class="ct-line"><button class="ct-main">${confirmations[op]}</button>
      <button type="button" data-cancel>Cancel</button></div></form>`;
    target.querySelector('input,button').focus();
  }
  async function request(command) {
    if(busy) return;
    busy=work.inert=profile.disabled=refresh.disabled=true;
    controller=new AbortController();
    const actor=profile.value,id=current?.id??selected;
    status.textContent=command?'Updating…':'Loading…';
    status.className='';
    if(!command) work.replaceChildren();
    try {
      const headers={'X-Demo-Actor':actor};
      if(command) Object.assign(headers,{'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()});
      const res=await fetch(endpoint,{headers,signal:controller.signal,method:command?'POST':'GET',
        body:command?JSON.stringify({...command,id,org:model.org,shiftId,today:model.today,
          version:current.version,staffVersion:current.staffVersion}):undefined});
      const data=await res.json();
      if(!root.isConnected) return;
      if(!res.ok || data.shiftId!==shiftId || data.actor!==actor || (command && data.receipt?.op!==command.op))
        throw new Error(data.code);
      storageStatus?.(root,command?(data.replay?'Recovered':'Saved'):'local demo',data.receipt?.requestId);
      model=data;
      selected=undefined;
      lastCheck=data.receipt?.check;
      if(!model.rows.some(r=>r.id===id && filters[filter](r))) filter='All guards';
      draw(id);
      work.inert=false;
      status.textContent='';
      if(lastCheck) find('#ct-result').focus();
      else if(command) {
        status.textContent=outcomes[command.op]+' · '+current.name+' · '+current.items.find(i=>i.type===command.values.type).label;
        status.focus();
      }
    } catch(e) {
      if(!root.isConnected) return;
      storageStatus?.(root,command?'Unconfirmed':'Unavailable');
      work.replaceChildren();
      status.className='ct-error';
      status.textContent=errors[e.message]??'Refresh the register and check history before trying again.';
      status.focus();
    } finally {
      busy=work.inert=profile.disabled=refresh.disabled=false;
    }
  }
  profile.onchange=()=>{filter='All guards';request();};
  refresh.onclick=()=>request();
  work.onclick=e=>{
    if(busy) return;
    if(e.target.closest('a[href="#staff"]')) remember(profile.value,current.id,true);
    const b=e.target.closest('button');
    if(!b) return;
    if(b.dataset.filter) {filter=b.dataset.filter;select(current?.id);}
    if(b.dataset.guard) select(b.dataset.guard);
    if(b.hasAttribute('data-cancel')) b.closest('form').remove();
    if(b.dataset.op) showForm(b.dataset.op,b.dataset.type);
  };
  work.onsubmit=e=>{
    e.preventDefault();
    const {op,type}=e.target.dataset;
    const values=Object.fromEntries(new FormData(e.target));
    if(op!=='check') {
      const i=current.items.find(i=>i.type===type);
      values.type=type;
      if(op==='submit') Object.assign(values,i.sample);
      else values.source=(op==='revoke'?i.current:i.pending).source;
    }
    request({op,values});
  };
  request();
  return ()=>controller?.abort();
}
