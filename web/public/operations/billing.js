// SEC-044. Only send versioned commands. All amounts and references come from the mock API.
const endpoint='/api/preview/operations/billing-integration';
const pending=new Map();
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const money=new Intl.NumberFormat('en-ZA',{style:'currency',currency:'ZAR'});
const zar=cents=>money.format(cents/100);
const date=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Johannesburg',day:'numeric',month:'short',year:'numeric'});
const time=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Johannesburg',hour:'2-digit',minute:'2-digit',second:'2-digit'});
const results={
  APPROVED:'Charge approved',POLICY_CHANGED:'VAT policy changed. Review the revised total and approve again.',
  UNAVAILABLE:'Provider offline. No request sent.',AWAITING_RECEIPT:'Response lost. Look up the original request.',
  MISMATCH:'Receipt mismatch. Look up the original request.',CONFIRMED:'Invoice confirmed',REJECTED:'Request rejected',
  CREDIT_LINKED:'Credit note linked',MATCHED:'Invoice reconciled',REVERSED:'Full credit reconciled',CLOSED_REJECTION:'Rejection reconciled'
};
const errors={REFRESH:'The charge or shift changed. Refresh to continue.',UNAVAILABLE:'Billing unavailable for this profile.',
  KEY_CONFLICT:'The request changed. Refresh and check activity.',INVALID_TRANSITION:'Action blocked. Refresh and check the charge.',
  CONTRACT_UNAVAILABLE:'The demo provider is unavailable.',PREVIEW_FULL:'Preview record limit reached.'};
const samples={confirmed:'Confirmed invoice',lost:'Lost response',rejected:'Rejected request',policy:'Changed VAT policy',
  outage:'Provider unavailable',mismatch:'Mismatched receipt'};
const states={DRAFT:'Draft',SENT:'Sent',CONFIRMED:'Confirmed',REJECTED:'Rejected',RECONCILED:'Reconciled'};
const options=(rows,value,label)=>rows.map(r=>'<option value="'+esc(r.id)+'"'+(r.id===value?' selected':'')+'>'+esc(label(r))+'</option>').join('');
const action=(op,label)=>'<button class="bill-action" data-op="'+op+'">'+label+'</button>';
const line=(name,value)=>'<div class="bill-line"><span>'+esc(name)+'</span><strong>'+esc(value)+'</strong></div>';
const icon='<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M4 3h16v18l-4-2-4 2-4-2-4 2zM8 8h8M8 12h5"/></svg>';

function statement(c) {
  const s=c.source;
  return '<section class="bill-sheet"><div class="bill-band"><div><p>Contract charge · '+esc(s.currency)+'</p>'+
    '<strong>'+zar(s.total)+'</strong></div>'+icon+'</div><div class="bill-pad">'+
    '<h2>'+esc(c.name)+'</h2><p>Client '+esc(s.client)+' · '+esc(s.number)+' v'+s.revision+' · '+date.format(new Date(s.date))+'</p>'+
    '<div class="bill-lines">'+s.lines.map(l=>'<div class="bill-line"><div><b>'+esc(l.name)+'</b><p>'+l.quantity+' × '+zar(l.rate)+
    '</p></div><strong>'+zar(l.rate*l.quantity)+'</strong></div>').join('')+'</div>'+
    line('Subtotal',zar(s.net))+line('Demo VAT '+s.vatBps/100+'% · v'+s.policy,zar(s.vat))+
    '<div class="bill-total">'+line('Total incl. VAT',zar(s.total))+'</div></div></section>';
}

function variance(v) {
  return v?'<div class="bill-receipt">'+line('Approved charge',zar(v.expected))+line('Unverified amount',zar(v.reported))+
    line(v.difference>0?'Above approval':'Below approval',zar(Math.abs(v.difference)))+'</div>':'';
}

function instructions(c,m) {
  const finance=m.role==='finance', r=c.receipt, s=c.source;
  const switchTo=role=>'<p>Switch the demo profile to '+role+' for this company.</p>';
  if (c.state==='DRAFT') {
    if (!c.eligible) return '<p>The contract does not cover this service date. Approval and handoff are blocked.</p>';
    if (!c.approved) return finance?switchTo('Company owner'):
      '<p>Check the contract, service lines and VAT before releasing this charge to Finance.</p>'+action('approve','Approve demo charge');
    if (!finance) return switchTo('Finance');
    return '<label>Simulated response<select id="bill-sample">'+m.samples.filter(x=>x!=='policy'||s.policy===1)
      .map(x=>'<option value="'+esc(x)+'">'+samples[x]+'</option>').join('')+'</select></label>'+action('send','Send demo request');
  }
  if (c.state==='SENT') return variance(c.events[0]?.after.variance)+'<p>Receipt unverified. Check the original source without sending a second request.</p>'+
    (finance?action('lookup','Look up receipt'):switchTo('Finance'));
  const rejected=r.status==='REJECTED', done=c.state==='RECONCILED';
  return '<div class="bill-receipt">'+line('Receipt',r.id)+line('Invoice',r.invoice??'Rejected')+
    line('Invoice amount',zar(r.amount))+(c.credit?line(c.credit.id,zar(c.credit.amount)):'')+
    line('Net invoiced',zar(r.amount+(c.credit?.amount??0)))+'</div>'+
    (done?'<p>'+(rejected?'Rejection recorded. No invoice issued.':c.credit?'Full reversal matched to the original invoice.':'Source and invoice match.')+'</p>'+
    (finance && !rejected && !c.credit?action('credit','Simulate full credit note'):''):
    finance?action('reconcile',rejected?'Reconcile rejection':c.credit?'Reconcile credit note':'Reconcile source'):switchTo('Finance'));
}

function handoff(c,m) {
  const done=c.state==='RECONCILED', blocked=!c.eligible && c.state==='DRAFT';
  const progress=done?3:c.receipt?2:c.approved?1:0;
  const state=blocked?'Ineligible':c.state==='DRAFT'&&c.approved?'Approved':states[c.state];
  const steps=['Approval','Handoff','Reconcile'].map((name,i)=>
    '<li class="'+(i<progress?'complete':'')+'"'+(i===progress?' aria-current="step"':'')+'><span>'+
    (i<progress?'✓':i+1)+'</span>'+name+'</li>').join('');
  return '<section class="bill-pad bill-hand"><div class="bill-line"><h2>Invoice handoff</h2><b class="bill-pill'+
    (blocked||c.state==='SENT'||c.receipt?.status==='REJECTED'?' warn':'')+'">'+state+'</b></div>'+
    '<ol aria-label="Billing progress">'+steps+'</ol><p>Source · '+esc(c.source.key)+'</p>'+
    '<div class="bill-next">'+instructions(c,m)+'</div><p class="bill-note">IEOSUIA Invoices &amp; Accounting · Simulation only. No live invoices or payments.</p></section>';
}

function history(c) {
  return '<section class="bill-pad bill-log"><h2>Charge activity</h2>'+
    (c.events.length?c.events.map(e=>'<details><summary><strong>'+esc(results[e.outcome])+'</strong> · '+esc(e.by)+
      ' · '+time.format(e.at)+' SAST</summary><p>'+date.format(e.at)+' · '+esc(e.id)+' v'+e.version+' · '+esc(e.before.state)+' → '+esc(e.after.state)+
      '</p><p>VAT v'+e.before.policy+' · '+zar(e.before.total)+' → VAT v'+e.after.policy+' · '+zar(e.after.total)+
      '</p><p>'+[e.after.receipt,e.after.invoice,e.after.credit].filter(Boolean).map(esc).join(' · ')+
      '</p>'+variance(e.after.variance)+'<p>Request '+esc(e.requestId)+'</p></details>').join(''):'<p>No activity yet for '+esc(c.id)+'.</p>')+'</section>';
}

export function mountBilling(root,actors,storageStatus) {
  if (!document.querySelector('#billing-style')) {
    const style=document.createElement('link');
    style.id='billing-style';
    style.rel='stylesheet';
    style.href=new URL('./billing.css',import.meta.url);
    document.head.append(style);
  }
  root.innerHTML='<div class="bill-tools"><label>Demo profile<select id="bill-actor">'+options(actors,null,a=>a.label)+'</select></label>'+
    '<label>Contract charge<select id="bill-charge"></select></label><button id="bill-refresh">Refresh</button></div>'+
    '<p role="status" tabindex="-1"></p><button id="bill-recover" hidden>Recover result</button><div id="bill-work"></div>';
  const $=q=>root.querySelector(q);
  const actor=$('#bill-actor'),charge=$('#bill-charge'),refresh=$('#bill-refresh'),work=$('#bill-work'),
    notice=$('[role=status]'),recover=$('#bill-recover');
  let model,selected,controller;
  function status(text='',warning=false) {
    notice.textContent=text;
    notice.classList.toggle('warn',warning);
    if (text) notice.focus();
  }
  function draw() {
    const c=model.charges.find(r=>r.id===selected)??model.charges[0];
    if (!c) { work.textContent='No charges for this profile.'; return; }
    selected=c.id;
    charge.innerHTML=options(model.charges,selected,r=>r.name+' · '+r.id);
    work.innerHTML='<div class="bill-grid">'+statement(c)+handoff(c,model)+'</div>'+history(c);
    const button=$('[data-op]');
    if (button) button.onclick=()=>{
      if (work.inert || pending.has(actor.value)) return;
      const input={op:button.dataset.op,shiftId:model.shiftId,id:c.id,version:c.version};
      if (input.op==='send') input.sample=$('#bill-sample').value;
      pending.set(actor.value,{key:crypto.randomUUID(),input});
      load(true);
    };
  }
  async function load(write=false) {
    controller?.abort();
    controller=new AbortController();
    const {signal}=controller,id=actor.value,request=write?pending.get(id):null;
    const active=()=>!signal.aborted && root.isConnected && actor.value===id;
    actor.disabled=refresh.disabled=!!request;
    charge.disabled=recover.hidden=work.inert=true;
    storageStatus?.(root,request?'Saving…':'Loading…');
    status();
    if (!request) { charge.replaceChildren(); work.textContent='Loading charges…'; }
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
      if (data.actor!==id || data.provider!=='BLOCKED_EXTERNAL' || data.contract!=='mock-v1' || (request && !data.receipt)) throw new Error();
      const event=data.receipt;
      if(request && (!event.requestId || event.actor!==id || event.id!==request.input.id ||
        event.op!==request.input.op || event.version!==request.input.version+1 ||
        !data.charges.some(c=>c.id===event.id && c.events.some(h=>h.requestId===event.requestId &&
          h.outcome===event.outcome && h.version===event.version)))) throw new Error();
      model=data;
      storageStatus?.(root,event?(data.replay?'Recovered':'Saved'):'Ready',event?.requestId);
      if (event) {
        selected=event.id;
        pending.delete(id);
      } else if (!storageStatus && pending.has(id) && pending.get(id).input.shiftId!==data.shiftId) pending.delete(id);
      draw();
      if (pending.has(id)) status('Recover the original request before continuing.',true);
      else if (event) status((data.replay?'Previous result · ':'')+results[event.outcome],
        ['UNAVAILABLE','AWAITING_RECEIPT','MISMATCH','POLICY_CHANGED','REJECTED'].includes(event.outcome));
      charge.disabled=!model.charges.length || pending.has(id);
    } catch (error) {
      if (!active()) return;
      charge.replaceChildren();
      storageStatus?.(root,pending.has(id)?'Unconfirmed':'Unavailable');
      work.replaceChildren();
      status(errors[error.message]??(pending.has(id)?'Result unknown. Recover the same request.':'Cannot load billing. Refresh to try again.'),true);
    } finally {
      if (active()) {
        work.inert=pending.has(id);
        recover.hidden=!work.inert;
        refresh.disabled=actor.disabled=false;
      }
    }
  }
  actor.onchange=()=>load();
  charge.onchange=()=>{selected=charge.value;status();draw();};
  refresh.onclick=()=>load();
  recover.onclick=()=>load(true);
  load();
  return ()=>controller?.abort();
}
