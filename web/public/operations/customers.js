const endpoint='/api/preview/operations/customers';
const actions={create:'Customer created',update:'Customer updated',addContact:'Contact added',
  editContact:'Contact updated',revoke:'Contact revoked'};
const errors={DUPLICATE:'This reference is already in use. Choose another reference.',
  STALE:'This customer changed in another tab. Refresh before editing again.',
  SHIFT_CHANGED:'The preview restarted. Reload the page.',UNAVAILABLE:'This record is unavailable to the selected profile.',
  UNCHANGED:'No changes to save.',LOCKED:'This record is locked. Refresh to see its current state.',
  FULL:'The demo record limit has been reached.',INVALID_CUSTOMER:'Check the name, reference and consent selection.'};
const time=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Johannesburg',day:'numeric',month:'short',
  hour:'2-digit',minute:'2-digit',second:'2-digit'});

export function mountCustomers(root,actors,shiftId,esc,initial,remember,storageStatus) {
  if(!document.querySelector('#customers-style')) {
    const link=document.createElement('link');
    link.id='customers-style';
    link.rel='stylesheet';
    link.href=new URL('./customers.css',import.meta.url);
    document.head.append(link);
  }
  const $=s=>root.querySelector(s);
  const options=(items,selected)=>items.map(x=>`<option ${x===selected?'selected':''}>${esc(x)}</option>`).join('');
  const badge=value=>`<span class="crm-tag" data-tone="${esc(value)}">${esc(value)}</span>`;
  root.innerHTML=`<div class="crm-bar"><label>Demo profile<select id="crm-profile">
    ${actors.map(a=>`<option value="${esc(a.id)}">${esc(a.label)}</option>`).join('')}</select></label>
    <button id="crm-refresh">Refresh</button><small>Fictional records only · ${storageStatus?'Saved by company':'Resets on restart'}</small>
    <button class="crm-primary" id="crm-new" disabled>+ New customer</button></div>
    <p role="status" tabindex="-1"></p><div id="crm-body"></div>`;
  const profile=$('#crm-profile'),refresh=$('#crm-refresh'),body=$('#crm-body'),status=$('[role=status]'),add=$('#crm-new');
  if(actors.some(a=>a.id===initial)) profile.value=initial;
  let model,selected,current,filter='All contacts',search='';
  function message(text,warn=false) {
    status.textContent=text;
    status.classList.toggle('crm-warning',warn);
    if(text) status.focus();
  }
  function audit(r) {
    const describe=x=>x.role?[x.name,x.role,x.consent,x.revoked?'Revoked':''].filter(Boolean).join(' · '):x.name+' · '+x.stage;
    return `<details><summary>${actions[r.op]} · v${r.version}<small>${esc(r.by)} · ${time.format(r.at)} SAST</small></summary>
      ${r.before?`<p>Before · ${esc(describe(r.before))}</p>`:''}
      <p>After · ${esc(describe(r.after))}</p><small>Request ${esc(r.requestId)}</small></details>`;
  }
  function render() {
    body.innerHTML=`<div class="crm-layout"><section class="panel crm-directory">
      <h2>Company ${model.org} <small>${model.customers.length} customer${model.customers.length===1?'':'s'}</small></h2>
      <input type="search" id="crm-search" aria-label="Search customers and contacts" placeholder="Search name or reference" value="${esc(search)}">
      <div id="crm-list"></div></section><div id="crm-record" tabindex="-1"></div></div>`;
    $('#crm-search').oninput=e=>{search=e.target.value;message('');list();};
    list();
  }
  function list() {
    const q=search.trim().toLowerCase();
    const matches=model.customers.filter(c=>[c.name,c.reference,...c.contacts.map(x=>x.name)]
      .some(s=>s.toLowerCase().includes(q)));
    if(!matches.some(c=>c.id===selected)) {selected=matches[0]?.id;filter='All contacts';}
    $('#crm-list').innerHTML=matches.map(c=>`<button data-row="${c.id}" aria-pressed="${c.id===selected}">
      <span>${esc(c.name)}<small>${esc(c.reference)} · ${c.contacts.filter(x=>!x.revoked).length} linked</small></span>${badge(c.stage)}</button>`).join('') ||
      '<p>No matching customers.</p>';
    for(const btn of root.querySelectorAll('[data-row]')) btn.onclick=()=>{
      selected=btn.dataset.row;filter='All contacts';message('');list();$('#crm-record').focus();
    };
    detail(matches.find(c=>c.id===selected));
  }
  function detail(c) {
    const panel=$('#crm-record');
    if(!c) {panel.innerHTML='<p>Try a different customer, reference or contact name.</p>';return;}
    const history=model.history.filter(r=>r.customerId===c.id);
    const locked=c.stage==='Archived';
    const contacts=c.contacts.filter(x=>filter==='All contacts' || (x.eligible && x.role==='Escalation'));
    panel.innerHTML=`<section class="panel">
      <div class="crm-heading"><div><small>${esc(c.reference)}${c.client?' · Client '+esc(c.client):''} · v${c.version}</small>
      <h2>${esc(c.name)}</h2></div>${badge(c.stage)}${locked?'':'<button id="crm-edit">Edit customer</button>'}</div>
      ${c.sites.length?`<details class="crm-sites"><summary>Linked service sites (${c.sites.length})</summary>
        ${c.sites.map(s=>`<p>${esc(s.name)} · <a class="accent" href="#contracts/${esc(s.number)}">${esc(s.number)} →</a></p>`).join('')}</details>`:''}
      <div class="crm-line"><h3>Contact directory</h3>${locked?'':'<button id="crm-add">+ Add contact</button>'}</div>
      <div class="crm-filters">${['All contacts','Eligible escalations'].map(f=>`<button data-filter="${f}" aria-pressed="${filter===f}">${f}</button>`).join('')}</div>
      <p>${c.stage==='Active'?'Consent applies to email for the listed role. No messages are sent.':'Only active customers can have eligible contacts.'}</p>
      ${contacts.map(x=>`<div class="crm-contact"><div><strong>${esc(x.name)}</strong><small>${esc(x.role)} · ${esc(x.address)}</small></div>
        <div>${badge(x.consent)}<small>${x.revoked?'Revoked':x.eligible?'Eligible':'Blocked'}</small></div>
        ${locked||x.revoked?'':`<button data-contact="${x.id}" aria-label="Edit ${esc(x.name)}">Edit</button>`}</div>`).join('') ||
          `<p class="crm-empty">${filter==='All contacts'?'No contacts yet.':'No eligible escalation contacts.'}</p>`}</section>
      <section class="panel crm-history"><h3>Change history</h3>
        ${history.map(audit).join('')||'<p>Customer and contact changes will appear here.</p>'}</section>`;
    if(!locked) {
      $('#crm-edit').onclick=()=>editor('update',c);
      $('#crm-add').onclick=()=>editor('addContact',c);
      for(const btn of panel.querySelectorAll('[data-contact]'))
        btn.onclick=()=>editor('editContact',c,c.contacts.find(x=>x.id===btn.dataset.contact));
    }
    for(const btn of panel.querySelectorAll('[data-filter]')) btn.onclick=()=>{
      filter=btn.dataset.filter;detail(c);$('[data-filter][aria-pressed=true]').focus();
    };
  }
  function editor(op,c,x) {
    message('');
    const titles={create:'New customer',update:'Edit customer',addContact:'Add contact',editContact:'Edit contact',revoke:'Revoke contact'};
    const isContact=op==='editContact'||op==='addContact';
    const panel=$('#crm-record');
    panel.innerHTML=`<form class="panel" autocomplete="off"><small>${c?esc(c.reference)+' · '+esc(c.name):'Company '+model.org}</small>
      <h2>${titles[op]}</h2>
      ${op==='revoke'?`<p>Revoke ${esc(x.name)} and withdraw consent? This permanently closes the demo relationship and keeps its history.</p>`:
        `<label>${isContact?'Contact':'Customer'} name<input name="name" maxlength="60" required value="${esc(isContact?x?.name??'':c?.name??'')}"></label>`}
      ${op==='create'?`<label>Customer reference<input name="reference" required minlength="2" maxlength="20" pattern="[a-zA-Z0-9][a-zA-Z0-9\\-]{1,19}" placeholder="e.g. RT-100"></label>
        <p>Use 2–20 letters, digits or hyphens. New customers start as leads.</p>`:''}
      ${op==='update'?`<label>Customer status<select name="stage">${options([c.stage,...c.next],c.stage)}</select></label>
        <p>Archiving permanently locks the record and blocks contact eligibility.</p>`:''}
      ${isContact?`<label>Contact role<select name="role" required><option value="">Choose a role</option>${options(model.roles,x?.role)}</select></label>
        <label>Email consent<select name="consent" required><option value="">Choose consent</option>${options(model.states,x?.consent)}</select></label>
        <p>${x?esc(x.address):'A fictional address is assigned on save.'} Only granted consent allows email for this role. No email is sent.</p>`:''}
      <div class="crm-actions">${op==='editContact'?'<button class="crm-danger" id="crm-revoke" type="button">Revoke contact</button>':''}
        <button id="crm-cancel" type="button">Cancel</button><button class="crm-primary">${op==='create'?'Create customer':op==='revoke'?'Confirm revocation':isContact?'Save contact':'Save customer'}</button>
      </div></form>`;
    const form=$('form');
    $('#crm-cancel').onclick=()=>{render();$('#crm-record').focus();};
    if(x && isContact) {
      $('#crm-revoke').onclick=()=>editor('revoke',c,x);
      form.elements.namedItem('role').onchange=()=>{form.elements.namedItem('consent').value='';};
    }
    form.onsubmit=e=>{
      e.preventDefault();
      if(body.inert) return;
      const values=Object.fromEntries(new FormData(form));
      if(x) values.contactId=x.id;
      if(values.name) values.name=values.name.trim();
      if(values.reference) values.reference=values.reference.trim();
      load({op,org:model.org,shiftId,version:c?.version??0,customerId:c?.id??null,values});
    };
    (form.querySelector('input')??$('#crm-cancel')).focus();
  }
  async function load(input) {
    current?.abort();
    const controller=current=new AbortController(),id=profile.value;
    const active=()=>root.isConnected && current===controller && profile.value===id;
    remember(id);
    if(!input) {body.replaceChildren();model=null;}
    add.disabled=refresh.disabled=true;
    body.inert=profile.disabled=!!input;
    status.textContent=input?'Saving…':'Loading…';
    try {
      const res=await fetch(endpoint,{signal:controller.signal,cache:'no-store',method:input?'POST':'GET',
        headers:{'X-Demo-Actor':id,...(input?{'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()}:{})},
        body:input?JSON.stringify(input):undefined});
      const data=await res.json();
      if(!active()) return;
      if(!res.ok) {
        storageStatus?.(root,input?'Unconfirmed':'Unavailable');
        if(['UNAVAILABLE','SHIFT_CHANGED','STALE','LOCKED'].includes(data.code)) {model=null;body.replaceChildren();}
        message(errors[data.code]??'Request refused. Refresh the directory.',true);
        return;
      }
      if(data.actor!==id || data.org!==actors.find(a=>a.id===id).org || data.shiftId!==shiftId ||
        (input && data.receipt?.version!==input.version+1)) throw new Error();
      model=data;
      storageStatus?.(root,input?(data.replay?'Recovered':'Saved'):'local demo',data.receipt?.requestId);
      if(input) {selected=data.receipt.customerId;filter='All contacts';search='';}
      render();
      message(input?actions[input.op]+' · '+model.customers.find(c=>c.id===selected).name+' · v'+data.receipt.version:'');
    } catch {
      if(!active()) return;
      model=null;body.replaceChildren();
      storageStatus?.(root,input?'Unconfirmed':'Unavailable');
      message(input?'Save unconfirmed. Refresh and check change history.':'Directory unavailable. Try Refresh.',true);
    } finally {
      if(active()) {body.inert=profile.disabled=refresh.disabled=false;add.disabled=!model;}
    }
  }
  profile.onchange=()=>{selected=null;search='';filter='All contacts';load();};
  refresh.onclick=()=>load();
  add.onclick=()=>editor('create');
  load();
  return ()=>current?.abort();
}
