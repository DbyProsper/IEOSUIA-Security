const messages={
  DUPLICATE_ROUTE:'Choose a different route name for this site.',
  DUPLICATE_POINT:'Give each checkpoint a different label.',
  DUPLICATE_POSITION:'Two checkpoints share the same position. Move one on the map.',
  UNCHANGED:'Change a checkpoint or the route name before saving.',
  STATE:'This action is unavailable. Refresh to check the latest version.',
  STALE:'Someone changed this route. Cancel editing and refresh before continuing.',
  SHIFT_CHANGED:'The demo restarted. Reload the page.',
  INACTIVE:'This route or site is no longer active.',UNAVAILABLE:'Access unavailable. Refresh the route list.',
  FULL:'The preview limit for this route or site has been reached.',
  INVALID_COMMAND:'Check the names, instructions and map positions before saving.'
};
const success={save:'Draft saved. Switch to the site supervisor to approve.',approve:'Approved. Switch to the operations manager to make this version effective.',
  publish:'Route is effective for future patrols.',discard:'Proposed version discarded.',retire:'Route retired. Earlier versions remain available.'};
const time=at=>new Date(at).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Africa/Johannesburg'});
const button=(op,label,cls='')=>`<button type="button" class="${cls}" data-action="${op}">${label}</button>`;
const primary=(op,label)=>button(op,label,'sf-primary');
const pos=(n,length)=>30+n*length/100;

// A 5 by 5 grid leaves room for every default pin, even on a 16-stop route.
function newPoint(site,points) {
  const slots=[10,30,50,70,90];
  for(const y of slots) {
    for(const x of slots) {
      if(!points.some(p=>Math.abs(p.x-x)<9 && Math.abs(p.y-y)<10))
        return {id:null,site,label:'',instructions:'',x,y};
    }
  }
}

// The local schematic uses a 0–100 grid inside the site boundary. No location data or tile requests.
function plan(points,selected,editing) {
  const xy=p=>[pos(p.x,540),pos(p.y,270)];
  return `<svg viewBox="0 0 600 330" class="pr-map" role="img" aria-label="Site plan showing ${points.length} checkpoints in order">
    <defs><pattern id="pr-grid" width="22" height="22" patternUnits="userSpaceOnUse"><path d="M22 0H0V22" stroke="#d8e4d6" stroke-width="1"/></pattern></defs>
    <rect width="600" height="330" fill="url(#pr-grid)"/>
    <rect x="30" y="30" width="540" height="270" rx="12" stroke="#98b19e" stroke-dasharray="4 5"/>
    <path stroke="#fff" stroke-width="32" d="M0 256H600M85 256V82H494V256M300 330V80"/>
    <path d="M0 256H600M300 330V80" stroke-dasharray="7 8" stroke="#cad8ca" stroke-width="2"/>
    <g fill="#cedbd2" stroke="#adc3b5">
      <path d="M139 119H260V170H216V220H139Z"/><rect x="348" y="126" width="106" height="80" rx="4"/>
    </g>
    <g stroke="none" fill="#b5d1ad">${[[236,202],[255,202],[370,226],[390,226],[410,226],[117,141],[117,163],[117,185],[470,65],[449,65],[428,65]]
      .map(([x,y])=>`<circle cx="${x}" cy="${y}" r="8"/>`).join('')}</g>
    <path stroke="#2d5445" stroke-width="2" d="M565 56V17m-6 10 6-10 6 10"/>
    <text x="539" y="27" font-size="15" fill="#2d5445">N</text>
    <polyline points="${points.map(p=>xy(p).join(',')).join(' ')}" stroke="#fff" stroke-width="9"/>
    <polyline points="${points.map(p=>xy(p).join(',')).join(' ')}" stroke="#147054" stroke-width="5" stroke-dasharray="9 6"/>
    ${points.map((p,i)=>`<g data-pin="${i}" transform="translate(${xy(p).join(' ')})">
      ${selected===i?'<circle r="27" fill="#cfe98f" opacity=".8"/>':''}
      <circle r="18" fill="${selected===i?'#103e32':'#187657'}" stroke="white" stroke-width="3"/>
      <text text-anchor="middle" y="6" font-size="18" font-weight="700" fill="white">${i+1}</text></g>`).join('')}
  </svg><small>${editing?'Select a pin, then click the map to move it or enter X and Y.':'Select a pin to view its instructions.'} · Simulated site plan</small>`;
}

export function mountRoutes(root,actors,shiftId,esc,selection,storageStatus) {
  for(const [id,name] of [['sf-style','staffing'],['pr-style','patrol-routes']]) {
    if(document.getElementById(id)) continue;
    const link=document.createElement('link');
    link.rel='stylesheet';
    link.id=id;
    link.href=new URL('./'+name+'.css',import.meta.url);
    document.head.append(link);
  }
  const nav=document.querySelector('#nav a[data-view="routes"]');
  nav?.scrollIntoView({block:'nearest'});
  const life=new AbortController(),find=q=>root.querySelector(q);
  const options=(rows,id,label,chosen)=>rows.map(row=>`<option value="${esc(id(row))}" ${id(row)===chosen?'selected':''}>${esc(label(row))}</option>`).join('');
  let data,site,route,version,draft,index=0,busy=false;
  selection.actor=actors.find(a=>a.id===selection.actor)?.id??actors[0].id;
  root.innerHTML=`<div class="sf-line sf-tools"><label>Demo profile<select id="pr-actor">${options(actors,a=>a.id,a=>a.label,selection.actor)}</select></label>
    <label>Site<select id="pr-site"></select></label>${button('refresh','Refresh')}<a href="#patrols">Shift patrols →</a></div>
    <p role="status" tabindex="-1"></p><div id="pr-work"></div>`;
  const work=find('#pr-work'),note=find('[role=status]');
  const manager=()=>data.role==='operations_manager';
  const active=()=>site.state==='Active';
  const model=()=>draft??version;
  function status(message='',error=false) {
    note.classList.toggle('sf-warn',error);
    note.textContent=message;
    if(message) note.focus();
  }
  function select() {
    site=data.sites.find(s=>s.site===selection.site)??data.sites[0];
    route=site?.routes.find(r=>r.id===selection.route)??site?.routes.find(r=>!r.retired)??site?.routes[0];
    const selectedVersion=route && route.id===selection.route?route.versions.find(v=>v.number===selection.version):null;
    version=selectedVersion??route?.versions.find(v=>['Draft','Approved'].includes(v.state))??
      route?.versions.find(v=>v.state==='Effective')??route?.versions.at(-1);
    Object.assign(selection,{site:site?.site,route:route?.id,version:version?.number});
    find('#pr-site').innerHTML=options(data.sites,s=>s.site,s=>s.name,site?.site);
    index=0;
    draft=null;
    draw();
  }
  function controls() {
    if(draft) return primary('save','Save draft')+button('cancel','Cancel');
    if(!route || route.retired || !active()) return '';
    const pending=route.versions.find(v=>['Approved','Draft'].includes(v.state));
    if(pending && pending!==version) return button('latest','View proposed v'+pending.number);
    if(!manager()) return version.state==='Draft'?primary('approve','Approve version'):'';
    if(version.state==='Approved') return primary('publish','Make effective');
    if(version.state==='Draft') return primary('edit','Edit draft');
    return version.state==='Effective'?primary('edit','Revise route'):'';
  }
  function draw() {
    root.querySelectorAll('.sf-tools :is(button,select)').forEach(el=>el.disabled=!!draft);
    if(!site) {
      work.innerHTML='<p>No assigned sites for this profile.</p>';
      return;
    }
    const current=route?.versions.find(v=>v.state==='Effective');
    const proposed=['Approved','Draft'].includes(version?.state);
    const canManage=manager() && active() && !draft;
    const m=model();
    work.innerHTML=`<div class="sf-line pr-tools">
      ${!draft && route?`<label>Route<select id="pr-route">${options(site.routes,r=>r.id,r=>{
        const v=r.versions.find(v=>v.state==='Effective')??r.versions.at(-1);
        return v.name+(r.retired?' · Inactive':'');
      },route.id)}</select></label>
      <label>Version<select id="pr-version">${options([...route.versions].reverse(),v=>v.number,v=>'v'+v.number+' · '+v.state,version.number)}</select></label>`:''}
      ${draft?`<label>Route name<input id="pr-name" maxlength="60" value="${esc(m.name)}" required></label>`:''}
      ${canManage?button('new','+ New route'):''}</div>`;
    if(!m) {
      work.insertAdjacentHTML('beforeend','<section class="panel pr-empty"><h2>No routes yet</h2><p>An operations manager can create a route at an active site.</p></section>');
      return;
    }
    const run=route?.run;
    work.insertAdjacentHTML('beforeend',`<section class="pr-title sf-line"><div><h2>${draft?(route?'Revise route':'New route'):esc(m.name)}</h2>
      <small>${esc(site.name)} · ${m.points.length} checkpoint${m.points.length===1?'':'s'} · ${current?'Effective v'+current.number:'No effective version'}</small></div>
      <div class="sf-line">${controls()}</div></section>
      ${run?`<p class="pr-run">${run.id} · ${run.state} · ${run.completed} of ${route.versions[run.version-1].points.length} recorded on <b>v${run.version}</b>.
        ${!draft && version.number!==run.version?button('original','View patrol v'+run.version,'sf-link'):'This patrol keeps its original order.'}</p>`:''}
      ${!draft && proposed?`<p class="sf-note">${version.state==='Draft'?'A site supervisor must approve this version.':'Approved. The operations manager can make this version effective.'}</p>`:''}
      <div class="sf-grid">
        <section class="panel"><div class="sf-line"><h2>Route preview</h2><small>${draft?'Editing draft':'v'+version.number+' · '+version.state}</small></div>
          <div id="pr-plan"></div><div id="pr-detail"></div>
          <security-map data-site="${site.site}" data-route="patrol-routes" data-actor="${esc(selection.actor)}"></security-map>
        </section>
        <section class="panel"><div class="sf-line"><h2>Checkpoint order</h2>${draft && m.points.length<16?button('add','+ Add checkpoint','sf-link'):''}</div>
          <div id="pr-order"></div>
          ${draft?'<p>Select a checkpoint to edit its label, instructions and position.</p>':''}
        </section>
      </div>
      ${route && !draft?`<section class="panel pr-log">
        <details><summary>Version history · ${route.versions.length}</summary>
          ${[...route.versions].reverse().map(v=>`<article><b>v${v.number} · ${esc(v.name)} · ${v.state}</b>
          ${v.effectiveAt!=null?`<p>Effective ${time(v.effectiveAt)}${v.endedAt!=null?' – '+time(v.endedAt):''} SAST</p>`:''}
          ${v.reason?`<p>${esc(v.reason)}</p>`:''}
          ${route.history.filter(e=>e.number===v.number).map(e=>`<p>${time(e.at)} · ${esc(e.by)} · ${e.to}</p>`).join('')}</article>`).join('')}
        </details>
        ${canManage && !route.retired && (proposed || (current===version && !route.versions.some(v=>['Approved','Draft'].includes(v.state))))?
          proposed?`<details><summary>Discard proposed version</summary><p>This version will remain in history.</p>${button('discard','Discard v'+version.number,'sf-danger')}</details>`:
          `<details><summary>Retire route</summary><p>Stops future use. Patrols already assigned keep their version.</p><label>Retirement reason<input id="pr-reason" maxlength="160" required></label>${button('retire','Confirm retirement','sf-danger')}</details>`:''}
      </section>`:''}`);
    focusPoint();
  }
  function redrawMap() {
    find('#pr-plan').innerHTML=plan(model().points,index,!!draft);
  }
  function focusPoint(focus=false) {
    const {points}=model(),point=points[index];
    redrawMap();
    find('#pr-order').innerHTML=points.map((p,i)=>`<div class="pr-row">
      <button type="button" data-index="${i}" aria-pressed="${i===index}"><span>${i+1}</span><b>${esc(p.label||'Untitled checkpoint')}</b></button>
      ${draft?`<div>${[-1,1].map(d=>`<button type="button" data-move="${d}" data-at="${i}" aria-label="Move checkpoint ${i+1} ${d===1?'down':'up'}" ${!points[i+d]?'disabled':''}>${d===1?'↓':'↑'}</button>`).join('')}</div>`:''}</div>`).join('');
    find('#pr-detail').innerHTML=`<article><h3>${index+1} · ${draft?'Checkpoint details':esc(point.label)}</h3>
      ${draft?`<label>Checkpoint label<input data-field="label" maxlength="48" value="${esc(point.label)}" required></label>
        <label>Instructions<input data-field="instructions" maxlength="180" value="${esc(point.instructions)}" required></label>
        <div class="pr-coords">${['x','y'].map(k=>`<label>Map ${k.toUpperCase()} (0–100)<input data-field="${k}" type="number" min="0" max="100" value="${point[k]??''}" required></label>`).join('')}</div>
        ${points.length>1?button('remove','Remove checkpoint','sf-danger'):''}`:
        `<p>${esc(point.instructions)}</p><small>Map position · X ${point.x} &nbsp; Y ${point.y}</small>`}</article>`;
    if(focus) find(draft?'[data-field="label"]':'#pr-detail h3').scrollIntoView({block:'nearest'});
  }
  async function request(op='refresh',values={}) {
    if(busy) return;
    busy=true;
    status();
    const body=op==='refresh'?null:{op,shiftId,site:site.site,org:data.org,route:route?.id??null,revision:route?.revision??0,values};
    if(!body) work.replaceChildren();
    root.inert=true;
    storageStatus?.(root,body?'Saving':'Loading');
    let rejected=false;
    try {
      const response=await fetch('/api/preview/operations/patrol-routes',{method:body?'POST':'GET',
        headers:{'X-Demo-Actor':selection.actor,'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()},
        body:body?JSON.stringify(body):undefined,signal:AbortSignal.any([life.signal,AbortSignal.timeout(8000)])});
      const m=await response.json();
      if(life.signal.aborted) return;
      if(!response.ok) {
        rejected=true;
        storageStatus?.(root,response.status===503?'Unavailable':'Rejected');
        throw new Error(m.code);
      }
      if(body && !m.receipt?.requestId) throw Error();
      if(m.shiftId!==shiftId || m.actor!==selection.actor) throw new Error('SHIFT_CHANGED');
      storageStatus?.(root,body?(m.replay?'Recovered':'Saved'):'local demo',m.receipt?.requestId);
      data=m;
      if(body) Object.assign(selection,{route:m.receipt.route,version:op==='discard'?null:m.receipt.number});
      select();
      root.inert=false;
      if(body) status(success[op]);
    } catch(e) {
      if(!life.signal.aborted && !rejected) storageStatus?.(root,body?'Unconfirmed':'Unavailable');
      root.inert=false;
      if(!life.signal.aborted) status(messages[e.message]??'Unable to confirm. Refresh and check version history.',true);
    } finally {busy=false;}
  }
  function save() {
    const name=draft.name.trim();
    if(!name) return status('Enter a route name.',true);
    const points=draft.points.map(p=>({...p,label:p.label.trim(),instructions:p.instructions.trim()}));
    const invalid=points.findIndex(p=>!p.label || !p.instructions || [p.x,p.y].some(n=>!Number.isInteger(n) || n<0 || n>100));
    if(invalid>=0) {
      index=invalid;
      focusPoint();
      status('Complete the label, instructions and map position for checkpoint '+(index+1)+'.',true);
      return;
    }
    request('save',{name,points});
  }
  root.oninput=e=>{
    if(!draft) return;
    const el=e.target,k=el.dataset.field,p=draft.points[index];
    if(el.id==='pr-name') draft.name=el.value;
    if(!k) return;
    if(k==='x' || k==='y') {
      p[k]=el.validity.valid?el.valueAsNumber:null;
      redrawMap();
    } else {
      p[k]=el.value;
      if(k==='label') find('[data-index="'+index+'"] b').textContent=p.label||'Untitled checkpoint';
    }
  };
  root.onchange=e=>{
    const el=e.target;
    if(el.id==='pr-actor') {
      selection.actor=el.value;
      request();
    } else if(el.id==='pr-site' || el.id==='pr-route' || el.id==='pr-version') {
      status();
      if(el.id==='pr-site') Object.assign(selection,{site:Number(el.value),route:null,version:null});
      if(el.id==='pr-route') Object.assign(selection,{route:el.value,version:null});
      if(el.id==='pr-version') selection.version=Number(el.value);
      select();
    }
  };
  root.onclick=e=>{
    if(busy) return;
    const b=e.target.closest('button'),pin=e.target.closest('[data-pin]'),map=e.target.closest('.pr-map');
    if(pin || b?.hasAttribute('data-index')) {
      index=Number(pin?.dataset.pin??b.dataset.index);
      focusPoint(true);
      return;
    }
    if(map && draft) {
      const {x,y}=new DOMPoint(e.clientX,e.clientY).matrixTransform(map.getScreenCTM().inverse());
      const scale=(v,len)=>Math.max(0,Math.min(100,Math.round((v-30)*100/len)));
      Object.assign(draft.points[index],{x:scale(x,540),y:scale(y,270)});
      focusPoint();
      return;
    }
    if(!b) return;
    status();
    const op=b.dataset.action;
    if(b.dataset.move) {
      const i=Number(b.dataset.at);
      index=i+Number(b.dataset.move);
      draft.points.splice(index,0,draft.points.splice(i,1)[0]);
      focusPoint();
      find('[data-index="'+index+'"]').focus();
    } else if(op==='edit' || op==='new') {
      if(op==='new') {
        route=null;
        index=0;
        draft={name:'',points:[newPoint(site.site,[])]};
      } else draft={name:version.name,points:structuredClone(version.points)};
      draw();
      find('#pr-name').focus();
    } else if(op==='add') {
      index=draft.points.length;
      draft.points.push(newPoint(site.site,draft.points));
      draw();
      find('[data-field="label"]').focus();
    } else if(op==='remove') {
      draft.points.splice(index,1);
      index=Math.max(0,index-1);
      draw();
    } else if(op==='cancel') select();
    else if(op==='latest' || op==='original') {
      selection.version=op==='latest'?null:route.run.version;
      select();
    } else if(op==='save') save();
    else if(op==='retire') {
      const reason=find('#pr-reason').value.trim();
      if(!reason) return status('Enter a retirement reason.',true);
      request(op,{reason});
    } else request(op);
  };
  request();
  return ()=>life.abort();
}
