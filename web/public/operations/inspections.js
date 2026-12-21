const fmt = (value,time=false) => new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Johannesburg',
  dateStyle:'medium',...(time ? {timeStyle:'short'} : {})}).format(new Date(value));
const verbs = {schedule:'Scheduled',start:'Started',save:'Draft saved',submit:'Submitted',review:'Reviewed',
  report:'Fix reported',verify:'Action verified'};

export function mountInspections(root,{storageStatus,api,shiftId,sites,actors,escapeText:e,badge,icon}) {
  const $ = selector => root.querySelector(selector);
  let site = location.hash === '#inspections' ? 0 :
    /^#inspections\/[1-9]\d*$/.test(location.hash) ? Number(location.hash.split('/')[1])-1 : -1;
  let actor = actors.find(a => !a.manager && a.sites.includes(site));
  if (!actor || !sites[site]) {
    root.innerHTML = '<p role="alert">Site unavailable. <a href="#inspections">Return to inspections</a></p>';
    return;
  }
  let snapshot,selected,busy=false,pending,limit=6,filter='All visits';
  const local=!!actor.company;
  const storage='inspections-'+shiftId+'-'+site;
  if(local) {
    try {
      const saved=JSON.parse(sessionStorage.getItem(storage));
      const match=actors.find(p=>p.id===saved?.actor && p.sites.includes(site));
      if(match) {actor=match;selected=saved.selected;}
    } catch {}
  }
  const option = (value,label,chosen) => `<option value="${e(value)}" ${chosen?'selected':''}>${e(label)}</option>`;
  const tone = state => ['In progress','Submitted','Finding'].includes(state) ? 'warn' : '';
  const list = items => `<ol class="is-items">${items.map((item,i)=>`<li><span aria-hidden="true">${i+1}</span>${e(item)}</li>`).join('')}</ol>`;
  function toolbar() {
    return `<div class="is-toolbar">
      <label>Demo role<select id="is-actor">${actors.map(p=>option(p.id,p.label,p.id===actor.id)).join('')}</select></label>
      <label>Site<select id="is-site">${actor.sites.map(i=>option(i,sites[i].name,i===site)).join('')}</select></label>
      <button data-do="refresh">Refresh</button>
      ${actor.manager?'': '<button class="primary-action" data-do="new">+ Schedule inspection</button>'}
    </div>`;
  }
  const outstanding=r=>r.actions.filter(a=>!a.resolution);
  const filters={
    'All visits':()=>true,
    'Awaiting review':r=>r.state==='Submitted',
    'Open actions':r=>outstanding(r).length>0,
    'Overdue':r=>r.actions.some(a=>a.overdue)
  };
  const visible=()=>snapshot.rows.filter(filters[filter]);
  function summary() {
    const actions=snapshot.rows.flatMap(outstanding);
    const count=actions.filter(a=>a.report).length;
    return `<div class="is-summary"><div>${icon('sites')} <strong>${e(sites[site].name)}</strong>
      <span>Company ${e(actor.company)}</span></div>
      <small>${actions.length-count} awaiting fixes · ${count} awaiting verification</small></div>`;
  }
  function register() {
    const rows = visible();
    const late = snapshot.rows.flatMap(r=>r.actions).filter(a=>a.overdue).length;
    return `<section class="panel is-register"><div class="is-line"><h2>Register</h2>${badge(rows.length+(rows.length===1?' visit':' visits'))}</div>
      ${local?`<label class="is-filter">Filter visits<select id="is-filter">${Object.keys(filters).map(k=>
        option(k,k+' ('+snapshot.rows.filter(filters[k]).length+')',filter===k)).join('')}</select></label>`:''}
      ${late ? `<p class="is-warning">${icon('activity')} ${late} overdue ${late===1?'action':'actions'}</p>` : ''}
      ${rows.slice(0,limit).map(r => `<button class="is-row" data-select="${r.id}" aria-pressed="${selected===r.id}">
        <span class="is-line"><small>${r.id}</small>${badge(r.state,tone(r.state))}</span>
        <strong>${e(r.checklist.name)}</strong>
        <span class="is-line"><small>${fmt(r.planned)}</small>${r.actions.some(a=>a.overdue)?badge('Overdue','high'):
          r.score===null?'':badge(r.score+'%')}</span></button>`).join('')}
      ${!rows.length?`<p class="is-pad">${snapshot.rows.length?'No matching visits.':'No visits at this site yet.'}</p>`:''}
      ${rows.length>limit?'<button data-do="more">Show more visits</button>':''}</section>`;
  }
  function builder() {
    const {catalog,today} = snapshot;
    return `<form class="panel is-pad" data-kind="schedule">
      <h2 tabindex="-1">Schedule inspection</h2><p>${e(sites[site].name)} · ${e(actor.label)}</p>
      <label>Approved checklist<select name="checklist">${catalog.map(c=>option(c.id,c.name+' · v'+c.version)).join('')}</select></label>
      <div id="is-preview">${list(catalog[0].items)}</div>
      <label>Visit date (SAST)<input type="date" name="planned" min="${today}" value="${today}" required></label>
      <div class="is-buttons"><button class="primary-action">Schedule visit</button>
      <button type="button" data-do="cancel">Cancel</button></div></form>`;
  }
  function checkForm(r) {
    return `<form data-kind="checks">
      <div class="is-line"><h3>Checklist</h3><small id="is-count"></small></div>
      ${r.answers.map((a,i)=>`<fieldset><legend>${i+1}. ${e(r.checklist.items[i])}</legend>
        <div class="is-choice">${['Pass','Finding'].map(v=>`<label><input type="radio" name="out${i}" value="${v}"
          ${a.outcome===v?'checked':''}>${v}</label>`).join('')}</div>
        <div class="is-finding" ${a.outcome==='Finding'?'':'hidden'}>
          <label>Finding details<input name="finding${i}" maxlength="300" value="${e(a.finding)}" required></label>
          <label>Corrective action<input name="fix${i}" maxlength="300" value="${e(a.fix)}" required></label>
        </div></fieldset>`).join('')}
      ${r.evidence ? evidence(r) : `<label class="is-attach"><input type="checkbox" name="attach">Attach demo photo and GPS references</label>
        <small>Simulated evidence only. No camera or location access.</small>`}
      <div class="is-buttons"><button name="submit" value="submit" class="primary-action">Submit inspection</button>
        <button name="save" value="save">Save draft</button><button type="button" data-do="discard" hidden>Discard edits</button></div>
      <p class="is-tip">Save your draft before leaving. Submission locks the checklist for manager review.</p></form>`;
  }
  function evidence(r) {
    const a = r.evidence;
    return `<div class="is-evidence"><b>Simulated photo &amp; GPS</b>
      <p>${e(a.photo)} · ${e(a.gps)}</p><small>${e(a.by)} · ${fmt(a.at,true)} SAST</small></div>`;
  }
  function review(r) {
    const issues = r.answers.filter(a=>a.outcome==='Finding').length;
    if (r.state === 'Submitted') {
      if (!actor.manager) return '<p class="is-tip">Awaiting review. Switch Demo role to Operations manager to review this submission.</p>';
      return `<form data-kind="review"><h3>Manager review</h3>
        <label>Review note<input name="comment" maxlength="300" required></label>
        ${issues ? `<label>Due date for ${e(r.supervisor)} (SAST)<input type="date" name="due" min="${snapshot.today}" value="${snapshot.today}" required></label>` : ''}
        <button class="primary-action">${issues?'Review and assign actions':'Record review'}</button></form>`;
    }
    return `<div class="is-review"><h3>Manager review</h3><p>${e(r.review.comment)}</p>
      <small>${e(r.review.by)} · ${fmt(r.review.at,true)} SAST</small></div>
      ${r.actions.length?'<h3>Corrective actions</h3>':'<p>No findings recorded.</p>'}
      ${r.actions.map(a=>`<div class="is-action"><div class="is-line"><b>Check ${a.index+1}</b>
        ${a.resolution?badge('Verified'):a.overdue?badge('Overdue','high'):badge(a.report?'Awaiting verification':'Open','warn')}</div>
        <p>${e(a.fix)}</p><small>${e(a.owner)} · Due ${fmt(a.due)}</small>
        ${a.report?`<p>${e(a.report.comment)}</p><small>Reported by ${e(a.report.by)} · ${fmt(a.report.at,true)} SAST</small>`:''}
        ${a.resolution ? `<p>${e(a.resolution.comment)}</p><small>Verified by ${e(a.resolution.by)} · ${fmt(a.resolution.at,true)} SAST</small>` :
          local && !a.report ? actor.manager?'<p class="is-tip">Waiting for the supervisor to report the fix.</p>':
          `<form data-kind="report" data-index="${a.index}"><label>Work completed for check ${a.index+1}
          <input name="comment" maxlength="300" required></label><button class="primary-action">Report fix</button></form>`:
          actor.manager?`<form data-kind="verify" data-index="${a.index}"><label>Verification note for check ${a.index+1}
          <input name="comment" maxlength="300" required></label><button class="primary-action">Verify action</button></form>`:
          '<p class="is-tip">Only the operations manager can verify this action.</p>'}</div>`).join('')}`;
  }
  function detail(r) {
    if (selected === 'new') return builder();
    if (!r && snapshot.rows.length) return '<section class="panel is-pad"><h2 tabindex="-1">No visits match this filter</h2>' +
      '<button data-do="clear-filter">Show all visits</button></section>';
    if (!r) return `<section class="panel is-pad"><h2 tabindex="-1">No inspection selected</h2>
      <p>${actor.manager?'Choose another site or switch to a supervisor to schedule a visit.':'Schedule an inspection to begin.'}</p></section>`;
    const locked = r.score!==null;
    const checks = locked ? `<h3>Submitted checklist</h3>${r.answers.map((a,i)=>`<div class="is-answer">
      <div class="is-line"><b>${i+1}. ${e(r.checklist.items[i])}</b>${badge(a.outcome,tone(a.outcome))}</div>
      ${a.finding?`<p>${e(a.finding)}</p><small>Proposed action · ${e(a.fix)}</small>`:''}</div>`).join('')}
      ${evidence(r)}${review(r)}` : r.state==='Scheduled' ?
      `<h3>Approved checklist</h3>${list(r.checklist.items)}
        ${actor.manager?'<p>Only the assigned supervisor can start this visit.</p>':r.planned>snapshot.today?'<p>Available on the visit date.</p>':
          '<button class="primary-action" data-do="start">Start inspection</button>'}` :
      actor.manager ? '<p>Awaiting supervisor submission.</p>' : checkForm(r);
    return `<section class="panel is-detail"><div class="is-banner">
      <div class="is-line"><small>${r.id} &nbsp; / &nbsp; CHECKLIST V${r.checklist.version}</small>${badge(r.state,tone(r.state))}</div>
      <div class="is-line"><div><h2 tabindex="-1">${e(r.checklist.name)}</h2>
      <p>${e(sites[site].name)} · ${e(r.supervisor)} · ${fmt(r.planned)}</p></div>
      ${locked?`<strong class="is-score">${r.score}% <small>Score</small></strong>`:''}</div></div>
      <div class="is-pad">${checks}
      <details><summary>Inspection history (${r.history.length})</summary>
      ${r.history.map(h=>`<p>${verbs[h.kind]}${Number.isInteger(h.index)?' · check '+(h.index+1):''} · ${e(h.by)}
        <small>v${h.version} · ${fmt(h.at,true)} SAST</small></p>`).join('')}</details></div></section>`;
  }
  function syncChecks() {
    const form = $('form[data-kind=checks]');
    if (!form) return;
    const blocks = form.querySelectorAll('fieldset');
    let n=0;
    blocks.forEach(block=>{
      const value = block.querySelector(':checked')?.value;
      if (value) n++;
      const extra = block.querySelector('.is-finding');
      extra.hidden = value!=='Finding';
      extra.querySelectorAll('input').forEach(el=>el.disabled=extra.hidden);
    });
    $('#is-count').textContent = n+' of '+blocks.length+' checked';
  }
  function current() {return snapshot.rows.find(r=>r.id===selected);}
  function draw(focus,message='') {
    if (actor.manager && selected==='new') selected=null;
    const rows=visible();
    if (selected!=='new' && !rows.some(r=>r.id===selected)) selected = rows[0]?.id;
    limit=Math.max(limit,rows.findIndex(r=>r.id===selected)+1);
    if(local) {
      try {sessionStorage.setItem('inspections-'+shiftId+'-'+site,JSON.stringify({actor:actor.id,selected:current()?.id}));} catch {}
    }
    root.innerHTML = toolbar()+(local?summary():'')+`<div class="is-grid">${register()}<div class="is-main">
      <p id="is-status" role="status">${e(message)}</p>${detail(current())}</div></div>
      ${local?'<p class="is-tip is-local">Training only · Saved on DELL · Use fictional details. Evidence references are simulated.</p>':''}`;
    syncChecks();
    if (focus) $('.is-main h2')?.focus();
  }
  function warn(message) {
    const status = $('#is-status');
    status.textContent=message;
    status.setAttribute('role','alert');
    status.tabIndex=-1;
    status.focus();
  }
  async function send(command,restore) {
    if (busy) return;
    busy=true;
    const headers = {'X-Demo-Actor':actor.id};
    if (command) {
      pending ??= {key:crypto.randomUUID(),body:JSON.stringify({shiftId,...command,...(local?{org:actor.company,site}:{})})};
      headers['Idempotency-Key']=pending.key;
      headers['Content-Type']='application/json';
    } else root.innerHTML = '<p role="status">Loading inspections…</p>';
    const disabled = [...root.querySelectorAll('button:enabled,select:enabled,input:enabled')];
    disabled.forEach(el=>el.disabled=true);
    try {
      storageStatus?.(root,pending?'Saving…':'Loading…');
      const res = await fetch(api+'/inspections/'+(site+1),{headers,signal:AbortSignal.timeout(6000),
        ...(command?{method:'POST',body:pending.body}:{})});
      const result = await res.json();
      if (!root.isConnected) return;
      if (command && !res.ok && res.status<500) {
        storageStatus?.(root,'Rejected');
        pending=null;
        if (!$('#is-status')) draw(false);
        disabled.forEach(el=>el.disabled=false);
        warn(result.error);
        if (res.status===409) $('[data-do=refresh]').disabled=false;
        if (res.status===403) root.innerHTML='<p role="alert">Inspection unavailable. Reload this shift.</p>';
        return;
      }
      if (!res.ok || result.shiftId!==shiftId || result.actor!==actor.id || result.site!==site ||
          (command && !result.receipt)) throw new Error();
      if (local && (result.org!==actor.company || !result.requestId ||
          result.rows.some(r=>r.company!==actor.company || r.site!==site || (!actor.manager && r.inspector!==actor.id)) ||
          (command && (result.receipt.actor!==actor.id || result.receipt.org!==actor.company ||
            result.receipt.site!==site || result.receipt.key?.toLowerCase()!==pending.key.toLowerCase() || result.receipt.kind!==command.kind ||
            (command.id && result.receipt.id!==command.id) ||
            !result.rows.some(r=>r.id===result.receipt.id && r.version>=result.receipt.version))))) throw new Error();
      snapshot=result;
      storageStatus?.(root,result.receipt?(result.replay?'Recovered':'Saved'):'Ready',result.receipt?.requestId);
      pending=null;
      if (command) {
        selected=result.receipt.id;
        if (!visible().some(r=>r.id===selected)) filter='All visits';
      }
      draw(!!command,command?verbs[command.kind]+' · '+selected+(result.replay?' · Original receipt recovered':''):'');
      if (restore) $(restore)?.focus();
    } catch {
      storageStatus?.(root,pending?'Unconfirmed':'Unavailable');
      root.innerHTML = command ? '<p role="alert">Save unconfirmed. Retry the same request or reload to check the register.</p><button data-do="retry">Retry save</button>' :
        '<p role="alert">Inspections unavailable. Reload this shift to try again.</p>';
    } finally {busy=false;}
  }
  root.oninput = event => {
    if (event.target.closest('form[data-kind=checks]')) {
      syncChecks();
      $('[data-do=discard]').hidden=false;
      root.querySelectorAll('.is-toolbar button,.is-toolbar select,.is-register button,.is-register select').forEach(el=>el.disabled=true);
    }
  };
  root.onchange = event => {
    const el=event.target;
    if (el.name==='checklist') $('#is-preview').innerHTML=list(snapshot.catalog.find(c=>c.id===el.value).items);
    if (el.id==='is-filter') {
      filter=el.value;limit=6;
      draw(false);$('#is-filter').focus();
      return;
    }
    if (el.id==='is-actor') {
      actor=actors.find(p=>p.id===el.value);
      if (!actor.sites.includes(site)) {site=actor.sites[0];selected=null;}
      limit=6;
    }
    if (el.id==='is-site') {site=Number(el.value);selected=null;limit=6;}
    if (el.id==='is-actor' || el.id==='is-site') {
      filter='All visits';
      history.replaceState(null,'','#inspections/'+(site+1));
      send(null,'#'+el.id);
    }
  };
  root.onclick = event => {
    const btn=event.target.closest('button');
    if (!btn || busy) return;
    if (btn.dataset.select) {selected=btn.dataset.select;draw(true);}
    switch(btn.dataset.do) {
      case 'clear-filter': filter='All visits';limit=6;draw(true);break;
      case 'refresh': send(null,'[data-do=refresh]');break;
      case 'retry': send(JSON.parse(pending.body));break;
      case 'new': selected='new';draw(true);break;
      case 'cancel': selected=null;draw(true);break;
      case 'discard': draw(true);break;
      case 'more': {
        const next=visible()[limit].id;
        limit+=6;
        draw(false);
        $('button[data-select="'+next+'"]').focus();
        break;
      }
      case 'start': send({kind:'start',id:selected,version:current().version});break;
    }
  };
  root.onsubmit = event => {
    event.preventDefault();
    const form=event.target, data=new FormData(form);
    const kind=form.dataset.kind;
    if (kind==='schedule') return send({kind,planned:data.get('planned'),checklist:data.get('checklist')});
    const r=current(), base={id:r.id,version:r.version};
    if (kind==='checks') {
      const answers=r.answers.map((_,i)=>{
        const outcome=data.get('out'+i)||'';
        return {outcome,finding:data.get('finding'+i)||'',fix:data.get('fix'+i)||''};
      });
      return send({...base,kind:event.submitter?.value==='submit'?'submit':'save',answers,
        checklist:r.checklist.id,evidence:!!r.evidence||data.has('attach')});
    }
    const comment=data.get('comment');
    if (kind==='review') send({...base,kind,comment,due:data.get('due')||''});
    if (kind==='verify' || kind==='report') send({...base,kind,comment,index:Number(form.dataset.index)});
  };
  send();
}
