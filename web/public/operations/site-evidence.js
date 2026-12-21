const labels={preview:'Preview file',prepare:'Prepare download',download:'Download file',revoke:'Revoke download',
  hold:'Place hold',release:'Release hold',attach:'Attach sample'};
const messages={prepare:'Download prepared for one use. Confirm within 60 seconds.',revoke:'Download revoked.',
  hold:'Evidence hold placed.',release:'Evidence hold released.',attach:'Sample attached.',download:'Checksum verified. Download issued.',
  preview:'Checksum verified. Preview opened.'};

async function checksum(bytes) {
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
}
async function checkHistory(file,incident) {
  const encoder=new TextEncoder();
  if(!file.events.length || file.events.length!==file.version) return false;
  const checks=await Promise.all(file.events.map(async ({hash,...entry},i)=>{
    const previous=i?file.events[i-1].hash:null;
    return entry.sequence===i+1 && entry.prev===previous && entry.file===file.id &&
      entry.incident===incident && entry.sha256===file.sha256 &&
      await checksum(encoder.encode(JSON.stringify(entry)))===hash;
  }));
  return checks.every(Boolean);
}

export function mountCustody(root,{storageStatus,persistent,api,shiftId,id,profiles,investigationProfiles,escapeText:esc,badge,bookProof,showBookDenial,snapshotDate}) {
  const storage='custody-'+shiftId+id;
  const stamp=at=>snapshotDate.format(new Date(at))+' SAST';
  let actor=profiles.find(a=>a.role==='supervisor'),selected,model,pending,prior,busy=false,expiryTimer;
  try {actor=profiles.find(a=>a.id===sessionStorage.getItem(storage))??actor;} catch {}
  root.className='ic-desk ev-desk';
  root.innerHTML=`<div class="panel ic-bar">
    <label>Demo user<select>${profiles.map(p=>`<option value="${esc(p.id)}">${esc(p.label)}</option>`).join('')}</select></label>
    <div><a class="case-link" href="#incidents/${id}">← ${id}</a><strong data-site></strong></div>
    ${investigationProfiles?`<a class="case-link" data-investigation hidden href="#investigations/${id}">Investigation →</a>`:''}
    <button class="filter" data-refresh>Refresh evidence</button></div>
    <div data-view></div>`;
  const profile=root.querySelector('select'),view=root.querySelector('[data-view]'),site=root.querySelector('[data-site]');
  const investigation=root.querySelector('[data-investigation]');
  if(investigation) {
    root.querySelector('a').onclick=()=>{
      try {sessionStorage.setItem('desk-'+shiftId,actor.role==='auditor'?'supervisor-'+actor.org:actor.id);} catch {}
    };
    investigation.onclick=()=>{
      try {
        const key='investigation-'+shiftId;
        if(!investigationProfiles.some(p=>p.id===sessionStorage.getItem(key) && p.org===actor.org && p.site===actor.site))
          sessionStorage.setItem(key,'manager-'+actor.org);
      } catch {}
    };
  }
  profile.value=actor.id;
  profile.onchange=()=>{
    actor=profiles.find(a=>a.id===profile.value);
    try {sessionStorage.setItem(storage,actor.id);} catch {}
    pending=prior=null;
    load();
  };
  root.querySelector('[data-refresh]').onclick=()=>load();
  const button=(op,primary=false)=>`<button type="button" class="${primary?'primary-action':'filter'}" data-op="${op}">${labels[op]}</button>`;
  const state=f=>badge(f.state,f.state==='Accepted'?'':'high')+(f.hold?' '+badge('On hold','warn'):f.expired?' '+badge('Expired','high'):'');
  function gallery() {
    return `<aside><section class="panel ic-queue">
      <div class="ic-line"><h2>Evidence gallery</h2>${badge(String(model.files.length))}</div>
      ${model.canAdd?`<form data-add><label>Demo attachment<select name="sample">
        <option value="gate">Gate camera sample</option><option value="summary">Incident summary</option>
        <option value="timeline">Case timeline</option><option value="quarantine">Quarantine test</option>
      </select></label><button class="primary-action">Attach sample</button></form>`:''}
      <div class="ic-cases">${model.files.map(f=>`<button data-file="${f.id}" ${f.id===selected?'aria-current="true"':''}>
        <span class="ic-line"><span class="ic-id">${f.id}</span><span>${state(f)}</span></span>
        <strong>${esc(f.title)}</strong><small>${stamp(f.at)}</small></button>`).join('')||'<p class="ic-blank">No evidence attached.</p>'}</div>
      </section><p class="ic-caption">Generated samples and simulated scans only. No camera or personal files are used. ${persistent?'Encrypted samples and custody history stay in MariaDB. A restart cancels download access.':'Restarting clears the demo.'}</p></aside>`;
  }
  function detail(f) {
    if(!f) return '<section class="panel ic-blank">Select a sample to begin the custody record.</section>';
    const retention=f.expired?'Access expired. Custody history remains available.':
      f.hold?'Hold active. Retention extended until release.':
      f.until?'Access ends '+stamp(f.until):'Retained until 30 days after case closure.';
    const download=f.pending?(pending?.id===f.id?button('download',true):'')+button('revoke'):button('prepare');
    return `<article class="panel ic-card" tabindex="-1">
      <div class="ic-line"><span class="ic-id">${f.id} · ${f.name.endsWith('.png')?'PNG':'TXT'}</span><span>${state(f)}</span></div>
      <h2>${esc(f.title)}</h2><small>${esc(f.name)} · ${f.bytes.toLocaleString('en-ZA')} bytes · ${esc(f.events[0].actor)}</small>
      <div class="ev-digest"><strong>SHA-256</strong><code>${f.sha256}</code></div>
      ${f.state==='Quarantined'?'<p class="ic-risk">Blocked by the simulated scan. Preview and download are disabled.</p>':''}
      ${f.pending?`<p class="ic-help" data-expiry>Download expires ${stamp(f.pending)}. ${pending?.id===f.id?'':'Revoke to prepare again in this tab.'}</p>`:''}
      <div class="ic-buttons" data-access>${f.canRead?button('preview',!f.pending)+(model.supervisor?download:''):''}</div>
      <div data-preview></div>
      <div class="ic-line ev-retention"><div><strong>Retention</strong><small>${retention}</small></div>
      ${model.supervisor && !f.expired?button(f.hold?'release':'hold'):''}</div><div data-editor></div>
      </article>
      <section class="panel ic-history"><div class="ic-line"><h2>Chain of custody</h2>${badge('Event hashes verified')}</div>
      <small>${f.events.length} events · Latest first</small>
      <ol>${f.events.slice().reverse().map(e=>`<li><strong>${esc(e.action)}</strong><small>${esc(e.actor)} · ${stamp(e.at)}</small>
        ${e.reason?`<p>${esc(e.reason)}</p>`:''}<details><summary>Event ${e.sequence}</summary>
        <small>Request · ${e.requestId}</small><small>Event SHA-256 · ${e.hash}</small>
        <small>Previous · ${e.prev??'First event'}</small></details></li>`).join('')}</ol></section>`;
  }
  function draw(message='') {
    const file=model.files.find(f=>f.id===selected)??model.files[0];
    selected=file?.id;
    site.textContent=model.category+' · '+model.siteName;
    if(investigation) investigation.hidden=actor.role!=='supervisor';
    view.innerHTML=`<p role="status" tabindex="-1" class="ic-saved">${esc(message)}</p>
      <div class="ic-grid">${gallery()}<div>${detail(file)}</div></div>`;
    for(const el of view.querySelectorAll('[data-file]')) el.onclick=()=>{
      selected=el.dataset.file;draw();view.querySelector('article').focus();
    };
    const add=view.querySelector('[data-add]');
    if(add) add.onsubmit=e=>{e.preventDefault();load('attach',null,{sample:add.elements.sample.value});};
    clearTimeout(expiryTimer);
    if(file?.pending) expiryTimer=setTimeout(()=>{
      if(!root.isConnected || busy || file.id!==selected || !view.querySelector('[data-expiry]')) return;
      file.pending=null;
      if(pending?.id===file.id) pending=null;
      view.querySelector('[data-expiry]').textContent='Download expired. Prepare another to continue.';
      const access=view.querySelector('[data-access]');
      access.querySelector('[data-op=revoke]').remove();
      access.querySelector('[data-op=download]')?.remove();
      access.insertAdjacentHTML('beforeend',button('prepare'));
      access.querySelector('[data-op=prepare]').onclick=()=>load('prepare',file);
    },Math.max(0,Date.parse(file.pending)-Date.now()+50));
    for(const el of view.querySelectorAll('[data-op]')) el.onclick=()=>{
      const op=el.dataset.op;
      if(op!=='hold' && op!=='release') return load(op,file,op==='download'?{ticket:pending.ticket}:{});
      const slot=view.querySelector('[data-editor]');
      slot.innerHTML=`<form><label>${file.hold?'Release':'Hold'} reason<textarea required rows="2" maxlength="180" placeholder="Use a fictional reason"></textarea></label>
        <small>Changing a hold cancels any prepared download. Releasing after expiry ends file access.</small>
        <div class="ic-buttons"><button class="primary-action">${file.hold?'Confirm release':'Confirm hold'}</button><button type="button" class="filter">Cancel</button></div></form>`;
      const reason=slot.querySelector('textarea');
      reason.focus();
      reason.oninput=()=>reason.setCustomValidity(reason.value.trim() && !/[\r\n]/.test(reason.value)?'':'Enter a single line.');
      slot.querySelector('.filter').onclick=()=>{slot.replaceChildren();el.focus();};
      slot.querySelector('form').onsubmit=e=>{e.preventDefault();load(op,file,{reason:reason.value.trim()});};
    };
    if(message) view.querySelector('[role=status]').focus();
  }
  async function showContent(data,op) {
    const f=data.files.find(x=>x.id===selected);
    if(!f?.canRead || data.content?.id!==f.id) throw new Error();
    const bytes=Uint8Array.from(atob(data.content.base64),c=>c.charCodeAt(0));
    const sha=await checksum(bytes);
    if(f.sha256!==sha || bytes.length!==f.bytes) throw Object.assign(new Error(),{code:'INTEGRITY_ERROR'});
    if(!root.isConnected) return;
    const photo=f.name.endsWith('.png'),blob=new Blob([bytes],{type:photo?'image/png':'text/plain'});
    if(op==='download') {
      const link=document.createElement('a');
      link.download=f.name;link.href=URL.createObjectURL(blob);link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),1000);
      return;
    }
    const slot=view.querySelector('[data-preview]');
    slot.innerHTML=`<section class="ev-preview"><div class="ic-line"><strong>Verified preview</strong>
      <button class="filter">Close preview</button></div></section>`;
    slot.querySelector('button').onclick=()=>{slot.replaceChildren();view.querySelector('[data-op=preview]').focus();};
    const media=document.createElement(photo?'canvas':'pre');
    if(photo) {
      const bitmap=await createImageBitmap(blob);
      media.width=bitmap.width;media.height=bitmap.height;
      media.setAttribute('role','img');media.setAttribute('aria-label','Illustration of a guard booth and closed gate');
      media.getContext('2d').drawImage(bitmap,0,0);bitmap.close();
    } else media.textContent=new TextDecoder().decode(bytes);
    slot.querySelector('section').append(media);
    slot.scrollIntoView({block:'nearest'});
  }
  async function load(op,file,extra={}) {
    if(investigation && !op) investigation.hidden=true;
    if(busy || !root.isConnected) return;
    busy=true;
    storageStatus?.(root,op?'Saving':'Loading');
    const fields=op?{shiftId,op,org:actor.org,site:actor.site,version:model.version,
      file:file?.id??'',fileVersion:file?.version??0,...extra}:null;
    const signature=JSON.stringify([actor.id,fields]);
    if(op && prior?.signature!==signature) prior={signature,key:crypto.randomUUID()};
    const key=op?prior.key:undefined,body=op?{...fields,commandId:key}:null;
    if(!op) {site.textContent='';view.innerHTML='<p role="status">Loading evidence…</p>';}
    const controls=[...root.querySelectorAll('select,button,textarea')];
    controls.forEach(el=>el.disabled=true);
    try {
      const headers={'X-Demo-Actor':actor.id,...await bookProof(actor,body,key)};
      if(op) Object.assign(headers,{'Content-Type':'application/json','Idempotency-Key':key});
      const response=await fetch(api+'/site-incidents/'+id+'/evidence',{method:op?'POST':'GET',headers,
        cache:'no-store',signal:AbortSignal.timeout(8000),body:op?JSON.stringify(body):undefined});
      const data=await response.json();
      if(!root.isConnected) return;
      if(!response.ok) throw Object.assign(new Error(),{status:response.status,code:data.code});
      if(data.shiftId!==shiftId || data.actor!==actor.id || data.org!==actor.org || data.site!==actor.site ||
        data.incident!==id || (op && data.receipt?.commandId!==key)) throw new Error();
      if(!(await Promise.all(data.files.map(f=>checkHistory(f,id)))).every(Boolean))
        throw Object.assign(new Error(),{code:'INTEGRITY_ERROR'});
      if(!root.isConnected) return;
      const {content,ticket,...metadata}=data;
      model=metadata;
      if(op) selected=data.receipt.file;
      if(ticket) pending={id:selected,ticket};
      if(!data.files.some(f=>f.id===pending?.id && f.pending)) pending=null;
      prior=null;
      const issue=!data.replay && (op==='preview' || op==='download');
      draw(data.replay?'The original action was recorded. File access requires a new request.':issue?'Checking file…':messages[op]);
      if(issue) {
        await showContent({files:model.files,content},op);
        view.querySelector('[role=status]').textContent=messages[op];
      }
      storageStatus?.(root,op?'Saved':'Ready',data.receipt?.requestId);
    } catch(e) {
      if(!root.isConnected) return;
      storageStatus?.(root,e.status<500?'Rejected':op?'Unconfirmed':'Unavailable');
      if(e.status===403 && actor.role==='guard') {showBookDenial(view,actor,e.code);return;}
      const message=e.code==='INTEGRITY_ERROR'?'Checksum verification failed. File unavailable.':
        e.code==='DEMO_FULL'?'Demo capacity reached.':e.status===403?'Evidence unavailable for this profile or access has expired.':
        e.status===409?'The record changed. Refresh evidence before trying again.':'Could not confirm the request. Refresh evidence to check the latest events.';
      view.innerHTML=`<div class="panel ic-blank" role="alert">${message}</div>`;
    } finally {
      busy=false;controls.forEach(el=>el.disabled=false);
    }
  }
  load();
}
