// SEC-029 · Synthetic site profiles only. Never transmit a queued tap without a manual retry.
const titles={raise:'Drill received',acknowledge:'Operator acknowledged',escalate:'Escalated to supervisor',resolve:'Drill resolved'};
const date=new Intl.DateTimeFormat('en-ZA',{timeZone:'Africa/Johannesburg',day:'numeric',month:'short',
  hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
const stamp=value=>date.format(new Date(value))+' SAST';
const memory=new Map();

export function mountSiteSos(root,{api,shiftId,persistent,storageStatus=()=>{},profiles,escapeText:esc,badge,icon,bookProof,selectAttendance,selectHandover}) {
  let actor=profiles[0],data,pending,synced,offline=false,busy=false,polling=false,stale=true,disposed=false,serial=0,stored;
  const byId=id=>root.querySelector('#drill-'+id);
  const key=()=> 'sec029.pending.'+actor.id+'.'+actor.site;
  const guard=()=>actor.role==='guard';
  const role=name=>profiles.find(p=>p.org===actor.org && p.role===name);
  const active=()=>data?.drill && !data.drill.outcome;
  const fallback='Use your site’s approved backup channel for real emergencies.';
  root.innerHTML=`<div class="drill-banner">${icon('alert')}<div><strong>Training only · No calls, messages or dispatch</strong>
    <p>${fallback} ${persistent?'MariaDB saves drill receipts and escalation deadlines.':'Only drill records survive a local server restart.'}</p></div></div>
    <div class="drill-tools"><label>Demo user<select id="drill-user"></select></label>
    <label class="drill-switch"><input id="drill-offline" type="checkbox"> Simulate offline</label>
    <button class="filter" id="drill-refresh">Refresh drill</button></div>
    <div id="drill-notice" role="status"></div><div id="drill-view"></div>`;
  const user=byId('user'),toggle=byId('offline'),refresh=byId('refresh'),notice=byId('notice'),view=byId('view');
  // Keep the same button and focus target as the guard scrolls through history.
  const pin=new IntersectionObserver(entries=>{
    for(const entry of entries) {
      entry.target.classList.toggle('drill-pinned',!entry.isIntersecting);
    }
  });
  user.replaceChildren(...profiles.map(p=>new Option(p.label,p.id)));

  function remember(body) {
    const slot=key();
    if(body) memory.set(slot,body);
    else memory.delete(slot);
    try {
      if(body?.op==='raise') localStorage.setItem(slot,JSON.stringify(body));
      else if(pending?.op==='raise' && JSON.parse(localStorage.getItem(slot))?.commandId===pending.commandId)
        localStorage.removeItem(slot);
      stored=true;
    } catch {stored=false;}
    pending=body;
  }
  function controls() {
    user.disabled=busy || offline;
    toggle.parentElement.hidden=!guard();
    toggle.disabled=busy || !data || stale || (!offline && !!active() && !pending);
    refresh.disabled=busy || offline;
    for(const b of view.querySelectorAll('button,select,input')) b.disabled=busy || stale || !!pending;
    const retry=byId('retry');
    if(retry) retry.disabled=offline || busy;
  }
  function message(text='') {
    notice.innerHTML=`${text?'<p>'+esc(text)+'</p>':''}
      ${offline || pending || stale?`<div class="drill-alert" role="alert">
      <strong>${offline?'Offline simulation':pending?'Action unconfirmed':'Drill status unavailable'}</strong>
      <p>${pending?'No confirmed receipt for this action. ':''}${fallback}</p>
      ${pending?.op==='raise'?`<p>Created ${stamp(pending.createdAt)} · ${stored?'Saved on this browser':'In memory only'}.
        ${offline?'Turn off Simulate offline to retry.':'Retry uses the original tap.'}</p>`:''}
      ${pending?'<button class="filter" id="drill-retry">Retry same action</button>':''}</div>`:''}`;
    if(pending) byId('retry').onclick=()=>send(pending);
    controls();
  }
  function history(row) {
    return `<ol class="drill-events">
      <li><strong>Created on handset</strong><p>${esc(row.evidence.guard)} · ${stamp(row.createdAt)}</p>
      <p>${esc(row.evidence.post)} · ${esc(row.evidence.device)}</p></li>
      ${row.events.map(e=>`<li><strong>${titles[e.op]}</strong><p>${esc(e.actor)} · ${stamp(e.at)}</p>
      ${e.reason?'<p>'+esc(e.reason)+'</p>':''}</li>`).join('')}</ol>`;
  }
  function action(row) {
    const button=(op,label)=>`<button class="primary-action" data-op="${op}">${label}</button>`;
    const change=(name,label)=>`<button class="primary-action" data-role="${name}">${label} · ${actor.org} →</button>`;
    if(pending) return '<p>Check receipt using the original action above before continuing.</p>';
    if(!active()) return guard() && data.evidence?
      `<div class="drill-launch"><button class="drill-raise" data-op="raise">${icon('alert')} Start SOS drill</button></div>
      <p>One simulated tap at your assigned post.</p>`:
      change('guard','Open guard view');
    if(!row.acknowledgedAt) return actor.role==='operator'?button('acknowledge','Acknowledge drill'):change('operator','Open operator view');
    if(!row.escalatedAt) return actor.role==='operator'?button('escalate','Escalate to supervisor'):change('operator','Open operator view');
    if(actor.role!=='supervisor') return change('supervisor','Open supervisor review');
    return `<form><label>Outcome<select required><option value="">Choose an outcome</option>
      ${data.outcomes.map(o=>`<option>${esc(o)}</option>`).join('')}</select></label>
      <label class="drill-confirm"><input type="checkbox" required>I reviewed this drill and confirm the selected outcome.</label>
      <button class="primary-action" type="submit">Resolve drill</button></form>`;
  }
  function render() {
    const row=data.drill,waiting=active() && !row.acknowledgedAt && !row.escalatedAt;
    const evidence=active()?row.evidence:data.evidence;
    const state=pending?'Unconfirmed':active()?row.state:row?.outcome?'Resolved':'Ready';
    const step=pending?'Waiting for a receipt':!active()?row?.outcome?esc(row.id)+' · '+esc(row.outcome):'No active signal':waiting?'<strong id="drill-countdown"></strong>':
      !row.acknowledgedAt?'Deadline missed · Operator acknowledgement still required':
      !row.escalatedAt?'Operator acknowledged · Escalate for review':'Operator acknowledged · Supervisor review required';
    view.innerHTML=`<div class="drill-grid"><div>
      <section class="panel drill-card"><div class="drill-heading"><h2>${active()?esc(row.id):'Site drill'}</h2>
      ${badge(state,state==='Escalated'?'high':waiting || pending?'warn':'')}</div>
      <h3>${esc(data.siteName)}</h3>
      ${evidence?`<dl class="drill-facts"><dt>Guard</dt><dd>${esc(evidence.guard)}</dd>
        <dt>Assigned post</dt><dd>${esc(evidence.post)}</dd>
        <dt>Handset</dt><dd>${esc(evidence.device)}</dd>
        <dt>Clock-in</dt><dd>${stamp(evidence.since)}</dd></dl><p>Demo shift evidence · No live GPS</p>`:'<p>No guard clocked in at this site.</p>'}
      <div class="drill-stage" role="status">${step}</div>${action(row)}
      ${actor.role==='supervisor'?'<a class="case-link drill-jump" href="#handover">Review shift handover →</a>':''}</section>
      <section class="panel drill-policy"><h2>Demo escalation policy</h2>
      <p>The operator has ${data.timeoutSeconds} seconds from receipt to acknowledge. A missed deadline moves the drill to supervisor review automatically.</p>
      <p>After acknowledgement, the operator can escalate manually. Only a supervisor can confirm closure.</p></section>
      </div><div><section class="panel"><div class="panel-head"><h2>${row?.outcome?'Last resolved drill':'Drill timeline'}</h2>${row?badge(row.id):''}</div>
      ${row?history(row):'<p class="empty-list">Receipt, acknowledgement and escalation will appear here.</p>'}</section>
      ${data.previous.length?`<section class="panel drill-past"><h2>Previous drills</h2>
      ${data.previous.map(item=>`<details><summary>${esc(item.id)} · ${esc(item.outcome)}</summary>${history(item)}</details>`).join('')}</section>`:''}
      </div></div>`;
    pin.disconnect();
    const launch=view.querySelector('.drill-launch');
    if(launch) pin.observe(launch);
    const form=view.querySelector('form');
    if(form) form.onsubmit=e=>{
      e.preventDefault();
      command('resolve',{outcome:form.querySelector('select').value,confirmed:form.querySelector('input').checked});
    };
    tick();
  }
  function command(op,extra={}) {
    if(busy || pending || stale || !data) return;
    const body={commandId:crypto.randomUUID(),org:actor.org,site:actor.site,shiftId,id:data.drill?.id??'',
      version:data.drill?.version??0,op,...extra};
    if(op==='raise') Object.assign(body,{createdAt:new Date().toISOString(),clockIn:data.evidence.clockIn});
    remember(body);
    if(offline) {render();message();}
    else send(body);
  }
  async function send(body=null,background=false) {
    if(disposed || busy || offline) return;
    const ticket=++serial,old=()=>disposed || ticket!==serial;
    polling=background;
    busy=!background;
    if(busy) {controls();storageStatus(root,body?'Saving':'Loading');}
    try {
      const proof=await bookProof(actor,body,body?.commandId);
      if(old()) return;
      const res=await fetch(api+'/sos-drill',{cache:'no-store',signal:AbortSignal.timeout(5000),
        method:body?'POST':'GET',headers:{'X-Demo-Actor':actor.id,...proof,...(body?
          {'Content-Type':'application/json','Idempotency-Key':body.commandId}:{})},body:body && JSON.stringify(body)});
      const next=await res.json();
      if(old()) return;
      if([400,403,409].includes(res.status)) {
        storageStatus(root,'Rejected');
        stale=true;
        data=null;
        if(body && res.status!==403) remember(null);
        pin.disconnect();
        view.replaceChildren();
        if(guard() && next.code==='DUTY_REQUIRED') {
          view.innerHTML=`<section class="panel drill-card"><h2>Clock in to start a drill</h2>
            <p>Use ${esc(actor.label)} on ${esc(actor.device)} for this site’s active shift.</p>
            <a class="case-link drill-jump" href="#attendance">Open attendance →</a></section>`;
          stale=false;
          message();
        } else message(next.code==='SHIFT_CHANGED'?'This tap belongs to an earlier shift. Refresh and check the timeline.':
          res.status===403?'Check your handset and site access.':'Action rejected. Refresh to review the latest drill.');
        return;
      }
      if(!res.ok || next.actor!==actor.id || next.org!==actor.org || next.site!==actor.site ||
         next.shiftId!==shiftId || (body && next.receipt?.commandId!==body.commandId)) throw new Error();
      const changed=!data || next.drill?.id!==data.drill?.id || next.drill?.version!==data.drill?.version ||
        next.evidence?.clockIn!==data.evidence?.clockIn;
      if(body) remember(null);
      storageStatus(root,body?'Saved':'Ready',next.receipt?.requestId);
      data=next;
      synced=performance.now();
      stale=false;
      if(changed || !background) {
        render();
        message(body?titles[body.op]+' · '+next.receipt.id+' · '+stamp(next.receipt.at):'');
      }
    } catch {
      if(old()) return;
      stale=true;
      storageStatus(root,pending?'Unconfirmed':'Unavailable');
      if(data && pending) render();
      message('Refresh after reconnecting. Check the current shift before relying on this timeline.');
    } finally {
      if(!old()) {busy=polling=false;controls();}
    }
  }
  function tick() {
    if(disposed || !data) return;
    const elapsed=performance.now()-synced,counter=byId('countdown');
    let due=false;
    if(counter) {
      const left=Math.ceil((Date.parse(data.drill.deadline)-Date.parse(data.now)-elapsed)/1000);
      due=left<=0;
      const label=stale || offline?'Last known status':due?'Checking escalation…':left+'s to acknowledge';
      if(counter.textContent!==label) counter.textContent=label;
    }
    if(!busy && !polling && !stale && !offline && !pending && (due || elapsed>3500)) send(null,true);
  }
  function choose(id) {
    actor=profiles.find(p=>p.id===id)??profiles[0];
    user.value=actor.id;
    try {sessionStorage.setItem('sec029.user',actor.id);} catch {}
    data=null;
    pending=memory.get(key());
    stored=false;
    if(guard()) try {
      const saved=JSON.parse(localStorage.getItem(key()));
      if(saved?.op==='raise' && saved.org===actor.org && saved.site===actor.site && saved.commandId &&
        Number.isFinite(Date.parse(saved.createdAt))) {pending=saved;stored=true;}
    } catch {}
    stale=true;
    pin.disconnect();
    notice.replaceChildren();
    view.textContent='Checking local drill…';
    send();
  }
  view.onclick=e=>{
    const b=e.target.closest('button,a');
    if(!b) return;
    if(b.hash==='#attendance') selectAttendance(actor.id);
    if(b.hash==='#handover') selectHandover(actor);
    if(b.dataset.op) {
      if(b.closest('.drill-pinned')) root.scrollIntoView({block:'start'});
      command(b.dataset.op);
    }
    if(b.dataset.role) choose(role(b.dataset.role).id);
  };
  user.onchange=()=>choose(user.value);
  toggle.onchange=()=>{
    serial++;
    polling=false;
    offline=toggle.checked;
    if(offline) storageStatus(root,'Unavailable');
    message();
    if(!offline && !pending) send();
  };
  refresh.onclick=()=>send();
  let initial=location.hash.split('/')[1];
  if(initial) window.history.replaceState(null,'','#sos');
  else try {initial=sessionStorage.getItem('sec029.user');} catch {}
  choose(initial);
  const timer=setInterval(tick,500);
  return ()=>{disposed=true;pin.disconnect();clearInterval(timer);};
}
