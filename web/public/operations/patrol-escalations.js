// SEC-023 shares SEC-049's site clock, rules, cases, actors and receipts.
const endpoint='/api/preview/operations/automation-rules';
const time=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Johannesburg',hour:'2-digit',minute:'2-digit',second:'2-digit'});
const stamp=ms=>time.format(ms);
const title={watching:'Watching',overdue:'Overdue',escalated:'Escalated',acknowledged:'Acknowledged',
  resolved:'Resolved',cancelled:'Cancelled',satisfied:'Completed in time'};
const action={trigger:'Watch started',due:'Patrol overdue',escalate:'Escalation opened',satisfy:'Patrol finished',
  cancel:'Patrol cancelled',offer:'Handover requested',accept:'Handover accepted',ack:'Acknowledged',
  retry:'Delivery retried',resolve:'Case resolved',failNext:'Demo failure armed',withdraw:'Handover withdrawn'};
const button=(op,label,primary=false)=>`<button type="button" data-op="${op}" class="${primary?'sf-primary':''}">${label}</button>`;
const form=(op,label,placeholder)=>`<form data-op="${op}"><label>${placeholder}
  <input name="reason" required maxlength="160" autocomplete="off"></label>
  <button class="${op==='cancel'?'sf-danger':'sf-primary'}">${label}</button></form>`;

export function mountEscalations(root,actors,shiftId,sites,esc,org,onRun,storageStatus) {
  for(const [id,file] of [['sf-style','staffing'],['patrol-sla-style','patrol-escalations']]) {
    if(document.getElementById(id)) continue;
    const link=document.createElement('link');
    link.id=id;
    link.rel='stylesheet';
    link.href=new URL('./'+file+'.css',import.meta.url);
    document.head.append(link);
  }
  const life=new AbortController(),find=q=>root.querySelector(q);
  const label=id=>id==='supervisor'?'Supervisor':esc(actors.find(a=>a.id===id)?.label??id);
  root.innerHTML=`<div class="sf-line sf-tools"><label>Demo profile<select>
    ${actors.map(a=>`<option value="${esc(a.id)}" ${a.id==='sla-'+org+'-0'?'selected':''}>${label(a.id)}</option>`).join('')}
    </select></label>${button('refresh','Refresh')}<small>Local simulation · In-app notices only · SAST</small></div>
    <p role="status" tabindex="-1"></p><div class="pe-body"></div>`;
  const profile=find('select'),status=find('[role=status]'),body=find('.pe-body');
  let m,c,supervisor,alternate,at,busy=false,deadline,pollController;
  const notice=(msg,warn=false)=>{
    status.className=warn?'sf-warn':'';
    status.textContent=msg;
  };
  function countdown() {
    const timer=find('.pe-timer');
    if(!timer) return;
    const seconds=Math.max(0,Math.ceil((deadline-m.now-performance.now()+at)/1000));
    timer.textContent=[Math.floor(seconds/60),seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
    if(seconds===0 && !busy && !document.hidden) request('poll');
  }
  function controls() {
    const mine=c.owner===m.actor,owner=m.owners.find(a=>a.id===c.owner);
    const open=['escalated','acknowledged'].includes(c.state),unread=c.state==='escalated';
    const last=c.attempts.findLast(a=>a.target===c.owner);
    const pending=c.offer;
    const explain={
      watching:c.progress.state==='Incomplete'?'This patrol closed early. Its missed stops remain under review until the deadline.':
        'The guard can start and finish the patrol from Patrol execution.',
      overdue:c.progress.state==='Incomplete'?'This patrol closed early. Its missed stops will escalate at the end of the grace period.':
        'The grace period is running. A completed patrol will stop escalation.',
      escalated:`Waiting for ${label(c.owner)} to acknowledge.`,
      acknowledged:'The owner can hand over this case or record a resolution.',
      resolved:'Resolution recorded. Patrol progress stays separate.',
      satisfied:'The patrol finished before the escalation threshold.',
      cancelled:'The shift patrol was cancelled before it started.'
    };
    return `<section class="panel"><div class="sf-line"><h2>Escalation inbox</h2>
      <span class="sf-tag ${open && unread?'sf-alert':open?'sf-ok':''}">${title[c.state]}</span></div>
      ${c.kind?`<p><b>${c.kind}</b> · ${c.atTrigger.completed} of ${c.atTrigger.total} recorded at escalation</p>`:''}
      <p>Owner · <b>${label(c.owner)}</b>${owner.enabled?'':' · Off call'}</p>
      ${c.timeout?`<div class="pe-warning">Acknowledgement deadline missed · Supervisor notified at ${stamp(c.timeout.at)}</div>`:''}
      ${open && !owner.enabled?'<div class="pe-warning">Owner unavailable · Supervisor notified</div>':
        unread && last && !last.receipt?'<div class="pe-warning">Notice undelivered · Supervisor notified</div>':''}
      ${pending?`<div class="pe-offer"><strong>Awaiting ${label(pending.after)}</strong><p>${esc(pending.reason)}</p>
        <small>${label(c.owner)} remains responsible until acceptance.</small></div>
        ${pending.after===m.actor?button('accept','Accept handover',true):''}`:`<p>${explain[c.state]}</p>
        ${unread && mine?button('ack','Acknowledge escalation',true):''}
        ${unread && supervisor && owner.enabled && last && !last.receipt?button('retry','Retry notice',true):''}
        ${open && alternate.enabled && (supervisor || (mine && !unread))?
          `<article><h3>Hand over to ${label(alternate.id)}</h3>${form('offer','Request handover','Handover note')}</article>`:''}
        ${mine && c.state==='acknowledged'?`<article>${form('resolve','Resolve escalation','Resolution note')}</article>`:''}`}
      ${supervisor && ['watching','overdue'].includes(c.state) && c.progress.state==='Scheduled'?
        `<details><summary>Cancel scheduled patrol</summary><p>This ends the patrol watch for this shift.</p>${form('cancel','Cancel patrol','Cancellation reason')}</details>`:''}
    </section>`;
  }
  function chain() {
    const events=m.patrolHistory.filter(r=>r.target===c.source).reverse();
    return `<section class="panel pe-chain"><div class="sf-line"><h2>Escalation history</h2><small>Latest first</small></div>
      <ol>${events.map(r=>{
        const attempt=c.attempts.find(a=>a.id===r.requestId);
        const note=attempt?`${label(attempt.target)} · ${attempt.status}`:r.op==='offer'?
          `${label(r.before)} → ${label(r.after)} · ${esc(r.reason)}`:
          esc(r.by)+(['cancel','resolve','trigger'].includes(r.op)?' · '+esc(r.reason):'');
        return `<li><time>${stamp(r.at)}</time><div><b>${attempt?esc(attempt.kind):action[r.op]??esc(r.op)}</b>
          <small>${note}</small><details><summary>${attempt?'Delivery details':'View receipt'}</summary>
          <small>${new Date(r.at+7200000).toISOString().slice(0,10)} SAST · ${esc(r.requestId)}</small>
          ${attempt?`<small>${attempt.receipt?'Inbox receipt · '+esc(attempt.receipt):'No delivery receipt'}</small>`:''}
          ${r.op==='accept'?`<small>Request · ${esc(r.reason)}</small>`:''}</details></div></li>`;
      }).join('')}</ol></section>`;
  }
  function draw() {
    const {state,completed,total}=c.progress;
    const watch=c.state==='watching',overdue=c.state==='overdue',waiting=c.state==='escalated'&&!c.timeout;
    deadline=watch?c.sourceAt:overdue?c.due:waiting?c.ackDue:null;
    const target=watch?'patrol due':overdue?'escalation':'acknowledgement deadline';
    const owner=m.owners.find(a=>a.id===c.owner);
    const rule=m.rules.find(r=>r.trigger==='patrol'&&r.revision===c.revision);
    const inputs=[...body.querySelectorAll('input')].map(el=>[el.form.dataset.op,el.value]);
    const expanded=[...body.querySelectorAll('details[open]')].map(d=>d.textContent);
    const focus=document.activeElement;
    body.innerHTML=`<header class="pe-hero"><div><small>${esc(sites[m.site].name)} · ${esc(c.source)}</small>
      <h2>${esc(c.name)}</h2><span>${state} · ${completed} of ${total} checkpoints</span></div>
      <div class="pe-clock">${deadline?`<small>Until ${target}</small><strong class="pe-timer"></strong>`:
      `<small>${title[c.state]}</small><strong>${c.kind??(c.state==='cancelled'?'Cancelled':'On time')}</strong>`}</div></header>
      <div class="pe-rule"><div><small>Scheduled due</small><b>${stamp(c.sourceAt)}</b></div>
      <div><small>Escalate after ${rule.minutes} min</small><b>${stamp(c.due)}</b></div>
      <div><small>Acknowledge within ${c.ackMinutes} min</small><b>${stamp(c.ackDue??c.due+c.ackMinutes*60000)}</b></div>
      <div><small>Patrol SLA</small><b>Version ${c.revision}</b></div></div>
      <div class="sf-grid"><div>${controls()}
      ${supervisor?`<section class="panel"><h2>Demo controls</h2>
        <p>${deadline?'Jump the site SLA clock to the next threshold. Guard attendance stays on local time.':'The SLA clock has no further deadlines for this case.'}</p>
        ${deadline?button('jump','Advance to '+target,true):''}
        ${(watch||overdue)?`<div class="sf-actions">${c.failNext?'<small>Next operator notice will fail.</small>':button('failNext','Fail next notice')}</div>`:''}
        ${(deadline||['escalated','acknowledged'].includes(c.state))?[owner,alternate].map(a=>`<div class="sf-line pe-duty">
        <small>${label(a.id)} · ${a.enabled?'On call':'Off call'}</small>
        <button type="button" data-op="duty" data-owner="${esc(a.id)}">${a.enabled?'Take':'Put'} ${a===owner?'owner':'relief'} ${a.enabled?'off':'on'} call</button></div>`).join(''):''}</section>`:''}
      <div class="sf-actions"><a href="#runs">View patrol execution →</a></div></div>
      ${chain()}</div>`;
    for(const [op,value] of inputs) {
      const el=find(`form[data-op="${op}"] input`);
      if(el) {
        el.value=value;
        if(focus?.form?.dataset.op===op) el.focus();
      }
    }
    for(const el of body.querySelectorAll('details')) el.open=expanded.includes(el.textContent);
    countdown();
  }
  async function request(op='refresh',reason,owner) {
    // A user action supersedes an idle poll. The server still verifies the
    // displayed case version, and a write is never cancelled by a poll.
    if(busy && (!pollController || op==='poll')) return;
    pollController?.abort();
    const poll=pollController=op==='poll'?new AbortController():null;
    const post=!['refresh','poll'].includes(op);
    const id=profile.value;
    const opts={signal:AbortSignal.any([life.signal,AbortSignal.timeout(10000),...(poll?[poll.signal]:[])]),headers:{'X-Demo-Actor':id}};
    if(post) {
      const values=op==='duty'?{owner,enabled:!m.owners.find(a=>a.id===owner).enabled}:
        {source:c.source,reason,owner:op==='offer'?alternate.id:undefined};
      opts.method='POST';
      opts.headers['Content-Type']='application/json';
      opts.headers['Idempotency-Key']=crypto.randomUUID();
      opts.body=JSON.stringify({op,site:m.site,shiftId,version:m.version,...values});
    }
    busy=true;
    profile.disabled=post;
    if(post) body.inert=true;
    if(op!=='poll') storageStatus?.(root,post?'Saving':'Loading');
    let rejected=false;
    try {
      const res=await fetch(endpoint,opts),data=await res.json();
      if(poll?.signal.aborted || id!==profile.value || life.signal.aborted) return;
      if(!res.ok) {
        rejected=true;
        storageStatus?.(root,res.status===503?'Unavailable':'Rejected');
        if(res.status===409 && data.code!=='SHIFT_CHANGED') {
          notice('The case changed. Review the latest state before trying again.',true);
          m=null;
          return;
        }
        throw new Error(data.code);
      }
      if(data.shiftId!==shiftId || data.actor!==id) throw new Error();
      if(post && !data.receipt?.requestId) throw Error();
      if(op!=='poll' || !m) storageStatus?.(root,post?(data.replay?'Recovered':'Saved'):'local demo',data.receipt?.requestId);
      const next=data.cases.find(row=>row.attempts);
      const redraw=m?.version!==data.version || c?.progress.completed!==next.progress.completed ||
        c?.progress.state!==next.progress.state || m?.actor!==id;
      m=data;
      c=next;
      at=performance.now();
      supervisor=actors.find(a=>a.id===id).role==='operations_manager';
      alternate=m.owners.find(a=>a.id!==c.owner);
      if(redraw) draw();
      if(post) notice((action[op]??(op==='jump'?'Clock advanced':'Coverage updated'))+' · '+stamp(m.now)+' SAST');
      else if(op==='refresh') notice('');
    } catch(error) {
      if(poll?.signal.aborted || life.signal.aborted || id!==profile.value) return;
      if(!rejected) storageStatus?.(root,post?'Unconfirmed':'Unavailable');
      m=null;
      body.replaceChildren();
      notice(error.message==='UNAVAILABLE'?'Profile or action unavailable. Choose an on-call profile or the supervisor.':
        'Could not confirm the latest state. Refresh to check the case before retrying.',true);
    } finally {
      if(!poll?.signal.aborted) {
        pollController=null;
        busy=profile.disabled=body.inert=false;
        if(!life.signal.aborted && (id!==profile.value || (!m && body.childElementCount))) request('poll');
      }
    }
  }
  profile.onchange=()=>{body.replaceChildren();m=null;notice('');request();};
  root.onclick=e=>{
    if(e.target.closest('a[href="#runs"]')) onRun(m.owners[0].org);
    const el=e.target.closest('button[data-op]');
    if(el) request(el.dataset.op,undefined,el.dataset.owner);
  };
  root.onsubmit=e=>{
    e.preventDefault();
    const input=e.target.elements.reason;
    if(!input.value.trim()) {notice('Enter a note before continuing.',true);input.focus();return;}
    request(e.target.dataset.op,input.value.trim());
  };
  request();
  const poll=setInterval(()=>{if(m && !document.hidden) request('poll');},5000);
  const timer=setInterval(countdown,1000);
  return ()=>{life.abort();clearInterval(timer);clearInterval(poll);};
}
