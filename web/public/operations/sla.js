const endpoint='/api/preview/operations/automation-rules';
const names={incident:'Incident acknowledgement',patrol:'Patrol completion'};
const policies={manager:'Manager with reason',unavailable:'Only if owner unavailable'};
const stages={draft:'Dry run',reviewed:'Reviewed',active:'Active',superseded:'Superseded',retired:'Retired',
  watching:'Watching',overdue:'Overdue',escalated:'Escalated',acknowledged:'Acknowledged',satisfied:'Satisfied',
  cancelled:'Cancelled',resolved:'Resolved'};
const forecasts={covered:'Already tracked',satisfied:'Already met',watch:'Would watch',escalate:'Would escalate'};
const errors={OWNER_DISABLED:'Owner unavailable. Select an on-call operator and run a new simulation.',
  UNAVAILABLE:'This profile or action is unavailable. Check who is on call.',
  SOURCE_CHANGED:'Source data or deadline changed. Run a fresh simulation before continuing.',
  SHIFT_CHANGED:'The demo shift changed. Reload the workspace.',REFRESH:'The queue changed. Check the latest records before retrying.',
  RULE_CONFLICT:'Another rule covers this trigger. Review the active version before replacing it.',
  FULL:'Demo rule limit reached.',RULE_STATE:'This version cannot make that change.',CASE_STATE:'This escalation is no longer open.'};
const format=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Johannesburg',day:'numeric',month:'short',
  hour:'2-digit',minute:'2-digit',second:'2-digit'});
const stamp=ms=>format.format(ms)+' SAST';
const tag=(key,label=stages[key])=>`<span class="sl-tag ${key}">${label}</span>`;
const button=(op,label,target='',primary=false)=>`<button type="button" data-op="${op}" data-target="${target}" class="${primary?'sl-primary':''}">${label}</button>`;
const choices=(values,current)=>Object.entries(values).map(([key,label])=>
  `<option value="${key}" ${String(current)===key?'selected':''}>${label}</option>`).join('');
const minutes=(values,current)=>choices(Object.fromEntries(values.map(n=>[n,n+' minutes'])),current);

export function mountSla(root,actors,shiftId,sites,esc,storageStatus,initialSite,openDesk) {
  if (!document.querySelector('#sla-style')) {
    const link=document.createElement('link');
    link.id='sla-style';
    link.rel='stylesheet';
    link.href=new URL('./sla.css',import.meta.url);
    document.head.append(link);
  }
  root.innerHTML=`<div class="sl-row sl-tools"><label>Demo profile<select id="sl-actor">
    ${actors.map(a=>`<option value="${esc(a.id)}">${esc(a.label)}</option>`).join('')}</select></label>
    ${button('refresh','Refresh')}<p>Local simulation · No calls, messages or dispatch</p></div>
    ${storageStatus?'<p class="sl-note">MariaDB saves rules, receipts, on-call coverage, incident and patrol cases. Run a fresh simulation before reviewing a previous shift’s draft.</p>':''}
    <p role="status" tabindex="-1"></p><div id="sl-body"></div>`;
  const $=s=>root.querySelector(s);
  const profile=$('#sl-actor'),body=$('#sl-body'),status=$('[role=status]');
  const initial=actors.find(a=>a.site===initialSite);
  if(initial) profile.value=initial.id;
  const life=new AbortController();
  const drafts=new Map();
  let state,actor,trigger='incident',timer,busy=false;
  const manager=()=>actor.role==='operations_manager';
  const owner=id=>state.owners.find(a=>a.id===id);
  const label=id=>esc(owner(id)?.label??'Unavailable');
  const latest=()=>state.rules.filter(r=>r.trigger===trigger).at(-1);
  const active=kind=>state.rules.find(r=>r.trigger===kind && r.state==='active');
  const display=value=>typeof value==='number'?stamp(value):owner(value)?label(value):esc(value??'—');
  const config=r=>`${r.minutes} min · ${label(r.owner)} · ${r.cooldown} min cooldown · ${policies[r.override]}`;

  function builder() {
    const rule=drafts.get(trigger)??latest(),current=active(trigger);
    const options=Object.fromEntries(state.owners.map(a=>[a.id,esc(a.label)+(a.enabled?'':' (off call)')]));
    return `<section><div class="sl-row"><h2>Rule builder</h2>${current?tag('active','Active v'+current.revision):tag('idle','No active rule')}</div>
      <label>Trigger<select id="sl-trigger">${choices(names,trigger)}</select></label>
      <p>${trigger==='incident'?(storageStatus?'Watch new site reports until triage. Late triage leaves the escalation open for its owner.':'Escalate open incidents after the acknowledgement window.'):'Escalate incomplete patrols after the scheduled due time plus grace.'}</p>
      <div class="sl-pair"><label>${trigger==='incident'?'Acknowledge within':'Grace period'}<select id="sl-minutes">${minutes([5,10,15,30],rule?.minutes??5)}</select></label>
      <label>Reminder cooldown<select id="sl-cooldown">${minutes([5,15,30],rule?.cooldown??15)}</select></label></div>
      <label>On-call owner<select id="sl-owner">${choices(options,rule?.owner)}</select></label>
      <label>Override policy<select id="sl-policy">${choices(policies,rule?.override)}</select></label>
      <p class="sl-note">${storageStatus?'One case per site and source, including across restarts.':'One case per shift, site and source.'} New versions keep existing cases on their original deadlines.</p>
      ${button('simulate','Run dry test','',true)}</section>`;
  }
  function simulation() {
    const r=latest();
    const heading=`<div class="sl-row"><h2>Simulation preview</h2>${r?tag(r.state,'v'+r.revision+' · '+stages[r.state]):''}</div>`;
    if (!r) return `<section>${heading}<ol class="sl-steps">
      <li><b>Test the rule</b><p>See which ${trigger==='incident'?'incidents':'patrols'} would escalate at this site.</p></li>
      <li><b>Review the result</b><p>Check the owner, deadline and expected action.</p></li>
      <li><b>Activate in this demo</b><p>Escalations appear in the inbox below. Only the assigned operator can acknowledge them.</p></li></ol></section>`;
    const rows=r.dryRun.rows,blocked=!r.dryRun.available||!owner(r.owner)?.enabled;
    const stale=storageStatus && r.dryRun.shiftId!==state.shiftId;
    const replacing=r.replaces!==null;
    const changes=r.changes??[];
    return `<section>${heading}<h3>${names[r.trigger]} · v${r.revision}</h3>
      <p>${config(r)}</p><small>Tested ${stamp(r.dryRun.at)} · ${esc(r.dryRun.by)}</small>
      <div class="sl-results">${rows.map(row=>`<div><div class="sl-row"><b>${esc(row.id)} · ${esc(row.name)}</b>
        ${tag(row.outcome,forecasts[row.outcome])}</div><small>${esc(row.state)}${['watch','escalate'].includes(row.outcome)?' · Deadline '+stamp(row.due):''}</small></div>`).join('')||
        '<p>No matching sources. This rule will watch future events at this site.</p>'}</div>
      ${changes.length?`<div class="sl-warn"><b>Changed since simulation · Run a new dry test</b>
        ${changes.map(c=>`<div>${esc(c.id)} · ${c.from===c.to?'Source updated · '+forecasts[c.to]:
          (forecasts[c.from]??'New source')+' → '+(forecasts[c.to]??'Removed')}</div>`).join('')}</div>`:''}
      ${blocked?`<p class="sl-warn">${!r.dryRun.available?'This test used an off-call owner. Run a new dry test with an on-call owner.':'Owner unavailable. Check on-call coverage below.'}</p>`:''}
      ${r.state==='active'?'<p class="sl-note">This snapshot records the dry run. See the current cases below.</p>':
        `<p class="sl-note">${replacing?'Replaces active v'+r.replaces+' for new sources. ':''}Changes in the builder need a new dry test.</p>
        ${stale?'<p class="sl-warn">Previous shift. Run a new dry test before review.</p>':''}
        ${blocked||stale||changes.length?'':r.state==='draft'?button('review','Mark reviewed','',true):
          button('activate',replacing?'Replace v'+r.replaces+' with v'+r.revision:'Activate rule','',true)}`}
      <details><summary>Dry-run receipt</summary>${esc(r.dryRun.requestId)}</details></section>`;
  }

  function caseRow(c) {
    if(c.attempts) return `<article><div class="sl-row"><a href="#escalations/${esc(state.owners[0].org)}">${esc(c.source)} · ${esc(c.name)} ↗</a>${tag(c.state)}</div>
      <p>Patrol completion v${c.revision} · ${label(c.owner)} · Escalation threshold ${stamp(c.due)}</p>
      <small>Open Patrol escalations for receipts and handover.</small></article>`;
    const assigned=owner(c.owner),pending=['watching','escalated'].includes(c.state);
    const alternate=state.owners.find(a=>a.enabled && a.id!==c.owner);
    const canRoute=manager() && pending && (c.override==='manager'||!assigned?.enabled);
    const link=c.trigger==='incident'?'#incidents/'+encodeURIComponent(c.source):'#patrols';
    return `<article><div class="sl-row"><a href="${link}">${esc(c.source)} · ${esc(c.name)} ↗</a>${tag(c.state)}</div>
      <p>${names[c.trigger]} v${c.revision} · ${label(c.owner)} · Deadline ${stamp(c.due)}</p>
      ${c.lastNotice?`<small>Last notice ${stamp(c.lastNotice)} · ${c.reminders} reminders · ${c.cooldown} min cooldown</small>`:''}
      ${pending&&!assigned?.enabled?'<p class="sl-warn">Owner off call · Manager reassignment required</p>':''}
      ${c.ack?`<small>Acknowledged by ${esc(c.ack.by)} · ${stamp(c.ack.at)}</small>`:''}
      ${c.state==='escalated'&&actor.id===c.owner?button('ack','Acknowledge escalation',esc(c.source),true):''}
      ${c.state==='escalated'&&manager()&&assigned?.enabled?button('replay','Replay event',esc(c.source)):''}
      ${canRoute&&alternate?`<details><summary>Override owner</summary><p>Move this case to ${label(alternate.id)}. The deadline and escalation stay in place.</p>
        <label>Reason<select><option>Coverage change</option><option>Owner unavailable</option><option>Shift handover</option></select></label>
        ${button('reroute','Reassign to '+label(alternate.id),esc(c.source))}</details>`:''}</article>`;
  }
  function flagDraft() {
    const next=$('[data-op="review"],[data-op="activate"]');
    if (next) next.disabled=true;
    status.className='sl-warn';
    status.textContent='Builder changed. Run a new dry test to save these settings.';
  }
  function render() {
    const counts=key=>state.cases.filter(c=>c.state===key).length;
    const rules=state.rules.filter(r=>r.state==='active');
    const order=['escalated','overdue','watching','acknowledged','satisfied','resolved','cancelled'];
    const rows=[...state.cases].sort((a,b)=>order.indexOf(a.state)-order.indexOf(b.state)||a.due-b.due);
    body.innerHTML=`<header class="sl-banner"><div><small>DEMO CLOCK · ${esc(sites[state.site].name)}</small>
      <h2>${stamp(state.now)}</h2><p>Time at last check</p>
      ${manager()?button('advance',counts('watching')?'Jump to next deadline':'Advance 5 minutes'):''}</div>
      <div class="sl-stats"><div><b>${rules.length}</b>Active rules</div><div><b>${counts('watching')}</b>Watching</div>
      <div><b>${counts('escalated')}</b>Escalated</div></div></header>
      ${manager()?`<div class="sl-grid">${builder()}${simulation()}</div>`:''}
      <section><h2>Escalation inbox</h2><p>Source updates never dismiss an escalation. Acknowledgement records the human handoff.</p>
      ${rows.map(caseRow).join('')||'<p class="sl-note">No cases yet. Active rules watch open incidents and incomplete patrols at this site.</p>'}</section>
      <section><h2>On-call coverage</h2>${state.owners.map(a=>`<div class="sl-row sl-owner"><b>${esc(a.label)}</b>
        ${tag(a.enabled?'active':'escalated',a.enabled?'On call':'Off call')}${manager()?button('duty',a.enabled?'Take off call':'Put on call',esc(a.id)):''}</div>`).join('')}</section>
      <section><h2>Rule versions</h2>${[...state.rules].reverse().map(r=>`<details><summary>${names[r.trigger]} v${r.revision} · ${stages[r.state]}</summary>
        <p>${config(r)} · Deduplication by ${r.dedupe}</p><small>Dry run ${stamp(r.dryRun.at)} · ${esc(r.dryRun.requestId)}</small>
        ${r.dryRun.rows.map(row=>`<small>${esc(row.id)} · ${forecasts[row.outcome]} · ${stamp(row.due)}</small>`).join('')}
        ${[r.review,r.activation].filter(Boolean).map(a=>`<small>${stages[a.after]} · ${esc(a.by)} · ${stamp(a.at)}</small>`).join('')}</details>`).join('')||'<p>No versions saved.</p>'}</section>
      <section><h2>Activity</h2><p>Latest 40 changes at this site</p>${state.audit.map(a=>`<details><summary>${esc(a.target)} · ${esc(a.op)} · ${display(a.after)}</summary>
        <p>${display(a.before)} → ${display(a.after)}${a.reason?' · '+display(a.reason):''}</p>
        <small>${esc(a.by)} · ${stamp(a.at)} · ${esc(a.requestId)}</small></details>`).join('')}</section>`;
  }
  function command(op,source,el) {
    if (op==='simulate') return {trigger,minutes:Number($('#sl-minutes').value),cooldown:Number($('#sl-cooldown').value),
      owner:$('#sl-owner').value,override:$('#sl-policy').value};
    if (op==='review'||op==='activate') return {trigger,revision:latest().revision,...(op==='activate'?{replace:latest().replaces}:{})};
    if (op==='duty') return {owner:source,enabled:!owner(source).enabled};
    if (op==='reroute') {
      const row=state.cases.find(c=>c.source===source);
      return {source,owner:state.owners.find(a=>a.enabled&&a.id!==row.owner).id,reason:el.closest('details').querySelector('select').value};
    }
    return op==='ack'||op==='replay'?{source}:{};
  }
  async function run(op='refresh',el=null,switching=false) {
    if (busy) return;
    const post=op!=='refresh';
    actor=actors.find(a=>a.id===profile.value);
    const headers={'X-Demo-Actor':actor.id};
    const opts={headers,signal:life.signal};
    if (post) {
      opts.method='POST';
      opts.headers={...headers,'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()};
      opts.body=JSON.stringify({op,version:state.version,site:actor.site,shiftId,...command(op,el.dataset.target,el)});
    }
    async function load(options) {
      const response=await fetch(endpoint,options);
      const data=await response.json();
      if (!response.ok) throw new Error(data.code);
      if (data.shiftId!==shiftId || data.actor!==actor.id || data.site!==actor.site) throw new Error('SHIFT_CHANGED');
      return data;
    }
    storageStatus?.(root,post?'Saving…':'Loading…');
    busy=true;
    clearTimeout(timer);
    profile.disabled=true;
    body.inert=true;
    if (switching) {
      drafts.clear();
      body.replaceChildren();
    }
    status.className='';
    status.textContent=post?'Checking rule…':'Loading SLA rules…';
    try {
      let message='';
      try {
        state=await load(opts);
        if(post) {
          const r=state.receipt;
          if(!r?.requestId || r.op!==op || r.by!==actor.label || r.site!==actor.site ||
             r.shiftId!==shiftId || (storageStatus && r.actor!==actor.id) ||
             r.version!==JSON.parse(opts.body).version+1 || (op==='simulate' &&
               !state.rules.some(rule=>rule.id===r.target && rule.dryRun.requestId===r.requestId)))
            throw Error('NO_RECEIPT');
        }
        storageStatus?.(root,post?(state.replay?'Recovered':'Saved'):'Ready',state.receipt?.requestId);
        if (op==='simulate') drafts.delete(trigger);
        if (post) message={simulate:'Dry run saved. Review the predicted outcomes.',review:'Review recorded. The version is ready to activate.',
          activate:'Rule activated. Check the escalation inbox.',duty:'On-call coverage updated.',advance:'Demo clock advanced.',
          ack:'Escalation acknowledged. Source status is unchanged.',reroute:'Owner changed. The original deadline still applies.',
          replay:state.receipt?.after==='duplicate suppressed'?'Duplicate suppressed during cooldown.':'Reminder recorded on the existing case.'}[op];
      } catch(err) {
        if (!post || life.signal.aborted) throw err;
        state=await load({headers,signal:life.signal});
        storageStatus?.(root,'Unconfirmed');
        status.className='sl-warn';
        message=errors[err.message]??'Outcome unconfirmed. Check activity before retrying.';
      }
      if (life.signal.aborted) return;
      render();
      if (drafts.has(trigger)) {
        flagDraft();
        if (message) status.textContent=message+' '+status.textContent;
      } else status.textContent=message;
      const pending=state.rules.filter(r=>r.changes?.length===0).flatMap(r=>r.dryRun.rows);
      const due=Math.min(...state.cases.filter(c=>c.state==='watching').map(c=>c.due),
        ...pending.filter(row=>row.outcome==='watch').map(row=>row.due));
      if (Number.isFinite(due)) timer=setTimeout(()=>run(),Math.max(100,due-state.now+50));
    } catch(err) {
      if (life.signal.aborted) return;
      body.replaceChildren();
      status.className='sl-warn';
      status.textContent=errors[err.message]??'SLA rules unavailable. Refresh to check the latest activity.';
      storageStatus?.(root,post?'Unconfirmed':'Unavailable');
    } finally {
      profile.disabled=false;
      body.inert=false;
      busy=false;
      if (switching) profile.focus({preventScroll:true});
      else if (status.textContent) status.focus();
    }
  }
  profile.onchange=()=>{trigger='incident';run('refresh',null,true);};
  body.onchange=e=>{
    if (e.target.id==='sl-trigger') {
      trigger=e.target.value;
      status.textContent='';
      render();
      if (drafts.has(trigger)) flagDraft();
      $('#sl-trigger').focus({preventScroll:true});
    } else if (e.target.closest('.sl-grid')) {
      drafts.set(trigger,command('simulate'));
      flagDraft();
    }
  };
  root.onclick=e=>{
    if(storageStatus && e.target.closest('a[href^="#incidents/"]')) openDesk?.(actor.site);
    const el=e.target.closest('button[data-op]');
    if (el) run(el.dataset.op,el);
  };
  run();
  return ()=>{life.abort();clearTimeout(timer);};
}
