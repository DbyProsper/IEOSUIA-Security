const endpoint='/api/preview/operations/posts';
const transitions={Draft:['Active','Archived'],Active:['Suspended'],Suspended:['Active','Archived'],Archived:[]};
const verbs={Active:'Activate',Suspended:'Suspend',Archived:'Archive'};
const stamp=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Johannesburg',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
const errors={
  STALE:'Another edit changed this site. Refresh before continuing.',
  SHIFT_CHANGED:'The demo restarted. Reload this page.',
  CUSTOMER_CHANGED:'Customer details changed. Refresh and select an active customer.',
  UNAVAILABLE:'This profile cannot access the requested record or action.',
  IN_USE:'This change would affect a linked post or contract. Check the site and refresh.',
  DUPLICATE:'That name or post code is already in use. Choose a different one.',
  COVERAGE:'Activation requires current contract coverage and an active customer. Check the site status.',
  INVALID_COMMAND:'Check names, area and instructions. Use letters and numbers for names and avoid special characters.',
  FULL:'This demo register has reached its limit.',
  ARCHIVED:'Archived records are read only.'
};
const count=(n,noun)=>n+' '+noun+(n===1?'':'s');
const badge=state=>`<span class="gp-badge" data-state="${state}">${state}</span>`;
const action=(op,label,primary=false)=>`<button type="button" class="${primary?'gp-primary':''}" data-action="${op}">${label}</button>`;
const changes=(state,op,covered,canArchive=true)=>transitions[state].filter(next=>
  (next!=='Active'||covered) && (next!=='Archived'||canArchive))
  .map(next=>action(op+'-'+next,verbs[next]+(op==='siteState'?' site':''))).join('');
const option=(id,name)=>`<option value="${id}">${name}</option>`;

export function siteDetails(s,admin,esc) {
  const writable=s.state!=='Archived',canActivate=s.state==='Active' && s.covered;
  const inUse=s.posts.some(p=>p.refs.length || p.state==='Active');
  const pending=s.posts.some(p=>p.state!=='Archived');
  const buildingName=id=>esc(s.buildings.find(b=>b.id===id)?.name??'');
  function post(p) {
    return `<article data-post="${p.id}"><div class="gp-row"><span class="gp-code">${esc(p.code)}</span>
      <strong>${esc(p.name)}</strong>${badge(p.state)}</div><p>${esc(p.instructions)}</p>
      ${p.refs.length?`<p class="gp-lock"><b>In use</b> · ${p.refs.map(esc).join(' · ')}</p>`:
        writable && p.state!=='Archived'?`<div class="gp-row gp-actions">
        ${changes(p.state,'postState',canActivate)}${s.buildings.length>1?action('move','Move') : ''}</div>`:''}</article>`;
  }
  function group(b) {
    const list=s.posts.filter(p=>p.buildingId===b.id);
    return `<section class="panel"><header class="gp-row"><h3>${esc(b.name)}</h3><small>${count(list.length,'post')}</small></header>
      ${list.map(post).join('') || '<p class="gp-empty">No posts in this building yet.</p>'}</section>`;
  }
  function event(h) {
    const {before,after}=h;
    const description={site:'Site created',building:'Building added',post:'Post added',
      move:buildingName(before?.buildingId)+' → '+buildingName(after.buildingId),
      siteState:'Site',postState:'Post'}[h.op];
    return `<article><strong>${description}${after.name?' · '+esc(after.name):''}</strong>
      ${after.code?' · '+esc(after.code):''}${after.state?' · '+(before?before.state+' → ':'')+after.state:''}
      <small>${esc(h.by)} · ${stamp.format(h.at)} SAST · v${h.version}</small></article>`;
  }
  return `<section class="panel gp-site"><div class="gp-row"><small>${esc(s.area)} · ${s.number}</small>${badge(s.state)}</div>
    <h2>${esc(s.name)}</h2><p>${esc(s.customer??'No customer assigned')} ·
      ${s.covered?`<b>Covered under v${s.terms}</b>`:'<b class="gp-warning">No current coverage</b>'}</p>
    ${!canActivate && writable?'<p>New posts stay in draft until this site is active with current coverage.</p>':''}
    <div class="gp-row gp-links">${admin?`<a href="#contracts/${s.number}" data-admin>Service contract</a><a href="#customers" data-admin>Customers</a>`:''}
    ${!admin && s.shiftSite?`<a href="#zones/${s.site}">Geofence</a>`:''}
    ${!admin && s.shiftSite?`<a href="#staffing/${s.site}">Post staffing →</a>`:''}
    ${s.shiftSite?`<a href="#sites/${s.site}">Shift site</a><a href="#report/${s.site}">Shift report</a>`:'<small>Planning only · Outside the demo shift</small>'}</div>
    <details><summary>Site contacts (${s.contacts.length})</summary>
    ${s.contacts.map(c=>`<p>${esc(c.name)} · ${esc(c.role)}</p>`).join('')||'<p>No eligible operational contacts.</p>'}</details>
    ${admin && writable?inUse?'<small>Active or linked posts prevent site suspension.</small>':
      `<div class="gp-row gp-actions">${changes(s.state,'siteState',s.covered,!pending && !s.contractOpen)}</div>
        ${pending || s.contractOpen?'<small>Archive all posts and clear draft or ongoing contracts before archiving this site.</small>':''}`:''}
    </section>
    <div class="gp-row gp-tools"><h3>${count(s.buildings.length,'building')} · ${count(s.posts.length,'post')}</h3>
      ${writable?action('building','Add building',!s.buildings.length)+(s.buildings.length?action('post','+ Add post',true):''):''}</div>
    ${s.buildings.map(group).join('') || '<p class="gp-empty">Add a building to register its first guard post.</p>'}
    <details class="panel gp-history"><summary>Change history (${s.history.length})</summary>
      ${s.history.map(event).join('')||'<p>No changes recorded.</p>'}</details>`;
}

export function mountPosts(root,actors,shiftId,esc,initial,remember,selectCustomer,requestedSite,storageStatus) {
  if(!document.querySelector('#posts-style')) {
    const link=document.createElement('link');
    link.id='posts-style';
    link.rel='stylesheet';
    link.href=new URL('./posts.css',import.meta.url);
    document.head.append(link);
  }
  root.innerHTML=`<div class="gp-row gp-profiles"><label>Demo profile<select id="gp-profile">
      ${actors.map(a=>option(esc(a.id),esc(a.label))).join('')}</select></label>
      <button id="gp-refresh">Refresh</button><small>Fictional data · ${storageStatus?'Saved by company':'Resets on restart'}</small></div>
    <p role="status" tabindex="-1"></p><div id="gp-body"></div>`;
  const $=q=>root.querySelector(q);
  const profile=$('#gp-profile'),refresh=$('#gp-refresh'),status=$('[role=status]'),body=$('#gp-body');
  if(initial) profile.value=initial;
  let model,current,controller,selected=requestedSite;
  function message(text,warn=false) {
    status.textContent=text;
    status.classList.toggle('gp-error',warn);
    if(text) status.focus();
  }
  function render(focus=false) {
    const admin=model.role==='company_admin';
    current=model.sites.find(s=>s.site===selected);
    if(!selected) current=model.sites[0];
    selected=current?.site??selected;
    body.innerHTML=`<div class="gp-grid"><section class="panel gp-list">
      <header class="gp-row"><h3>Sites (${model.sites.length})</h3>${admin && model.customers.length?action('site','+ New site'):''}</header>
      <div>${model.sites.map(s=>`<button data-site="${s.site}" aria-pressed="${s===current}">
      ${esc(s.name)}<small>${s.state} · ${count(s.posts.length,'post')}</small></button>`).join('')}</div></section>
      <div id="gp-detail" tabindex="-1">${current?siteDetails(current,admin,esc):
        '<p>This site is unavailable for this profile. Select a listed site or change profile.</p>'}</div></div>`;
    if(focus) $('#gp-detail').focus();
  }
  function edit(command,p) {
    const [op,state]=command.split('-');
    const s=current,create=op==='site';
    const name=label=>`<label>${label}<input name="name" required maxlength="60"></label>`;
    const buildings=()=>`<label>${p?'Move to':'Building'}<select required name="buildingId">
      ${s.buildings.filter(b=>b.id!==p?.buildingId).map(b=>option(b.id,esc(b.name))).join('')}</select></label>`;
    let title,fields;
    if(create) {
      title='New site';
      fields=`<label>Active customer<select required name="customerId">${model.customers.map(c=>option(c.id,esc(c.name)+' · '+esc(c.reference))).join('')}</select></label>
        ${name('Site name')}<label>Area<input name="area" required maxlength="60"></label><p>New sites start in draft. Add a service contract before activation.</p>`;
    } else if(op==='building') {
      title='Add building';
      fields=name('Building name');
    } else if(op==='post') {
      title='Add post';
      fields=`${buildings()}${name('Post name')}
        <label>Post code<input name="code" required minlength="2" maxlength="16" pattern="[a-zA-Z0-9][a-zA-Z0-9\\-]{1,15}" placeholder="EAST-01"></label>
        <small>Use 2–16 letters, digits or hyphens. Each code must be unique at this site.</small>
        <label>Post instructions<input name="instructions" required maxlength="180"></label>`;
    } else if(op==='move') {
      title='Move '+esc(p.name);
      fields=buildings();
    } else {
      title=verbs[state]+(p?' post':' site');
      fields=`<p>${esc((p??s).name)} · ${(p??s).state} → ${state}</p>${state==='Archived'?'<p>Archived records become permanently read only.</p>':''}`;
    }
    message('');
    $('#gp-detail').innerHTML=`<form class="panel"><small>${create?'Company '+model.org:esc(s.name)}</small><h2>${title}</h2>${fields}
      <div class="gp-row"><button class="gp-primary">${state?'Confirm '+verbs[state].toLowerCase():op==='move'?'Move post':op==='building'?'Save building':'Save draft'}</button>
      ${action('cancel','Cancel')}</div></form>`;
    const form=$('form');
    form.querySelector('input,select,button').focus();
    form.onsubmit=e=>{
      e.preventDefault();
      const values=Object.fromEntries(new FormData(form));
      for(const k in values) values[k]=values[k].trim();
      if(create) values.customerVersion=model.customers.find(c=>c.id===values.customerId)?.version;
      if(p) values.postId=p.id;
      if(state) values.state=state;
      request({op,values,org:model.org,site:create?0:s.site,version:create?0:s.version,shiftId});
    };
  }
  async function request(data) {
    controller?.abort();
    controller=new AbortController();
    const {signal}=controller,actor=profile.value;
    body.inert=true;
    profile.disabled=refresh.disabled=!!data;
    if(!data) body.replaceChildren();
    status.textContent=data?'Saving…':'Loading…';
    try {
      const headers={'X-Demo-Actor':actor};
      if(data) Object.assign(headers,{'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()});
      const res=await fetch(endpoint,{method:data?'POST':'GET',headers,signal,body:JSON.stringify(data)});
      const out=await res.json();
      if(signal.aborted) return;
      if(!res.ok) {
        storageStatus?.(root,data?'Unconfirmed':'Unavailable');
        if(!['DUPLICATE','INVALID_COMMAND'].includes(out.code)) body.replaceChildren();
        return message(errors[out.code]??'Change unavailable. Refresh and check the site.',true);
      }
      if(out.actor!==actor || out.shiftId!==shiftId) return message(errors.SHIFT_CHANGED,true);
      if(data && (out.receipt?.version!==data.version+1 || out.receipt.actor!==actor)) throw Error();
      storageStatus?.(root,data?(out.replay?'Recovered':'Saved'):'local demo',out.receipt?.requestId);
      model=out;
      remember(actor);
      if(data) selected=out.receipt.site;
      render();
      message(data?'Saved · '+current.name+' · v'+current.version:'');
    } catch {
      if(!signal.aborted) {
        storageStatus?.(root,data?'Unconfirmed':'Unavailable');
        body.replaceChildren();
        message('Refresh to check the latest state before continuing.',true);
      }
    } finally {
      if(!signal.aborted) body.inert=profile.disabled=refresh.disabled=false;
    }
  }
  profile.onchange=()=>{selected=requestedSite;request();};
  refresh.onclick=()=>request();
  body.onclick=e=>{
    if(e.target.closest('a[data-admin]')) selectCustomer(model.actor);
    const button=e.target.closest('button[type=button],button[data-site]');
    if(!button) return;
    const {site,action}=button.dataset;
    if(site || action==='cancel') {
      if(site) selected=Number(site);
      message('');
      render(true);
    } else {
      const post=button.closest('[data-post]')?.dataset.post;
      edit(action,current?.posts.find(p=>p.id===post));
    }
  };
  request();
  return ()=>controller?.abort();
}
