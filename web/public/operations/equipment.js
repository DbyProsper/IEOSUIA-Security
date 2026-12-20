const art={
  'Handheld radio':'<rect x="6" y="7" width="12" height="15" rx="2"/><path d="M8 7V2m7 5V5h1v2M9 10h6v4H9zM9 17h6m-6 2h4"/>',
  'Rechargeable torch':'<path d="M5 3h14v5l-4 5v8H9v-8L5 8zm0 4h14m-10 6h6m-6 5h6"/>',
  'Field tablet':'<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M7 5h10v12H7zm4 14.5h2"/>',
  'Reflective vest':'<path d="m8 3-3 1v4l-2 3v10h18V11l-2-3V4l-3-1-4 8zm4 8v10M3 14h18M3 17h18"/>',
  'Power bank':'<rect x="5" y="3" width="14" height="18" rx="3"/><path d="M8 6h1m2 0h1m2 0h1m-2 3-3 4h4l-3 5"/>',
};
const past={issue:'Issued',accept:'Receipt signed',return:'Return signed',receive:'Return inspected',
  loss:'Loss reported',damage:'Damage reported',recover:'Recovered',resolve:'Dispute resolved'};
const hint={
  Available:'Choose the guard who will collect this item.',
  Issued:'The assigned guard must sign for this item before use.',
  'On loan':'The assigned guard can sign a return or report a problem.',
  'Damage reported':'The assigned guard can return this item as damaged.',
  'Return pending':'Logistics must inspect the returned item and confirm its condition.',
  Lost:'Logistics can record recovery once the item is back.',
  Disputed:'A supervisor must settle the conflicting return reports.',
  Returned:'This item can be issued again. Earlier receipts stay in the history.',
  Damaged:'This item is out of circulation.',
};
const groups=['All','Ready','In custody','Exceptions'];
const group=state=>['Available','Returned'].includes(state)?'Ready':
  ['Issued','On loan','Return pending'].includes(state)?'In custody':'Exceptions';
const tone=state=>({'Ready':'','In custody':'warn','Exceptions':'high'})[group(state)];
const when=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Johannesburg',day:'numeric',month:'short',
  year:'numeric',hour:'2-digit',minute:'2-digit'});

export function mountEquipment(root,{storageStatus,api,shiftId,sites,escapeText:e,badge,icon,actors}) {
  const local=actors.some(a=>a.org);
  const registers=actors.filter(a=>a.role==='logistics');
  const enabled=sites.map((s,i)=>({...s,index:i})).filter(s=>registers.some(a=>a.sites.includes(s.index)));
  let site=location.hash==='#equipment'?(local?enabled[0]?.index:3):Number(location.hash.slice('#equipment/'.length))-1;
  let actor=actors.find(a=>a.role==='logistics' && a.sites.includes(site));
  if (!actor) {
    root.innerHTML='<p role="alert">Site unavailable. <a href="#equipment">Open equipment register</a></p>';
    return;
  }
  let rows=[],selected,filter='All',busy=false,pending,asOf;
  const memory=()=>`equipment:${shiftId}:${site}`;
  if(local) {
    try {
      const saved=JSON.parse(sessionStorage.getItem(memory()));
      actor=actors.find(a=>a.id===saved?.actor && a.sites.includes(site))??actor;
      selected=saved?.serial;
    } catch {}
  }
  const filters=local?[...groups,'My actions']:groups;
  const matches=(r,g)=>g==='All' || group(r.state)===g || (g==='My actions' && r.actions.length>0);
  const find=s=>root.querySelector(s);
  const current=()=>rows.find(r=>r.serial===selected);
  const option=(id,label,on=false)=>`<option value="${e(id)}" ${on?'selected':''}>${e(label)}</option>`;
  const drawing=r=>`<svg aria-hidden="true" viewBox="0 0 24 24">${art[r.name]}</svg>`;
  const title='.eq-detail h2';
  const roles=()=>actors.filter(a=>a.sites.includes(site));
  function controls() {
    return `<div class="eq-tools">
      <label>Site<select id="eq-site">${enabled.map(s=>option(s.index,s.name,s.index===site)).join('')}</select></label>
      <label>Demo role<select id="eq-actor">${roles().map(a=>option(a.id,a.label,a===actor)).join('')}</select></label>
      <button data-refresh>Refresh</button>
      <span>${icon('shield')} Simulated signatures</span>
    </div>`;
  }
  function summary() {
    if(!local) return '';
    const count=state=>rows.filter(r=>r.state===state).length;
    return `<div class="eq-summary">
      <span>${icon('sites')} <b>Company ${e(actor.org)}</b> · ${e(sites[site].name)}</span>
      <span>${count('Issued')} awaiting acceptance · ${count('Return pending')} awaiting inspection</span>
      <time datetime="${asOf}">${when.format(new Date(asOf))} SAST</time>
    </div>`;
  }
  function list(items) {
    return `<section class="panel eq-list"><div class="eq-top"><h2>${actor.role==='guard'?'My equipment':'Equipment register'}</h2>
      <small>${rows.length} ${rows.length===1?'item':'items'}</small></div>
      <div class="eq-filters" role="group" aria-label="Filter equipment">${filters.map(g=>`<button data-filter="${g}"
        aria-pressed="${filter===g}">${g} <b>${rows.filter(r=>matches(r,g)).length}</b></button>`).join('')}</div>
      ${items.map(r=>`<button class="eq-item" data-serial="${r.serial}" aria-pressed="${selected===r.serial}">
        <span class="eq-art">${drawing(r)}</span><span><strong>${e(r.name)}</strong>
        <small>${r.serial} · ${group(r.state)==='Ready'||r.state==='Damaged'?'In store':e(r.holder.label)}</small></span>
        ${badge(r.state,tone(r.state))}</button>`).join('')||'<p class="eq-empty">No matching equipment.</p>'}
      <p class="eq-foot">${icon('sites')} ${e(sites[site].name)}</p></section>`;
  }
  function actionForm(a) {
    const field={guard:'Issue to',condition:a.kind==='return'?'Declared condition':a.kind==='resolve'?'Final condition':'Inspected condition',
      reason:a.kind==='loss'?'Loss details':'Damage details'}[a.field];
    return `<form data-kind="${a.kind}">
      ${a.field?`<label>${field}<select required name="${a.field}">
      ${local && a.field==='guard'?option('','Choose a guard'):a.options.length>1 && a.field!=='guard'?option('','Choose an option'):''}
      ${a.options.map(o=>option(o.id,o.label)).join('')}</select></label>`:''}
      <label class="eq-sign"><input name="signed" type="checkbox" required>Sign as ${e(actor.label)} · ${a.title.toLowerCase()}</label>
      <button class="primary-action">${a.title}</button></form>`;
  }
  function detail(r) {
    if (!r) return '<section class="panel eq-empty"><h2 tabindex="-1">No item selected</h2><p>Choose another filter or demo role.</p></section>';
    const [main,...claims]=r.actions;
    const needsGuard=['Issued','On loan','Damage reported'].includes(r.state);
    const role=r.state==='Disputed'?'supervisor':'logistics';
    const alternate=!main && roles().find(a=>a!==actor && (needsGuard?a.id===r.holder.id:a.role===role));
    const last=r.history.at(-1);
    const go=alternate && r.state!=='Damaged'?`<button data-as="${alternate.id}">Switch to ${e(alternate.label)} →</button>`:'';
    const blocked=local && !main && actor.role==='logistics' && group(r.state)==='Ready';
    const next=blocked?(r.version>94?'This demo history is full. Choose another item.':'No eligible guards at this site.'):hint[r.state];
    return `<section class="panel"><div class="eq-cover">
      <div><div class="eq-id">${r.serial} &nbsp; / &nbsp; ${e(sites[site].name)}</div>
      <h2 tabindex="-1">${e(r.name)}</h2>${badge(r.state,tone(r.state))}</div>${drawing(r)}</div>
      <div class="eq-body">
        ${r.holder?`<div class="eq-owner"><span>${['Returned','Damaged'].includes(r.state)?'Last guard':'Assigned to'}</span>
        <strong>${e(r.holder.label)}</strong></div>`:''}
        ${r.state==='Disputed'?`<p class="eq-alert">Guard reported ${r.declared.toLowerCase()}. Logistics reported ${last.condition.toLowerCase()}.</p>`:''}
        ${r.state==='Return pending'?`<p>Guard declared the condition as ${r.declared.toLowerCase()}.</p>`:''}
        ${local && last?`<div class="eq-receipt"><b>Loan ${r.loan} · ${past[last.kind]}</b>
          <span>${e(last.by)} · ${when.format(new Date(last.at))} SAST</span>
          ${last.reason?`<span>${e(last.reason)}</span>`:''}</div>`:''}
        <p>${next}</p>${go}
        ${main?actionForm(main):''}
        ${claims.map(a=>`<details name="eq-claim"><summary>${a.title}</summary>${actionForm(a)}</details>`).join('')}
        <div class="eq-history"><div class="eq-top"><h3>Custody history</h3><small>SAST</small></div>
        ${last?`<ol>${[...r.history].reverse().map(h=>`<li><strong>${past[h.kind]}${h.condition?' · '+e(h.condition):''}</strong>
          <time datetime="${h.at}">${when.format(new Date(h.at))}</time>
          <small>${e(h.by)} · ${h.kind==='issue'?'To '+e(h.holder.label):e(h.state)} · Loan ${h.loan}${local?' · Signed #'+h.version:''}</small>
          ${h.reason?`<small>${e(h.reason)}</small>`:''}</li>`).join('')}</ol>`:'<p>No issue recorded yet.</p>'}</div>
      </div></section>`;
  }
  function draw(focus,message='') {
    const items=rows.filter(r=>matches(r,filter));
    if (!items.some(r=>r.serial===selected)) selected=items[0]?.serial;
    if(local) {
      try {sessionStorage.setItem(memory(),JSON.stringify({actor:actor.id,serial:selected}));} catch {}
    }
    root.innerHTML=controls()+summary()+`<div class="eq-layout">${list(items)}<div class="eq-detail">
      <div id="eq-result" tabindex="-1" role="status">${e(message)}</div>${detail(current())}</div></div>`+
      (local?'<p class="eq-note">Training only · Fictional equipment and simulated signatures saved on DELL. Refresh for changes from another tab.</p>':'');
    if (focus) {
      find(focus)?.focus();
      if(focus===title && matchMedia('(max-width:985px)').matches) find('.eq-detail').scrollIntoView({block:'start'});
    }
  }
  async function load(focus,save=false) {
    if (busy) return;
    busy=true;
    if (!save) root.innerHTML='<p role="status">Loading equipment…</p>';
    root.querySelectorAll('button,select,input').forEach(el=>el.disabled=true);
    try {
      const headers={'X-Demo-Actor':actor.id};
      if (save) Object.assign(headers,{'Content-Type':'application/json','Idempotency-Key':pending.key});
      storageStatus?.(root,pending?'Saving…':'Loading…');
      const res=await fetch(api+'/equipment/'+(site+1),{headers,...(save?{method:'POST',body:pending.body}:{})});
      const data=await res.json();
      if (!root.isConnected) return;
      if (!res.ok && res.status<500) {
        storageStatus?.(root,'Rejected');
        pending=null;
        root.innerHTML=(local?controls():'')+'<p role="alert" tabindex="-1"></p><button data-refresh>Refresh register</button>';
        find('p').textContent=data.error;
        find('p').focus();
        return;
      }
      if (!res.ok || data.site!==site || data.actor!==actor.id || data.shiftId!==shiftId ||
          (save && data.receipt?.serial!==selected)) throw new Error();
      if(local) {
        if(data.org!==actor.org || !data.requestId || !Number.isFinite(Date.parse(data.asOf)) ||
           data.rows.some(r=>r.company!==actor.org || r.site!==site ||
             (actor.role==='guard' && r.holder?.id!==actor.id))) throw new Error();
        if(save) {
          const h=data.receipt,command=JSON.parse(pending.body);
          if(!h.signed || h.org!==actor.org || h.site!==site || h.actor!==actor.id ||
             h.kind!==command.kind || h.version!==command.version+1 ||
             !data.rows.find(r=>r.serial===selected)?.history.some(event=>event.requestId===h.requestId))
            throw new Error();
        }
        asOf=data.asOf;
      }
      rows=data.rows;
      storageStatus?.(root,data.receipt?(data.replay?'Recovered':'Saved'):'local demo',data.receipt?.requestId);
      pending=null;
      if (save && current() && !matches(current(),filter)) filter='All';
      const receipt=data.receipt;
      draw(focus,save?selected+' · '+past[receipt.kind]+' by '+receipt.by+(data.replay?' · Original receipt':''):'');
    } catch {
      storageStatus?.(root,pending?'Unconfirmed':'Unavailable');
      if (!root.isConnected) return;
      root.innerHTML=save?
        '<p role="alert">Signature unconfirmed. Retry to check the same receipt.</p><button data-retry>Retry save</button>':
        '<p role="alert">Register unavailable. Reload the demo shift.</p>';
      find('button')?.focus();
    } finally {busy=false;}
  }
  function switchRole(id,focus) {
    actor=roles().find(a=>a.id===id);
    filter='All';
    load(focus);
  }
  root.onchange=event=>{
    const el=event.target;
    // A signature applies only to the details the signer saw.
    if (el.form && el.matches('select')) el.form.elements.signed.checked=false;
    if (el.id==='eq-site') {
      site=Number(el.value);
      selected=null;
      history.replaceState(null,'','#equipment/'+(site+1));
      switchRole(roles().find(a=>a.role===actor.role)?.id??roles()[0].id,'#eq-site');
    } else if (el.id==='eq-actor') switchRole(el.value,'#eq-actor');
  };
  root.onclick=event=>{
    const button=event.target.closest('button');
    if (!button || busy) return;
    const d=button.dataset;
    if (d.serial) {selected=d.serial;draw(title);}
    else if (d.filter) {filter=d.filter;draw('[data-filter="'+filter+'"]');}
    else if (d.as) switchRole(d.as,title);
    else if (button.hasAttribute('data-refresh')) load('[data-refresh]');
    else if (button.hasAttribute('data-retry')) load(title,true);
  };
  root.onsubmit=event=>{
    event.preventDefault();
    if (busy || pending) return;
    const form=event.target;
    const body={...Object.fromEntries(new FormData(form)),signed:form.elements.signed.checked,
      shiftId,serial:selected,version:current().version,kind:form.dataset.kind,...(local?{org:actor.org,site:site+1}:{})};
    pending={key:crypto.randomUUID(),body:JSON.stringify(body)};
    load(title,true);
  };
  load();
}
