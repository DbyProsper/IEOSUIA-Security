const time = value => new Intl.DateTimeFormat('en-GB',{
  timeZone:'Africa/Johannesburg',hour:'2-digit',minute:'2-digit',day:'numeric',month:'short',
}).format(new Date(value));
const actions = {
  arrive:['Record arrival',''],
  verify:['Verify identity','I checked the demo identity separately from the invitation.'],
  admit:['Record entry','Confirm entry at this post.'],
  exit:['Record exit','I checked the demo guest’s departure at this post.'],
};
const titles={expect:'Visit registered',arrive:'Arrival recorded',verify:'Identity checked',
  admit:'Entry recorded',deny:'Entry denied',exit:'Exit recorded'};
const group=r=>r.state==='Admitted'?'On site':r.expired?'Expired':
  ['Denied','Exited'].includes(r.state)?'Closed':r.state==='Expected'?'Expected':'At gate';
const status=r=>r.expired?'Expired':r.state==='Admitted'?'On site':r.state;

export function mountVisitors(root,{storageStatus,api,shiftId,sites,escapeText:e,badge,icon,actors}) {
  let gateId=location.hash==='#visitors'?actors[0]?.gates[0]?.id:location.hash.slice('#visitors/'.length);
  let actor=actors.find(a=>a.gates.some(g=>g.id===gateId));
  if (!actor) {
    root.innerHTML='<p role="alert">Post unavailable. <a href="#visitors">Return to the visitor log</a></p>';
    return;
  }
  const $=s=>root.querySelector(s);
  let data,selected,filter='All',limit=6,busy=false,pending;
  const local=!!actor.org;
  const memory=()=> 'visitors-'+shiftId+'-'+gateId;
  if(local) {
    try {
      const saved=JSON.parse(sessionStorage.getItem(memory()));
      const match=actors.find(a=>a.id===saved?.actor && a.gates.some(g=>g.id===gateId));
      if(match) {actor=match;selected=saved.id;}
    } catch {}
  }
  const option=(key,label,chosen=false)=>`<option value="${e(key)}" ${chosen?'selected':''}>${e(label)}</option>`;
  const options=items=>items.map(v=>option(v,v)).join('');
  const siteName=()=>sites[data.gate.site].name;
  const matches=(r,key)=>key==='All'||group(r)===key||(key==='Overdue' && r.exitDue);
  const matching=()=>data.rows.filter(r=>matches(r,filter));
  const current=()=>data.rows.find(r=>r.id===selected);
  const pill=r=>badge(status(r),r.expired||r.state==='Denied'?'high':group(r)==='At gate'?'warn':'');
  function tools() {
    return `<div class="vl-tools">
      <label>Demo role<select id="vl-actor">${actors.map(a=>option(a.id,a.label,a===actor)).join('')}</select></label>
      <label>Authorizing post<select id="vl-post">${actor.gates.map(g=>option(g.id,sites[g.site].name+' · '+g.label,g.id===gateId)).join('')}</select></label>
      <button data-do="refresh">Refresh</button><button class="primary-action" data-do="new">+ New visit</button></div>`;
  }
  function register(rows) {
    const tab=(key,label)=>`<button data-group="${key}" aria-pressed="${filter===key}">${label}
      <b>${data.rows.filter(r=>matches(r,key)).length}</b></button>`;
    return `<section class="panel vl-register"><div class="vl-line"><h2>Post register</h2>
      <small>${time(data.asOf)} SAST</small></div>
      <div class="vl-tabs" role="group" aria-label="Filter visits">
        ${tab('All','All')}${local?tab('Expected','Expected'):''}${tab('At gate','At gate')}${tab('On site','On site')}
        ${local?tab('Overdue','Exit overdue')+tab('Expired','Expired'):''}${tab('Closed','Closed')}</div>
      ${rows.slice(0,limit).map(r=>`<button data-visit="${r.id}" aria-pressed="${r.id===selected}" class="vl-row">
        <span class="vl-avatar" aria-hidden="true">${r.vehicle===null?'—':e(r.alias.split(' ').map(s=>s[0]).join(''))}</span>
        <span><strong>${r.vehicle===null?e(r.type)+' · '+r.id.slice(-3):e(r.alias)}</strong>
          <small>${local?e(r.type)+' · ':''}${e(r.reason)}</small><small>${e(r.id)}</small></span>
        <span>${pill(r)}${r.exitDue?'<small>Exit overdue</small>':''}</span></button>`).join('')}
      ${rows.length?'':'<p class="vl-empty">No visits in this view.</p>'}
      ${rows.length>limit?'<button data-do="more">Load older visits</button>':''}
      <p class="vl-foot">${icon('sites')} ${e(siteName())} · ${e(data.gate.label)}</p></section>`;
  }
  function createForm() {
    const c=data.choices;
    const aliases=c.aliases.filter(alias=>!data.rows.some(r=>r.alias===alias && !['Closed','Expired'].includes(group(r))));
    return `<section class="panel"><div class="vl-banner"><h2 tabindex="-1">New visit</h2>
      <p>${e(siteName())} · ${e(data.gate.label)}</p></div>
      <form class="vl-pad" data-kind="expect">
      <p>Choose a fictional guest. No personal documents or contact details are collected.</p>
      ${!aliases.length?'<p>All demo guests have open visits at this post.</p>':`<div class="vl-fields">
        <label>Demo guest<select name="alias" required>${options(aliases)}</select></label>
        <label>Visit type<select name="type">${options(c.types)}</select></label>
        <label>Entry reason<select name="reason" required><option value="">Choose a reason</option>${options(c.reasons)}</select></label>
        <label>Vehicle<select name="vehicle">${options(c.vehicles)}</select></label>
        <label>Visit window<select name="hours">${c.durations.map(n=>option(n,n===1?'1 hour':n+' hours',n===4)).join('')}</select></label>
      </div><label class="vl-check"><input name="consent" type="checkbox" required>Site or client consent confirmed for this demo visit.</label>`}
      <div class="vl-line">${aliases.length?'<button class="primary-action">Register expected visit</button>':''}
      <button type="button" data-do="cancel">Cancel</button></div></form></section>`;
  }
  function actionsFor(r) {
    if (r.state==='Exited') return '<p class="vl-info">Departure recorded. This visit is closed.</p>';
    if (r.state==='Denied') return `<p class="vl-warning">Entry denied · ${e(r.denial)}</p>`;
    const kind={Expected:'arrive',Arrived:'verify',Verified:'admit',Admitted:'exit'}[r.state];
    const [label,confirmation]=actions[kind];
    const denials=data.choices.denials.filter(s=>r.expired||s!=='Visit expired');
    return `<div class="vl-actions">
      ${r.exitDue?'<p class="vl-warning">Exit overdue. The guest remains on site until departure is recorded.</p>':''}
      ${r.expired?'<p class="vl-warning">Invitation expired. Entry is unavailable.</p>':`<form data-kind="${kind}">
      ${confirmation?`<label class="vl-check"><input type="checkbox" name="confirmed" required>${confirmation}</label>`:
        '<p>An invitation alone does not verify identity.</p>'}
      <button class="primary-action">${label}</button></form>`}
      ${kind==='exit'?'':`<details><summary>Deny entry</summary>
        <form data-kind="deny"><label>Reason for denial<select name="denial" required><option value="">Select reason</option>${options(denials)}</select></label>
          <button class="vl-deny">Confirm denial</button></form></details>`}
    </div>`;
  }
  function detail(r) {
    if (selected==='new') return createForm();
    if (!r && data.rows.length) return '<section class="panel vl-pad"><h2 tabindex="-1">No visits match this filter</h2>'+
      '<button data-do="clear">Show all visits</button></section>';
    if (!r) return `<section class="panel vl-pad"><h2 tabindex="-1">No matching visits</h2>
      <p>Select another filter or register an expected visit at this post.</p></section>`;
    return `<section class="panel"><div class="vl-banner">
      <div class="vl-line"><small>${e(r.id)} &nbsp; / &nbsp; ${e(r.type.toUpperCase())}</small>${pill(r)}</div>
      <h2 tabindex="-1">${e(r.alias)}</h2><p>${e(siteName())} · ${e(r.post)}</p></div>
      <div class="vl-pad">
        ${local?progress(r):''}
        <dl><dt>Entry reason</dt><dd>${e(r.reason)}</dd>
        <dt>Vehicle</dt><dd>${r.vehicle===null?'Hidden after closure':e(r.vehicle)}</dd>
        ${local?['Admitted','Exited'].map((state,i)=>{
          const h=r.history.find(h=>h.state===state);
          return h?`<dt>${i?'Exit':'Entry'} recorded</dt><dd>${time(h.at)} SAST</dd>`:'';
        }).join(''):''}
        <dt>Window ends</dt><dd>${time(r.until)} SAST</dd>
        <dt>Site or client consent</dt><dd>Confirmed · demo</dd></dl>
        ${actionsFor(r)}
        <div class="vl-line"><h3>Access history</h3><small>SAST</small></div>
        <ol>${r.history.map(h=>`<li><span><b>${titles[h.kind]}</b>
          <small>${e(h.by)} · ${e(h.post)}</small></span><time datetime="${h.at}">${time(h.at)}</time></li>`).join('')}</ol>
      </div></section>`;
  }
  function progress(r) {
    const stages=['Expected','Arrived','Verified','Admitted','Exited'];
    const labels=['Expected','Arrived','Verified','On site','Exited'];
    if (r.state==='Denied') return '';
    const index=stages.indexOf(r.state);
    return `<ol class="vl-progress" aria-label="Visit progress">${labels.map((label,i)=>
      `<li class="${i<=index?'vl-done':''}" ${i===index?'aria-current="step"':''}>${label}</li>`).join('')}</ol>`;
  }
  function summary() {
    const present=data.rows.filter(r=>r.state==='Admitted');
    const contractors=present.filter(r=>r.type==='Contractor').length;
    const late=present.filter(r=>r.exitDue).length;
    return `<div class="vl-summary"><div>${icon('sites')}<b>Company ${e(actor.org)}</b> · ${e(siteName())} · ${e(data.gate.label)}</div>
      <div><b>${present.length} on site</b> · Visitors ${present.length-contractors} · Contractors ${contractors}
      ${late?`<strong>${late} overdue</strong>`:''}</div></div>`;
  }
  function draw(focus,message='') {
    const rows=matching();
    if (selected!=='new' && !rows.some(r=>r.id===selected)) selected=rows[0]?.id;
    limit=Math.max(limit,rows.findIndex(r=>r.id===selected)+1);
    if(local) {
      try {sessionStorage.setItem(memory(),JSON.stringify({actor:actor.id,id:current()?.id}));} catch {}
    }
    root.innerHTML=tools()+(local?summary():'')+`<div class="vl-grid">${register(rows)}<div class="vl-main">
      <p role="status" id="vl-message" tabindex="-1">${e(message)}</p>${detail(current())}</div></div>
      ${local?'<p class="vl-note">Training only · Fictional visits saved on DELL. Refresh to check expiry or changes from another tab.</p>':''}`;
    if (focus) $(focus)?.focus();
  }
  const heading='.vl-main h2';
  async function request(command,focus) {
    if (busy) return;
    busy=true;
    const headers={'X-Demo-Actor':actor.id};
    if (command) {
      pending ??= {key:crypto.randomUUID(),body:JSON.stringify({shiftId,...command,...(local?{org:actor.org,gateId}:{})})};
      headers['Content-Type']='application/json';
      headers['Idempotency-Key']=pending.key;
    } else root.innerHTML='<p role="status">Loading visitor log…</p>';
    const controls=[...root.querySelectorAll('button,select,input')];
    controls.forEach(el=>el.disabled=true);
    try {
      storageStatus?.(root,pending?'Saving…':'Loading…');
      const res=await fetch(api+'/visitors/'+gateId,{headers,signal:AbortSignal.timeout(6000),
        ...(command?{method:'POST',body:pending.body}:{})});
      const next=await res.json();
      if (!root.isConnected) return;
      if (command && !res.ok && res.status<500) {
        storageStatus?.(root,'Rejected');
        pending=null;
        if (res.status===403) {
          root.innerHTML='<p role="alert">Post unavailable. Reload the demo shift.</p>';
          return;
        }
        if (!$('#vl-message')) draw();
        controls.forEach(el=>el.disabled=false);
        if (res.status===409 && command.kind!=='expect') {
          root.querySelectorAll('.vl-actions button').forEach(el=>el.disabled=true);
        }
        const error=$('#vl-message');
        error.setAttribute('role','alert');
        error.textContent=next.error;
        error.focus();
        return;
      }
      if (!res.ok || next.shiftId!==shiftId || next.actor!==actor.id || next.gate.id!==gateId ||
          (command && !next.receipt)) throw new Error();
      if(local) {
        const gate=actor.gates.find(g=>g.id===gateId),receipt=next.receipt;
        if(next.org!==actor.org || next.gate.site!==gate.site || !next.requestId ||
           next.rows.some(r=>r.company!==actor.org || r.site!==gate.site || r.gateId!==gateId) ||
           (command && (receipt.actor!==actor.id || receipt.org!==actor.org || receipt.gateId!==gateId ||
             receipt.key?.toLowerCase()!==pending.key.toLowerCase() || receipt.kind!==command.kind || (command.id && command.id!==receipt.id) ||
             !next.rows.some(r=>r.id===receipt.id && r.history.some(h=>h.requestId===receipt.requestId &&
               h.version===receipt.version && h.kind===receipt.kind && h.actor===actor.id))))) throw new Error();
      }
      data=next;
      storageStatus?.(root,next.receipt?(next.replay?'Recovered':'Saved'):'Ready',next.receipt?.requestId);
      pending=null;
      if (command) {
        selected=data.receipt.id;
        if (!matches(current(),filter)) filter='All';
      }
      draw(focus,command?titles[command.kind]+' · '+selected+(next.replay?' · Original receipt recovered':''):'');
    } catch {
      storageStatus?.(root,pending?'Unconfirmed':'Unavailable');
      if (!root.isConnected) return;
      root.innerHTML=command?
        '<p role="alert">Save unconfirmed. Retry the same request to check the result.</p><button data-do="retry">Retry save</button>':
        '<p role="alert">Register unavailable. Reload this demo shift to continue.</p>';
      $('[data-do=retry]')?.focus();
    } finally {busy=false;}
  }
  root.onchange=event=>{
    const el=event.target;
    if (el.id==='vl-actor') {
      actor=actors.find(a=>a.id===el.value);
      if (!actor.gates.some(g=>g.id===gateId)) gateId=actor.gates[0].id;
    } else if (el.id==='vl-post') gateId=el.value;
    else return;
    history.replaceState(null,'','#visitors/'+gateId);
    filter='All';selected=null;limit=6;
    request(null,'#'+el.id);
  };
  root.onclick=event=>{
    const btn=event.target.closest('button');
    if (!btn || busy) return;
    if (btn.dataset.visit) {selected=btn.dataset.visit;draw(heading);}
    if (btn.dataset.group) {
      filter=btn.dataset.group;limit=6;selected=null;
      draw('[data-group="'+filter+'"]');
    }
    switch(btn.dataset.do) {
      case 'clear': filter='All';limit=6;draw('[data-group="All"]');break;
      case 'refresh': request(null,'[data-do=refresh]');break;
      case 'new': selected='new';draw(heading);break;
      case 'cancel': selected=null;draw('[data-do=new]');break;
      case 'retry': request(JSON.parse(pending.body),heading);break;
      case 'more': {
        const id=matching()[limit].id;
        limit+=6;
        root.querySelector('.vl-register').outerHTML=register(matching());
        $('[data-visit="'+id+'"]').focus();
        break;
      }
    }
  };
  root.onsubmit=event=>{
    event.preventDefault();
    const kind=event.target.dataset.kind;
    const form=new FormData(event.target);
    if (kind==='expect') return request({kind,alias:form.get('alias'),type:form.get('type'),reason:form.get('reason'),
      vehicle:form.get('vehicle'),hours:Number(form.get('hours')),consent:form.has('consent')},heading);
    const command={kind,id:selected,version:current().version};
    if (kind==='deny') command.denial=form.get('denial');
    const confirmation={verify:'identityChecked',admit:'entryConfirmed',exit:'departureChecked'}[kind];
    if (confirmation) command[confirmation]=form.has('confirmed');
    request(command,heading);
  };
  request();
}
