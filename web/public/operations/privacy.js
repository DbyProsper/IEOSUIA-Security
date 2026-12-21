const endpoint='/api/preview/operations/location-policy';
const format=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Johannesburg',day:'numeric',month:'short',
  hour:'2-digit',minute:'2-digit',second:'2-digit'});
const stamp=ms=>format.format(ms)+' SAST';
const duration=n=>n===1?'24 hours':'7 days';
const actions={attendance:'Attendance sample',allow:'Consent given',decline:'Consent declined',withdraw:'Consent withdrawn',
  end:'Duty ended',expireDuty:'Duty expired',assign:'New duty assigned',sample:'Location sample',
  policy:'Notice updated',export:'Auditor export',dsar:'Personal data request',purge:'Expired samples purged',advance:'Demo clock advanced'};
const messages={allow:'Consent recorded for this duty. Add a sample to test collection.',
  decline:'Declined. Location sharing stays off.',withdraw:'Consent withdrawn. Further samples are blocked.',
  sample:'One synthetic sample saved.',end:'Duty ended. Location sharing is off.',
  assign:'New duty assigned. The guard must choose again.',policy:'Notice updated. Active guards must choose again.',
  advance:'Demo clock moved forward 24 hours. Retention rules applied.'};
const errors={UNAVAILABLE:'Access denied for this demo profile.',NO_CONSENT:'Sample refused. No active consent.',
  OFF_DUTY:'Sample refused. The guard is off duty.',REFRESH:'The record changed. Check the updated notice and try again.',
  SHIFT_CHANGED:'The preview restarted. Reload this page.',PURPOSE_DENIED:'Export denied. Check the access policy and purpose.',
  SAMPLE_LIMIT:'Sample limit reached. Advance the demo clock as company admin.',UNCHANGED:'Choose a different policy setting.'};
const states={pending:'Awaiting consent',allowed:'Sharing allowed',declined:'Consent declined',withdrawn:'Consent withdrawn',ended:'Duty ended'};
const button=(op,label,primary=false)=>`<button type="button" data-op="${op}" class="${primary?'lp-primary':''}">${label}</button>`;

function download(report) {
  const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
  const a=document.createElement('a');
  a.href=url;
  a.download='demo-'+report.purpose+'-'+report.requestId+'.json';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export function mountPrivacy(root,actors,shiftId,sites,esc,initial,storageStatus) {
  if (!document.querySelector('#privacy-style')) {
    const link=document.createElement('link');
    link.id='privacy-style';
    link.rel='stylesheet';
    link.href=new URL('./privacy.css',import.meta.url);
    document.head.append(link);
  }
  root.innerHTML=`<div class="lp-tools"><label>Demo profile<select id="lp-profile">
    ${actors.map(a=>`<option value="${esc(a.id)}">${esc(a.label)}</option>`).join('')}</select></label>
    ${button('refresh','Refresh')}<p>Simulation only · No GPS or background tracking</p></div>
    <p role="status" tabindex="-1"></p><div id="lp-body"></div>`;
  const $=q=>root.querySelector(q);
  const profile=$('#lp-profile'),status=$('[role=status]'),body=$('#lp-body');
  if(initial) profile.value=initial;
  const life=new AbortController();
  let state,busy=false,timer,historyView='all';

  function guardControls({consent}) {
    if (consent==='ended') return '<p>A company admin can assign the next demo duty.</p>';
    return `<p>Withdrawing stops new samples. Existing samples keep their expiry limits.</p>
      <div class="lp-actions">${consent==='allowed'?button('withdraw','Withdraw consent'):
        button('allow','Allow for this duty',true)+(consent==='declined'?'':button('decline','Decline'))}</div>`;
  }
  function controls({consent,policy,count,nextExpiry,now,exportable},role) {
    const retained=`<div class="lp-retained"><strong>${count}</strong><div>Retained sample${count===1?'':'s'}
      <small>${nextExpiry?'Next expiry · '+stamp(nextExpiry):'No samples stored'}</small></div></div>`;
    if (role==='company_admin') return `<h2>Policy settings</h2>
      <p>Changes require a fresh choice. Shorter limits and export blocks apply to retained samples. Restoring access or extending retention affects future samples only.</p>
      <div class="lp-fields"><label>Retention<select id="lp-days">${[1,7].map(n=>
        `<option value="${n}" ${policy.days===n?'selected':''}>${duration(n)}</option>`).join('')}</select></label>
      <label>Auditor export<select id="lp-export"><option value="yes">Duty compliance only</option>
      <option value="no" ${policy.exports?'':'selected'}>Blocked</option></select></label></div>
      ${button('policy','Apply demo policy',true)}${retained}
      <h3>Demo clock</h3><p>${stamp(now)} · Advancing time ends active duty and removes expired samples in this company.</p>
      <div class="lp-actions">${button('advance','Advance 24 hours')}${consent==='ended'?button('assign','Assign next duty'):''}</div>`;
    if (role==='auditor') return `<h2>Location export</h2>${retained}
      <p>Eligible for export at this site · ${exportable} of ${count}. The access log records each export decision. Downloaded files are outside the demo retention controls.</p>
      ${policy.exports?`<label class="lp-purpose">Access purpose<select id="lp-purpose" required><option value="">Select purpose</option>
        <option value="duty-compliance">Duty compliance review</option></select></label>
        ${button('export','Export samples (JSON)',true)}`:'<p class="lp-hint">The company has blocked auditor exports.</p>'}`;
    return `<h2>Duty simulator</h2><p>Test the current rule with a sample from the assigned site. You can also try it while sharing is off.</p>
      <div class="lp-actions">${button('sample','Test location sample',consent==='allowed')}${consent==='ended'?'':button('end','End duty')}</div>
      ${retained}<h3>My data</h3>
      <p>Download your consent history, access decisions and retained samples for this site. The file stays outside the demo retention controls.</p>
      <div class="lp-actions">${button('dsar','Download my data (JSON)')}</div>`;
  }
  function entry(r) {
    const reason=r.reason?errors[r.reason]??'Request refused.':null;
    const detail=r.op==='policy'?`${duration(r.after.policy.days)} · Export ${r.after.policy.exports?'allowed':'blocked'}`:
      r.op==='advance'?'24 hours forward':
      r.op==='purge'?`${r.before.count-r.after.count} removed`:r.purpose==='duty-compliance'?'Duty compliance review':
      r.purpose==='subject-access'?'Subject access':states[r.after.consent];
    return `<li><div><strong>${esc(actions[r.op])}</strong><small>${esc(r.by)} · ${stamp(r.at)}</small></div>
      <span class="${reason?'lp-denied':''}">${esc(reason?'Denied · '+reason:detail)}${r.disclosed==null?'':` · ${r.disclosed} sample${r.disclosed===1?'':'s'} released`}</span>
      <details><summary>Receipt</summary>Notice v${r.before.policy.revision} · Duty ${r.before.duty} · Request ${esc(r.requestId)}</details></li>`;
  }
  function render(actor) {
    const {duty,consent,policy,audit,site}=state;
    const allowed=consent==='allowed',ended=consent==='ended';
    const siteName=esc(sites[site-1].name);
    body.innerHTML=`<header class="lp-hero"><div class="lp-emblem" aria-hidden="true">
      <svg viewBox="0 0 48 48"><path d="M24 43C17 35 9 27 9 17a15 15 0 0 1 30 0c0 10-8 18-15 26Z"/>
      <rect x="17" y="16" width="14" height="11" rx="2"/><path d="M20 16v-3a4 4 0 1 1 8 0v3M24 20v3"/></svg></div>
      <div><span class="lp-kicker">${ended?'OFF DUTY':'ON DUTY'} · ${siteName}</span>
      <h2>${allowed?'Duty samples enabled':'Location sharing off'}</h2>
      <p>Duty ${duty.number} · ${ended?'Ended':'Ends'} ${stamp(duty.end)}</p></div>
      <strong class="lp-state ${allowed?'lp-on':''}">${states[consent]}</strong></header>
      <div class="lp-grid"><section><div class="lp-heading"><h2>Location use notice</h2><span>v${policy.revision}</span></div>
      <dl><dt>Purpose</dt><dd>Verify on-duty presence at ${siteName} only.</dd>
      <dt>Collected</dt><dd>Demo zone, distance, accuracy, source and receipt times. Each sample requires a manual action.</dd>
      <dt>Access</dt><dd>Guard’s own copy${policy.exports?' and audited exports for duty compliance':''}. Supervisors see clock times and attendance flags only.</dd>
      <dt>Retention</dt><dd>Up to <b>${duration(policy.days)}</b> from capture. The access log remains after expiry.</dd></dl>
      <p class="lp-hint">This demo uses opt-in consent. The legal basis and retention period still need owner and legal review.</p>
      ${actor.role==='guard'?guardControls(state):''}</section>
      <section>${controls(state,actor.role)}</section></div>
      <section class="lp-log"><h2>Access &amp; policy history</h2>
      <p>Up to 30 recent decisions per view at ${siteName} · Company ${esc(state.org)} · Demo time</p>
      <label>History view <select id="lp-view"><option value="all">All decisions</option>
      <option value="access">Data requests and exports</option></select></label>
      <div id="lp-history"></div></section>`;
    const view=$('#lp-view');
    view.value=historyView;
    view.onchange=()=>{
      historyView=view.value;
      const rows=historyView==='access'?state.access:audit;
      $('#lp-history').innerHTML=rows.length?`<ol>${rows.map(entry).join('')}</ol>`:
        '<p class="lp-empty">No decisions in this view.</p>';
    };
    view.onchange();
  }

  async function run(op='refresh',switching=false) {
    if (busy) return;
    const actor=actors.find(a=>a.id===profile.value);
    const post=op!=='refresh';
    if (op==='export' && !$('#lp-purpose').reportValidity()) return;
    const extra=op==='policy'?{days:Number($('#lp-days').value),exports:$('#lp-export').value==='yes'}:
      op==='export'?{purpose:$('#lp-purpose').value}:{};
    const headers={'X-Demo-Actor':actor.id};
    const request=async command=>{
      const opts={headers,signal:life.signal};
      if (command) {
        opts.method='POST';
        opts.headers={...headers,'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()};
        opts.body=JSON.stringify({op,shiftId,site:actor.site,version:state.version,...extra});
      }
      const response=await fetch(endpoint,opts);
      const data=await response.json();
      if (!response.ok) throw new Error(data.code);
      if (data.shiftId!==shiftId || data.site!==actor.site || data.actor!==actor.id) throw new Error('SHIFT_CHANGED');
      if (command && (data.receipt?.op!==op || data.receipt.actor!==actor.id || data.receipt.reason ||
          data.receipt.site!==actor.site || !data.receipt.requestId ||
          (!data.replay && data.receipt.requestId!==data.requestId))) throw new Error();
      if (data.report && (!command || data.replay || !['dsar','export'].includes(op) ||
          data.report.requestId!==data.receipt.requestId || data.report.site!==actor.site ||
          data.report.org!==data.org || data.report.synthetic!==true ||
          data.report.purpose!==data.receipt.purpose || data.report.records.length!==data.receipt.disclosed))
        throw new Error();
      return data;
    };
    storageStatus?.(root,post?'Saving…':'Loading…');
    busy=true;
    clearTimeout(timer);
    profile.disabled=true;
    body.inert=true;
    if (switching) {
      historyView='all';
      body.replaceChildren();
    }
    status.className='';
    status.textContent=post?'Checking policy…':'Loading notice…';
    try {
      let message='',warning=false;
      try {
        state=await request(post);
        storageStatus?.(root,post?(state.replay?'Recovered':'Saved'):'Ready',state.receipt?.requestId);
        if (state.report) {
          const {report}=state;
          delete state.report;
          download(report);
          message='JSON download requested · '+report.records.length+' sample'+(report.records.length===1?'':'s')+'.';
        } else if (post) message=messages[op];
      } catch (err) {
        if (!post || life.signal.aborted) throw err;
        message=errors[err.message]??'Outcome unconfirmed. Check the history before trying again.';
        warning=true;
        state=await request(false);
        storageStatus?.(root,errors[err.message]?'Rejected':'Unconfirmed');
      }
      if (life.signal.aborted) return;
      render(actor);
      status.textContent=message;
      status.className=warning?'lp-warning':'';
      const deadline=Math.min(state.nextExpiry??Infinity,state.consent==='ended'?Infinity:state.duty.end);
      if (Number.isFinite(deadline)) timer=setTimeout(()=>run(),Math.max(100,deadline-state.now+50));
    } catch (err) {
      if (life.signal.aborted) return;
      state=null;
      body.replaceChildren();
      status.className='lp-warning';
      storageStatus?.(root,post?'Unconfirmed':'Unavailable');
      status.textContent=errors[err.message]??'Policy unavailable. Refresh to check the outcome before continuing.';
    } finally {
      busy=false;
      body.inert=false;
      profile.disabled=false;
      if (switching) profile.focus({preventScroll:true});
      else if (status.textContent) status.focus();
    }
  }
  profile.onchange=()=>run('refresh',true);
  root.onclick=e=>{
    const target=e.target.closest('button[data-op]');
    if (target) run(target.dataset.op);
  };
  run();
  return ()=>{clearTimeout(timer);life.abort();};
}
