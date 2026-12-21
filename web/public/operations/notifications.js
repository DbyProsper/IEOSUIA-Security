// SEC-042 · Only the same-origin training endpoint is used.
const api='/api/preview/operations/notifications';
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const money=cents=>'R'+(cents/100).toFixed(2);
const clock=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Johannesburg',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',second:'2-digit'});
const stamp=at=>clock.format(new Date(at));
const state={PREPARED:'Prepared',APPROVED:'Approved',SENT:'Sent',FAILED:'Failed',RECEIPT_CONFIRMED:'Receipt confirmed'};
const errors={NO_CONSENT:'This recipient has opted out of this channel.',LOW_CREDIT:'Insufficient demo credit. Try push instead.',
  CONSENT_CHANGED:'Consent changed. Refresh and review before preparing a new message.',
  CONFIRMATION_MISSING:'No matching confirmation found. Refresh and check delivery history before trying again.',
  INVALID_RECIPIENT:'This demo destination is invalid.',QUOTA_EXCEEDED:'The demo quota has been used up.',
  STALE_REQUEST:'This record changed. Refresh to review the latest state.',KEY_CONFLICT:'The command changed. Check delivery history.',
  TEMPLATE_PENDING:'A company admin must approve this template first.',PREVIEW_FULL:'The preview has reached its storage limit.',
  CONTRACT_UNAVAILABLE:'The demo provider contract is unavailable.',UNAVAILABLE:'This action is unavailable for this profile.'};
const pending=new Map();
const storageKey=id=>'sec042.pending.'+id;
function savePending(id,record) {
  if(record) pending.set(id,record);
  else pending.delete(id);
  try {
    if(record) sessionStorage.setItem(storageKey(id),JSON.stringify(record));
    else sessionStorage.removeItem(storageKey(id));
  } catch { /* In-memory recovery still works when tab storage is unavailable. */ }
}
function restorePending(id,shiftId,persistent) {
  try {
    const saved=JSON.parse(sessionStorage.getItem(storageKey(id)));
    if((persistent || saved?.shiftId===shiftId) && typeof saved?.key==='string') pending.set(id,saved);
  } catch { /* No stored confirmation. */ }
  if(!persistent && pending.get(id)?.shiftId!==shiftId) savePending(id,null);
}

function consentPanel(person,channel,admin) {
  if(!person.valid || !person.consentVersions) return '';
  const changes=person.changes;
  const label=c=>c==='sms'?'SMS':'Push';
  const status=on=>on?'Opted in':'Opted out';
  return `<section class="nt-consent">
    <div class="nt-row"><div><h2>Recipient consent</h2><p>${esc(person.name)} · ${esc(person.siteName)}</p></div>
      <div class="nt-row">${['sms','push'].map(c=>`<span class="nt-tag ${person[c]?'':'nt-warn'}">${label(c)} · ${status(person[c])} · v${person.consentVersions[c]}</span>`).join('')}</div>
    </div>
    <div class="nt-row"><div><p>${admin?'Simulate the guard’s choice. Changing consent blocks older retries and queued messages on that channel.':'Use a company admin profile to simulate the guard’s choice.'}</p>
      <details><summary>Consent history · ${changes.length} change${changes.length===1?'':'s'}</summary>
        <ol>${changes.slice().reverse().map(e=>`<li><b>${label(e.channel)} v${e.version}</b> · ${status(e.before)} → ${status(e.enabled)} · ${stamp(e.at)} SAST
          <small>Simulated by ${esc(e.by)} · Request ${esc(e.requestId)}</small></li>`).join('')}
          <li>Demo starting choices · ${['sms','push'].map(c=>label(c)+' v1 · '+status(changes.find(e=>e.channel===c)?.before??person[c])).join(' · ')}</li>
        </ol>
      </details></div>
      ${admin?`<button id="nt-consent">Simulate ${label(channel)} opt-${person[channel]?'out':'in'}</button>`:''}
    </div></section>`;
}

function historyItem(r,m) {
  const max=m.maxAttempts;
  const sent=r.state==='SENT',failed=r.state==='FAILED';
  const person=m.recipients.find(p=>p.id===r.recipient);
  const template=m.templates.find(t=>t.id===r.templateId);
  const changed=person?.consentVersions?.[r.channel]!==r.consentVersion;
  const blocked=!person?.valid || !person[r.channel] || !template?.approved ||
    r.templateVersion!==template.version || !m.quota || m.credit<r.fee;
  const action=sent?'<button data-confirm="'+esc(r.id)+'">Simulate receipt</button>':
    failed?(r.attempts>=max?'Retry limit reached':changed?'<p class="nt-warning">Consent changed. This attempt cannot be retried.</p>':blocked?'Retry unavailable':
      '<button data-retry="'+esc(r.id)+'">Retry simulation · '+money(r.fee)+'</button>'):'';
  return '<article class="nt-job"><div class="nt-row"><div><strong>'+esc(r.title)+' · '+r.channel.toUpperCase()+'</strong>'+
    '<p>'+esc(r.name)+' · '+esc(r.siteName)+' · '+esc(r.id)+'</p></div>'+
    '<span class="nt-tag '+(failed?'nt-warn':'')+'">'+state[r.state]+'</span></div>'+
    '<div class="nt-row"><p>'+stamp(r.events.at(-1).at)+' SAST · '+
    (r.outboxAttempts?r.outboxAttempts+' outbox attempt'+(r.outboxAttempts===1?'':'s'):r.attempts+' of '+max+' attempts')+
    ' · '+money(r.charged)+' charged'+
    (failed?' · Provider unavailable':'')+'</p>'+action+'</div>'+
    '<details><summary>'+(r.outboxAttempts?'Delivery events':'Attempt history')+'</summary><p>'+esc(r.message)+'</p>'+
    (r.outboxAttempts?'<a href="#outbox">View attempts in Outbox →</a>':'')+'<ol>'+
    r.events.map(e=>'<li><b>'+state[e.state]+'</b> · '+esc(e.by)+' · '+stamp(e.at)+' SAST'+
      (e.templateVersion?' · Template v'+e.templateVersion:'')+
      (e.attempt?' · Attempt '+e.attempt+' · Consent checked'+(e.consentVersion?' v'+e.consentVersion:'')+' · '+money(e.charged):'')+
      (e.reason?' · '+esc(e.reason):'')+
      (e.providerRef?' · '+esc(e.providerRef):'')+'<small>Request '+esc(e.requestId)+'</small></li>').join('')+
    '</ol></details></article>';
}

export function mountNotifications(root,actors,initial,remember=()=>{},storageStatus) {
  if(!document.querySelector('#notifications-style')) {
    const link=document.createElement('link');
    link.rel='stylesheet';
    link.id='notifications-style';
    link.href=new URL('./notifications.css',import.meta.url);
    document.head.append(link);
  }
  const $=q=>root.querySelector(q);
  root.innerHTML='<div class="nt-row nt-top"><label>Demo profile<select id="nt-actor">'+actors.map(a=>
    '<option value="'+esc(a.id)+'">'+esc(a.label)+'</option>').join('')+'</select></label>'+
    '<button id="nt-refresh">Refresh</button><a href="#outbox">Schedule in Outbox →</a><span class="nt-tag">Simulation only · Live delivery blocked</span></div>'+
    '<div class="nt-feedback"><p role="status" tabindex="-1"></p><button id="nt-recover" hidden>Recover confirmation</button></div>'+
    '<div id="nt-work"></div>';
  const actor=$('#nt-actor'),refresh=$('#nt-refresh'),notice=$('[role=status]'),recover=$('#nt-recover'),work=$('#nt-work');
  let controller,model,choice={};
  if(actors.some(a=>a.id===initial)) actor.value=initial;
  function message(text,focus=false,warning=false) {
    notice.parentElement.classList.toggle('nt-warn',warning);
    notice.textContent=text;
    if(focus) notice.focus();
  }
  function draw() {
    const m=model;
    const t=m.templates.find(x=>x.id===choice.template)??m.templates[0];
    const person=m.recipients.find(x=>x.id===choice.person)??m.recipients[0];
    if(!t || !person) {
      work.textContent='No templates or recipients assigned to this profile.';
      return;
    }
    const channel=choice.channel??'sms',fee=m.rates[channel],sms=channel==='sms';
    const blocked=!t.approved?'TEMPLATE_PENDING':!person.valid?'INVALID_RECIPIENT':!person[channel]?'NO_CONSENT':
      !m.quota?'QUOTA_EXCEEDED':m.credit<fee?'LOW_CREDIT':null;
    const options=(list,selected,label)=>list.map(x=>'<option value="'+esc(x.id)+'"'+(x===selected?' selected':'')+'>'+esc(label(x))+'</option>').join('');
    const balance=m.credit-fee;
    const review=!t.approved && m.admin;
    const active=m.history.filter(r=>r.state==='SENT').length;
    work.innerHTML='<div class="nt-grid"><section><h2>New notification</h2>'+
      '<div class="nt-switch" role="group" aria-label="Delivery channel">'+
      '<button id="nt-sms" aria-pressed="'+sms+'">SMS</button><button id="nt-push" aria-pressed="'+!sms+'">Push</button></div>'+
      '<label>Template<select id="nt-template">'+options(m.templates,t,x=>x.name+(x.approved?'':' · Draft'))+'</select></label>'+
      '<label>Recipient<select id="nt-person">'+options(m.recipients,person,x=>x.name+' · '+x.siteName)+'</select></label>'+
      '<p class="nt-check">'+(!person.valid?'Invalid destination':person[channel]?'✓ Opted in to '+(sms?'SMS':'push'):'Opted out of '+(sms?'SMS':'push'))+'</p>'+
      '<label>Simulated provider response<select id="nt-outcome"><option value="normal">Accept message</option>'+
      '<option value="outage">Provider outage</option><option value="lost">Lose confirmation after acceptance</option></select></label>'+
      '<p>Applies to new attempts and retries. No real messages or fees.</p></section>'+
      '<section><div class="nt-row"><h2>Message preview</h2><span class="nt-tag '+(t.approved?'':'nt-warn')+'">'+
      (t.approved?'Approved':'Draft')+' · v'+t.version+'</span></div>'+
      '<div class="nt-message"><b>IEOSUIA Security · '+(sms?'SMS':'Push')+'</b><div>'+esc(t.body.replace('{site}',person.siteName))+'</div></div>'+
      (t.approval?'<p>Approved by '+esc(t.approval.by)+' · '+stamp(t.approval.at)+' SAST</p>':'')+
      '<dl><dt>Demo credit</dt><dd>'+money(m.credit)+'</dd><dt>Fee for one recipient</dt><dd>'+money(fee)+'</dd>'+
      '<dt>Balance after acceptance</dt><dd>'+(balance<0?'Insufficient credit':money(balance))+'</dd>'+
      '<dt>Company quota remaining</dt><dd>'+m.quota+' messages</dd></dl>'+
      (blocked?'<p class="nt-warning" id="nt-reason" role="alert">'+errors[blocked]+'</p>':'')+
      '<button class="nt-primary" id="nt-action" '+(blocked?'aria-describedby="nt-reason" ':'')+(blocked && !review?'disabled':'')+'>'+
      (review?'Approve demo template':'Simulate '+(sms?'SMS':'push'))+'</button></section></div>'+
      consentPanel(person,channel,m.admin)+
      '<section class="nt-history"><div class="nt-row"><h2 tabindex="-1">Delivery history</h2><p>'+active+' awaiting receipt · '+m.history.length+' total</p></div>'+
      (m.history.length?m.history.map(r=>historyItem(r,m)).join(''):'<p class="nt-empty">No notifications yet. Simulate a message to see its attempts and receipt here.</p>')+'</section>';
    $('#nt-outcome').value=choice.outcome??'normal';
    const change=(key,value,selector)=>{
      choice[key]=value;
      draw();
      $(selector).focus();
      message('');
    };
    for(const k of ['sms','push']) $('#nt-'+k).onclick=()=>change('channel',k,'#nt-'+k);
    for(const k of ['template','person']) $('#nt-'+k).onchange=e=>change(k,e.target.value,'#nt-'+k);
    $('#nt-outcome').onchange=e=>{choice.outcome=e.target.value;};
    if($('#nt-consent')) $('#nt-consent').onclick=()=>command({op:'consent',id:person.id,channel,
      version:person.consentVersions[channel],enabled:!person[channel]});
    $('#nt-action').onclick=()=>command(review?{op:'approve',id:t.id,version:t.version}:
      {op:'send',id:t.id,version:t.version,recipient:person.id,channel,consentVersion:person.consentVersions?.[channel],outcome:$('#nt-outcome').value});
    for(const button of work.querySelectorAll('[data-retry],[data-confirm]')) {
      button.onclick=()=>{
        const id=button.dataset.retry??button.dataset.confirm;
        const row=m.history.find(x=>x.id===id);
        command({id,version:row.version,...(button.dataset.retry?{op:'retry',outcome:$('#nt-outcome').value}:{op:'confirm'})});
      };
    }
  }

  function command(input) {
    if(pending.has(actor.value) || work.inert) return;
    savePending(actor.value,{key:crypto.randomUUID(),shiftId:model.shiftId});
    load('write',input);
  }
  async function load(mode='read',input) {
    controller?.abort();
    controller=new AbortController();
    const {signal}=controller;
    const id=actor.value,request=mode==='read'?null:pending.get(id),write=mode==='write';
    remember(id);
    const active=()=>!signal.aborted && root.isConnected && actor.value===id;
    work.inert=true;
    storageStatus?.(root,write?'Saving…':request?'Recovering…':'Loading…');
    recover.hidden=true;
    refresh.disabled=actor.disabled=!!request;
    message(write?'Recording demo action…':request?'Looking up the original result…':'Checking profile and delivery history…');
    if(!request) work.replaceChildren();
    const headers={'X-Demo-Actor':id};
    if(write) Object.assign(headers,{'Idempotency-Key':request.key,'Content-Type':'application/json'});
    else if(request) headers['X-Demo-Confirmation']=request.key;
    try {
      const res=await fetch(api,{method:write?'POST':'GET',headers,body:write?JSON.stringify({...input,shiftId:request.shiftId}):undefined,signal,cache:'no-store'});
      const data=await res.json();
      if(!active()) return;
      if(!res.ok) {
        if(request && res.status<500) savePending(id,null);
        throw new Error(data.code);
      }
      if(data.actor!==id || data.provider!=='BLOCKED_EXTERNAL' || (request && !data.receipt)) throw new Error();
      if(data.contract!=='mock-v1') throw new Error('CONTRACT_UNAVAILABLE');
      if(request) {
        const r=data.receipt;
        const evidence=r.channel?data.recipients.find(person=>person.id===r.id)?.changes:
          r.state==='APPROVED'?[data.templates.find(t=>t.id===r.id)?.approval]:
          data.history.find(row=>row.id===r.id)?.events;
        if(!r.requestId || !evidence?.some(event=>event?.requestId===r.requestId && event.actor===id))
          throw new Error();
        savePending(id,null);
      }
      else restorePending(id,data.shiftId,!!storageStatus);
      storageStatus?.(root,data.receipt?(data.replay?"Recovered":"Saved"):pending.has(id)?"Unconfirmed":"Ready",data.receipt?.requestId);
      model=data;
      draw();
      const r=data.receipt;
      if(pending.has(id)) message('An earlier action needs confirmation. Recover it before continuing.',true,true);
      else if(r) {
        choice.outcome='normal';
        $('#nt-outcome').value='normal';
        const info=r.channel?`${r.channel==='sms'?'SMS':'Push'} ${r.state==='OPTED_IN'?'opt-in':'opt-out'} recorded · v${r.version}`:
          r.state==='APPROVED'?'Template approved. Review the preview before simulating.':
          r.state==='FAILED'?'Provider outage. No charge. Retry from delivery history.':
          r.state==='SENT'?'Accepted by the simulator. Record a receipt in delivery history.':'Delivery receipt recorded.';
        message((data.replay?'Recovered the original result. No duplicate charge. ':'')+info+' · '+r.id,true,r.state==='FAILED');
      } else message('');
    } catch(err) {
      if(!active()) return;
      work.replaceChildren();
      storageStatus?.(root,pending.has(id)?'Unconfirmed':'Unavailable');
      message(pending.has(id)?'Confirmation unavailable. Recover the same request to avoid a duplicate.':
        (errors[err.message]??'Could not load notifications. Check the local connection and refresh.'),true,true);
    } finally {
      if(active()) {
        refresh.disabled=actor.disabled=false;
        work.inert=pending.has(id);
        recover.hidden=!work.inert;
      }
    }
  }
  actor.onchange=()=>{choice={};load();};
  refresh.onclick=()=>load();
  recover.onclick=()=>load('recover');
  load();
  return ()=>controller?.abort();
}
