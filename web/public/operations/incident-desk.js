const steps=['New','Triaged','Assigned','Investigating','Resolved','Closed'];
const verbs={report:'Save incident',triage:'Triage incident',assign:'Assign incident',investigate:'Start investigation',
  severity:'Change severity',escalate:'Escalate emergency',evidence:'Attach demo timeline',resolve:'Resolve incident',close:'Close incident'};
const events={report:'Incident reported',triage:'Triaged',assign:'Assignment recorded',investigate:'Investigation started',
  severity:'Severity changed',escalate:'Emergency escalated',evidence:'Demo timeline attached',resolve:'Resolution recorded',close:'Closure witnessed'};
const notes={report:'What happened?',triage:'Triage assessment',assign:'Assignment reason',investigate:'Initial findings',
  severity:'Reason for change',escalate:'Emergency reason',resolve:'Resolution summary',close:'Closure reason'};

export function mountDesk(root,tools) {
  const {api,shiftId,profiles,requested,escapeText:esc,badge,bookProof,showBookDenial,snapshotDate,selectBook}=tools;
  const identity=id=>profiles.find(p=>p.id===id);
  const label=id=>esc(identity(id)?.label??'Unassigned');
  const stamp=at=>snapshotDate.format(new Date(at))+' SAST';
  const option=(id,name=id)=>`<option value="${esc(id)}">${esc(name)}</option>`;
  const severity=s=>badge(s,['High','Critical'].includes(s)?'high':s==='Medium'?'warn':'');
  const storage='desk-'+shiftId;
  let actor=profiles[0],model,loading=0,busy=false,prior,filter='all';
  try { actor=identity(sessionStorage.getItem(storage))??actor; } catch {}
  let selected=requested.split('/')[1];
  root.className='ic-desk';
  root.innerHTML=`<div class="panel ic-bar">
    <label>Demo user<select>${profiles.map(p=>option(p.id,p.label)).join('')}</select></label>
    <div><small>Assigned site</small><strong data-site>—</strong></div>
    <button class="filter" data-refresh>Refresh cases</button>
    <a class="case-link" href="#handover">Shift handover →</a></div>
    <div data-viewpoint></div>`;
  const profile=root.querySelector('select'),view=root.querySelector('[data-viewpoint]');
  profile.value=actor.id;
  tools.selectDeskSite?.(actor.site);
  profile.onchange=()=>{
    actor=identity(profile.value);
    tools.selectDeskSite?.(actor.site);
    try { sessionStorage.setItem(storage,actor.id); } catch {}
    filter='all';
    if(selected!=='new' && model && actor.org!==model.org) choose(null);
    load();
  };
  root.querySelector('[data-refresh]').onclick=()=>load();
  const handover=root.querySelector('a');
  handover.onclick=()=>selectBook(actor);
  function choose(id) {
    selected=id;
    history.replaceState(null,'','#incidents'+(id?'/'+id:''));
  }
  async function request(person,b) {
    const saving=Boolean(b);
    tools.storageStatus?.(root,saving?'Saving':'Loading');
    try {
      const data=await perform();
      if(person===actor) tools.storageStatus?.(root,saving?'Saved':'Ready',data.receipt?.requestId);
      return data;
    } catch(err) {
      if(person===actor) tools.storageStatus?.(root,err.status<500?'Rejected':saving?'Unconfirmed':'Unavailable');
      throw err;
    }
    async function perform() {
      const key=b?.commandId;
      const headers={'X-Demo-Actor':person.id,...await bookProof(person,b,key)};
      if(b) Object.assign(headers,{'Content-Type':'application/json','Idempotency-Key':key});
      const res=await fetch(api+'/site-incidents',{method:b?'POST':'GET',headers,cache:'no-store',
        signal:AbortSignal.timeout(8000),body:b?JSON.stringify(b):undefined});
      const data=await res.json();
      if(!res.ok) throw Object.assign(new Error(),{status:res.status,code:data.code});
      if(data.shiftId!==shiftId || data.actor!==person.id || data.org!==person.org || data.site!==person.site ||
         (b && data.receipt?.commandId!==key)) throw new Error();
      return data;
    }
  }
  async function load() {
    const seq=++loading;
    handover.textContent=actor.role==='operator'?'Handover as Supervisor · '+actor.org+' →':'Shift handover →';
    root.querySelector('[data-site]').textContent='—';
    view.innerHTML='<p role="status">Loading cases…</p>';
    try {
      const data=await request(actor);
      if(seq!==loading || !root.isConnected) return;
      model=data;
      root.querySelector('[data-site]').textContent=data.siteName;
      draw();
    } catch(e) {
      if(seq!==loading || !root.isConnected) return;
      if(e.status===403) showBookDenial(view,actor,e.code);
      else view.innerHTML='<p role="alert">Could not load cases. Refresh the page to retry.</p>';
    }
  }

  function timeline(row) {
    return `<section class="panel ic-history"><h2>Status history</h2><ol>${row.history.slice().reverse().map(e=>{
      const changes=[e.to.state];
      if(!e.from || e.from.severity!==e.to.severity) changes.push((e.from?e.from.severity+' → ':'')+e.to.severity);
      if(e.from?.assignee!==e.to.assignee && e.to.assignee) changes.push(label(e.from.assignee)+' → '+label(e.to.assignee));
      return `<li><strong>${events[e.op]}</strong><small>${label(e.actor)} · ${stamp(e.at)}</small>
        <div class="ic-delta">${changes.join(' · ')}</div>${e.note?`<p>${esc(e.note)}</p>`:''}</li>`;
    }).join('')}</ol></section>`;
  }

  function editor(op,row) {
    const report=op==='report';
    const levels=model.severities.filter(s=>report || (s!=='Critical' && s!==row.severity));
    return `<form data-op="${op}"><fieldset>
      ${report?`<label>Category<select required name="category"><option value="">Choose category</option>${model.categories.map(c=>option(c)).join('')}</select></label>`:''}
      ${report || op==='severity'?`<label>Severity<select required name="severity"><option value="">Choose severity</option>${levels.map(s=>option(s)).join('')}</select></label>`:''}
      ${op==='assign'?`<label>Assign to<select required name="target"><option value="">Choose staff member</option>${model.candidates.filter(id=>id!==row.assignee).map(id=>option(id,identity(id).label)).join('')}</select></label>`:''}
      ${op==='escalate' || report?`<p class="ic-risk" data-emergency ${report?'hidden':''}>Critical creates a local alert immediately. No emergency call or dispatch is made.</p>`:''}
      ${op==='evidence'?'<p>Attach a server-generated example of the case timeline. This simulates evidence for the local drill only.</p>':
        `<label>${notes[op]}<textarea name="note" required maxlength="500" rows="${report?5:3}" placeholder="Use fictional details only"></textarea></label>`}
      ${op==='close'?'<label class="ic-confirm"><input type="checkbox" name="witnessed" required>I reviewed the evidence and resolution as the witnessing supervisor.</label>':''}
      <div class="ic-buttons"><button class="primary-action ${op==='escalate'?'ic-danger':''}">${verbs[op]}</button>
        ${report?'<a class="case-link" href="#incidents">Cancel</a>':'<button type="button" class="filter" data-cancel>Cancel</button>'}</div>
      </fieldset><div role="alert"></div></form>`;
  }
  function detail(row) {
    if(!row) return '<div class="panel ic-blank">No matching incident. <a class="case-link" href="#incidents">Show site cases</a></div>';
    const name=label(row.assignee),next=row.state==='Resolved'?'supervisor-'+row.org:row.assignee;
    const actionHelp=row.state==='Closed'?'Closed · The case history is retained.':
      row.state==='Resolved' && row.investigation?.blocked?'Finish the investigation and all mandatory actions before witnessing closure.':
      row.state==='Resolved'?'A supervisor must review the evidence and witness closure.':
      row.state==='Investigating'?name+(row.evidence?' can now record the resolution.':' must attach the investigation timeline before resolution.'):
      row.state==='Assigned'?name+' must start the investigation.':'An operator or supervisor must '+(row.state==='New'?'triage':'assign')+' this incident.';
    return `<article class="panel ic-card" tabindex="-1">
      <div class="ic-line"><span class="ic-id">${row.id} · v${row.version}</span>${severity(row.severity)}</div>
      <h2>${esc(row.category)}</h2><small>Reported by ${label(row.reporter)} · ${stamp(row.loggedAt)}</small>
      <p class="ic-report">${esc(row.history[0].note)}</p>
      <ol class="ic-progress" aria-label="Case progress">${steps.map((s,i)=>`<li class="${i<=steps.indexOf(row.state)?'done':''}" ${s===row.state?'aria-current="step"':''}>${s}</li>`).join('')}</ol>
      ${row.previousAlert?'<p class="ic-risk">Emergency recorded in a previous shift.</p>':row.alert?`<p class="ic-risk">Emergency · ${row.alert} issued. <a href="#alerts">View alert queue →</a></p>`:''}
      <div class="ic-line"><span>Assignee · <strong>${name}</strong></span>${badge(row.state)}</div>
      ${row.fileCount!==undefined?`<div class="ic-line ev-link"><span>Evidence · ${row.fileCount}${row.evidence?' · Timeline '+row.evidence.id:''}</span>
        <a data-custody class="case-link" href="#incidents/${row.id}/evidence">View evidence${actor.role==='operator'?' as Supervisor · '+actor.org:''} →</a></div>`:
        row.evidence?`<details><summary>${row.evidence.id} · Demo timeline</summary><pre>${esc(row.evidence.text)}</pre><small>SHA-256 · ${row.evidence.sha256}</small></details>`:''}
      ${row.investigation?`<div class="ic-line ev-link"><span>Investigation · ${row.investigation.state} · ${row.investigation.remaining} open action${row.investigation.remaining===1?'':'s'}</span>
        <a data-investigation class="case-link" href="#investigations/${row.id}">View as ${actor.role==='supervisor' && row.investigation.version?'supervisor':'operations manager'} →</a></div>`:''}
      ${row.state==='Resolved'?`<p class="ic-report">${esc(row.history.at(-1).note)}</p>`:''}
      <p class="ic-help">${actionHelp}</p>
      <div class="ic-buttons" data-actions>
      ${next && next!==actor.id && row.state!=='Closed'?`<button class="primary-action" data-switch="${next}">Switch to ${label(next)}</button>`:''}
      ${row.actions.map(op=>{
        const secondary=op==='severity' || (op==='assign' && row.assignee);
        const style=op==='escalate'?'filter ic-risk-btn':secondary?'filter':'primary-action';
        return `<button class="${style}" data-action="${op}">${op==='assign' && row.assignee?'Reassign':verbs[op]}</button>`;
      }).join('')}</div>
      <div data-editor></div></article>${timeline(row)}`;
  }

  function draw(notice='') {
    if(selected==='new') {
      view.innerHTML=`<section class="panel ic-card ic-create"><h2>Report at ${esc(model.siteName)}</h2>
        <p class="ic-help">The server records your demo identity and receipt time. GPS is not collected.</p>${editor('report')}</section>`;
      const form=view.querySelector('form');
      form.elements.severity.onchange=()=>{form.querySelector('[data-emergency]').hidden=form.elements.severity.value!=='Critical';};
      bind(form,null);
      return;
    }
    const cases=model.cases.filter(r=>filter==='all' || (filter==='active'?r.state!=='Closed':r.state===filter));
    const row=selected?cases.find(r=>r.id===selected):cases[0];
    view.innerHTML=`<div role="status" class="ic-saved" tabindex="-1">${esc(notice)}</div>
      <div class="ic-grid"><aside><div class="panel ic-queue">
        <div class="ic-line"><h2>Cases · ${cases.length}</h2><select aria-label="Filter status">${option('all','All statuses')}${option('active','Active')}${steps.map(s=>option(s)).join('')}</select></div>
        <div class="ic-cases">${cases.map(r=>`<button data-case="${r.id}" ${r.id===row?.id?'aria-current="true"':''}>
          <span class="ic-line"><span class="ic-id">${r.id}</span>${severity(r.severity)}</span>
          <strong>${esc(r.category)}</strong><small>${r.state} · ${label(r.assignee)}</small></button>`).join('')||'<p class="ic-blank">No cases in this view.</p>'}</div>
        </div><p class="ic-caption">${tools.persistent?'Site cases are saved in MariaDB.':'Demo cases reset on restart.'} <a class="case-link" href="#incidents/samples">Control room examples →</a></p></aside>
      <div class="ic-detail">${detail(row)}</div></div>`;
    const select=view.querySelector('select');
    select.value=filter;
    select.onchange=()=>{filter=select.value;choose(null);draw();view.querySelector('select').focus();};
    for(const button of view.querySelectorAll('[data-case]')) button.onclick=()=>{
      choose(button.dataset.case);draw();view.querySelector('article').focus();
    };
    const queue=view.querySelector('a[href="#alerts"]');
    if(queue && row.alert.startsWith('ALT-'+actor.org+'-')) queue.onclick=()=>{
      try {
        const key='alerts-'+shiftId;
        const saved=sessionStorage.getItem(key);
        if(!saved?.endsWith('-'+actor.org)) sessionStorage.setItem(key,'operator-'+actor.org);
        sessionStorage.setItem('alert-target-'+shiftId,row.alert);
      } catch {}
    };
    const gallery=view.querySelector('[data-custody]');
    const inquiry=view.querySelector('[data-investigation]');
    if(inquiry) inquiry.onclick=()=>{
      const role=actor.role==='supervisor' && row.investigation.version?'supervisor':'manager';
      try {sessionStorage.setItem('investigation-'+shiftId,role+'-'+actor.org);} catch {}
    };
    if(gallery) gallery.onclick=()=>{
      try { sessionStorage.setItem('custody-'+shiftId+row.id,actor.role==='operator'?'supervisor-'+actor.org:actor.id); } catch {}
    };
    const toggle=view.querySelector('[data-switch]');
    if(toggle) toggle.onclick=()=>{choose(row.id);profile.value=toggle.dataset.switch;profile.onchange();};
    const slot=view.querySelector('[data-editor]');
    for(const button of view.querySelectorAll('[data-action]')) button.onclick=()=>{
      const op=button.dataset.action;
      slot.innerHTML=editor(op,row);
      view.querySelector('[data-actions]').hidden=true;
      slot.querySelector('[data-cancel]').onclick=()=>{
        slot.replaceChildren();view.querySelector('[data-actions]').hidden=false;button.focus();
      };
      bind(slot.querySelector('form'),row);
      slot.querySelector('select,textarea,button').focus();
    };
    if(notice) view.querySelector('[role=status]').focus();
  }

  function bind(form,row) {
    const note=form.elements.note;
    if(note) note.oninput=()=>note.setCustomValidity(note.value.trim()?'':'Enter a description.');
    form.onsubmit=async event=>{
      event.preventDefault();
      if(busy || !root.isConnected) return;
      const op=form.dataset.op;
      const body={shiftId,org:model.org,site:model.site,id:row?.id??'',version:row?.version??0,
        op,...Object.fromEntries(new FormData(form))};
      if(op==='close') body.witnessed=form.elements.witnessed.checked;
      if(op==='close' && row.investigation) body.investigationVersion=row.investigation.version;
      const signature=JSON.stringify([actor.id,body]);
      if(prior?.signature!==signature) prior={signature,key:crypto.randomUUID()};
      body.commandId=prior.key;
      const error=form.querySelector('[role=alert]');
      const controls=[...root.querySelectorAll('select,button,fieldset')].filter(el=>!el.disabled);
      controls.forEach(el=>el.disabled=true);
      busy=true;
      error.textContent='Saving…';
      try {
        const result=await request(actor,body);
        if(!root.isConnected) return;
        model=result;
        if(op==='report') {
          document.querySelector('#title').textContent='Site incidents';
          document.title='Site incidents · IEOSUIA Security';
          document.querySelector('#new-incident').hidden=false;
        }
        choose(result.receipt.id);
        filter='all';
        draw(events[op]+' · '+selected);
      } catch(e) {
        if(!root.isConnected) return;
        if(e.status===403) {load();return;}
        if(e.status===409) {
          error.textContent=e.code==='DEMO_FULL'?'Demo capacity reached.':'This case changed. Refresh cases and review the latest history before saving.';
          form.querySelector('fieldset').setAttribute('data-stale','');
          return;
        }
        error.textContent=e.status===400?'Check the case details.':'Save unconfirmed. Retry unchanged or refresh cases.';
      } finally {
        busy=false;
        controls.forEach(el=>{el.disabled=el.hasAttribute('data-stale');});
      }
    };
  }
  load();
}
