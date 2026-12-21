const api='/api/preview/operations/';
const dayMs=86400000;
const day=(start,i)=>new Date(Date.parse(start)+i*dayMs).toISOString().slice(0,10);
const dateLabel=d=>new Date(d).toLocaleDateString('en-GB',{day:'numeric',month:'short',timeZone:'UTC'});
const weekLabel=d=>dateLabel(d)+' – '+dateLabel(day(d,6))+' '+day(d,6).slice(0,4);
const stamp=n=>new Date(n).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',
  timeZone:'Africa/Johannesburg',...(n%60000?{second:'2-digit'}:{})})+
  (n%1000?'.'+String(n%1000).padStart(3,'0'):'');
const pad=n=>String(n).padStart(2,'0');
const duration=ms=>pad(Math.floor(ms/3600000))+':'+pad(Math.floor(ms/60000)%60)+
  (ms%60000?':'+pad(Math.floor(ms/1000)%60):'')+(ms%1000?'.'+String(ms%1000).padStart(3,'0'):'');
const actions={review:'Mark reviewed',approve:'Approve timesheet',export:'Create payroll export',
  download:'Download hours JSON',return:'Return to HR'};
const errors={REFRESH:'The timesheet has changed. Refresh and check the latest attendance.',
  STATE:'That step is no longer available. Refresh the timesheet.',
  UNRESOLVED:'Resolve the attendance issues before review.',INVALID_OVERTIME:'Overtime must fit within worked hours.',
  UNAVAILABLE:'This profile cannot access the timesheet.',SHIFT_CHANGED:'The preview restarted. Reload the page.',
  CHECKSUM:'File verification failed. No file was downloaded.',FULL:'The demo record limit has been reached.'};
const button=(op,text=actions[op])=>`<button type="button" data-op="${op}" class="${op==='return'?'sf-danger':'sf-primary'}">${text}</button>`;

async function download(data,signal) {
  const bytes=new TextEncoder().encode(data.file);
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  const hash=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
  if(hash!==data.receipt.sha256) throw new Error('CHECKSUM');
  if(signal.aborted) return;
  const link=document.createElement('a');
  link.download='demo-hours-'+data.org+'-'+data.receipt.id+'.json';
  link.href=URL.createObjectURL(new Blob([bytes],{type:'application/json'}));
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}

export function mountTimesheets(root,actors,shiftId,esc,initial,remember,storageStatus) {
  for(const [id,file] of [['sf-style','staffing'],['ts-style','timesheets']]) {
    if(document.getElementById(id)) continue;
    const link=document.createElement('link');
    link.id=id;
    link.rel='stylesheet';
    link.href=new URL('./'+file+'.css',import.meta.url);
    if(file==='timesheets') link.onload=()=>{
      if(!root.isConnected) return;
      const current=document.querySelector('#nav a[data-view="timesheets"]'),nav=current.parentElement;
      if(nav.scrollHeight>nav.clientHeight) nav.scrollTop+=current.getBoundingClientRect().top-
        nav.getBoundingClientRect().top-(nav.clientHeight-current.offsetHeight)/2;
    };
    document.head.append(link);
  }
  const life=new AbortController(),find=q=>root.querySelector(q);
  root.innerHTML=`<div class="sf-line sf-tools"><label>Demo profile<select id="ts-person">
    ${actors.map(a=>`<option value="${esc(a.id)}">${esc(a.label)}</option>`).join('')}</select></label>
    <button type="button" data-op="refresh">Refresh</button><a href="#corrections">Corrections →</a></div>
    <p role="status" tabindex="-1"></p><div id="ts-work"></div>`;
  const person=find('#ts-person'),work=find('#ts-work'),notice=find('[role=status]');
  if(initial) person.value=initial;
  let actor,data,r,busy=false;
  function status(message,warn=false) {
    notice.textContent=message;
    notice.classList.toggle('sf-warn',warn);
    if(message) notice.focus();
  }
  function calendar() {
    return `<div class="ts-week">${['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map((label,i)=>{
      const d=day(r.week,i),lines=r.lines.filter(l=>l.date===d);
      const worked=lines.reduce((sum,l)=>sum+l.workedMs,0);
      return `<div class="${lines.length?'ts-duty':''}"><small>${label}</small><strong>${d.slice(-2)}</strong>
        <span>${lines.some(l=>l.issue)?'Check':lines.length?duration(worked):'—'}</span></div>`;
    }).join('')}</div>`;
  }
  function source(l,i) {
    return `<article><div class="sf-line"><strong>${esc(l.siteName)} · ${esc(l.post)}</strong>
      <span class="sf-tag ${l.issue?'sf-alert':'sf-ok'}">${l.issue??(l.adjustmentId?'Corrected':'Recorded')}</span></div>
      <div class="ts-interval"><small>Published v${l.number}</small><span>${stamp(l.start)} – ${stamp(l.end)}</span></div>
      ${l.issue?'':`<div class="ts-interval"><small>Attendance</small><span>${stamp(l.in)} – ${stamp(l.out)}</span></div>
        <div class="ts-interval"><small>Worked</small><strong>${duration(l.workedMs)}</strong></div>
        ${r.state==='Draft' && actor.role==='hr' && !r.issues.length?
          `<label class="ts-ot">Overtime minutes${r.lines.length>1?' · Shift '+(i+1):''}
            <input type="number" required min="0" step="1" max="${Math.floor(l.workedMs/60000)}" value="0"></label>`:
          `<div class="ts-interval"><small>Overtime</small><span>${r.state==='Draft'?'Awaiting review':duration(l.overtimeMs)}</span></div>`}`}
      <details><summary>Source records</summary><small>Assignment · ${l.assignment}<br>
      ${(l.source??[]).map(id=>'Clock event · '+id+'<br>').join('')}
      ${l.adjustmentId?'Adjustment · '+l.adjustmentId:''}</small></details></article>`;
  }
  function next() {
    if(r.issues.length) return `<p class="sf-warn">${esc([...new Set(r.issues)].join(' · '))}. Review is blocked.</p>
      <a href="#corrections">Check attendance →</a>`;
    if(r.state==='Draft') return actor.role==='hr'?`<p>Classify any overtime in the shift details. It counts toward the worked total once.</p>
      ${button('review')}`:'<p>Waiting for HR to review the shift totals.</p>';
    if(actor.role!=='finance') return r.batch?'<p>Finance created the hours file. Only Finance can download it.</p>':
      `<p>Switch the demo profile to Finance · ${actor.org} to ${r.state==='Reviewed'?'check and approve':'create the export'}.</p>`;
    if(r.state==='Reviewed') return `<p>Check worked hours and overtime against the published shifts before approving.</p>
      ${button('approve')}<details><summary>Send back for changes</summary>
      <label>Return reason<input id="ts-reason" maxlength="160"></label>${button('return')}</details>`;
    if(r.state==='Approved') return `<p>${r.previous?'This file replaces the previous batch. Use only the latest version.':
      'Create one local JSON file of approved hours and source references.'}</p>
      ${button('export',r.previous?'Create replacement export':actions.export)}`;
    return `<p>Re-download this batch without creating another export.</p>${button('download')}`;
  }
  function draw() {
    if(!r) {
      work.innerHTML=`<section class="panel ts-empty"><h2>No published shifts</h2>
        <p>Company ${actor.org} has no published assignments to reconcile.</p><a href="#schedule">Shift schedule →</a></section>`;
      return;
    }
    const last=r.history.at(-1);
    work.innerHTML=`${data.rows.length>1?`<label class="ts-choice">Weekly timesheet<select id="ts-choice">
      ${data.rows.map(row=>`<option value="${esc(row.id)}" ${r.id===row.id?'selected':''}>${esc(row.name??row.member)} · ${weekLabel(row.week)} · ${row.state}</option>`).join('')}</select></label>`:''}
      <div class="ts-head"><div class="sf-line"><div><h2>${esc(r.name??r.member)}</h2><small>${weekLabel(r.week)} · SAST</small></div>
      <span class="sf-tag ${r.state==='Draft'?'':'sf-ok'}">${r.state}</span></div>
      <div class="ts-summary">${['Scheduled','Worked','Regular','Overtime'].map(k=>
        `<div><small>${k}</small><strong data-total="${k}">${duration(r.totals[k.toLowerCase()+'Ms'])}</strong></div>`).join('')}</div></div>
      ${r.changed?'<p class="sf-warn">Source records changed. Check the revised times and review again before export.</p>':''}
      ${last?.reason?`<p class="sf-warn">Returned by Finance · ${esc(last.reason)}</p>`:''}
      <div class="sf-grid"><section class="panel"><div class="sf-line"><h2>Shift calendar</h2>
        <small>Hours by shift start date</small></div>${calendar()}
        ${r.lines.map(source).join('')}</section>
      <aside class="panel"><h2>Payroll handoff</h2>
      <p>Local hours only. No wages are calculated or sent.</p>
      <ol>${['Draft','Reviewed','Approved','Exported'].map((s,i,all)=>
        `<li class="${i<=all.indexOf(r.state)?'ts-done':''}">${s}</li>`).join('')}</ol>
      ${next()}
      ${r.batch?`<article><h3>Export receipt</h3><small>Batch · ${r.batch.id}</small>
        ${r.batch.replaces?`<small>Replaces · ${r.batch.replaces}</small>`:''}
        <small>SHA-256</small><code>${r.batch.sha256}</code></article>`:''}
      <details><summary>Review history · ${r.history.length}</summary>
        ${r.history.slice().reverse().map(e=>`<article><strong>${e.reason?'Returned':e.state}</strong>
        <small>${esc(e.by)} · ${stamp(e.at)}</small>
        <small>Worked ${duration(e.totals.workedMs)} · Overtime ${duration(e.totals.overtimeMs)}</small>
        ${e.reason?`<p>${esc(e.reason)}</p>`:''}${e.sha256?`<small>Batch · ${e.id}</small>`:''}</article>`).join('')||'<p>Awaiting HR review.</p>'}
      </details></aside></div>`;
  }
  const inputs=()=>[...work.querySelectorAll('.ts-ot input')];
  function updateTotals() {
    const amounts=inputs(),valid=amounts.every(el=>el.validity.valid);
    const ot=amounts.reduce((sum,el)=>sum+el.valueAsNumber*60000,0);
    find('[data-total="Regular"]').textContent=valid?duration(r.totals.workedMs-ot):'—';
    find('[data-total="Overtime"]').textContent=valid?duration(ot):'—';
  }
  async function run(op) {
    if(busy) return;
    status('');
    let body;
    if(op==='refresh') {
      actor=actors.find(a=>a.id===person.value);
      remember(actor);
      work.replaceChildren();
    } else {
      body={shiftId,org:actor.org,id:r.id,version:r.version,op};
      if(op==='review') {
        const amounts=inputs();
        if(amounts.some(el=>!el.reportValidity())) return;
        body.claims=amounts.map((el,i)=>({assignment:r.lines[i].assignment,minutes:el.valueAsNumber}));
      }
      if(op==='return') {
        body.reason=find('#ts-reason').value.trim();
        if(!body.reason) return status('Enter a return reason.',true);
      }
    }
    busy=true;
    const disable=value=>root.querySelectorAll('button,select,input').forEach(el=>el.disabled=value);
    disable(true);
    storageStatus?.(root,body?'Saving':'Loading');
    let rejected=false;
    try {
      const path=['export','download'].includes(op)?'payroll-exports':'timesheets';
      const response=await fetch(api+path,{method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,
        headers:{'Content-Type':'application/json','X-Demo-Actor':actor.id,'Idempotency-Key':crypto.randomUUID()},
        signal:AbortSignal.any([life.signal,AbortSignal.timeout(8000)])});
      const m=await response.json();
      if(!response.ok) {
        rejected=true;
        storageStatus?.(root,response.status===503?'Unavailable':'Rejected');
        throw new Error(m.code);
      }
      if(body && !m.receipt?.requestId) throw Error();
      if(m.actor!==actor.id || m.org!==actor.org || m.shiftId!==shiftId) throw new Error('SHIFT_CHANGED');
      if(op==='download') await download(m,life.signal);
      if(life.signal.aborted) return;
      storageStatus?.(root,body?(m.replay?'Recovered':'Saved'):'local demo',m.receipt?.requestId);
      data=m;
      r=m.rows.find(row=>row.id===r?.id)??m.rows[0];
      draw();
      if(body) status({review:'Reviewed. Finance can now check the hours.',approve:'Approved. The export is ready to create.',
        return:'Returned to HR for review.',export:'Export created. The receipt and download are available below.',
        download:'File checksum verified. Download requested.'}[op]);
    } catch(e) {
      if(!life.signal.aborted && !rejected) storageStatus?.(root,body?'Unconfirmed':'Unavailable');
      if(!life.signal.aborted) status(errors[e.message]??'Unable to confirm. Refresh and check review history.',true);
    } finally {busy=false;disable(false);}
  }
  work.oninput=e=>{if(e.target.closest('.ts-ot')) updateTotals();};
  root.onchange=e=>{
    if(e.target===person) run('refresh');
    if(e.target.id==='ts-choice') {
      r=data.rows.find(row=>row.id===e.target.value);
      status('');
      draw();
      find('#ts-choice').focus();
    }
  };
  root.onclick=e=>{
    const b=e.target.closest('[data-op]');
    if(b) run(b.dataset.op);
  };
  run('refresh');
  return ()=>life.abort();
}
