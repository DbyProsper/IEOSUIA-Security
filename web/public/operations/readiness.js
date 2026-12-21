const endpoint='/api/preview/operations/readiness';
const checks={
  isolation:['Company isolation','Check report access across companies and after revocation.','M12 2 3 6v6c0 4 4 8 9 10 5-2 9-6 9-10V6z M8 12l3 3 5-6'],
  load:['Load shedding','Measure report time and bound the demo queue.','M2 12h5l3-9 4 18 3-9h5'],
  restore:['Backup restore','Validate the copy and keep revoked devices blocked.','M3 11a9 9 0 1 1 2 7 M3 4v7h7 M12 7v5l3 2'],
  failover:['Failover & replay','Retry a lost response on a standby handler.','M3 7h17l-4-4 M21 17H4l4 4'],
  outage:['Provider outage','Retry a failed mock notification on the same job.','M2 9a15 15 0 0 1 20 0 M5 13a10 10 0 0 1 14 0 M8 17a6 6 0 0 1 8 0 M12 21v-1']
};
const titles={plan:'Test plan',failed:'Check failed',executed:'Operations rehearsal',review:'Security review',
  returned:'Returned to engineering',decision:'Owner decision pending',held:'Hold recorded'};
const scenarios={standard:'Intact backup',damaged:'Damaged backup'};
const operations={run:'Run checks',step:'Rehearse step',review:'Review evidence',hold:'Record hold'};
const reasons={standard:'Intact backup',damaged:'Damaged backup',forward:'Forward for decision',return:'Changes requested'};
const errors={REFRESH:'The evidence changed. Check the latest run before continuing.',
  EVIDENCE_CHANGED:'Evidence mismatch. Review is blocked and release remains on hold.',
  UNAVAILABLE:'This action is unavailable for the current profile.',FULL:'This register has reached 30 runs.',
  SEQUENCE:'Check the next step for the current run.',SHIFT_CHANGED:'The preview restarted. Reload the workspace.'};
const format=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Johannesburg',day:'numeric',month:'short',
  hour:'2-digit',minute:'2-digit',second:'2-digit'});
const time=ms=>format.format(ms)+' SAST';
const number=r=>'Run '+String(r.number).padStart(2,'0');
const score=r=>r?.checks.filter(c=>c.ok).length??0;
const btn=(op,text,secondary=false)=>`<button type="button" data-action="${op}" class="${secondary?'':'rd-primary'}">${text}</button>`;
function ring(run) {
  return `<div class="rd-ring"><svg viewBox="0 0 100 100" aria-hidden="true">${Object.keys(checks).map((id,i)=>{
    const c=run?.checks.find(row=>row.id===id);
    return `<circle cx="50" cy="50" r="45" pathLength="100" stroke-dasharray="18.6 81.4"
      transform="rotate(${i*72-88} 50 50)" fill="none" stroke-width="7" stroke="${c?c.ok?'#c4ef96':'#ffb38d':'#ffffff38'}"/>`;
  }).join('')}</svg><b>${score(run)}<span> / 5</span></b></div>`;
}
export function mountReadiness(root,actors,shiftId,esc,storageStatus) {
  if (!document.querySelector('#readiness-style')) {
    const link=document.createElement('link');
    link.id='readiness-style';
    link.rel='stylesheet';
    link.href=new URL('./readiness.css',import.meta.url);
    document.head.append(link);
  }
  const life=new AbortController();
  const $=selector=>root.querySelector(selector);
  root.innerHTML=`<div class="rd-tools"><label>Demo profile<select id="rd-actor">${actors.map(a=>
    `<option value="${esc(a.id)}">${esc(a.label)}</option>`).join('')}</select></label>
    ${btn('refresh','Refresh',true)}<small>Local rehearsal · Synthetic data only</small></div>
    <p role="status" tabindex="-1"></p><div id="rd-body"></div>`;
  const profile=$('#rd-actor'),status=$('[role=status]'),body=$('#rd-body');
  let data,actor,busy=false,scenario='standard';
  const latest=()=>data.runs.at(-1);
  function switchTo(role) {
    const next=actors.find(a=>a.org===actor.org && a.role===role);
    return btn(role,'Switch to '+esc(next.label));
  }
  function action(run) {
    const stage=run?.state??'plan';
    const engineering=actor.role==='engineering';
    let detail='';
    if (['plan','failed','returned','held'].includes(stage)) {
      detail=`<p>${({plan:'Run five isolated checks using the local demo fixtures.',
        failed:'Review the failed check. A new run keeps this evidence in the index.',
        returned:'The reviewer requested changes. Keep the previous evidence and start another run.',
        held:'The rehearsal ended on hold. Owner approval is still outstanding.'})[stage]}</p>
        ${engineering?`<label>Test scenario<select id="rd-scenario">${Object.entries(scenarios).map(([k,v])=>
          `<option value="${k}" ${scenario===k?'selected':''}>${v}</option>`).join('')}</select></label>
          ${btn('run','Run five checks')}`:switchTo('engineering')}`;
    } else if (stage==='executed') {
      detail=`<p>Manual incident runbook · Mock provider outage</p>
        <ol>${data.steps.map((step,i)=>`<li class="${i<run.completed?'rd-done':''}">${esc(step)}${i<run.completed?' ✓':''}</li>`).join('')}</ol>
        ${actor.role==='operations'?btn('step','Rehearse step '+(run.completed+1)):switchTo('operations')}`;
    } else if (stage==='review') {
      detail=`<p>Check the evidence and runbook receipts. This demo review cannot sign off a release.</p>
        ${actor.role==='security_reviewer'?btn('forward','Forward for decision')+btn('return','Return to engineering',true):switchTo('security_reviewer')}`;
    } else if (stage==='decision') {
      detail=`<p>Only the owner can authorize activation. Operations can rehearse a hold while evidence is missing.</p>
        ${actor.role==='operations'?`<label>Hold reason<select id="rd-reason"><option>Unsigned criteria</option>
        <option>Recovery evidence pending</option><option>Owner approval pending</option></select></label>
        ${btn('hold','Record demo hold')}`:switchTo('operations')}`;
    }
    return `<section class="rd-next"><small>NEXT STEP</small><h2>${titles[stage]}</h2>${detail}</section>`;
  }
  function index(run) {
    return `<details><summary>${number(run)} · ${scenarios[run.scenario]} · ${score(run)}/5 · ${titles[run.state]}</summary>
      <small>${time(run.at)} · Evidence SHA-256</small><code>${esc(run.digest)}</code>
      <p>Result checksum verified · ${run.log.length} linked receipt${run.log.length===1?'':'s'}</p>
      ${run.checks.map(c=>`<p><b>${checks[c.id][0]} · ${c.ok?'Passed':'Failed'}</b> · ${esc(c.summary)}<br>${esc(c.detail)}</p>`).join('')}
      ${run.log.map(l=>`<div class="rd-record"><b>${esc(l.by)} · ${operations[l.op]}</b>
        <p>${esc(reasons[l.reason]??l.reason)} · ${titles[l.before]} → ${titles[l.after]}</p>
        <small>${time(l.at)} · ${esc(l.requestId)} · Evidence ${esc(l.evidenceDigest.slice(0,12))}…</small></div>`).join('')}</details>`;
  }
  function render() {
    const run=latest();
    body.innerHTML=`<div class="rd-banner">${ring(run)}
      <div><small>COMPANY ${esc(actor.org)} · ${run?number(run).toUpperCase():'TEST PLAN'}</small>
      <h2>${run?score(run)+' of 5 local checks passed':'Ready to rehearse'}</h2>
      <p>${run?scenarios[run.scenario]+' · '+time(run.at):'Check access, load and recovery before release.'}</p></div>
      <div class="rd-gate"><b>Release on hold</b><p>Signed criteria and owner approval required</p></div></div>
      <div class="rd-columns"><section><h2>Readiness checks</h2>
      ${Object.entries(checks).map(([id,[name,desc,path]])=>{
        const c=run?.checks.find(row=>row.id===id);
        return `<article><i><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg></i>
          <div><h3>${name}</h3><p>${c?esc(c.summary):desc}</p></div>
          <span class="${c?c.ok?'rd-pass':'rd-fail':''}">${c?c.ok?'Passed':'Failed':'Pending'}</span>
          ${c?`<small>${esc(c.detail)}</small>`:''}</article>`;
      }).join('')}</section>
      <div>${action(run)}
      <section><h2>Release checklist</h2><p>Still required outside this rehearsal</p>
      <ul><li>Signed workload, latency and availability targets</li>
      <li>Recovery point and time targets (RPO / RTO), MariaDB restore and host failover</li>
      <li>Security and privacy sign-off, critical defects closed</li>
      <li>On-call coverage, rollback and incident rehearsal</li>
      <li>Independent acceptance and explicit owner decision</li></ul>
      <small>Deployment is disabled in this preview.</small></section></div></div>
      <section><h2>Audit evidence index</h2><p>${run?'Newest first · Each run keeps its original results and action receipts.':'No runs yet. Results will appear here.'}</p>
      ${[...data.runs].reverse().map(index).join('')}</section>`;
  }
  function command(action) {
    if (action==='run') return {op:action,scenario:$('#rd-scenario').value};
    const runId=latest().id;
    if (action==='step') return {op:'step',runId,step:latest().completed+1};
    if (action==='hold') return {op:'hold',runId,reason:$('#rd-reason').value};
    return {op:'review',runId,decision:action};
  }
  async function request(action='refresh',switching=false) {
    if (busy) return;
    const post=action!=='refresh';
    actor=actors.find(a=>a.id===profile.value);
    const headers={'X-Demo-Actor':actor.id};
    const opts={signal:life.signal,headers};
    if (post) {
      opts.method='POST';
      opts.headers={...headers,'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()};
      opts.body=JSON.stringify({shiftId,site:actor.site,version:data.version,...command(action)});
    }
    const load=async options=>{
      const response=await fetch(endpoint,options);
      const value=await response.json();
      if (!response.ok) throw new Error(value.code);
      if (value.shiftId!==shiftId || value.actor!==actor.id || value.org!==actor.org ||
          value.site!==actor.site || value.release!=='HOLD') throw new Error('SHIFT_CHANGED');
      if(options.method==='POST') {
        const receipt=value.receipt;
        if(!receipt?.requestId || receipt.actor!==actor.id || receipt.op!==JSON.parse(options.body).op ||
           !value.runs.some(run=>run.id===receipt.runId && run.digest===receipt.evidenceDigest &&
             run.log.some(row=>row.requestId===receipt.requestId && row.version===receipt.version)))
          throw new Error('EVIDENCE_CHANGED');
      }
      return value;
    };
    busy=true;
    storageStatus?.(root,post?'Saving…':'Loading…');
    profile.disabled=true;
    body.inert=true;
    if (switching) {body.replaceChildren();scenario='standard';}
    status.className='';
    status.textContent=action==='run'?'Running local checks…':'Loading evidence…';
    try {
      let message='';
      try {
        data=await load(opts);
        if(!life.signal.aborted) storageStatus?.(root,post?(data.replay?'Recovered':'Saved'):'Ready',data.receipt?.requestId);
        if (post) {
          const current=latest();
          scenario='standard';
          if (current.state==='failed') status.className='rd-warning';
          message=number(current)+' · '+titles[current.state]+'. '+({
            run:current.state==='failed'?'Inspect the failed check below.':'Continue as Operations.',
            step:'Runbook step '+current.completed+' of 3 recorded.',forward:'Release remains on hold.',
            return:'The original results remain in the index.',hold:'No release was authorized.'})[action];
        }
      } catch(err) {
        if (!post || life.signal.aborted) throw err;
        data=await load({headers,signal:life.signal});
        if(!life.signal.aborted) storageStatus?.(root,'Unconfirmed');
        status.className='rd-warning';
        message=errors[err.message]??'Outcome unconfirmed. Check the evidence index before retrying.';
      }
      if (life.signal.aborted) return;
      render();
      status.textContent=message;
    } catch(err) {
      if (life.signal.aborted) return;
      storageStatus?.(root,post?'Unconfirmed':'Unavailable');
      body.replaceChildren();
      status.className='rd-warning';
      status.textContent=errors[err.message]??'Evidence unavailable. Refresh to retry.';
    } finally {
      busy=false;
      profile.disabled=false;
      body.inert=false;
      if (status.textContent) status.focus();
      else if (switching) profile.focus();
    }
  }
  profile.onchange=()=>request('refresh',true);
  body.onchange=e=>{if (e.target.id==='rd-scenario') scenario=e.target.value;};
  root.onclick=e=>{
    const action=e.target.closest('button[data-action]')?.dataset.action;
    if (!action || busy) return;
    const next=actors.find(a=>a.org===actor.org && a.role===action);
    if (next) {profile.value=next.id;request('refresh',true);}
    else request(action);
  };
  request();
  return ()=>life.abort();
}
