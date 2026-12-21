// SEC-043. Show only synthetic credential references, never signed payloads.
const endpoint = '/api/preview/operations/qr-adapter';
const esc = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const date = new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Johannesburg',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',second:'2-digit'});
const stamp = at => date.format(at)+' SAST';
const short = id => esc(id.slice(0,11).toUpperCase());
const states = {CANDIDATE:'Candidate',VERIFIED:'Verified',ACTIVE:'Active',REVOKED:'Revoked'};
const samples = {current:'Current credential',copy:'Copied badge',unknown:'Unknown credential',signature:'Invalid signature',
  expired:'Expired credential',route:'Different route',company:'Different company',offline:'Stale offline validator',outage:'Provider outage'};
const results = {VALID:'Credential valid',UNKNOWN:'Unknown credential',REVOKED:'Credential revoked',EXPIRED:'Outside validity period',
  INACTIVE:'Credential inactive',BAD_SIGNATURE:'Signature invalid',MISMATCH:'Assignment mismatch',REPLAY:'Copied or repeated proof',
  STALE_VALIDATOR:'Offline data too old',UNAVAILABLE:'Provider unavailable'};
const messages = {seed:'Demo credential ready',issue:'Candidate issued',verify:'Signature verified',activate:'Credential activated',revoke:'Credential revoked',scan:'Credential checked'};
const errors = {REFRESH:'The checkpoint or shift changed. Refresh to continue.',UNAVAILABLE:'This action is unavailable for the selected profile.',
  CONTRACT_UNAVAILABLE:'The mock provider is unavailable.',PREVIEW_FULL:'This preview reached its record limit.',
  KEY_CONFLICT:'The original request changed. Check the history.'};
const options = (rows,value,label) => rows.map(r=>'<option value="'+esc(r.id)+'"'+(r.id===value?' selected':'')+'>'+esc(label(r))+'</option>').join('');
const number = p => String(p.number).padStart(2,'0');
const pending = new Map();
const icon = '<svg aria-hidden="true" width="32" height="32" fill="none" viewBox="0 0 32 32" stroke="currentColor" stroke-width="2"><path d="M2 10V3h7m14 0h7v7m0 12v7h-7M9 29H2v-7M7 8h6v6H7zm12 0h6v6h-6zM7 19h6v6H7zm12 0h3v3h4m-7 0v4m4-1h3"/></svg>';

function title(e) {
  return e.outcome && e.outcome!=='VALID' ? 'Rejected · '+results[e.outcome] :
    e.op==='scan' ? 'Credential valid' : messages[e.op];
}
function history(p) {
  return '<section class="qr-history"><div class="qr-line"><h2>Checkpoint history</h2><span>'+p.events.length+
    (p.events.length===1?' event':' events')+'</span></div>'+
    (p.events.map(e=>'<details><summary><span class="qr-result '+(e.outcome && e.outcome!=='VALID'?'qr-denied':'')+'">'+title(e)+
      '</span> <span>'+short(e.id)+' · '+esc(e.by)+'</span> <time>'+stamp(e.at)+'</time></summary>'+
      '<p>'+[e.sample?samples[e.sample]:null,e.reason,e.device,e.before && e.before!==e.after?states[e.before]+' → '+states[e.after]:states[e.after]]
        .filter(Boolean).map(esc).join(' · ')+'</p><small>Credential '+esc(e.id)+'</small>'+
      (e.shiftId?'<small>Shift '+esc(e.shiftId)+'</small>':'')+'<small>Request '+esc(e.requestId)+'</small></details>').join('') ||
      '<p>No activity for this profile at this checkpoint.</p>')+'</section>';
}
function credential(p,r) {
  const state = !r?'Unissued':r.state==='REVOKED'?'Revoked':r.expired?'Expired':states[r.state];
  return '<section class="qr-card"><div class="qr-line">'+icon+'<span class="qr-state '+(state==='Active'?'qr-live':'')+'">'+state+'</span></div>'+
    '<p>'+esc(p.site)+' · '+esc(p.route)+'</p><h2>Checkpoint '+number(p)+'</h2>'+
    '<dl><dt>Credential</dt><dd>'+(r?short(r.id):'—')+'</dd><dt>Issued</dt><dd>'+(r?stamp(r.issued):'—')+
    '</dd><dt>Expires</dt><dd>'+(r?stamp(r.expires):'—')+'</dd></dl></section>';
}
function management(r,revoke,reasons,guard) {
  const heading = '<h2>Manage credential</h2>';
  if (revoke) return '<h2>Revoke '+short(r.id)+'?</h2><p>This immediately blocks verification. Issue a new credential to replace it.</p>'+
    '<label>Reason<select id="qr-reason">'+reasons.map(reason=>'<option>'+esc(reason)+'</option>').join('')+'</select></label>'+
    '<div class="qr-buttons"><button id="qr-cancel">Cancel</button><button class="qr-danger" data-op="revoke">Confirm revocation</button></div>';
  if (!r || r.state==='REVOKED') return heading+'<p>Issue a signed demo candidate for this checkpoint. Verify it before activation. It expires eight hours after issuance.</p>'+
    '<button class="qr-primary" data-op="issue">'+(r?'Issue replacement':'Issue credential')+'</button>';
  const next = {CANDIDATE:['verify','Verify candidate'],VERIFIED:['activate','Activate credential']}[r.state];
  const help = r.expired?'This credential has expired. Revoke it before issuing a replacement.':
    r.state==='CANDIDATE'?'Check the signature, validity period and checkpoint binding.':
    r.state==='VERIFIED'?'The candidate passed verification. Activate it to allow simulated checks.':
    guard?'Switch to '+esc(guard)+' to check this credential.':'This route has no assigned demo guard.';
  return heading+'<ol>'+['CANDIDATE','VERIFIED','ACTIVE'].map((s,i)=>'<li'+(r.state===s?' aria-current="step"':'')+'>'+(i+1)+' · '+states[s]+'</li>').join('')+
    '</ol><p>'+help+'</p><div class="qr-buttons">'+(next && !r.expired?'<button class="qr-primary" data-op="'+next[0]+'">'+next[1]+'</button>':'')+
    '<button id="qr-revoke">Revoke credential</button></div>';
}
function scanner(p,r,m) {
  return '<h2>Check credential</h2><p>'+esc(m.device)+' · Current demo shift</p>'+
    (!r?'<p>No credential issued for this checkpoint.</p>':
      (p.rows.length>1?'<label>Credential<select id="qr-row">'+options(p.rows,r.id,x=>short(x.id)+' · '+states[x.state])+'</select></label>':'')+
      '<label>Scan sample<select id="qr-sample">'+m.samples.map(s=>'<option value="'+s+'">'+samples[s]+'</option>').join('')+'</select></label>'+
      '<button class="qr-primary" data-op="scan">Simulate scan</button>');
}

export function mountQr(root,actors,storageStatus) {
  if (!document.querySelector('#qr-style')) {
    const style=document.createElement('link');
    style.id='qr-style';
    style.rel='stylesheet';
    style.href=new URL('./qr.css',import.meta.url);
    document.head.append(style);
  }
  root.innerHTML='<div class="qr-line qr-top"><label>Demo profile<select id="qr-actor">'+options(actors,null,x=>x.label)+'</select></label>'+
    '<button id="qr-refresh">Refresh</button><span>Mock QR provider · Live verification blocked</span></div>'+
    '<div class="qr-status"><p role="status" tabindex="-1"></p><button id="qr-recover" hidden>Recover result</button></div>'+
    '<div id="qr-work"></div>';
  const $ = q=>root.querySelector(q);
  const actor=$('#qr-actor'), work=$('#qr-work'), refresh=$('#qr-refresh'), recover=$('#qr-recover'), notice=$('[role=status]');
  let model,point,selected,controller;
  function status(text='',warning=false) {
    notice.textContent=text;
    notice.classList.toggle('qr-error',warning);
    if (text) notice.focus();
  }
  function draw(revoke=false) {
    const m=model;
    const p=m.points.find(x=>x.id===point) ?? m.points.find(x=>x.rows.length) ?? m.points[0];
    if (!p) {work.textContent='No checkpoints assigned.';return;}
    point=p.id;
    const r=(!m.admin && p.rows.find(x=>x.id===selected)) || p.rows[0];
    const route=m.points.filter(x=>x.routeId===p.routeId);
    const ready=route.filter(x=>x.readiness==='VALID').length;
    work.innerHTML='<label>Route and checkpoint<select id="qr-point">'+options(m.points,point,x=>x.route+' · '+number(x)+' · '+
      (!x.rows.length?'Unissued':x.rows[0].state!=='REVOKED' && x.rows[0].expired?'Expired':states[x.rows[0].state]))+'</select></label>'+
      (p.routeId?`<section class="qr-route"><div class="qr-line"><h2>${esc(p.route)} · ${ready} of ${route.length} ready</h2>
        <small>Credentials checked ${stamp(m.checkedAt)}</small></div>
        <div class="qr-strip">${route.map(x=>`<button data-point="${esc(x.id)}" aria-pressed="${x===p}">${number(x)} · ${x.readiness==='VALID'?'Ready':states[x.readiness]??results[x.readiness]??'Unissued'}</button>`).join('')}</div></section>`:'')+
      '<div class="qr-grid">'+credential(p,r)+'<section class="qr-actions">'+
      (m.admin?management(r,revoke,m.reasons,p.guard):scanner(p,r,m))+'</section></div>'+
      '<p class="qr-note">A QR check cannot prove presence. Simulated checks leave patrol progress unchanged.</p>'+history(p);
    $('#qr-point').onchange=e=>{point=e.target.value;selected=null;status();draw();$('#qr-point').focus();};
    for(const b of work.querySelectorAll('[data-point]')) b.onclick=()=>{
      point=b.dataset.point;selected=null;status();draw();$('[data-point][aria-pressed=true]').focus();
    };
    if ($('#qr-row')) $('#qr-row').onchange=e=>{selected=e.target.value;status();draw();$('#qr-row').focus();};
    if ($('#qr-sample')) $('#qr-sample').onchange=()=>status();
    if ($('#qr-revoke')) $('#qr-revoke').onclick=()=>{status();draw(true);$('#qr-reason').focus();};
    if ($('#qr-cancel')) $('#qr-cancel').onclick=()=>{draw();$('#qr-revoke').focus();};
    const action=$('[data-op]');
    if (action) action.onclick=()=>{
      if (pending.has(actor.value) || work.inert) return;
      const op=action.dataset.op;
      const input={op,point,version:p.version,shiftId:m.shiftId};
      if (op!=='issue') input.id=r.id;
      if (op==='scan') input.sample=$('#qr-sample').value;
      if (op==='revoke') input.reason=$('#qr-reason').value;
      pending.set(actor.value,{key:crypto.randomUUID(),input});
      load(true);
    };
  }

  async function load(write=false) {
    controller?.abort();
    controller=new AbortController();
    const {signal}=controller;
    const id=actor.value, request=write?pending.get(id):null;
    const active=()=>!signal.aborted && root.isConnected && id===actor.value;
    refresh.disabled=actor.disabled=!!request;
    recover.hidden=true;
    work.inert=true;
    storageStatus?.(root,request?'Saving…':'Loading…');
    status();
    if (!request) work.textContent='Loading checkpoints…';
    try {
      const headers={'X-Demo-Actor':id};
      if (request) Object.assign(headers,{'Idempotency-Key':request.key,'Content-Type':'application/json'});
      const res=await fetch(endpoint,{headers,signal,method:request?'POST':'GET',body:request?JSON.stringify(request.input):undefined});
      const data=await res.json();
      if (!active()) return;
      if (!res.ok) {
        if (res.status<500) pending.delete(id);
        throw new Error(data.code);
      }
      if (data.actor!==id || data.provider!=='BLOCKED_EXTERNAL' || data.contract!=='mock-v1' || (request && !data.receipt)) throw new Error();
      const e=data.receipt;
      if(request && (e.actor!==id || e.op!==request.input.op || e.point!==request.input.point ||
        e.shiftId!==request.input.shiftId || (request.input.id && e.id!==request.input.id) ||
        !data.points.some(p=>p.id===e.point && p.events.some(event=>event.requestId===e.requestId &&
          event.id===e.id && event.outcome===e.outcome && event.after===e.after)))) throw new Error();
      model=data;
      storageStatus?.(root,e?(data.replay?'Recovered':'Saved'):'Ready',e?.requestId);
      if (e) {
        point=e.point;
        selected=e.id;
        pending.delete(id);
      } else if (pending.has(id) && pending.get(id).input.shiftId!==data.shiftId) pending.delete(id);
      draw();
      if (e?.sample && $('#qr-sample')) $('#qr-sample').value=e.sample;
      if (pending.has(id)) status('Recover the previous result before continuing.',true);
      else if (e) status((data.replay?'Historical result only · ':'')+title(e)+' · '+short(e.id)+' · '+stamp(e.at),data.replay || (!!e.outcome && e.outcome!=='VALID'));
    } catch (error) {
      if (!active()) return;
      storageStatus?.(root,pending.has(id)?'Unconfirmed':'Unavailable');
      work.replaceChildren();
      status(errors[error.message]??(pending.has(id)?'Result unavailable. Recover the same request.':'Cannot load credentials. Refresh to try again.'),true);
    } finally {
      if (active()) {
        work.inert=pending.has(id);
        recover.hidden=!work.inert;
        actor.disabled=refresh.disabled=false;
      }
    }
  }
  actor.onchange=()=>{selected=null;load();};
  refresh.onclick=()=>load();
  recover.onclick=()=>load(true);
  load();
  return ()=>controller?.abort();
}
