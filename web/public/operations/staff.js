const endpoint='/api/preview/operations/staff';
const labels={activate:'Activate',suspend:'Suspend',reinstate:'Reinstate',terminate:'Terminate'};
const messages={create:'Applicant added',edit:'Profile updated',activate:'Activated',suspend:'Suspended',
  reinstate:'Reinstated',terminate:'Terminated',shift:'New shift',device:'Device enrollment'};
const errors={STALE:'This profile changed. Refresh before continuing.',SHIFT_CHANGED:'The demo restarted. Reload the page.',
  DUPLICATE_PERSON:'This person already has a staff identity in this company. Search by demo reference.',
  DOCUMENTS:'Select a qualification and confirm the document check before activation. Suspend active guards before removing these checks.',
  INVALID_COMMAND:'Check the fields. Use a demo reference from DEMO-001 to DEMO-999.',
  UNAVAILABLE:'Staff access unavailable for this profile.',FULL:'Demo limit reached for this record.'};
const stamp=new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'medium',timeZone:'Africa/Johannesburg'});
const button=(op,title,style='')=>`<button type="button" data-op="${op}" class="${style}">${title}</button>`;
const tag=state=>`<span class="gs-tag" data-state="${state}">${state}</span>`;
const options=(items,value)=>items.map(x=>`<option ${value===x?'selected':''}>${x}</option>`).join('');

export function mountStaff(root,actors,shiftId,esc,initial,remember,selectedGuard,openCertifications,openHandset,storageStatus) {
  if(!document.querySelector('#staff-style')) {
    const link=document.createElement('link');
    link.id='staff-style';
    link.rel='stylesheet';
    link.href=new URL('./staff.css',import.meta.url);
    document.head.append(link);
  }
  root.innerHTML=`<div class="gs-flex gs-tools">
    <label>Demo profile<select id="gs-profile">${actors.map(a=>`<option value="${esc(a.id)}">${esc(a.label)}</option>`).join('')}</select></label>
    ${button('refresh','Refresh')}<small>Fictional staff only</small>${button('create','+ Add guard','gs-main')}
    </div><p id="gs-status" role="status" tabindex="-1"></p><div id="gs-work"></div>`;
  const find=q=>root.querySelector(q);
  const profile=find('#gs-profile'),status=find('#gs-status'),work=find('#gs-work');
  if(initial) profile.value=initial;
  let model,current,controller,busy=false;
  function notice(text='',error=false) {
    status.textContent=text;
    status.classList.toggle('gs-error',error);
  }
  function directory(id) {
    work.innerHTML=`<section class="panel gs-directory">
      <div class="gs-flex"><h2>Staff directory</h2><small>Company ${model.org}</small></div>
      <div class="gs-filters"><input type="search" aria-label="Search guards" placeholder="Search name or ID">
      <select aria-label="Employment filter">${options(['All states','Applicant','Active','Suspended','Terminated'])}</select></div>
      <div id="gs-list"></div></section><section class="panel" id="gs-detail" aria-label="Guard profile"></section>`;
    const search=find('.gs-filters input'),filter=find('.gs-filters select');
    search.oninput=filter.onchange=()=>{notice();list(current?.id);};
    list(id);
  }
  function list(id) {
    const q=find('.gs-filters input').value.trim().toLowerCase(),state=find('.gs-filters select').value;
    const rows=model.rows.filter(r=>(state==='All states'||r.state===state) &&
      [r.id,r.person,r.name,r.branch].some(v=>v.toLowerCase().includes(q)));
    current=rows.find(r=>r.id===id)??rows[0];
    find('#gs-list').innerHTML=rows.map(r=>`<button type="button" data-id="${r.id}" aria-pressed="${r===current}">
      <span><b>${esc(r.name)}</b><small>${r.id} · ${r.branch}</small></span>${tag(r.state)}</button>`).join('');
    const selected=find('#gs-list [aria-pressed=true]');
    if(selected) {
      const container=find('#gs-list');
      const box=selected.getBoundingClientRect(),bounds=container.getBoundingClientRect();
      if(box.right>bounds.right || box.left<bounds.left) container.scrollLeft+=box.left-bounds.left;
      if(box.bottom>bounds.bottom || box.top<bounds.top) container.scrollTop+=box.top-bounds.top;
    }
    detail();
  }
  function audit(r) {
    const history=r.history.map(h=>{
      const before=h.before,after=h.after;
      const changes=before?['name','contract','qualification','documents','state'].filter(k=>before[k]!==after[k])
        .map(k=>`<p>${k==='documents'?'Documents':k[0].toUpperCase()+k.slice(1)} · ${esc(before[k])} → ${esc(after[k])}</p>`).join(''):'';
      return `<details><summary>${messages[h.op]}${h.decision?' · '+h.decision:''} <small>${stamp.format(h.at)} SAST</small></summary>
        <p>${esc(h.by)} · v${after.version} · ${after.state}</p>${changes}
        ${h.policy?`<p>${h.policy.date} · Day shift · ${esc(h.policy.reasons.join(', ')||'Requirements met')}</p>`:''}
        ${h.reason?`<p>${esc(h.reason)}</p>`:''}<small>${h.requestId}</small></details>`;
    }).join('');
    return `<div class="gs-section"><h3>Profile history (${r.history.length})</h3>${history||'<p>No changes recorded.</p>'}</div>`;
  }
  function detail() {
    const r=current,panel=find('#gs-detail');
    if(!r) {
      panel.innerHTML='<p class="gs-section">No matches. Change the name, ID or state filter.</p>';
      return;
    }
    const initials=r.name.split(/\s+/).slice(0,2).map(w=>Array.from(w)[0]).join('').toUpperCase();
    const info=[['Person reference',r.person],['Branch',r.branch],['Contract',r.contract],
      ['Qualification',r.qualification],['Documents',r.documents?'Checked':'Pending'],
      ['Employment',r.started?r.started+' – '+(r.ended??'Present'):'Awaiting activation']];
    const missing=!r.documents || r.qualification==='Pending';
    panel.innerHTML=`<div class="gs-head gs-flex"><span class="gs-avatar" aria-hidden="true">${esc(initials)}</span>
      <div><h2>${esc(r.name)}</h2><small>${r.id} · Company ${r.org} · v${r.version}</small></div>${tag(r.state)}</div>
      <div class="gs-section"><dl>${info.map(([key,v])=>`<div><dt>${key}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
      ${missing && r.state!=='Terminated'?'<p class="gs-hint">Complete the qualification and document check in Edit profile to activate.</p>':''}
      <div class="gs-flex gs-actions">${r.state==='Terminated'?'<p>Employment ended. This identity remains on file.</p>':
        button('edit','Edit profile')+r.actions.map(op=>button(op,labels[op],op==='terminate'?'gs-danger':'gs-main')).join('')}</div>
      <div id="gs-confirm"></div></div>
      <div class="gs-section"><h3>Employment eligibility</h3>
      <p>Today’s day shift includes credential checks. Device checks use employment only. Neither issues access.</p>
      ${r.shiftCheck?.reasons.length?`<p class="gs-hint">${esc(r.shiftCheck.reasons.join(' · '))}</p>`:''}
      ${profile.value.endsWith('-hr')?'<p><a href="#certifications">Licences &amp; training →</a></p>':''}
      <div class="gs-gates">${['shift','device'].map(op=>`<div><b>${messages[op]}</b>${tag((op==='shift'?r.shiftCheck?.allowed:r.eligible)?'Eligible':'Blocked')}
        ${button(op,op==='shift'?'Check shift':'Check device')}</div>`).join('')}</div>
      <p id="gs-check" role="status" tabindex="-1"></p>
      ${r.roster?`<p><a href="#leave">Leave &amp; availability →</a> ${r.roster} · ${r.branch}</p>`:''}
      ${r.handset?`<p>${esc(r.handset)} · <a href="#devices">Device enrollment →</a> · <a href="#offline">Offline queue →</a></p>`:''}</div>
      ${audit(r)}`;
  }
  function editor(create) {
    const r=create?{}:current;
    find('#gs-detail').innerHTML=`<form class="gs-section" data-kind="${create?'create':'edit'}">
      <h2>${create?'Add guard':'Edit profile · '+r.id}</h2>
      <p>Use fictional details only. A person reference stays with its company staff ID.</p>
      ${create?`<label>Person reference<input name="person" required placeholder="DEMO-015" maxlength="8" pattern="[Dd][Ee][Mm][Oo]-[0-9]{3}"></label>
        <label>Branch<select name="branch">${options(['North','South'])}</select></label>`:''}
      <label>Display name<input name="name" required maxlength="48" placeholder="Guard 15" value="${esc(r.name??'')}"></label>
      <label>Contract<select name="contract">${options(['Permanent','Fixed term','Relief'],r.contract)}</select></label>
      <label>Qualification<select name="qualification">${options(['Pending','Patrol','Access control','Response'],r.qualification)}</select></label>
      <label class="gs-flex"><input type="checkbox" name="documents" ${r.documents?'checked':''}> Required documents checked</label>
      <div class="gs-flex"><button class="gs-main">${create?'Save applicant':'Save changes'}</button>${button('cancel','Cancel')}</div></form>`;
    find('form input').focus();
  }
  function confirm(op) {
    const stop=op==='terminate'||op==='suspend';
    find('#gs-confirm').innerHTML=`<form data-kind="${op}"><h3>${labels[op]} ${esc(current.name)}?</h3>
      <p>${stop?'New shift and device access will be blocked. Published duties stay on record.':'This enables employment eligibility for new shifts and devices.'}
      ${op==='terminate'?' Termination is final in this demo.':stop?'':' Shift eligibility also requires valid credentials.'}</p>
      <label>Reason<input name="reason" required maxlength="120" placeholder="Demo reason"></label>
      <div class="gs-flex"><button class="${op==='terminate'?'gs-danger':'gs-main'}">Confirm ${{activate:'activation',suspend:'suspension',reinstate:'reinstatement',terminate:'termination'}[op]}</button>${button('cancel','Cancel')}</div></form>`;
    find('[name=reason]').focus();
  }
  async function request(op,values=null) {
    if(busy) return;
    busy=true;
    controller=new AbortController();
    const actor=profile.value,id=current?.id;
    profile.disabled=work.inert=find('[data-op=create]').disabled=find('[data-op=refresh]').disabled=true;
    notice(op?'Updating…':'Loading…');
    if(!op) work.replaceChildren();
    try {
      const headers={'X-Demo-Actor':actor};
      if(op) Object.assign(headers,{'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()});
      const res=await fetch(endpoint,{method:op?'POST':'GET',headers,signal:controller.signal,
        body:op?JSON.stringify({org:model.org,shiftId,op,values,id:op==='create'?null:id,version:op==='create'?0:current.version}):undefined});
      const data=await res.json();
      if(!root.isConnected) return;
      if(!res.ok) {
        storageStatus?.(root,op?'Unconfirmed':'Unavailable');
        if(!['DUPLICATE_PERSON','INVALID_COMMAND','DOCUMENTS'].includes(data.code)) {
          model=current=null;
          work.replaceChildren();
        }
        notice(errors[data.code]??'Action unavailable. Refresh to check the latest record.',true);
        status.focus();
        return;
      }
      if(data.actor!==actor || data.shiftId!==shiftId || (op && data.receipt?.op!==op)) throw new Error();
      storageStatus?.(root,op?(data.replay?'Recovered':'Saved'):'local demo',data.receipt?.requestId);
      model=data;
      remember(actor);
      notice();
      work.inert=false;
      directory(data.receipt?.id??id??selectedGuard);
      selectedGuard=undefined;
      if(data.receipt?.decision) {
        const check=find('#gs-check');
        check.dataset.state=data.receipt.decision;
        check.textContent=[messages[op],data.receipt.decision,...(data.receipt.policy?.reasons??[]),
          'Employment: '+current.state,'v'+current.version].join(' · ');
        check.focus();
      } else if(op) {
        notice(messages[op]+' · '+current.name+' · '+current.id);
        status.focus();
      }
    } catch {
      if(!root.isConnected) return;
      storageStatus?.(root,op?'Unconfirmed':'Unavailable');
      model=current=null;
      work.replaceChildren();
      notice('Refresh to check the latest record and history before trying again.',true);
    } finally {
      busy=profile.disabled=work.inert=find('[data-op=refresh]').disabled=false;
      find('[data-op=create]').disabled=!model;
    }
  }
  profile.onchange=()=>{model=current=null;request();};
  root.onclick=e=>{
    if(e.target.closest('a[href="#devices"],a[href="#offline"]') && current?.handset) openHandset(current.handset);
    if(e.target.closest('a[href="#certifications"]') && current) openCertifications(profile.value,current.id);
    const target=e.target.closest('button');
    if(!target || busy) return;
    const {id,op}=target.dataset;
    if(!id && !op) return;
    notice();
    if(id) return list(id);
    if(op==='refresh') return request();
    if(op==='cancel') return detail();
    if(op==='create'||op==='edit') return editor(op==='create');
    if(op==='shift'||op==='device') return request(op);
    confirm(op);
  };
  root.onsubmit=e=>{
    e.preventDefault();
    const op=e.target.dataset.kind,values=Object.fromEntries(new FormData(e.target));
    if(op==='edit'||op==='create') values.documents=e.target.elements.documents.checked;
    request(op,values);
  };
  request();
  return ()=>controller?.abort();
}
