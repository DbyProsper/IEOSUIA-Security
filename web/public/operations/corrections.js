const endpoint='/api/preview/operations/attendance-exceptions';
const local=n=>new Date(n+7200000).toISOString().slice(0,23);
const stamp=n=>n==null?'Missing':new Date(n).toLocaleString('en-GB',{timeZone:'Africa/Johannesburg',
  day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',second:'2-digit'})+
  (n%1000?'.'+local(n).slice(-3):'');
const duration=ms=>[Math.floor(ms/3600000),Math.floor(ms/60000)%60,Math.floor(ms/1000)%60]
  .map(n=>String(n).padStart(2,'0')).join(':')+'.'+String(ms%1000).padStart(3,'0');
const errors={
  INVALID_TIMES:'Choose a clock-out after clock-in, within the shift and no later than now.',
  NO_CHANGE:'Change at least one time before submitting.',
  CASE_CHANGED:'The record changed. Refresh and review the latest evidence.',
  EVIDENCE_CHANGED:'The evidence changed. Refresh before deciding.',
  SHIFT_CHANGED:'The preview restarted. Reload the page.',
  FULL:'The local correction limit has been reached.',
  UNAVAILABLE:'This profile cannot access this assignment.'
};
const badge=s=>`<span class="sf-tag ${s==='Applied'?'sf-ok':['Open','Rejected'].includes(s)?'sf-alert':''}">${s}</span>`;
const pair=(label,p)=>`<div class="cr-pair"><strong>${label}</strong>
  <span><small>Clock in</small>${stamp(p.in)}</span><span><small>Clock out</small>${stamp(p.out)}</span></div>`;

export function mountCorrections(root,actors,shiftId,esc,initial,remember,storageStatus) {
  for(const [id,file] of [['sf-style','staffing'],['cr-style','corrections']]) {
    if(document.getElementById(id)) continue;
    const link=document.createElement('link');
    link.id=id;
    link.rel='stylesheet';
    link.href=new URL('./'+file+'.css',import.meta.url);
    if(file==='corrections') link.onload=()=>{
      if(!root.isConnected) return;
      const current=document.querySelector('#nav a[data-view="corrections"]'),nav=current.parentElement;
      if(nav.scrollHeight>nav.clientHeight) nav.scrollTop+=current.getBoundingClientRect().top-
        nav.getBoundingClientRect().top-(nav.clientHeight-current.offsetHeight)/2;
    };
    document.head.append(link);
  }
  const life=new AbortController();
  const name=id=>esc(actors.find(a=>a.id===id)?.label??id);
  root.innerHTML=`<div class="sf-line sf-tools"><label>Demo profile<select id="cr-person">
    ${actors.map(a=>`<option value="${esc(a.id)}">${esc(a.label)}</option>`).join('')}</select></label>
    <button type="button" id="cr-refresh">Refresh</button><a href="#attendance">Attendance →</a></div>
    <p role="status" tabindex="-1"></p><div id="cr-work"></div>`;
  const find=q=>root.querySelector(q),person=find('#cr-person'),notice=find('[role=status]'),work=find('#cr-work');
  if(initial) person.value=initial;
  let actor,data,selected,busy=false;
  function status(text,warn=false) {
    notice.textContent=text;
    notice.classList.toggle('sf-warn',warn);
    if(text) notice.focus();
  }
  function evidence(e) {
    return `<article><div class="sf-line"><strong>Clock ${e.op} · ${stamp(e.at)}</strong>
      <span class="sf-tag ${e.flags.length?'sf-alert':'sf-ok'}">${esc(e.status)}</span></div>
      ${e.flags.length?`<p class="sf-warn">${esc(e.flags.join(' · '))}</p>`:''}
      <small>${esc(e.device)} · Received ${stamp(e.received)} · v${e.number}</small>
      ${e.review?`<p>${name(e.review.actor)} reviewed · ${esc(e.review.reason)}</p>`:''}</article>`;
  }
  function audit(r) {
    return `<article><div class="sf-line"><strong>${r.status}</strong><small>${stamp(r.at)}</small></div>
      <p>${name(r.actor)} · ${esc(r.reason)}</p>${pair('Before',r.before)}${pair('Proposed',r.after)}
      <small>Record ${esc(r.id.slice(0,8))}${r.proposal?' · Request '+esc(r.proposal.slice(0,8)):''}</small></article>`;
  }
  function action(r,hr) {
    const p=r.pending;
    if(p) return `<h3>Proposed correction</h3>${pair('Requested',p.after)}
      <p>${name(p.actor)} · ${esc(p.reason)}</p>
      ${r.stale?'<p class="sf-warn">Evidence changed. HR must reject this request before a new proposal.</p>':''}
      ${hr?`<form><label>Decision reason<input name="reason" required maxlength="240" placeholder="Explain your decision"></label>
        <div class="sf-actions">${r.stale?'':'<button value="approve" class="sf-primary">Approve and apply</button>'}
        <button value="reject" class="sf-danger">Reject</button></div></form>`:
        `<p class="sf-note">Waiting for HR. Switch the demo profile to HR · ${esc(actor.org)} to review.</p>`}`;
    if(hr) return r.handoff?`<div class="cr-total"><small>Timesheet source · ${r.handoff.adjustmentId?'Corrected':'Recorded'}</small>
      <strong>${duration(r.handoff.durationMs)}</strong><small>Hours, minutes, seconds · Preview only</small>
      <a href="#timesheets">Open timesheets →</a></div>`:
      '<p class="sf-note">A supervisor must submit a correction before HR can decide.</p>';
    if(!r.eligible) return '<p class="sf-note">Wait for a clock-out attempt or the end of the shift to propose a correction.</p>';
    const field=op=>{
      const n=r.effective[op]??r.evidence.findLast(e=>e.op===op)?.at;
      return `<label>Corrected clock ${op}<input type="datetime-local" required step="0.001"
        min="${local(r.start)}" max="${local(r.end)}" name="${op}" value="${n==null?'':local(n)}"></label>`;
    };
    return `<h3>${r.history.length?'New correction':'Propose a correction'}</h3>
      <p>Check both times in SAST. Missing times use the latest attempt when available.</p>
      <form><div class="cr-fields">${field('in')}${field('out')}</div>
      <label>Correction reason<input name="reason" required maxlength="240" placeholder="What supports these times?"></label>
      <div class="sf-actions"><button value="propose" class="sf-primary">Submit for HR review</button></div></form>`;
  }
  function draw() {
    const hr=actor.role==='hr',priority=s=>s===(hr?'Under review':'Open')?0:['Open','Under review'].includes(s)?1:2;
    const rows=data.rows.sort((a,b)=>priority(a.status)-priority(b.status));
    const r=rows.find(v=>v.assignment===selected)??rows[0];
    selected=r?.assignment;
    const count=rows.filter(v=>v.status==='Open').length,waiting=rows.filter(v=>v.pending).length;
    work.innerHTML=`<div class="cr-head"><div><h2>Exception queue</h2><small>Company ${esc(actor.org)} · SAST</small></div>
      <div>${count} open <span>·</span> ${waiting} under review</div></div>
      ${!r?`<section class="panel"><h2>No clock events yet</h2><p>Record attendance to review this company’s shifts.</p>
        <a href="#attendance">Open attendance →</a></section>`:`<div class="sf-grid">
      <aside class="panel"><h2>Shifts · ${rows.length}</h2>${rows.map(v=>`<button type="button" data-case="${esc(v.assignment)}"
        aria-pressed="${v===r}"><span class="sf-line"><strong>${esc(v.name)}</strong>${badge(v.status)}</span>
        <small>${esc(v.siteName)} · ${esc(v.date)}</small></button>`).join('')}</aside>
      <section class="panel"><div class="sf-line"><h2>${esc(r.name)} · ${esc(r.post)}</h2>${badge(r.status)}</div>
      <p>${esc(r.siteName)} · ${stamp(r.start)} – ${stamp(r.end)}</p>
      ${r.missing?'<p class="sf-warn">Missing clock-out after shift end</p>':''}
      ${pair('Effective',r.effective)}
      ${r.status==='Rejected'?`<p class="sf-warn">HR declined the last request · ${esc(r.history.at(-1).reason)}</p>`:''}
      <details open><summary>Original clock evidence · ${r.evidence.length}</summary>${r.evidence.map(evidence).join('')}</details>
      ${action(r,hr)}
      <details ${r.history.length && !r.pending?'open':''}><summary>Correction history · ${r.history.length}</summary>
        ${r.history.slice().reverse().map(audit).join('')||'<p>No adjustments requested.</p>'}</details>
      </section></div>`}`;
  }
  async function run(body) {
    if(busy) return;
    busy=true;
    storageStatus?.(root,body?'Saving':'Loading');
    status('');
    if(!body) {
      actor=actors.find(a=>a.id===person.value);
      remember(actor);
      work.replaceChildren();
    }
    const disable=value=>root.querySelectorAll('button,select,input').forEach(el=>el.disabled=value);
    disable(true);
    try {
      const res=await fetch(endpoint,{method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,
        signal:AbortSignal.any([life.signal,AbortSignal.timeout(8000)]),
        headers:{'X-Demo-Actor':actor.id,'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()}});
      const result=await res.json();
      if(!res.ok) {
        storageStatus?.(root,res.status===503?'Unavailable':'Rejected');
        throw Object.assign(new Error(result.code),{rejected:true});
      }
      if(result.shiftId!==shiftId || result.actor!==actor.id) throw new Error('SHIFT_CHANGED');
      if(body && !result.receipt?.requestId) throw Error();
      storageStatus?.(root,body?(result.replay?'Recovered':'Saved'):'local demo',result.receipt?.requestId);
      data=result;
      draw();
      if(body) status({propose:'Submitted for HR review. Effective times are unchanged.',
        approve:'Correction applied. Original clock evidence preserved.',reject:'Request rejected. Effective times are unchanged.'}[body.op]);
    } catch(error) {
      if(!error.rejected) storageStatus?.(root,body?'Unconfirmed':'Unavailable');
      if(!life.signal.aborted) status(errors[error.message]??'Unable to confirm. Refresh and check correction history.',true);
    } finally {busy=false;disable(false);}
  }
  person.onchange=()=>run();
  find('#cr-refresh').onclick=()=>run();
  work.onclick=e=>{
    const button=e.target.closest('[data-case]');
    if(!button || busy) return;
    selected=button.dataset.case;
    draw();
    find('[aria-pressed=true]').focus();
  };
  work.onkeydown=e=>{
    if(e.key==='Enter' && e.target.name==='reason' && actor.role==='hr') e.preventDefault();
  };
  work.onsubmit=e=>{
    e.preventDefault();
    if(busy || !e.submitter) return;
    const r=data.rows.find(v=>v.assignment===selected),form=e.target,op=e.submitter.value;
    const reason=form.elements.namedItem('reason').value.trim();
    if(!reason) return status('Enter a reason.',true);
    const body={op,reason,shiftId,org:r.org,site:r.site,assignment:selected,version:r.version};
    if(op==='propose') {
      const times=new FormData(form);
      for(const k of ['in','out']) body[k]=Date.parse(times.get(k)+'+02:00');
    } else body.proposal=r.pending.id;
    run(body);
  };
  run();
  return ()=>life.abort();
}
