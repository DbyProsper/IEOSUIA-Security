import {appProof} from './device-proof.js';

const stamp=at=>new Date(at).toLocaleTimeString('en-GB',{timeZone:'Africa/Johannesburg',hour12:false});
const scenarios={current:'Current checkpoint',copy:'Copied proof',site:'Different site',route:'Wrong patrol route',
  shift:'Earlier shift',expired:'Expired credential',outage:'Validator unavailable'};
const reasons={REPLAY:'Copied or reused proof',WRONG_SITE:'Different site',WRONG_SHIFT:'Different shift',
  WRONG_ROUTE:'Wrong route',STALE:'Scan outside the time window',OUT_OF_ORDER:'Checkpoint already passed',
  EXPIRED:'Expired credential',REVOKED:'Credential revoked',INACTIVE:'Inactive credential',UNAVAILABLE:'Validator unavailable',
  RUN_CLOSED:'Patrol already closed',QR_CHANGED:'Credential replaced',MISMATCH:'Checkpoint mismatch',UNKNOWN:'Unknown credential'};
const failures={DUTY_CHANGED:'Duty changed. Check attendance.',EXPIRED_TICKET:'Capture expired. Check history, discard the local copy and scan again.',
  SHIFT_CHANGED:'The demo restarted. Reload this page.',WRONG_APP:'Use the browser that clocked in.',
  DEVICE_REVOKED:'Handset revoked. Check enrollment.',CLOCK_SKEW:'Check the handset time.',
  RUN_CHANGED:'Patrol updated elsewhere. Refresh to review the latest progress.',
  RUN_STATE:'Patrol status changed. Refresh to review it.',STOPS_REMAIN:'Checkpoints remain. Review the timeline.',
  ALL_RECORDED:'Every checkpoint is recorded. Refresh to finish this patrol.',
  FULL:'The demo log is full.',KEY_CONFLICT:'Conflicting submission. Check history.'};
const action=(op,label,primary=true)=>`<button type="button" data-op="${op}" class="${primary?'sf-primary':''}">${label}</button>`;
function reader(nfc) {
  return `<svg viewBox="0 0 240 112" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round">
    <path d="M66 29V10h19m70 0h19v19m0 54v19h-19m-70 0H66V83"/>
    ${nfc?'<rect x="87" y="27" width="36" height="58" rx="6"/><path d="M101 78h8m23-33q10 11 0 22m9-31q17 20 0 40m10-48q23 28 0 56"/>':
    '<path d="M89 25h21v21H89zM130 25h21v21h-21zM89 66h21v21H89zM97 35h5m36 0h5M97 76h5m29-10h9v9h11m-21 0v12h9m12-2v2m-31-62v9m0 8v4m0 21v6"/><path d="M33 56h174" stroke="#deffa1"/>'}
    </svg>`;
}

export function mountScans(root,actors,shiftId,esc,initial,remember,renderRun,escalationDemo,storageStatus) {
  const runDemo=!!renderRun;
  const styles=[['sf-style','staffing'],['scan-style','checkpoint-scans']];
  if(runDemo) styles.push(['run-style','patrol-runs']);
  for(const [id,file] of styles) {
    if(document.getElementById(id)) continue;
    const link=document.createElement('link');
    link.id=id;
    link.rel='stylesheet';
    link.href=new URL('./'+file+'.css',import.meta.url);
    document.head.append(link);
  }
  const life=new AbortController(),find=q=>root.querySelector(q);
  root.innerHTML=`<div class="sf-line sf-tools"><label>Demo profile<select id="scan-profile">
    ${actors.map(a=>`<option value="${esc(a.id)}" ${a.id===initial?'selected':''}>${esc(a.label)}</option>`).join('')}
    </select></label>${action('refresh','Refresh',false)}<a href="#attendance">Attendance →</a><a href="#patrols">Shift patrols →</a></div>
    <p role="status" tabindex="-1"></p><div id="scan-work"></div>`;
  const profile=find('#scan-profile'),work=find('#scan-work'),notice=find('[role=status]');
  let actor,m,pending,busy=false,method='QR';
  const slot=()=>'checkpoint-scan/'+shiftId+'/'+actor.id;
  function status(message='',warn=false) {
    notice.textContent=message;
    notice.classList.toggle('sf-warn',warn);
    if(message) notice.focus();
  }
  function evidence(e) {
    const ok=e.status==='Recorded';
    return `<details><summary><span class="sf-tag ${ok?'sf-ok':'sf-alert'}">${e.status}</span>
      ${e.number} · ${esc(e.label)}<small>${e.method} · ${stamp(e.at)}${ok?'':' · '+(reasons[e.outcome]??'Verification failed')}</small></summary>
      <p>${esc(m.guard)} · ${esc(e.device)}<br>${esc(e.patrol)} · Route v${e.version} · Shift v${e.shiftVersion}</p>
      <p>Captured ${stamp(e.at)} · Received ${stamp(e.received)} SAST</p>
      ${[['Assignment',e.assignment],['Clock-in',e.clockIn],['Checkpoint',e.checkpoint],['Scan receipt',e.id]]
        .map(([k,v])=>`<small>${k}<br><code>${esc(v)}</code></small>`).join('')}</details>`;
  }
  function controls() {
    if(actor.role==='supervisor') return `<h2>Supervisor review</h2>
      <p>Guard scans are read-only. Expand each receipt to inspect the assigned shift, checkpoint and delivery time.</p>
      <div class="sf-totals">${['Recorded','Rejected'].map(s=>`<div>${s}<strong>${m.events.filter(e=>e.status===s).length}</strong></div>`).join('')}</div>
      ${m.point?`<p>Next checkpoint · ${esc(m.point.label)}</p>`:''}`;
    if(pending) return `<h2>Pending sync</h2><p>${esc(pending.body.method)} · ${esc(pending.label)} · ${stamp(pending.body.at)} SAST</p>
      <p>This tab holds a local copy. Check the server receipt before assuming progress changed.</p>
      <div class="sf-actions">${action('sync','Sync now')}${action('discard','Discard local copy',false)}</div>`;
    if(m.state==='Complete') return '<h2>Patrol complete</h2><p>All checkpoints recorded. Review the scan history or return to shift patrols.</p>';
    if(!m.session) return `<h2>Clock in to scan</h2><p>Open Attendance as ${esc(m.guard)}. Allow simulated GPS for this duty, select At the gate and clock in with this handset.</p>
      <div class="sf-actions"><a class="scan-start" href="#attendance">Open attendance →</a></div>`;
    if(!m.capture) return '<p>Scanner unavailable. Refresh and check the patrol.</p>';
    const nfc=method==='NFC';
    return `<div class="sf-line"><h2>${m.completed+1} · ${esc(m.point.label)}</h2><span class="sf-tag sf-ok">On duty</span></div>
      <p>${esc(m.point.instructions)}</p>
      <div class="scan-modes">${['QR','NFC'].map(mode=>`<button type="button" data-mode="${mode}" aria-pressed="${mode===method}"
      ${mode==='NFC' && !m.nfc?'disabled':''}>${mode==='QR'?'QR code':m.nfc?'NFC tag':'NFC unavailable'}</button>`).join('')}</div>
      <div class="scan-reader">${reader(nfc)}<span>Simulated ${nfc?'NFC reader':'camera'}</span></div>
      <label>Scan scenario<select id="scan-sample">${Object.entries(scenarios).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select></label>
      <div class="sf-line"><label class="sf-accept"><input type="checkbox" id="scan-offline"> Simulate offline</label>
      ${action('capture',nfc?'Read NFC tag':'Scan QR code')}</div>
      <small>Sync within two minutes. No camera or physical reader is used.</small>`;
  }
  function draw() {
    if(m.execution) {
      work.innerHTML=renderRun(m,actor,pending,{esc,stamp,action,controls,evidence});
      if(escalationDemo && actor.role==='supervisor') {
        work.querySelector('.run-guide').insertAdjacentHTML('beforeend',
          `<p><a href="#escalations/${esc(actor.org)}">Patrol escalations →</a></p>`);
      }
      return;
    }
    work.innerHTML=`<section class="scan-banner"><div><small>${esc(m.siteName)} · ${esc(m.patrol)} · Route v${m.version}</small>
      <h2>${esc(m.name)}</h2><small>${esc(m.guard)} · ${esc(m.device)}</small></div>
      <div><strong>${m.completed} of ${m.total} recorded</strong>
      <progress aria-label="Patrol progress" value="${m.completed}" max="${m.total}"></progress></div></section>
      <div class="sf-grid"><section class="panel">${controls()}</section>
      <aside class="panel"><h2>Scan history · ${m.events.length}</h2>
      <p>New scans on this patrol · SAST</p>${m.events.map(evidence).join('')||'<p class="sf-note">No new scans yet. Earlier stops are included in the patrol count.</p>'}
      </aside></div>`;
  }
  async function send(body=null,key=crypto.randomUUID(),poll=false) {
    if(!poll) storageStatus?.(root,body?'Saving':'Loading');
    const proof=actor.role==='guard'?await appProof(shiftId,actor,body,key):{};
    const resource=runDemo && (!body || body.op)?'patrol-runs':'checkpoint-scans';
    const res=await fetch('/api/preview/operations/'+resource,{method:body?'POST':'GET',
      headers:{...proof,'Content-Type':'application/json','X-Demo-Actor':actor.id,'Idempotency-Key':key},
      signal:AbortSignal.any([life.signal,AbortSignal.timeout(8000)]),body:body?JSON.stringify(body):undefined});
    const data=await res.json();
    if(!res.ok) throw Object.assign(new Error(data.code),{status:res.status});
    if(shiftId!==data.shiftId || actor.id!==data.actor) throw new Error('SHIFT_CHANGED');
    if(body && !data.receipt?.requestId) throw Error();
    if(!poll && !life.signal.aborted)
      storageStatus?.(root,body?(data.replay?'Recovered':'Saved'):'local demo',data.receipt?.requestId);
    return data;
  }
  async function run(op,reason='') {
    if(busy) return;
    busy=true;
    root.inert=true;
    status();
    let message='',warn=false;
    try {
      if(op==='refresh' || op==='discard') {
        work.replaceChildren();
        actor=actors.find(a=>a.id===profile.value);
        remember(actor.id);
        method='QR';
        if(op==='discard') sessionStorage.removeItem(slot());
        pending=actor.role==='guard'?JSON.parse(sessionStorage.getItem(slot())):null;
        m=await send();
      } else if(['start','finish','incomplete'].includes(op)) {
        const {org,site,device,patrol,route,version,session:{assignment,clockIn}}=m;
        m=await send({shiftId,org,site,device,assignment,clockIn,patrol,route,version,
          revision:m.execution.revision,op,reason});
        message=op==='start'?'Patrol started. Verify the first checkpoint.':
          op==='finish'?'Patrol finished. All checkpoints recorded.':
          'Patrol closed as incomplete. Missed checkpoints are listed below.';
        warn=op==='incomplete';
      } else {
        if(op==='capture') {
          // Renew an idle screen before capturing. Never reassign a pending scan to a new stop.
          if(!find('#scan-offline').checked && Date.now()-m.now>175000) {
            const prior=m.capture;
            m=await send();
            if(!m.capture || Object.keys(prior).some(k=>k!=='ticket' && prior[k]!==m.capture[k])) {
              warn=true;
              message='Duty or checkpoint changed. Check the updated patrol before scanning.';
              draw();
              return;
            }
          }
          const body={...m.capture,method,at:Date.now(),sample:find('#scan-sample').value};
          pending={body,key:crypto.randomUUID(),label:m.point.label};
          sessionStorage.setItem(slot(),JSON.stringify(pending));
          if(find('#scan-offline').checked) message='Saved offline in this tab. Sync to verify the scan.';
        }
        if(!message) {
          m=await send(pending.body,pending.key);
          sessionStorage.removeItem(slot());
          pending=null;
          const e=m.receipt;
          warn=e.status!=='Recorded';
          message=warn?`Rejected · ${reasons[e.outcome]??'Verification failed'}. No credit for this scan.${m.state==='In progress'?' Try again.':''}`:
            `${e.label} recorded by ${e.method}. ${m.completed} of ${m.total} checkpoints complete.`;
        }
      }
      draw();
    } catch(e) {
      if(life.signal.aborted) return;
      storageStatus?.(root,e.status===503?'Unavailable':e.status?'Rejected':op==='refresh'?'Unavailable':'Unconfirmed');
      warn=true;
      message=failures[e.message]??'Unable to confirm this action. Refresh and check history.';
      if(pending && op!=='refresh' && m?.actor===actor.id && !e.message.startsWith('DEVICE_')) draw();
      else work.innerHTML='<div class="sf-actions"><a href="#devices">Check enrollment →</a><a href="#attendance">Check attendance →</a></div>';
    } finally {
      root.inert=false;
      busy=false;
      if(!life.signal.aborted) status(message,warn);
    }
  }
  profile.onchange=()=>run('refresh');
  root.onsubmit=e=>{
    if(e.target.id!=='run-early') return;
    e.preventDefault();
    const reason=e.target.elements.reason.value.trim();
    if(!reason) return status('Enter the reason for ending this patrol early.',true);
    run('incomplete',reason);
  };
  root.onclick=e=>{
    const b=e.target.closest('button');
    if(!b || busy || b.type==='submit') return;
    if(b.dataset.mode) {
      const sample=find('#scan-sample').value,offline=find('#scan-offline').checked;
      method=b.dataset.mode;
      draw();
      find('#scan-sample').value=sample;
      find('#scan-offline').checked=offline;
      find('[data-mode="'+method+'"]').focus({preventScroll:true});
    } else run(b.dataset.op);
  };
  run('refresh').then(()=>{
    if(runDemo && !life.signal.aborted && root.getBoundingClientRect().top<0)
      document.querySelector('#title').scrollIntoView({block:'start'});
  });
  // The supervisor follows committed progress without disturbing open receipts on unchanged polls.
  let polling=false;
  const timer=runDemo && setInterval(async()=>{
    if(busy || polling || actor?.role!=='supervisor' || document.hidden) return;
    const viewer=actor;
    polling=true;
    try {
      const updated=await send(null,crypto.randomUUID(),true);
      if(life.signal.aborted || busy || actor!==viewer) return;
      if(!work.childElementCount || !m || m.actor!==viewer.id || m.execution.revision!==updated.execution.revision ||
        !!m.session!==!!updated.session) {
        m=updated;
        storageStatus?.(root,'local demo');
        draw();
      }
      status();
    } catch {
      if(!life.signal.aborted && !busy && actor===viewer) {
        m=null;
        work.replaceChildren();
        storageStatus?.(root,'Unavailable');
        notice.textContent='Live progress unavailable. Reconnecting…';
      }
    } finally {polling=false;}
  },5000);
  return ()=>{clearInterval(timer);life.abort();};
}
