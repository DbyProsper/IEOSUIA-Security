import {appProof} from './device-proof.js';

const states={AVAILABLE:'Not enrolled',REQUESTED:'Requested',ENROLLED:'Enrolled',ACTIVE:'Active',
  LOST:'Lost',REVOKED:'Revoked',EXPIRED:'Expired'};
const verbs={request:'Request enrollment',approve:'Approve enrollment',activate:'Activate handset',
  reject:'Reject request',lost:'Report lost',revoke:'Revoke device'};
const messages={request:'Request sent. Switch to a supervisor or company admin to approve it.',
  approve:'Enrollment approved. Switch back to the guard in this browser to activate.',
  activate:'Handset active. You can now sync a sample event.',reject:'Request rejected. The guard can apply again.',
  lost:'Loss recorded. Uploads are blocked immediately.',revoke:'Device revoked. Queued events stay on the handset.'};
const errors={ATTESTATION:'Device check failed. Enrollment requires a passing sample.',
  WRONG_APP:'Use the browser that requested enrollment.',CLOCK_SKEW:'Check the device clock and try again.',
  STALE:'This handset or staff record changed. Refresh before continuing.',
  EMPLOYMENT:'Guard ineligible. Check the employment record.',STATE:'The device state changed. Refresh the register.',
  STORAGE:'Browser key storage unavailable.',FULL:'Demo history limit reached.',SHIFT_CHANGED:'Demo restarted. Reload this page.'};
const time=new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Africa/Johannesburg'});
const stamp=ms=>ms?time.format(ms):'—';
const tag=s=>`<span class="dv-tag" data-state="${s}">${states[s]}</span>`;

export function mountDevices(root,actors,shiftId,sites,esc,initial,selected,remember,storageStatus) {
  if(!document.querySelector('#dv-style')) {
    const link=document.createElement('link');
    link.id='dv-style';
    link.rel='stylesheet';
    link.href=new URL('./devices.css',import.meta.url);
    document.head.append(link);
  }
  root.innerHTML=`<div class="dv-bar"><label>Demo profile<select id="dv-profile">${actors.map(a=>
    `<option value="${esc(a.id)}">${esc(a.label)}</option>`).join('')}</select></label>
    <button id="dv-refresh">Refresh</button><small>Simulated handsets · SAST</small></div>
    <p role="status" tabindex="-1"></p><div id="dv-main"></div>`;
  const find=q=>root.querySelector(q),profile=find('#dv-profile'),main=find('#dv-main'),
    notice=find('[role=status]'),refresh=find('#dv-refresh'),life=new AbortController();
  if(initial) profile.value=initial;
  let model,row,busy=false;
  const button=(op,kind='dv-primary')=>`<button type="button" class="${kind}" data-op="${op}">${verbs[op]}</button>`;
  function controls() {
    const can=op=>row.actions.includes(op);
    if(can('request')) return `<h3>Enroll this browser</h3>
      <p>Request access for ${esc(model.owner.name)}. A supervisor or company admin has 10 minutes to approve.</p>
      <div class="dv-actions"><label>Simulated device check<select id="dv-check"><option value="pass">Passed</option>
      <option value="missing">Missing attestation</option><option value="compromised">Compromised device</option></select></label>
      ${button('request')}</div>`;
    if(can('approve')) return `<h3>Review enrollment</h3><p>Sample check passed. Choose who oversees this handset and how long access lasts.</p>
      <div class="dv-actions"><label>Guardian<select id="dv-guardian">${model.guardians.map(a=>
        `<option value="${esc(a.id)}">${esc(a.label)}</option>`).join('')}</select></label>
      <label>Access period<select id="dv-days"><option value="1">1 day</option><option value="7" selected>7 days</option>
      <option value="30">30 days</option></select></label></div><div class="dv-actions">${button('approve')}${button('reject','dv-danger')}</div>`;
    const hint=!model.owner.eligible?'Employment check failed. New access and uploads are blocked.':({
      AVAILABLE:'Switch to the guard to request enrollment.',REQUESTED:'Waiting for a supervisor or company admin to approve.',
      ENROLLED:can('activate')?'Activate in the browser that made this request.':'The guard must activate this handset in the original browser.',
      ACTIVE:'Use the offline queue to capture and sync a sample event.',
      LOST:'Access is blocked. A supervisor or company admin can complete revocation.',
      REVOKED:'Access is blocked for this handset. Earlier receipts remain with the supervisor.',
      EXPIRED:'The access window has closed. Uploads are blocked.'})[row.state];
    return `<h3>${row.blocked?'Uploads blocked':'Uploads enabled'}</h3><p>${hint}</p>
      <div class="dv-actions">${can('activate')?button('activate'):''}
      ${!['AVAILABLE','REQUESTED'].includes(row.state) && actors.find(a=>a.id===profile.value).role!=='company_admin'?
        '<a href="#offline">Open offline queue →</a>':''}
      ${row.actions.filter(op=>op!=='activate').map(op=>button(op,'dv-danger')).join('')}</div>`;
  }
  function draw() {
    row=model.rows.find(r=>r.device===selected)??model.rows.at(-1);
    selected=row.device;
    remember(profile.value,selected,row.queue);
    const guardian=model.guardians.find(a=>a.id===row.guardian);
    const step=['AVAILABLE','REQUESTED','ENROLLED','ACTIVE'].indexOf(row.state);
    main.innerHTML=`<div class="dv-heading"><h2>${esc(model.owner.name)} <small>· ${esc(model.owner.id)}</small></h2>
      <small>Company ${esc(model.org)} · ${esc(sites[row.site-1].name)}</small></div>
      <div class="dv-list">${model.rows.map((r,i)=>`<button data-index="${i}" aria-pressed="${row===r}">
        <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
        <rect x="5" y="2" width="14" height="20" rx="3"/><path d="M10 18h4"/></svg>
        ${esc(r.device)}${tag(r.state)}</button>`).join('')}</div>
      <div class="dv-grid"><section class="panel"><div class="dv-title"><h2>${esc(row.device)}</h2>${tag(row.state)}</div>
      ${step>=0?`<ol>${['Request','Approve','Activate'].map((s,i)=>`<li class="${step>i?'done':step===i?'next':''}">${step>i?'✓':i+1} ${s}</li>`).join('')}</ol>`:''}
      <dl><div><dt>Owner</dt><dd>${esc(model.owner.name)}</dd></div>
      <div><dt>Guardian</dt><dd>${guardian?esc(guardian.label):'Unassigned'}</dd></div>
      <div><dt>${row.state==='REQUESTED'?'Approve by':'Expires'}</dt><dd>${stamp(row.expires)}</dd></div>
      <div><dt>Browser key</dt><dd>${row.bound?'Registered':row.state==='ACTIVE'?'Set on first sync':'Pending'}</dd></div></dl>
      <div id="dv-controls">${controls()}</div></section>
      <aside class="panel"><h3>Device history</h3>${row.history.map(e=>`<details><summary>
        <b>${states[e.before]} → ${states[e.after]}</b><small>${esc(e.by)} · ${stamp(e.at)}</small></summary>
        ${e.reason?`<p>${esc(e.reason)}</p>`:''}${e.expires?`<p>Expires ${stamp(e.expires)}</p>`:''}
        <small>Receipt · ${esc(e.requestId)}</small></details>`).join('')||
        `<p>${row.state==='ACTIVE'?'Pre-enrolled demo handset.':'No enrollment activity yet.'}</p>`}
        <details class="dv-policy"><summary>Security settings</summary><p>Demo checks require active employment, a valid enrollment and signed uploads. Each signed request uses a new nonce and allows 60 seconds of clock difference.</p>
        <p>Report loss to stop uploads immediately. This preview never contacts a physical handset.</p></details></aside></div>`;
  }
  function status(text,warning=false) {
    notice.textContent=text;
    notice.classList.toggle('dv-error',warning);
    if(text) notice.focus();
  }
  async function send(op,values={}) {
    if(busy) return;
    busy=main.inert=profile.disabled=refresh.disabled=true;
    status('');
    try {
      const actor=actors.find(a=>a.id===profile.value),key=crypto.randomUUID();
      const headers={'X-Demo-Actor':actor.id};
      let body;
      if(op) {
        const input={shiftId,device:row.device,org:model.org,site:row.site,op,version:row.version,
          staffVersion:model.owner.version,...values};
        Object.assign(headers,{'Content-Type':'application/json','Idempotency-Key':key});
        if(op==='request'||op==='activate')
          Object.assign(headers,await appProof(shiftId,{...actor,site:row.site,device:row.device},input,key));
        body=JSON.stringify(input);
      }
      const res=await fetch('/api/preview/operations/devices',{method:op?'POST':'GET',headers,body,
        signal:AbortSignal.any([life.signal,AbortSignal.timeout(8000)])});
      const data=await res.json();
      if(!res.ok) throw new Error(data.code);
      if(data.shiftId!==shiftId || data.org!==actor.org || data.actor!==actor.id || (op && !data.receipt))
        throw new Error('SHIFT_CHANGED');
      if(!root.isConnected) return;
      storageStatus?.(root,op?(data.replay?'Recovered':'Saved'):'local demo',data.receipt?.requestId);
      model=data;
      draw();
      if(op) status(messages[op]);
    } catch(error) {
      if(!root.isConnected) return;
      storageStatus?.(root,op?'Unconfirmed':'Unavailable');
      status(errors[error.message]??'Unable to confirm. Refresh and check device history before retrying.',true);
      if(error.message!=='ATTESTATION') main.replaceChildren();
    } finally {
      busy=main.inert=profile.disabled=refresh.disabled=false;
    }
  }
  profile.onchange=refresh.onclick=()=>send();
  main.onclick=e=>{
    const btn=e.target.closest('button');
    if(!btn || busy) return;
    status('');
    const {index,op}=btn.dataset;
    if(index!==undefined) {selected=model.rows[index].device;draw();return;}
    if(op==='request') return send(op,{attestation:find('#dv-check').value});
    if(op==='approve') return send(op,{guardian:find('#dv-guardian').value,days:Number(find('#dv-days').value)});
    if(op==='activate') return send(op,{challenge:row.challenge});
    if(op==='cancel') return draw();
    if(!['lost','reject','revoke'].includes(op)) return;
    const controls=find('#dv-controls');
    controls.innerHTML=`<form><h3>${verbs[op]}</h3><p>${op==='reject'?'The guard will need to submit another request.':
      storageStatus?'Uploads stop immediately and stay blocked after a restart.':'Uploads stop immediately for the rest of this demo shift.'}</p>
      <label>Demo reason<input required maxlength="120" pattern=".*\\S.*" autocomplete="off"></label>
      <div class="dv-actions"><button type="submit" class="dv-danger">${op==='lost'?'Confirm loss':op==='reject'?'Confirm rejection':'Confirm revocation'}</button>
      <button type="button" data-op="cancel">Cancel</button></div></form>`;
    controls.querySelector('input').focus();
    controls.querySelector('form').onsubmit=event=>{
      event.preventDefault();
      send(op,{reason:controls.querySelector('input').value.trim()});
    };
  };
  send();
  return ()=>life.abort();
}
