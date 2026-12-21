// SEC-006. The server owns the clock and runs due jobs without browser input.
const api='/api/preview/operations/outbox';
const pending=new Map();
const time=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Johannesburg',hour:'2-digit',minute:'2-digit',second:'2-digit'});
const money=c=>'R'+(c/100).toFixed(2);
const scenarios={transient:'First attempt fails',normal:'Accept on first attempt',outage:'Persistent outage',
  interrupt:'Worker stops after acceptance',invalid:'Invalid queued message'};
const labels={PENDING:'Scheduled',RETRY:'Retrying',CLAIMED:'Processing',DEAD_LETTER:'Dead letter',SUCCEEDED:'Succeeded'};
const reasons={
  SCHEDULED:'Scheduled',APPROVED_REPLAY:'Replay approved after simulated recovery',CLAIM:'Worker claimed job',
  OUTAGE:'Provider unavailable',EXHAUSTED:'Provider unavailable after three attempts',EXPIRED:'Delivery window expired',
  INVALID_JOB:'Invalid queued message',ACCESS_CHANGED:'Access changed',SOURCE_CHANGED:'Template or recipient changed',
  INTERRUPTED:'Worker stopped after acceptance',RECOVERED:'Acceptance recovered without resending',ACCEPTED:'Simulator accepted the message',
  LOW_CREDIT:'Insufficient demo credit. Try push.',QUOTA_EXCEEDED:'No demo quota remaining.',INVALID_RECIPIENT:'Invalid destination.',
  NO_CONSENT:'Recipient opted out of this channel.',PREVIEW_FULL:'Preview capacity reached.',
  CONSENT_CHANGED:'Consent changed. Review the current choice before scheduling a new message.',
  STALE:'Record changed. Refresh to review.',UNAVAILABLE:'Unavailable for this profile.',SHIFT_CHANGED:'Preview restarted. Reload the page.',
  REPLAY_BLOCKED:'Replay is unavailable. Refresh to review.',CONTRACT_UNAVAILABLE:'Simulation unavailable.',
  TEMPLATE_PENDING:'Template approval required.',KEY_CONFLICT:'Request key already used. Check job history.'
};
const filters={all:'All jobs',queue:'In queue',DEAD_LETTER:'Dead letters',SUCCEEDED:'Succeeded'};
const matches=(j,k)=>k==='all' || (k==='queue'?j.due!==null:j.state===k);

export function mountOutbox(root,actors,esc,initial,remember,storageStatus) {
  if(!document.querySelector('#outbox-style')) {
    const link=document.createElement('link');
    link.id='outbox-style';
    link.rel='stylesheet';
    link.href=new URL('./outbox.css',import.meta.url);
    document.head.append(link);
  }
  const $=s=>root.querySelector(s);
  const options=(list,label)=>list.map(v=>`<option value="${esc(v.id)}">${esc(label(v))}</option>`).join('');
  root.innerHTML=`<div class="ox-tools">
    <label>Demo profile<select id="ox-actor">${options(actors,a=>a.label)}</select></label>
    <button id="ox-refresh">Refresh</button><span>Local simulation · No live delivery</span></div>
    <div class="ox-alert"><p role="status" tabindex="-1"></p><button id="ox-recover" hidden>Recover result</button></div>
    <div class="ox-layout" hidden>
      <form><h2>Schedule notification</h2>
        <label>Template<select id="ox-template"></select></label>
        <label>Recipient<select id="ox-person"></select></label>
        <div class="ox-pair"><label>Channel<select id="ox-channel"><option value="sms">SMS</option><option value="push">Push</option></select></label>
          <label>Start in<select id="ox-delay"></select></label></div>
        <label>Simulation<select id="ox-scenario">${Object.entries(scenarios).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select></label>
        <p class="ox-help"></p><p class="ox-text"></p>
        <button class="ox-main" type="submit">Schedule demo</button><small class="ox-budget"></small>
      </form>
      <section class="ox-monitor"><div class="ox-head"><h2>Job monitor</h2><a href="#notifications">Delivery history →</a></div>
        <div class="ox-tabs" role="group" aria-label="Job filters">${Object.entries(filters).map(([k,v])=>
          `<button data-filter="${k}">${v} <b>0</b></button>`).join('')}</div>
        <div class="ox-jobs"></div>
        <small>Times in SAST · Jobs expire after 5 minutes · ${storageStatus?'Queue saved locally':'Restart clears the queue'}</small>
      </section></div>`;
  const actor=$('#ox-actor'),panel=$('.ox-layout'),refresh=$('#ox-refresh'),recover=$('#ox-recover');
  const form=$('form'),template=$('#ox-template'),person=$('#ox-person'),channel=$('#ox-channel');
  const delay=$('#ox-delay'),scenario=$('#ox-scenario'),submit=$('.ox-main'),notice=$('[role=status]');
  const list=$('.ox-jobs'),tabs=root.querySelectorAll('[data-filter]');
  if(actors.some(a=>a.id===initial)) actor.value=initial;
  let model,controller,timer,filter='all',signature,watch;
  function message(text,warn=false) {
    notice.textContent=text;
    notice.parentElement.classList.toggle('ox-warn',warn);
  }
  function preview() {
    const t=model.templates.find(v=>v.id===template.value),r=model.recipients.find(v=>v.id===person.value);
    const c=channel.value,fee=model.rates[c];
    const block=!t?'TEMPLATE_PENDING':!r?.valid?'INVALID_RECIPIENT':!r[c]?'NO_CONSENT':
      !model.quota?'QUOTA_EXCEEDED':model.credit<fee?'LOW_CREDIT':null;
    $('.ox-help').textContent=({normal:'One attempt when due.',transient:'Retries automatically after 4 seconds.',
      outage:'Retries after 4 and 8 seconds. An admin can then approve one replay.',
      interrupt:'Checks the saved receipt after 5 seconds.',invalid:'Stops before delivery and records a dead letter.'})[scenario.value];
    $('.ox-text').textContent=block?reasons[block]:t.body.replace('{site}',r.siteName);
    $('.ox-text').classList.toggle('ox-warn',!!block);
    submit.disabled=!!block;
    submit.textContent='Schedule demo '+(c==='sms'?'SMS':'push')+' · '+money(fee);
    $('.ox-budget').textContent=money(model.credit)+' demo credit · '+model.quota+' messages left';
  }
  function card(j,open) {
    const next=j.due===null?'':(j.state==='CLAIMED'?'Check receipt':'Next attempt')+' at '+time.format(j.due);
    return `<article>
      <div class="ox-head"><h3>${esc(j.title)} · ${j.channel.toUpperCase()}</h3><span class="ox-state ox-${j.state}">${labels[j.state]}</span></div>
      <p>${esc(j.name)} · ${esc(j.siteName)} · ${esc(j.id.slice(0,12))}</p>
      <p class="ox-result">${reasons[j.reason]}${next?' · '+next:''}</p>
      <details data-job="${j.id}" ${open?'open':''}><summary>Job history · ${j.attempts} attempt${j.attempts===1?'':'s'}</summary>
        <p>${esc(j.message)}</p>
        <small>Company ${j.org} · Template v${j.templateVersion}${j.consentVersion?' · Consent v'+j.consentVersion:''} · ${scenarios[j.scenario]}</small>
        <small>Event ${j.id}</small>${j.providerRef?`<small>Receipt ${esc(j.providerRef)}</small>`:''}
        <ol>${j.events.map(e=>`<li><b>${time.format(e.at)}</b> · ${reasons[e.reason]}${e.reason==='CLAIM'?' '+e.attempt:''}
          <small>${esc(e.by)} · Request ${e.requestId}</small></li>`).join('')}</ol>
      </details>
      ${j.canReplay?`<p>Simulate provider recovery and approve one more attempt before ${time.format(j.expires)}.</p>
        <button class="ox-replay" data-replay="${j.id}">Approve replay</button>`:
        j.reason==='EXHAUSTED'?`<small>${model.now>=j.expires?'Replay window expired.':reasons[j.replayBlock]??'A company admin can approve a replay.'}</small>`:''}
      </article>`;
  }
  function drawJobs(force=false) {
    const ids=JSON.stringify(model.jobs.map(j=>[j.id,j.version,j.canReplay,j.replayBlock,j.reason==='EXHAUSTED' && model.now>=j.expires]));
    if(!force && ids===signature) return;
    signature=ids;
    for(const tab of tabs) {
      const k=tab.dataset.filter;
      tab.setAttribute('aria-pressed',String(k===filter));
      tab.querySelector('b').textContent=model.jobs.filter(j=>matches(j,k)).length;
    }
    const opened=new Set([...list.querySelectorAll('details[open]')].map(d=>d.dataset.job));
    const focused=document.activeElement?.closest('details')?.dataset.job;
    const jobs=model.jobs.filter(j=>matches(j,filter));
    list.innerHTML=jobs.length?jobs.map(j=>card(j,opened.has(j.id))).join(''):`<div class="ox-empty">
      <svg viewBox="0 0 48 48" width="50" height="50" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
      <rect x="5" y="11" width="34" height="24" rx="4"/><path d="m6 14 16 12 16-12"/>
      <circle cx="35" cy="32" r="10" fill="white"/><path d="M35 26v6l4 2"/></svg>
      <h3>${filter==='all'?'Your outbox is empty':'No matching jobs'}</h3>
      <p>${filter==='all'?'Schedule a demo to follow each attempt here.':'Choose All jobs to see the full history.'}</p></div>`;
    if(focused) $(`[data-job="${focused}"] summary`)?.focus({preventScroll:true});
  }
  function draw(data) {
    if(!model || model.actor!==data.actor || model.shiftId!==data.shiftId) {
      filter='all';
      signature=null;
      channel.value='sms';
      scenario.value='transient';
      delay.innerHTML=data.delays.map(n=>`<option value="${n}">${n} seconds</option>`).join('');
      template.innerHTML=options(data.templates,t=>t.name);
      person.innerHTML=options(data.recipients,r=>r.name+' · '+r.siteName);
    } else if(JSON.stringify(model.templates)!==JSON.stringify(data.templates)) {
      const old=template.value;
      template.innerHTML=options(data.templates,t=>t.name);
      if(data.templates.some(t=>t.id===old)) template.value=old;
    }
    model=data;
    preview();
    drawJobs();
    panel.hidden=false;
  }
  function write(input) {
    if(panel.inert || pending.has(actor.value)) return;
    pending.set(actor.value,{key:crypto.randomUUID(),body:JSON.stringify({...input,shiftId:model.shiftId})});
    load('write');
  }
  async function load(mode='read') {
    clearTimeout(timer);
    controller?.abort();
    const {signal}=controller=new AbortController();
    const id=actor.value,request=mode==='write'?pending.get(id):null;
    const current=()=>!signal.aborted && root.isConnected && actor.value===id;
    remember(id);
    if(mode!=='poll') {
      watch=null;
      actor.disabled=refresh.disabled=!!request;
      panel.inert=true;
      recover.hidden=true;
      message(request?'Recording…':'Loading outbox…');
    }
    try {
      const res=await fetch(api,{signal,cache:'no-store',method:request?'POST':'GET',
        headers:{'X-Demo-Actor':id,...(request?{'Content-Type':'application/json','Idempotency-Key':request.key}:{})},
        body:request?.body});
      const data=await res.json();
      if(!current()) return;
      if(!res.ok) {
        if(request && res.status<500) pending.delete(id);
        throw new Error(data.code);
      }
      if(data.actor!==id || data.provider!=='BLOCKED_EXTERNAL' || (request && !data.receipt)) throw new Error();
      if(request || (!storageStatus && pending.has(id) && JSON.parse(pending.get(id).body).shiftId!==data.shiftId)) pending.delete(id);
      if(request) {filter='all';signature=null;}
      if(request || mode==='read') storageStatus?.(root,request?(data.replay?'Recovered':'Saved'):'local demo',data.receipt?.requestId);
      draw(data);
      if(pending.has(id)) message('Recover the earlier request before continuing.',true);
      else if(request) {
        watch=data.receipt;
        message((data.replay?'Original result recovered':data.receipt.op==='schedule'?'Demo scheduled':'Replay approved')+
          ' · '+data.receipt.id.slice(0,12));
        notice.focus();
      } else if(mode==='read') message('');
      const tracked=watch && data.jobs.find(j=>j.id===watch.id);
      if(tracked && tracked.version!==watch.version) {
        message(labels[tracked.state]+' · '+tracked.id.slice(0,12)+' · '+reasons[tracked.reason],
          ['DEAD_LETTER','RETRY','CLAIMED'].includes(tracked.state));
        watch={id:tracked.id,version:tracked.version};
      } else if(watch && !tracked) message('');
      if(!pending.has(id)) timer=setTimeout(()=>load('poll'),data.jobs.some(j=>j.due!==null)?1000:5000);
    } catch(err) {
      if(!current()) return;
      panel.hidden=true;
      storageStatus?.(root,pending.has(id)?'Unconfirmed':'Unavailable');
      message(pending.has(id)?'Result unknown. Recover the original request to avoid duplicates.':
        (reasons[err.message]??'Outbox unavailable.')+' Select Refresh to reload.',true);
    } finally {
      if(current()) {
        refresh.disabled=actor.disabled=false;
        panel.inert=pending.has(id);
        recover.hidden=!panel.inert;
      }
    }
  }
  form.onchange=preview;
  form.onsubmit=e=>{
    e.preventDefault();
    const t=model.templates.find(v=>v.id===template.value);
    if(!submit.disabled && t) write({op:'schedule',id:t.id,version:t.version,channel:channel.value,
      consentVersion:model.recipients.find(r=>r.id===person.value)?.consentVersions?.[channel.value],
      recipient:person.value,scenario:scenario.value,delay:Number(delay.value)});
  };
  for(const tab of tabs) tab.onclick=()=>{filter=tab.dataset.filter;drawJobs(true);};
  list.onclick=e=>{
    const j=model.jobs.find(v=>v.id===e.target.dataset.replay);
    if(j?.canReplay) write({op:'replay',id:j.id,version:j.version});
  };
  actor.onchange=()=>{panel.hidden=true;model=null;load();};
  refresh.onclick=()=>load();
  recover.onclick=()=>load('write');
  load();
  return ()=>{clearTimeout(timer);controller?.abort();};
}
