// SEC-045. The browser only chooses a plan or a synthetic scenario.
const endpoint='/api/preview/operations/subscriptions';
const pending=new Map();
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const money=new Intl.NumberFormat('en-ZA',{style:'currency',currency:'ZAR',maximumFractionDigits:0});
const zar=c=>money.format(c/100);
const date=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Johannesburg',day:'numeric',month:'short',year:'numeric'});
const time=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Johannesburg',hour:'2-digit',minute:'2-digit',second:'2-digit'});
const stamp=at=>date.format(at)+' · '+time.format(at)+' SAST';
const state={INACTIVE:'Inactive',ACTIVE:'Active',EXPIRED:'Expired',SUSPENDED:'Suspended',REFUNDED:'Refunded',
  PROPOSED:'Proposed',AUTHORIZED:'Authorized',REDIRECTED:'Awaiting payOS',FAILED:'Failed',VERIFIED:'Verified'};
const sampleNames={paid:'Payment verified',pending:'Payment pending',cancelled:'Payment cancelled',failed:'Payment failed',
  forged:'Invalid signature',mismatch:'Wrong amount',timeout:'Provider timeout',refund:'Refund latest payment',
  suspend:'Suspend subscription',resume:'Lift suspension',duplicate:'Repeat last callback',gap:'Skip a callback sequence'};
const messages={
  PROPOSED:'Plan proposed',DISCARDED:'Proposal discarded',AUTHORIZED:'Demo checkout authorized',
  REDIRECTED:'Checkout opened. Waiting for payOS.',RETURN_ONLY:'Browser reported success. Still waiting for a verified callback.',
  TIMEOUT:'Provider timed out. Retry the callback for this checkout.',DUPLICATE:'Duplicate ignored. The subscription is unchanged.',
  BAD_SIGNATURE:'Invalid signature. Callback rejected.',MISMATCH:'Payment details did not match. Callback rejected.',
  BLOCKED:'Subscription suspended. Lift the suspension before retrying.',PENDING:'Payment pending',
  CANCELLED:'Payment cancelled',FAILED:'Payment failed',VERIFIED:'Payment verified',REFUNDED:'Payment refunded',
  SUSPENDED:'Subscription suspended',RESUMED:'Suspension lifted',CONFLICT:'Callback conflict',OUT_OF_ORDER:'Callback out of order. Access unchanged. Wait for the missing update.'
};
const warnings=['CANCELLED','FAILED','SUSPENDED','BAD_SIGNATURE','MISMATCH','TIMEOUT','BLOCKED','CONFLICT','OUT_OF_ORDER'];
const errors={REFRESH:'The subscription changed. Refresh to continue.',UNAVAILABLE:'Unavailable for this profile.',
  INVALID_TRANSITION:'This action is unavailable. Refresh to check the current state.',PREVIEW_FULL:'Preview history limit reached.',
  KEY_CONFLICT:'The command changed. Check the original result.',CONTRACT_UNAVAILABLE:'The mock provider is unavailable.'};
const planName=(m,id)=>esc(m.plans.find(p=>p.id===id)?.name??'');
const action=(op,label)=>'<button data-op="'+op+'">'+label+'</button>';
const activeTerm=m=>m.terms.find(t=>!t.refunded);
const marker='<svg aria-hidden="true" viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="2" y="5" width="20" height="14" rx="3"/><path d="M2 10h20m-16 5h5"/></svg>';

function summary(m) {
  const t=activeTerm(m);
  const note=m.access==='SUSPENDED'?'Access is suspended.':
    m.intent?.state==='REDIRECTED'?'Waiting for a verified payOS payment.':
    ['PROPOSED','AUTHORIZED'].includes(m.intent?.state)?'Checkout in progress. No payment confirmed.':
    'No paid term on this account.';
  return '<section class="sub-hero"><div class="sub-row">'+marker+'<b class="sub-badge '+esc(m.access)+'">'+state[m.access]+'</b></div>'+
    '<p>Company '+esc(m.org)+' · IEOSUIA Security</p><h2>'+(t?planName(m,t.plan):'No current plan')+'</h2>'+
    (t?'<p>'+zar(t.cents)+' per 30 days</p>':'')+
    '<div class="sub-foot">'+(t?(m.access==='EXPIRED'?'Term ended':'Term ends')+'<br><strong>'+stamp(t.until)+'</strong>':note)+
    '<p>'+(m.callback?'Last accepted callback #'+m.callback.sequence+' · '+esc(m.callback.type)+' · '+stamp(m.callback.at):'No accepted callbacks')+
    '<br>Next expected sequence · '+((m.callback?.sequence??0)+1)+'</p></div></section>';
}

function proposals(m) {
  const renewal=m.access==='ACTIVE';
  return '<h2>'+(renewal?'Renew your plan':'Choose a plan')+'</h2><p>Sample prices in ZAR · 30 days · Manual renewal</p>'+
    '<div class="sub-plans">'+m.plans.filter(p=>!renewal||p.id===activeTerm(m)?.plan).map(p=>
      '<button class="sub-plan" data-op="propose" data-plan="'+esc(p.id)+'"><b>'+esc(p.name)+'</b><strong>'+zar(p.cents)+
      '</strong><span>'+(renewal?'Review renewal':'Review plan')+' →</span></button>').join('')+'</div>';
}

function checkout(m) {
  const i=m.intent;
  const open=['PROPOSED','AUTHORIZED','REDIRECTED'].includes(i?.state);
  const admin=m.role==='platform_admin';
  const suspended=m.access==='SUSPENDED';
  let text='';
  if (open) text='<div class="sub-row"><h2>'+planName(m,i.plan)+(i.renewal?' renewal':' checkout')+' · '+zar(i.cents)+
    '</h2><b class="sub-tag">'+state[i.state]+'</b></div><p>30 days · Reference '+esc(i.id.slice(0,8))+'</p>';
  if (i?.state==='FAILED') text='<p class="sub-alert">'+messages[i.reason]+'. '+(m.access==='ACTIVE'?'Your existing term is unchanged.':'No new term was added.')+'</p>';
  if (suspended) text+='<p class="sub-alert">Renewals are paused until a verified callback lifts the suspension.</p>';
  if (i?.state==='REDIRECTED') text+='<p class="sub-wait">'+(i.returned?'Browser reported success. ':'')+
    'Payment is unconfirmed. '+(admin?'Choose a callback below.':'Switch to Platform admin · '+esc(m.org)+' to simulate a callback.')+'</p>';
  if (admin) {
    text+='<h2>payOS callback simulator</h2>';
    if (!m.samples.length) return text+'<p>Company owner · '+esc(m.org)+' must open a demo checkout first.</p>';
    if (!open && !suspended) text+='<p>Switch to Company owner · '+esc(m.org)+' to review plans or renew.</p>';
    return text+'<label>Provider event<select id="sub-sample"><option value="">Choose a demo event</option>'+m.samples.map(s=>'<option value="'+esc(s)+'">'+
      sampleNames[s]+'</option>').join('')+'</select></label>'+action('simulate','Simulate callback');
  }
  if (!open) return text+(suspended?'<p>Use the Platform admin profile to simulate a status update.</p>':proposals(m));
  if (i.state==='REDIRECTED') return text+(i.returned?'':action('return','Simulate browser success'));
  if (!suspended) text+='<p>Only a verified payOS callback can add a term. No money will move.</p>'+
    (i.state==='PROPOSED'?action('authorize','Authorize demo checkout'):action('checkout','Open demo checkout'));
  return text+action('discard','Discard proposal');
}

function history(m) {
  const terms=m.terms.map(t=>'<details><summary><b>'+planName(m,t.plan)+' · '+zar(t.cents)+'</b> · '+
    date.format(t.start)+' – '+date.format(t.until)+' · '+(t.refunded?'Refunded':'Verified')+'</summary><p>Checkout '+esc(t.id)+
    '</p><p>Receipt '+esc(t.receipt)+'</p>'+(t.refunded?'<p>Refund '+esc(t.refund)+'</p>':'')+'</details>').join('');
  const events=m.events.map(e=>'<details><summary><b>'+esc(messages[e.outcome])+'</b> · '+esc(e.by)+' · '+stamp(e.at)+
    '</summary><p>'+planName(m,e.plan)+' · '+zar(e.cents)+' · '+esc(e.intent)+'</p><p>Access '+state[e.before.access]+' → '+
    state[e.after.access]+' · Version '+e.version+'</p>'+(e.eventId?'<p>Callback '+esc(e.eventId)+' · Sequence '+e.sequence+'</p>':'')+
    '<p>Request '+esc(e.requestId)+'</p></details>').join('');
  return '<section class="sub-card sub-history"><h2>Payments &amp; renewals</h2>'+(terms||'<p>No verified payments yet.</p>')+
    '<h3>Activity</h3>'+(events||'<p>Checkout attempts and provider events will appear here.</p>')+'</section>';
}

export function mountSubscriptions(root,actors,org,storageStatus) {
  if (!document.querySelector('#subscriptions-style')) {
    const style=document.createElement('link');
    style.id='subscriptions-style';
    style.rel='stylesheet';
    style.href=new URL('./subscriptions.css',import.meta.url);
    document.head.append(style);
  }
  root.innerHTML='<div class="sub-tools"><label>Demo profile<select id="sub-actor">'+actors.map(a=>
    '<option value="'+esc(a.id)+'">'+esc(a.label)+'</option>').join('')+'</select></label><button id="sub-refresh">Refresh</button>'+
    '<p>payOS simulation · No live payments</p></div><p role="status" tabindex="-1"></p>'+
    '<button id="sub-recover" hidden>Recover result</button><div id="sub-work"></div>';
  const $=q=>root.querySelector(q);
  const actor=$('#sub-actor'),work=$('#sub-work'),refresh=$('#sub-refresh'),notice=$('[role=status]'),recover=$('#sub-recover');
  if (org && actors.some(a=>a.id==='owner-'+org)) actor.value='owner-'+org;
  let controller;
  function status(text='',warning=false) {
    notice.textContent=text;
    notice.classList.toggle('sub-alert',warning);
    if (text) notice.focus();
  }
  function draw(m) {
    work.innerHTML='<div class="sub-grid">'+summary(m)+'<section class="sub-card sub-checkout">'+checkout(m)+'</section></div>'+history(m);
    const sample=$('#sub-sample');
    if (sample) {
      const simulate=$('[data-op="simulate"]');
      simulate.disabled=true;
      sample.onchange=()=>{simulate.disabled=!sample.value;status();};
    }
    work.querySelectorAll('button[data-op]').forEach(button=>button.onclick=()=>{
      if (work.inert || pending.has(actor.value)) return;
      const input={id:m.id,shiftId:m.shiftId,version:m.version,op:button.dataset.op};
      if (input.op==='propose') input.plan=button.dataset.plan;
      if (input.op==='simulate') input.sample=$('#sub-sample').value;
      pending.set(actor.value,{key:crypto.randomUUID(),input});
      load(true);
    });
  }
  async function load(write=false) {
    controller?.abort();
    controller=new AbortController();
    const {signal}=controller,id=actor.value,request=write?pending.get(id):null;
    const active=()=>!signal.aborted && root.isConnected && actor.value===id;
    actor.disabled=refresh.disabled=!!request;
    recover.hidden=work.inert=true;
    status();
    storageStatus?.(root,request?'Saving…':'Loading…');
    if (!request) work.textContent='Loading subscription…';
    try {
      const headers={'X-Demo-Actor':id};
      if (request) Object.assign(headers,{'Idempotency-Key':request.key,'Content-Type':'application/json'});
      const res=await fetch(endpoint,{method:request?'POST':'GET',headers,signal,body:request?JSON.stringify(request.input):undefined});
      const data=await res.json();
      if (!active()) return;
      if (!res.ok) {
        if (request && res.status<500) pending.delete(id);
        throw new Error(data.code);
      }
      if (data.actor!==id || data.provider!=='BLOCKED_EXTERNAL' || data.contract!=='mock-v1' || (request &&
          (data.id!==request.input.id || data.receipt?.actor!==id || data.receipt.op!==request.input.op ||
           data.receipt.sample!==request.input.sample || data.receipt.version!==request.input.version+1 ||
           !data.events.some(e=>e.requestId===data.receipt.requestId && e.outcome===data.receipt.outcome)))) throw new Error();
      const event=data.receipt;
      if (event || (!storageStatus && pending.get(id)?.input.shiftId!==data.shiftId)) pending.delete(id);
      storageStatus?.(root,event?(data.replay?'Recovered':'Saved'):'Ready',event?.requestId);
      draw(data);
      if (pending.has(id)) status('Recover the previous result to continue.',true);
      else if (event) status((data.replay?'Previous result · ':'')+messages[event.outcome],warnings.includes(event.outcome));
    } catch (error) {
      if (!active()) return;
      work.replaceChildren();
      storageStatus?.(root,pending.has(id)?'Unconfirmed':'Unavailable');
      status(errors[error.message]??(pending.has(id)?'Result unknown. Recover the same request.':'Subscription unavailable. Refresh to try again.'),true);
    } finally {
      if (active()) {
        work.inert=pending.has(id);
        recover.hidden=!work.inert;
        refresh.disabled=actor.disabled=false;
      }
    }
  }
  actor.onchange=()=>load();
  refresh.onclick=()=>load();
  recover.onclick=()=>load(true);
  load();
  return ()=>controller?.abort();
}
