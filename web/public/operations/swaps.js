const api='/api/preview/operations/shift-swaps';
const labels={request:'Request cover',approve:'Approve replacement',deny:'Deny request',cancel:'Cancel request',restore:'Restore original guard'};
const messages={STALE:'The roster or request changed. Refresh to review the latest coverage.',
  STATE:'This request is no longer open for that decision. Refresh to check history.',
  SHIFT_CHANGED:'The demo restarted. Reload the page.',INELIGIBLE:'Cover is no longer valid. Refresh to check eligibility.',
  FULL:'The demo limit for this date was reached.',UNAVAILABLE:'That assignment is unavailable. Refresh to check the roster.',
  INVALID_COMMAND:'Use a short, single-line reason.',KEY_CONFLICT:'Request changed. Refresh and check the outcome.'};
const date=d=>new Date(d).toLocaleDateString('en-GB',{timeZone:'UTC',weekday:'short',day:'numeric',month:'short'});
const time=t=>new Date(t).toLocaleString('en-GB',{timeZone:'Africa/Johannesburg',dateStyle:'medium',timeStyle:'short'});
const badges={Requested:'pending',Applied:'ok',Cancelled:'neutral',Expired:'warn',Superseded:'neutral',Denied:'warn'};

export function mountSwaps(root,actors,shiftId,esc,initial,route,remember,_leave,storageStatus) {
  for(const [id,file] of [['sf-style','staffing'],['sw-style','swaps']]) {
    if(document.getElementById(id)) continue;
    const css=document.createElement('link');
    css.rel='stylesheet';
    css.id=id;
    css.href=new URL('./'+file+'.css',import.meta.url);
    document.head.append(css);
  }
  root.className='staffing swaps';
  root.innerHTML=`<div class="sf-line sf-tools"><label>Demo profile<select>${actors.map(a=>
    `<option value="${esc(a.id)}">${esc(a.label)}</option>`).join('')}</select></label>
    <button type="button">Refresh</button><a href="#schedule">Shift schedule →</a></div>
    <p role="status" tabindex="-1"></p><div class="sw-work"></div>`;
  const tools=root.firstElementChild,profile=tools.querySelector('select'),notice=tools.nextElementSibling,
    work=root.lastElementChild,life=new AbortController();
  if(initial) profile.value=initial;
  let model,page,busy=false;
  const reason=label=>`<label>${label}<input name="reason" required autocomplete="off" maxlength="160"
    placeholder="Brief reason · demo data only"></label>`;
  const link=r=>model.role==='guard'?'#schedule':'#schedule/'+r.site+'/'+r.date;
  const button=op=>`<button type="submit" value="${op}" class="${['approve','request'].includes(op)?'sf-primary':'sf-danger'}">${labels[op]}</button>`;
  function status(message='',error=false) {
    notice.textContent=message;
    notice.classList.toggle('sf-warn',error);
    if(message) {notice.focus({preventScroll:true});notice.scrollIntoView({block:'start'});}
  }
  function heading(r) {
    return `<div class="sf-line"><h3>${esc(r.original.post)} · ${r.original.skill}</h3>
      <a href="${link(r)}">${esc(r.siteName)} ↗</a></div>
      <p>${date(r.date)} · ${r.original.hours} SAST · Roster v${r.number}</p>`;
  }
  function coverage(before,after,title) {
    if(!before) return '';
    const box=(name,c)=>`<div><small>${name}</small><strong>${c?c.covered+' / '+c.required:'—'}</strong></div>`;
    const gaps=after?.gaps??before.gaps;
    return `<div class="sw-check"><b>${title}</b><div class="sw-pair">
      ${box('Before',before)}<span aria-hidden="true">→</span>${box('After',after)}</div>
      ${gaps.map(g=>`<p class="sf-warn">${esc(g.post)} · ${g.skill} · Short ${g.missing}</p>`).join('')||
        (after?'<small>All required positions covered</small>':'')}</div>`;
  }
  function offer(r) {
    const options=r.choices.filter(c=>!c.problem),excluded=r.choices.filter(c=>c.problem);
    return `<article class="panel">${heading(r)}
      <div class="sw-current"><small>Assigned guard</small><b>${esc(r.original.name)}</b></div>
      ${options.length?`<form data-offer="${r.original.id}">
      <label>Replacement guard<select name="target">${options.map(g=>`<option value="${esc(g.id)}">${esc(g.name)} · ${r.original.skill}</option>`).join('')}</select></label>
      ${r.before?coverage(r.before,r.after,'Site coverage · positions'):
        '<p class="sf-note">You remain assigned until a manager approves the replacement.</p>'}
      ${reason('Request reason')}<div class="sf-actions">${button('request')}</div></form>`:
      `<p class="sf-warn">${esc(r.problem||'No eligible replacement for this shift.')}</p>`}
      ${excluded.length?`<details><summary>Unavailable guards (${excluded.length})</summary>
        ${excluded.map(c=>`<p>${esc(c.name)} · ${esc(c.problem)}</p>`).join('')}</details>`:''}</article>`;
  }
  function requestCard(r) {
    const restore=r.actions.includes('restore'),pending=r.state==='Requested';
    const history=r.history.map(h=>`<div class="sw-entry"><b>${h.after}</b> · ${esc(h.by)}
      <small>${time(h.at)} SAST</small><p>${esc(h.reason)}</p><small>Receipt · ${esc(h.requestId)}</small></div>`).join('');
    return `<article class="panel"><div class="sf-line sw-top">
      <span class="sf-tag sw-${badges[r.state]}">${r.state}</span><small>Requested by ${esc(r.by)} · ${time(r.at)}</small></div>
      ${heading(r)}<div class="sw-pair sw-transfer">
        <div><small>Original guard</small><strong>${esc(r.original.name)}</strong></div>
        <span aria-hidden="true">→</span><div><small>Replacement</small><strong>${esc(r.target.name)}</strong></div></div>
      <p><b>Request reason</b> · ${esc(r.reason)}</p>
      ${r.appliedNumber?`<p>Applied in v${r.appliedNumber}${r.restoredNumber?' · Original restored in v'+r.restoredNumber:''}</p>`:''}
      ${pending?coverage(r.before,r.after,'Site coverage · positions'):''}
      ${r.problem?`<p class="sf-warn">${esc(r.problem)}</p>`:''}
      ${pending && !r.actions.includes('approve') && model.role!=='operations_manager'?'<p>Awaiting manager review. The original assignment stays in place.</p>':''}
      ${r.state==='Superseded'?'<p>A newer roster replaced the requested version. Check the schedule before requesting again.</p>':''}
      ${r.state==='Expired'?'<p>Planning closed before approval. No replacement was applied.</p>':''}
      ${restore?`<details><summary>Cancel applied swap</summary><p>Restore ${esc(r.original.name)} in place of ${esc(r.target.name)} in a new roster version.</p>
        ${coverage(r.before,r.after,'Coverage after restoring the original guard')}`:''}
      ${r.actions.length?`<form data-request="${r.id}">
        ${reason(restore||r.actions.includes('cancel')?'Cancellation reason':'Decision reason')}
        <div class="sf-actions">${r.actions.map(button).join('')}</div></form>`:''}
      ${restore?'</details>':''}
      <details><summary>Request history · v${r.initialNumber}</summary>${history}
        ${r.snapshot?coverage(r.snapshot.before,r.snapshot.after,'At request'):''}
        ${r.applied?coverage(r.applied.before,r.applied.after,'At approval'):''}
        ${r.restoredNumber?coverage(r.before,r.after,'At restoration'):''}
      </details></article>`;
  }
  function draw() {
    const manager=model.role==='operations_manager',pending=model.requests.filter(r=>r.state==='Requested');
    const history=model.requests.filter(r=>r.state!=='Requested');
    const tabs=[...(manager?[]:[['new','Request cover',model.offers.length]]),['pending','Pending',pending.length],['history','History',history.length]];
    page??=manager||pending.length?'pending':'new';
    const list=page==='new'?model.offers:page==='pending'?pending:history;
    const empty=page==='new'?'No published shifts available for a request. Check the schedule for upcoming assignments.':
      page==='pending'?'No pending requests.':'No completed decisions or cancellations yet.';
    work.innerHTML=`<div class="sf-tabs">${tabs.map(([id,name,count])=>
      `<button data-tab="${id}" aria-pressed="${page===id}">${name} (${count})</button>`).join('')}</div>
      <div class="sf-grid"><section aria-label="Swap requests">${list.map(page==='new'?offer:requestCard).join('')||
        `<div class="panel"><h2>${empty}</h2><p>${manager?'A guard or site supervisor can request cover on a published shift.':'Requests for a shift already under review appear in Pending.'}</p>
        <a href="#schedule">Open shift schedule →</a></div>`}</section>
      <aside class="panel"><h3>${manager?'Manager review':'Requesting cover'}</h3>
        <p>${manager?'Review the post, time and coverage before approving. A new roster version updates both guards’ demo inboxes.':
          'Select an eligible guard for one published position. The post and hours stay the same. Only an operations manager can approve.'}</p>
        <p>Planning closes at the first shift start for the site that day. Refresh after roster or leave changes.</p>
        ${manager?'<p>Use History to reverse an applied swap while the original guard is eligible and the version is current.</p>':''}
      </aside></div>`;
  }
  async function send(body) {
    if(busy) return;
    busy=work.inert=tools.inert=true;
    storageStatus?.(root,body?'Saving':'Loading');
    status();
    try {
      const headers={'X-Demo-Actor':profile.value};
      if(body) Object.assign(headers,{'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()});
      const res=await fetch(api,{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined,
        signal:AbortSignal.any([life.signal,AbortSignal.timeout(8000)])});
      const data=await res.json();
      if(!root.isConnected) return;
      if(!res.ok) {
        storageStatus?.(root,res.status===503?'Unavailable':'Rejected');
        work.replaceChildren();
        return status(messages[data.code]??'Action unavailable. Refresh and check the request.',true);
      }
      if(data.actor!==profile.value || data.shiftId!==shiftId || (body && data.receipt?.op!==body.op)) throw new Error();
      if(body && !data.receipt?.requestId) throw Error();
      storageStatus?.(root,body?(data.replay?'Recovered':'Saved'):'local demo',data.receipt?.requestId);
      model=data;
      remember(model.actor);
      if(body) page=body.op==='request'?'pending':'history';
      draw();
      if(body) {
        const version=' · Roster v'+data.receipt.number;
        status({request:'Cover requested. The original shift stays assigned.',approve:'Replacement applied'+version,
          deny:'Request denied. Roster unchanged.',cancel:'Request cancelled. Roster unchanged.',
          restore:'Original guard restored'+version}[body.op]);
      }
    } catch {
      storageStatus?.(root,body?'Unconfirmed':'Unavailable');
      if(root.isConnected) {work.replaceChildren();status('Could not confirm. Refresh and check the request history.',true);}
    } finally {busy=work.inert=tools.inert=false;}
  }
  tools.querySelector('button').onclick=()=>send();
  profile.onchange=()=>{page=undefined;work.replaceChildren();send();};
  work.onclick=e=>{
    const tab=e.target.closest('[data-tab]');
    if(!tab || busy) return;
    page=tab.dataset.tab;
    status();
    draw();
    work.querySelector('[aria-pressed=true]').focus();
  };
  work.onsubmit=e=>{
    e.preventDefault();
    const form=e.target,op=e.submitter?.value;
    if(!op) return;
    const fields=new FormData(form),id=form.dataset.offer??form.dataset.request;
    const row=op==='request'?model.offers.find(o=>o.original.id===id):model.requests.find(r=>r.id===id);
    if(!fields.get('reason').trim()) {form.elements.reason.focus();return;}
    send({shiftId,org:model.org,id,version:row.version,op,target:fields.get('target')??'',reason:fields.get('reason').trim()});
  };
  send();
  return ()=>life.abort();
}
