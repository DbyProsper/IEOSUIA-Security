const names={assign:'Assign investigator',add:'Add action',complete:'Complete action',reopenTask:'Reopen action',
  submit:'Submit for review',verify:'Verify and close',return:'Return for changes',reopen:'Reopen investigation'};
const events={assign:'Investigator assigned',add:'Action added',complete:'Action completed',reopenTask:'Action reopened',
  submit:'Findings submitted',verify:'Verified and closed',return:'Returned for changes',reopen:'Investigation reopened'};
const prompts={add:'Required action',complete:'Closure evidence note',reopenTask:'Reason for reopening',
  submit:'Conclusion',return:'Changes required',reopen:'Reason for reopening'};
const status=r=>r.state==='Actioned'?'Awaiting review':r.state==='Open'?'Unassigned':r.state;
const pending=r=>r.tasks.filter(t=>!t.evidence).sort(byDue);
const byDue=(a,b)=>a.due.localeCompare(b.due);

export function mountSiteInvestigations(root,{api,storageStatus,persistent,shiftId,requested,profiles,escapeText:esc,badge,snapshotDate,formatDue}) {
  const report=requested==='follow-ups' || requested==='investigations/report';
  const storage='investigation-'+shiftId;
  const person=id=>profiles.find(p=>p.id===id);
  const label=id=>esc(person(id)?.label??'Unassigned');
  const stamp=at=>snapshotDate.format(new Date(at))+' SAST';
  const option=(value,text=value)=>`<option value="${esc(value)}">${esc(text)}</option>`;
  const remember=(key,value)=>{try {sessionStorage.setItem(key,value);} catch {}};
  let actor=profiles[0],selected=report?null:requested.split('/')[1],model,sequence=0,prior,busy=false;
  let owner='',filter='';
  try {actor=person(sessionStorage.getItem(storage))??actor;} catch {}
  const manager=()=>actor.role==='operations_manager';
  const members=()=>profiles.filter(p=>p.org===actor.org && p.site===actor.site);
  root.className='ic-desk iv-desk';
  root.innerHTML=`<div class="panel ic-bar">
    <label>Demo user<select>${profiles.map(p=>option(p.id,p.label)).join('')}</select></label>
    <div><small>Assigned site</small><strong data-site>—</strong></div>
    <button class="filter" data-refresh>Refresh ${report?'report':'queue'}</button>
    <a class="case-link" href="#investigations${report?'':'/report'}">${report?'Investigation queue':'Follow-up report'} →</a></div>
    <div data-results></div>`;
  const profile=root.querySelector('select'),view=root.querySelector('[data-results]');
  profile.value=actor.id;
  function choose(id) {
    selected=id;
    if(!report) history.replaceState(null,'','#investigations'+(id?'/'+id:''));
  }
  profile.onchange=()=>{
    const next=person(profile.value);
    if(actor.org!==next.org) choose(null);
    actor=next;
    remember(storage,actor.id);
    owner=filter='';
    load();
  };
  root.querySelector('[data-refresh]').onclick=load;
  async function request(user,body) {
    const saving=Boolean(body);
    storageStatus?.(root,saving?'Saving':'Loading');
    try {
      const data=await perform();
      if(actor===user) storageStatus?.(root,saving?'Saved':'Ready',data.receipt?.requestId);
      return data;
    } catch(err) {
      if(actor===user) storageStatus?.(root,err.status<500?'Rejected':saving?'Unconfirmed':'Unavailable');
      throw err;
    }
    async function perform() {
      const headers={'X-Demo-Actor':user.id};
      if(body) Object.assign(headers,{'Content-Type':'application/json','Idempotency-Key':body.commandId});
      const res=await fetch(api+'/site-investigations',{method:body?'POST':'GET',cache:'no-store',headers,
        signal:AbortSignal.timeout(8000),body:body?JSON.stringify(body):undefined});
      const data=await res.json();
      if(!res.ok) throw Object.assign(new Error(),{status:res.status,code:data.code});
      if(data.actor!==user.id || data.site!==user.site || data.org!==user.org || data.shiftId!==shiftId ||
         (body && data.receipt?.commandId!==body.commandId)) throw new Error();
      return data;
    }
  }
  async function load() {
    const seq=++sequence;
    root.querySelector('[data-site]').textContent='—';
    view.innerHTML='<p role="status">Loading investigations…</p>';
    try {
      const data=await request(actor);
      if(seq!==sequence || !root.isConnected) return;
      model=data;
      root.querySelector('[data-site]').textContent=data.siteName;
      draw();
    } catch {
      if(seq===sequence && root.isConnected) view.innerHTML='<p role="alert">Unable to load investigations. Check the demo user or refresh the page.</p>';
    }
  }
  function deadline(t) {
    if(t.evidence) return badge('Completed');
    return t.due<model.today?badge('Overdue','high'):t.due===model.today?badge('Due today','warn'):badge(t.state);
  }
  function taskInfo(t) {
    return `<div class="ic-line"><span class="ic-id">${t.id}</span>${deadline(t)}</div>
      <h3>${esc(t.title)}</h3><small>${label(t.owner)} · Due ${formatDue(t.due)}${t.state==='Reopened'?' · Reopened':''}</small>
      ${t.evidence?`<p>${esc(t.note)}</p><small>${t.evidence.id} · ${esc(t.evidence.title)} · ${stamp(t.completedAt)}</small>`:''}`;
  }
  function audit(r,task) {
    const rows=r.history.filter(e=>!task || e.task?.id===task.id).reverse();
    return `<ol>${rows.map(e=>`<li><strong>${events[e.op]}${e.task?' · '+e.task.id:''}</strong>
      <small>${label(e.actor)} · ${stamp(e.at)}</small>
      <div class="ic-delta">${e.target?label(e.target):e.task?label(e.task.owner)+' · Due '+formatDue(e.task.due):e.from+' → '+e.to}</div>
      ${e.note?`<p>${esc(e.note)}</p>`:''}
      ${e.task?.evidence?`<small>${e.task.evidence.id} · SHA-256 · ${e.task.evidence.sha256}</small>`:''}
      ${e.submission?`<small>${e.submission.consent?'Witness consent confirmed':'No witness statement'} · Incident v${e.caseVersion}</small>
        <details><summary>Submitted evidence (${e.submission.tasks.length})</summary>
        ${e.submission.tasks.map(t=>`<div class="iv-task">${taskInfo(t)}<small>SHA-256 · ${t.evidence.sha256}</small></div>`).join('')}</details>`:''}
      </li>`).join('')}</ol>`;
  }
  function drawReport() {
    const list=model.cases.flatMap(r=>r.tasks.map(t=>({...t,r}))).filter(t=>
      (!owner || owner===t.owner) && (!filter || (filter==='Open'? !t.evidence :
        filter==='Overdue'?!t.evidence && t.due<model.today:filter==='Open on resolved incidents'?
        !t.evidence && t.r.incidentState==='Resolved':t.state===filter))).sort(byDue);
    view.innerHTML=`<section class="panel ic-card ic-history"><div class="ic-line">
      <h2>Follow-up actions · ${list.length}</h2><small>${stamp(model.at)}</small></div>
      <div class="ic-buttons iv-filters"><label>Owner<select name="owner">${option('','All owners')}${members().map(p=>option(p.id,p.label)).join('')}</select></label>
      <label>Status<select name="filter">${option('','All statuses')}${['Open','Overdue','Reopened','Completed','Open on resolved incidents'].map(s=>option(s)).join('')}</select></label></div>
      <p class="ic-help">${list.filter(t=>!t.evidence).length} open · ${list.filter(t=>!t.evidence && t.due<model.today).length} overdue · Earliest deadlines first</p>
      ${list.map(t=>`<div class="iv-task">${taskInfo(t)}<a class="case-link" href="#investigations/${t.r.id}">${esc(t.r.category)} · ${t.r.incidentState} →</a>
        <details><summary>Action history</summary>${audit(t.r,t)}</details></div>`).join('')||'<p>No matching actions.</p>'}</section>`;
    const owners=view.querySelector('[name=owner]'),states=view.querySelector('[name=filter]');
    owners.value=owner;states.value=filter;
    owners.onchange=states.onchange=e=>{
      owner=owners.value;filter=states.value;drawReport();view.querySelector('[name='+e.target.name+']').focus();
    };
  }
  const button=(op,task='',secondary=false)=>`<button class="${secondary?'filter':'primary-action'}" data-op="${op}" data-task="${task}">${names[op]}</button>`;
  const switchTo=id=>`<button class="filter" data-switch="${id}">Switch to ${label(id)}</button>`;
  function detail(r) {
    const locked=r.incidentState==='Closed',editing=!locked && ['Assigned','Reopened'].includes(r.state);
    const open=pending(r),review=r.state==='Actioned',stale=review && r.submission.caseVersion!==r.caseVersion;
    const lead=r.lead,ops='manager-'+actor.org;
    const next=locked?'Incident closed. Investigation records are read-only.':
      !lead?'Assign a site supervisor to start this investigation.':
      stale?'The incident changed after submission. Return the findings for a fresh review.':
      review?'The operations manager must check the conclusion and closure evidence.':
      !editing?'Verified and closed. Reopening requires a reason.':
      !r.tasks.length?'The supervisor must add at least one follow-up action.':
      open.length?'All actions are mandatory. Each owner must link accepted evidence before review.':
      'All actions complete. The supervisor can submit a conclusion.';
    const controls=locked?'':!lead?button('assign'):review?
      manager()?(!stale?button('verify'):'')+button('return','',true):switchTo(ops):
      !editing?manager()?button('reopen','',true):switchTo(ops):
      manager()?switchTo(lead):button('add','',!!r.tasks.length)+(r.tasks.length && !open.length?button('submit'):'')+
        (open.some(t=>t.owner===ops)?switchTo(ops):'');
    const last=r.history.at(-1);
    return `<article class="panel ic-card" tabindex="-1">
      <div class="ic-line"><span class="ic-id">${r.id} · ${r.severity}</span>${badge(status(r),review?'warn':'')}</div>
      <h2>${esc(r.category)}</h2><small>Incident · ${r.incidentState} &nbsp; / &nbsp; Investigator · ${label(lead)}</small>
      <p class="ic-report">${esc(r.report)}</p>
      <div class="ic-line"><a class="case-link" data-desk href="#incidents/${r.id}">Incident →</a>
        <a class="case-link" data-gallery href="#incidents/${r.id}/evidence">Evidence & custody${locked?'':' ('+r.files.length+' accepted)'} →</a></div>
      ${manager()?'<small>Incident and evidence links open as the site supervisor.</small>':''}
      <div class="ev-link ic-line"><h2>Actions</h2><strong>${r.tasks.length-open.length} of ${r.tasks.length} complete</strong></div>
      ${r.tasks.map(t=>`<div class="iv-task">${taskInfo(t)}
        ${editing?`<div class="ic-buttons" data-controls>${t.evidence?manager()?'':button('reopenTask',t.id,true):
          t.owner!==actor.id?'':r.files.length?button('complete',t.id):'<span>Add accepted evidence in Evidence & custody first.</span>'}</div>`:''}</div>`).join('')}
      ${r.submission?`<h3>Conclusion</h3><p class="ic-report">${esc(r.submission.note)}</p><small>${r.submission.consent?'Witness consent confirmed':'No witness statement'}</small>`:''}
      ${['return','reopen'].includes(last?.op)?`<p class="ic-risk">${events[last.op]} · ${esc(last.note)}</p>`:''}
      <p class="${stale?'ic-risk':'ic-help'}">${next}</p><div class="ic-buttons" data-controls>${controls}</div>
      <div data-editor></div></article>
      ${r.history.length?`<section class="panel ic-history"><h2>Investigation history</h2>${audit(r)}</section>`:''}`;
  }
  function draw(notice='') {
    if(report) return drawReport();
    const cases=model.cases.slice().sort((a,b)=>(pending(a)[0]?.due??'z').localeCompare(pending(b)[0]?.due??'z'));
    const r=selected?cases.find(c=>c.id===selected):cases[0];
    view.innerHTML=`<div class="ic-saved" role="status" tabindex="-1">${esc(notice)}</div>
      <div class="ic-grid"><aside><div class="panel ic-queue"><div class="ic-line"><h2>Queue · ${cases.length}</h2><small>${manager()?'Site incidents':'Assigned to me'}</small></div>
      <div class="ic-cases">${cases.map(c=>{
        const due=pending(c)[0];
        return `<button data-case="${c.id}" ${c===r?'aria-current="true"':''}>
          <span class="ic-line"><span class="ic-id">${c.id}</span>${due?deadline(due):badge(status(c))}</span>
          <strong>${esc(c.category)}</strong><small>${due?pending(c).length+' open · '+formatDue(due.due):c.lead?label(c.lead):'Incident · '+c.incidentState}</small></button>`;
      }).join('')||'<p class="ic-blank">No assigned investigations.</p>'}</div></div>
      <p class="ic-caption">Fictional records only. Deadlines use SAST. ${persistent?'Findings and action history are saved in MariaDB.':'Demo resets on restart.'}</p></aside>
      <div>${r?detail(r):`<section class="panel ic-blank">No matching investigation for this user. ${manager()?'':switchTo('manager-'+actor.org)}</section>`}</div></div>`;
    for(const el of view.querySelectorAll('[data-case]')) el.onclick=()=>{choose(el.dataset.case);draw();view.querySelector('article').focus();};
    for(const el of view.querySelectorAll('[data-switch]')) el.onclick=()=>{if(r) choose(r.id);profile.value=el.dataset.switch;profile.onchange();};
    if(!r) return;
    view.querySelector('[data-desk]').onclick=()=>remember('desk-'+shiftId,'supervisor-'+actor.org);
    view.querySelector('[data-gallery]').onclick=()=>remember('custody-'+shiftId+r.id,'supervisor-'+actor.org);
    for(const el of view.querySelectorAll('[data-op]')) el.onclick=()=>edit(el,r);
    if(notice) view.querySelector('[role=status]').focus();
  }

  function edit(trigger,r) {
    const {op,task}=trigger.dataset;
    const slot=view.querySelector('[data-editor]');
    view.querySelectorAll('[data-controls]').forEach(el=>el.hidden=true);
    slot.innerHTML=`<form><fieldset><h3>${names[op]}${task?' · '+task:''}</h3>
      ${op==='assign'?`<label>Investigator<select name="target">${members().filter(p=>p.role==='supervisor').map(p=>option(p.id,p.label)).join('')}</select></label>`:''}
      ${op==='complete'?`<label>Accepted evidence<select required name="file"><option value="">Choose evidence</option>${r.files.map(f=>option(f.id,f.id+' · '+f.title)).join('')}</select></label>`:''}
      ${prompts[op]?`<label>${prompts[op]}<textarea required name="note" rows="3" maxlength="500" placeholder="Use fictional details only"></textarea></label>`:''}
      ${op==='add'?`<label>Action owner<select name="owner">${[actor,...members().filter(p=>p!==actor)].map(p=>option(p.id,p.label)).join('')}</select></label>
        <label>Due date (SAST)<input type="date" name="due" required min="${model.today}" value="${model.today}"></label>`:''}
      ${op==='submit'?`<label>Witness statement<select required name="witness"><option value="">Choose one</option><option value="no">No witness statement</option><option value="yes">Statement included</option></select></label>
        <label hidden class="ic-confirm"><input type="checkbox" name="consent">I confirm witness consent was recorded.</label>`:''}
      ${op==='verify'?'<label class="ic-confirm"><input type="checkbox" required name="confirmed">I reviewed the conclusion and each action’s closure evidence.</label>':''}
      <div class="ic-buttons"><button class="primary-action">${names[op]}</button><button type="button" class="filter">Cancel</button></div>
      </fieldset><div role="alert"></div></form>`;
    const form=slot.querySelector('form'),{note,witness,consent}=form.elements;
    form.querySelector('.filter').onclick=()=>{
      slot.replaceChildren();view.querySelectorAll('[data-controls]').forEach(el=>el.hidden=false);trigger.focus();
    };
    if(note) note.oninput=()=>note.setCustomValidity(note.value.trim()?'':'Enter a description.');
    if(witness) witness.onchange=()=>{
      consent.checked=false;
      consent.required=witness.value==='yes';
      consent.parentElement.hidden=!consent.required;
    };
    form.onsubmit=async e=>{
      e.preventDefault();
      if(busy || !root.isConnected) return;
      const body={op,shiftId,site:model.site,org:model.org,id:r.id,caseVersion:r.caseVersion,version:r.version,
        ...Object.fromEntries(new FormData(form))};
      if(task) body.task=task;
      if(witness) Object.assign(body,{witness:witness.value==='yes',consent:consent.checked});
      if(op==='verify') body.confirmed=form.elements.confirmed.checked;
      const signature=JSON.stringify([actor.id,body]);
      if(prior?.signature!==signature) prior={signature,key:crypto.randomUUID()};
      body.commandId=prior.key;
      const controls=[...root.querySelectorAll('button,select,fieldset')],error=form.querySelector('[role=alert]');
      controls.forEach(el=>el.disabled=true);
      busy=true;error.textContent='Saving…';
      try {
        const result=await request(actor,body);
        if(!root.isConnected) return;
        model=result;choose(r.id);draw(events[op]+' · '+r.id);
      } catch(e) {
        if(!root.isConnected) return;
        if(e.status===403) {load();return;}
        if(e.status===409) {
          error.textContent=e.code==='DEMO_FULL'?'Demo capacity reached.':'This record changed. Refresh the queue before saving.';
          form.querySelector('fieldset').setAttribute('data-stale','');
        } else error.textContent=e.status===400?'Check the details and evidence.':'Save unconfirmed. Retry unchanged or refresh the queue.';
      } finally {
        busy=false;
        controls.forEach(el=>el.disabled=el.hasAttribute('data-stale'));
      }
    };
    form.querySelector('select,textarea,input,button').focus();
  }
  load();
}
