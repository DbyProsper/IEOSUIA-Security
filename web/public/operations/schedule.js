const api='/api/preview/operations/schedule';
const messages={STALE:'This schedule or its staffing inputs changed. Refresh before continuing.',
  STALE_PROPOSAL:'Staffing changed. Return to draft and check the assignments again.',
  STARTED:'The first window has started. Select a future date.',
  STATE:'This action is unavailable for the current roster state.',KEY_CONFLICT:'Request changed. Refresh and check history.',
  POST_FULL:'All positions for this post and skill are already filled.',OVERLAP:'This guard has an overlapping shift.',
  DUPLICATE:'This guard is already assigned here.',EMPTY:'Assign a guard before proposing a roster.',
  INELIGIBLE:'Guard unavailable. Check qualifications, credentials and leave.',
  GAP_REASON:'Record a reason to approve the gap or withdrawal.',RECHECK:'Remove unavailable assignments first.',
  SHIFT_CHANGED:'This preview has restarted. Reload the page.',FULL:'Demo edit limit reached for this date.'};
const titles={assign:'Guard assigned',remove:'Assignment removed',propose:'Roster proposed',revise:'Returned to draft',publish:'Roster published',
  replace:'Replacement applied',restore:'Original guard restored'};
const fmt=d=>new Date(d).toLocaleDateString('en-GB',{day:'numeric',month:'short',timeZone:'UTC'});
const dow=d=>new Date(d).toLocaleDateString('en-GB',{weekday:'short',timeZone:'UTC'});
const at=t=>new Date(t).toLocaleString('en-GB',{timeZone:'Africa/Johannesburg',dateStyle:'medium',timeStyle:'short'});
const tag=(title,warn=false)=>`<span class="sf-tag ${warn?'sf-alert':'sf-ok'}">${title}</span>`;
const button=(op,label,id='',style='',disabled=false)=>`<button type="button" data-sc="${op}" data-id="${id}"
  class="${style}" ${disabled?'disabled':''}>${label}</button>`;

export function mountSchedule(root,actors,shiftId,esc,initial,[,siteId,requestedDate],remember,openLeave,storageStatus) {
  for(const [id,file] of [['sf-style','staffing'],['sc-style','schedule']]) {
    if(document.getElementById(id)) continue;
    const css=document.createElement('link');
    css.id=id;
    css.rel='stylesheet';
    css.href=new URL('./'+file+'.css',import.meta.url);
    document.head.append(css);
  }
  const life=new AbortController();
  root.innerHTML=`<div class="sf-line sf-tools">
    <label>Demo profile<select id="sc-profile">${actors.map(a=>`<option value="${esc(a.id)}">${esc(a.label)}</option>`).join('')}</select></label>
    <label>Site<select id="sc-site"></select></label>${button('refresh','Refresh')}</div>
    <p role="status" tabindex="-1"></p><div id="sc-work"></div>`;
  const find=q=>root.querySelector(q),profile=find('#sc-profile'),site=find('#sc-site'),notice=find('[role=status]'),
    work=find('#sc-work'),bar=find('.sf-tools');
  if(initial) profile.value=initial;
  let model,s,d,busy=false,page='planner',chosen=Number(siteId),date=requestedDate;
  function status(text='',warn=false) {
    notice.textContent=text;
    notice.classList.toggle('sf-warn',warn);
    if(text) {
      notice.focus({preventScroll:true});
      notice.scrollIntoView({block:'start'});
    }
  }
  function calendar() {
    const start=model.dates.indexOf(date)<7?0:7,week=s.days.slice(start,start+7);
    return `<div class="sf-line"><h2>${fmt(week[0].date)} – ${fmt(week.at(-1).date)}</h2>
      ${button('date',start?'← Previous week':'Next week →',model.dates[start?0:7])}</div>
      <div class="sf-week">${week.map(day=>{
        const r=page==='published'?day.published:day;
        const title=!r?'—':r.blocked?'Check':r.missing?r.missing+' gap'+(r.missing===1?'':'s'):
          r.assignments.length?'Full':'—';
        return `<button type="button" data-sc="date" data-id="${day.date}" aria-pressed="${day===d}">
          ${dow(day.date)}<strong>${Number(day.date.slice(-2))}</strong>
          <small class="${r?.missing||r?.blocked?'sf-warn':''}">${title}</small></button>`;
      }).join('')}</div>`;
  }
  function assignment(a,editable=false) {
    return `<div class="sc-assignment sf-line"><div><b>${esc(a.name)}</b>
      <small>${esc(a.post)} · ${a.skill} · ${a.hours}</small>
      ${a.problem?`<small class="sf-warn">${esc(a.problem)}</small>`:''}</div>
      ${editable?button('remove','Remove',a.id,'sf-danger'):''}</div>`;
  }
  function post(r,edit) {
    const rows=d.assignments.filter(a=>a.requirement===r.id);
    const free=r.minimum-rows.length,missing=r.minimum-rows.filter(a=>!a.problem).length;
    const eligible=r.guards.filter(g=>!g.reason),excluded=r.guards.filter(g=>g.reason);
    return `<article class="sc-post" data-target="${r.id}">
      <div class="sf-line"><h3>${esc(r.post)} · ${r.skill}</h3>${tag(missing?'Short '+missing:'Covered',!!missing)}</div>
      <p>${r.hours} · ${r.minimum-missing} of ${r.minimum} covered</p>
      ${rows.map(a=>assignment(a,edit)).join('')}
      ${edit && free && eligible.length?`<form class="sc-add" data-requirement="${r.id}">
        <label>Available guards<select name="guard">${eligible.map(g=>`<option value="${g.id}">${esc(g.name)}</option>`).join('')}</select></label>
        <button class="sf-primary">Assign guard</button></form>`:''}
      ${edit && free && !eligible.length?'<p class="sf-warn">No eligible guard available</p>':''}
      ${excluded.length && free?`<details><summary>Unavailable guards (${excluded.length})</summary>
        ${excluded.map(g=>`<p><b>${esc(g.name)}</b> · ${esc(g.reason)}</p>`).join('')}</details>`:''}
    </article>`;
  }
  function decisions() {
    if(d.locked) return '<p class="sf-note">Planning closed at the first start time. Select a future date.</p>';
    if(d.state==='Published') return `<div class="sf-actions">${button('revise','Revise roster')}</div>`;
    if(d.state==='Draft') return `<div class="sf-actions">${button('propose','Propose roster','','sf-primary',
      d.blocked || (!d.assignments.length && !d.published?.assignments.length))}</div>`;
    const exception=d.missing || !d.assignments.length;
    return `${d.stale?`<p class="sf-warn">${messages.STALE_PROPOSAL}</p>`:''}
      ${model.role!=='operations_manager'?'<p>Waiting for an operations manager to publish.</p>':
        d.stale || d.blocked?'':`<form id="sc-publish">
          ${exception?`<label>${d.missing?'Coverage exception reason':'Withdrawal reason'}
            <input name="reason" required maxlength="180" autocomplete="off" placeholder="Record why you are approving this"></label>
            <p>${d.missing?'Gaps stay open after publication.':'All previous assignments will be withdrawn.'}</p>`:''}
          <p>Updates appear in each affected guard’s demo inbox. No external messages are sent.</p>
          <button class="sf-primary">${exception?'Approve & publish':'Publish roster'}</button></form>`}
      <div class="sf-actions">${button('revise','Return to draft')}</div>`;
  }
  function planner() {
    const edit=d.state==='Draft' && !d.locked,guards=d.requirements[0]?.guards??[];
    const orphan=d.assignments.filter(a=>!d.requirements.some(r=>r.id===a.requirement));
    return `<div class="sf-line"><h2>${dow(date)}, ${fmt(date)}</h2>${tag(d.state)}</div>
      ${d.published && d.state!=='Published'?`<p>Version ${d.published.number} stays published until the revision is published.</p>`:''}
      ${d.blocked?`<p class="sf-warn">${messages.RECHECK}</p>`:''}
      ${!d.requirements.length?'<p>No staffing requirements start on this date.</p>':''}
      ${edit && guards.length?`<div class="sc-pool"><small>Drag a guard to a post or use the selector below.</small>
        <div>${guards.filter(g=>d.requirements.some(r=>r.guards.some(x=>x.id===g.id && !x.reason)))
          .map(g=>`<span draggable="true" data-guard="${g.id}">⠿ ${esc(g.name)} · ${esc(g.skill)}</span>`).join('')}</div></div>`:''}
      ${d.requirements.map(r=>post(r,edit)).join('')}
      ${orphan.map(a=>assignment(a,edit)).join('')}${decisions()}`;
  }
  function version(v,current=false) {
    const gaps=v.gaps.map(g=>`<p class="sf-warn">${esc(g.post)} · ${g.skill} · ${modelHours(g,v)} · Short ${g.missing}</p>`).join('');
    return `<article><div class="sf-line"><h3>Version ${v.number}</h3>${tag(current?'Published':'Superseded',false)}</div>
      <p>${esc(v.by)} · ${at(v.at)}</p>
      ${v.assignments.map(a=>assignment(a)+(a.phase?`<small>${a.phase}</small>`:'')).join('')||'<p>All assignments withdrawn.</p>'}
      ${gaps}${v.reason?`<p>Approval reason · ${esc(v.reason)}</p>`:''}
      <small>Receipt · ${esc(v.requestId)}</small></article>`;
  }
  function modelHours(g,v) {return v.requirements.find(r=>r.id===g.id)?.hours??d.requirements.find(r=>r.id===g.id)?.hours??'';}
  function published() {
    return `<h2>Published roster · ${fmt(date)}</h2>${d.published?version(d.published,true):'<p>No roster published for this date.</p>'}
      ${d.versions.length?`<details><summary>Original versions (${d.versions.length})</summary>
        ${d.versions.map((v,i)=>version(v,!i)).join('')}</details>`:''}`;
  }
  function inbox() {
    return `<div class="sf-summary"><h2>${esc(model.name)} · My shifts</h2><small>Local notices · SAST</small></div>
      <div class="sf-tabs"><a href="#swaps">Shift swaps →</a>
        ${['roster-A-0001','roster-B-0001'].includes(profile.value)?'<a href="#attendance">Attendance →</a>':''}</div>
      <section class="panel"><h2>Roster notifications</h2>${model.notices.map(n=>`<article>
        <div class="sf-line"><h3>${esc(n.site)} · ${fmt(n.date)}</h3>${tag(n.current?'Current':'Superseded')}</div>
        <p>Version ${n.number} · Published ${at(n.at)}</p>
        ${n.shifts.map(a=>`<p><b>${esc(a.post)} · ${a.skill}</b><br>${a.hours} · ${a.phase}
          ${a.away?tag('Approved leave · contact supervisor',true):''}</p>`).join('')||'<p>Assignment withdrawn.</p>'}</article>`).join('')||
          '<p>No published shifts or changes yet.</p>'}</section>`;
  }
  function draw() {
    if(model.role==='guard') {work.innerHTML=inbox();return;}
    s=model.sites.find(x=>x.site===chosen)??model.sites[0];
    chosen=s.site;
    site.value=String(chosen);
    d=s.days.find(x=>x.date===date)??s.days[1];
    date=d.date;
    const info=page==='published'?d.published:d;
    work.innerHTML=`<div class="sf-summary"><div><h2>${esc(s.name)}</h2><small>${s.branch} team · SAST · ${fmt(date)}</small></div>
      <div>${info?`<strong>${info.assignments.length}</strong> assigned · <strong>${info.missing}</strong> open`:'Unpublished'}</div></div>
      <div class="sf-tabs"><button data-sc="planner" aria-pressed="${page==='planner'}">Planner</button>
        <button data-sc="published" aria-pressed="${page==='published'}">Published${d.published?' · v'+d.published.number:''}</button>
        <a href="#swaps">Shift swaps →</a><a href="#staffing/${s.site}">Post staffing →</a>
        ${openLeave && model.role==='operations_manager'?'<a href="#leave">Leave &amp; availability →</a>':''}</div>
      <div class="sf-grid"><section class="panel">${calendar()}
        ${d.carry.length?`<details open><summary>Overnight from yesterday</summary>${d.carry.map(a=>assignment(a)).join('')}</details>`:''}
        ${page==='planner'?planner():published()}</section>
        <aside class="panel"><h3>Roster checks</h3>
          <p>Positions come from effective staffing templates. Each shift is listed on its start date. Overlaps and double bookings are blocked. Shift times do not confirm attendance.</p>
          <p>Supervisors can plan and propose. Managers publish and record exceptions for gaps. Refresh after changes to staffing or leave.</p>
          <details><summary>Change history (${d.history.length})</summary>${d.history.map(h=>`<article>
            <b>${titles[h.op]}${h.number?' · v'+h.number:''}</b><small>${esc(h.by)} · ${at(h.at)}</small>
            <p>${h.before.state} → ${h.after.state}</p>
            ${h.before.assignments.filter(a=>!h.after.assignments.some(x=>x.id===a.id))
              .map(a=>`<small>Removed · ${esc(a.name)} · ${esc(a.post)} · ${a.hours}</small>`).join('')}
            ${h.after.assignments.map(a=>`<small>${esc(a.name)} · ${esc(a.post)} · ${a.hours}</small>`).join('')}
            ${h.reason?`<p>${esc(h.reason)}</p>`:''}<small>Receipt · ${esc(h.requestId)}</small></article>`).join('')||'<p>No changes yet.</p>'}</details>
        </aside></div>`;
  }
  async function request(op,values={}) {
    if(busy) return;
    busy=work.inert=bar.inert=true;
    storageStatus?.(root,op?'Saving':'Loading');
    status();
    try {
      const headers={'X-Demo-Actor':profile.value};
      let body;
      if(op) {
        body=JSON.stringify({shiftId,org:model.org,site:s.site,date:d.date,version:d.version,op,values});
        Object.assign(headers,{'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()});
      }
      const res=await fetch(api,{method:op?'POST':'GET',headers,body,signal:AbortSignal.any([life.signal,AbortSignal.timeout(8000)])});
      const data=await res.json();
      if(!root.isConnected) return;
      if(!res.ok) {
        storageStatus?.(root,res.status===503?'Unavailable':'Rejected');
        if(!op || ['STALE','SHIFT_CHANGED','UNAVAILABLE','STARTED','STALE_PROPOSAL'].includes(data.code)) work.replaceChildren();
        return status(messages[data.code]??'Action unavailable. Refresh and check the profile.',true);
      }
      if(data.actor!==profile.value || data.shiftId!==shiftId || (op && data.receipt?.op!==op)) throw new Error();
      if(op && !data.receipt?.requestId) throw Error();
      storageStatus?.(root,op?(data.replay?'Recovered':'Saved'):'local demo',data.receipt?.requestId);
      model=data;
      remember(model.actor);
      site.parentElement.hidden=model.role==='guard';
      site.innerHTML=(model.sites??[]).map(x=>`<option value="${x.site}">${esc(x.name)}</option>`).join('');
      if(op==='publish') page='published';
      draw();
      if(op) status(titles[op]+(op==='publish'?' · v'+data.receipt.number+'. Demo notices updated.':'.'));
    } catch {
      storageStatus?.(root,op?'Unconfirmed':'Unavailable');
      if(root.isConnected) {work.replaceChildren();status('Could not confirm. Refresh and check change history.',true);}
    } finally {busy=work.inert=bar.inert=false;}
  }
  profile.onchange=()=>{work.replaceChildren();site.replaceChildren();page='planner';request();};
  site.onchange=()=>{chosen=Number(site.value);page='planner';status();draw();};
  root.onclick=e=>{
    if(e.target.closest('a[href="#leave"]')) openLeave?.(model.org,s.branch);
    const btn=e.target.closest('button[data-sc]');
    if(!btn || busy) return;
    const {sc,id}=btn.dataset;
    if(sc==='refresh') return request();
    if(sc==='remove') return request(sc,{assignment:id});
    if(sc==='propose' || sc==='revise') return request(sc);
    if(sc==='date') date=id;
    else page=sc;
    status();
    draw();
    find('.sf-tabs').scrollIntoView({block:'start'});
  };
  work.onsubmit=e=>{
    e.preventDefault();
    const f=new FormData(e.target);
    if(e.target.id==='sc-publish') return request('publish',{reason:(f.get('reason')??'').trim()});
    request('assign',{requirement:e.target.dataset.requirement,guard:f.get('guard')});
  };
  let dragging;
  work.ondragstart=e=>{
    dragging=e.target.dataset.guard;
    if(dragging) e.dataTransfer.setData('text/plain',dragging);
  };
  work.ondragover=e=>{
    if(dragging && e.target.closest('[data-target]')) e.preventDefault();
  };
  work.ondragend=()=>{dragging=null;};
  work.ondrop=e=>{
    e.preventDefault();
    const requirement=e.target.closest('[data-target]')?.dataset.target;
    if(dragging && requirement) request('assign',{guard:dragging,requirement});
    dragging=null;
  };
  request();
  return ()=>life.abort();
}
