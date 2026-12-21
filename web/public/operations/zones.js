const endpoint='/api/preview/operations/zones';
const samples={near:'Near · 35 m north',edge:'Boundary test · 100 m north',far:'Far · 160 m north',
  poor:'Poor accuracy',stale:'Stale reading',outlier:'Possible outlier'};
const titles={save:'Draft saved',verify:'Draft verified',publish:'Zone published',discard:'Proposal discarded',
  retire:'Zone retired',check:'Sample checked'};
const errors={STALE:'The site changed. Refresh before continuing.',SHIFT_CHANGED:'The demo restarted. Reload this page.',
  GEOMETRY:'Choose a centre within 200 m of the site and a whole radius from 10 to 300 m.',
  UNAVAILABLE:'Access or consent changed. Refresh to check this site.',FULL:'The demo history is full.',
  NO_ZONE:'Publish a zone before checking a sample.'};
const stamp=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Johannesburg',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',second:'2-digit'});
const button=(op,label,primary=false)=>`<button type="button" data-action="${op}" class="${primary?'zn-primary':''}">${label}</button>`;
const coords=p=>p.lat.toFixed(6)+', '+p.lng.toFixed(6);
const version=z=>z?'v'+z.version+' · '+z.radius+' m':'None';
const unit=Math.PI*6371000/180;

function diagram(s,proposal,check,editing) {
  const xUnit=unit*Math.cos(s.anchor.lat*Math.PI/180);
  const offset=p=>[(p.lng-s.anchor.lng)*xUnit,(s.anchor.lat-p.lat)*unit];
  const zones=[s.active,proposal].filter(Boolean);
  const span=Math.max(205,...zones.map(z=>Math.hypot(...offset(z))+z.radius+22));
  const scale=160/span;
  const xy=p=>offset(p).map(v=>v*scale);
  const circle=(z,draft)=>{
    const [x,y]=xy(z),color=draft?'#9c5a00':'#16714d';
    return `<g transform="translate(${x} ${y})" stroke="${color}" fill="${color}">
      <circle r="${z.radius*scale}" fill-opacity=".14" stroke-width="2.5" ${draft?'stroke-dasharray="7 4"':''}/>
      <path d="M-6 0H6M0 -6V6" stroke-width="2"/></g>`;
  };
  const [cx,cy]=check?xy(check.reading):[0,0];
  const plot=check && Math.abs(cy)<154;
  const color=check?.outside?'#a73323':check?.reasons.length?'#995100':'#2158a1';
  return `<svg viewBox="-260 -160 520 320" role="img" aria-label="Illustrated zone plan centred on the site" data-scale="${scale}">
    <defs><pattern id="zn-grid" width="${50*scale}" height="${50*scale}" patternUnits="userSpaceOnUse">
      <path d="M0 ${50*scale}V0H${50*scale}" fill="none" stroke="#ccdacf" stroke-width="1"/></pattern></defs>
    <rect x="-260" y="-160" width="520" height="320" fill="#eff4ed"/>
    ${s.mapAvailable?`<g transform="rotate(-13)" fill="#d9e2d8">
      <path d="M-310 -70H300M-305 110H300M-149 -240V210M124 -210V230" fill="none" stroke="white" stroke-width="12"/>
      <path d="M-310 -70H300M-305 110H300M-149 -240V210M124 -210V230" fill="none" stroke="#d5ded5" stroke-dasharray="5 6"/>
      <path d="M-112 -42H-30V0H-74V42H-112ZM35 10H90V70H35ZM-60 54H-5V84H-60ZM158 -44H230V22H158ZM-241 -46H-180V-3H-241ZM-82 -144H64V-98H-82Z"/>
      <path d="M-320 42Q-210 16 -135 148T330 116" fill="none" stroke="#c6dfdf" stroke-width="22"/>
      </g>`:''}
    <rect x="-260" y="-160" width="520" height="320" fill="url(#zn-grid)"/>
    ${s.active?circle(s.active,false):''}${proposal?circle(proposal,true):''}
    <circle r="6" fill="#142b23" stroke="white" stroke-width="2"/>
    ${plot?`<g fill="${color}"><circle cx="${cx}" cy="${cy}" r="${check.reading.accuracy*scale}" opacity=".18"/>
      <circle cx="${cx}" cy="${cy}" r="7" stroke="white" stroke-width="2.5"/></g>`:''}
    <g fill="#29473b" font-size="15" font-weight="600"><text x="227" y="-130">N</text>
      <path d="M233 -124l-7 18 7-4 7 4Z"/><text x="-238" y="131">100 m</text>
      <path d="M-238 136v6h${100*scale}v-6" stroke="#29473b" stroke-width="2" fill="none"/></g>
    </svg><div class="zn-legend"><span>● Site</span>${s.active?'<b>━ Effective</b>':''}
    ${proposal?'<strong>┄ Proposal</strong>':''}${check?`<span style="color:${color}">● Last check · ${samples[check.sample]}${plot?'':' (outside view)'}</span>`:''}</div>
    <small>${s.mapAvailable?'Demo Atlas · Illustrated plan':'Map unavailable · Local distance grid only'}${editing?' · Click to set the centre':''}</small>`;
}

function history(s,esc) {
  return `<section class="panel zn-history"><h2>Zone history (${s.history.length})</h2>
    ${s.history.map(h=>{
      const c=h.check,z=h.after.draft??h.after.active;
      return `<details><summary>${c?c.outcome+' · '+samples[c.sample]:titles[h.op]} · ${stamp.format(h.at)} SAST</summary>
        <p>${esc(h.by)} · ${esc(h.requestId)}</p>
        ${c?`<p>Fictional sample · ${coords(c.reading)} · ±${c.reading.accuracy} m · ${stamp.format(c.reading.at)} SAST</p>
        <p>${c.metres} m from centre · ${version(h.before.active)} · ${coords(h.before.active)}${c.reasons.length?' · '+c.reasons.join(' · '):''}</p>`:
        `<p>Effective zone · ${version(h.before.active)} → ${version(h.after.active)}</p>
        <p>Proposal · ${version(h.before.draft)} → ${version(h.after.draft)}${z?' · '+coords(z):''}</p>
        ${h.retired?`<p>Retired · ${version(h.retired)} · ${coords(h.retired)}</p>`:''}`}</details>`;
    }).join('')||'<p>Checks and boundary changes will appear here.</p>'}</section>`;
}

export function mountZones(root,actors,shiftId,esc,initial,remember,requested,storageStatus) {
  if(!document.querySelector('#zones-style')) {
    const link=document.createElement('link');
    link.id='zones-style';
    link.rel='stylesheet';
    link.href=new URL('./zones.css',import.meta.url);
    document.head.append(link);
  }
  const options=items=>items.map(([id,name])=>`<option value="${esc(id)}">${esc(name)}</option>`).join('');
  root.innerHTML=`<div class="zn-row zn-bar"><label>Demo profile<select id="zn-profile">${options(actors.map(a=>[a.id,a.label]))}</select></label>
    <label>Site<select id="zn-site"></select></label><button id="zn-refresh">Refresh</button>
    <small>Fictional samples only · No device tracking</small></div>
    <p role="status" tabindex="-1"></p><div id="zn-body"></div>`;
  const $=q=>root.querySelector(q);
  const profile=$('#zn-profile'),site=$('#zn-site'),refresh=$('#zn-refresh'),status=$('[role=status]'),body=$('#zn-body');
  if(initial) profile.value=initial;
  let model,s,controller,selected=requested,sample='far';
  function notice(text,warn=false) {
    status.classList.toggle('zn-error',warn);
    status.textContent=text;
  }
  function controls(manager) {
    const d=s.draft;
    if(!d) return manager?button('edit',s.active?'Edit boundary':'Create boundary',true)+(s.active?button('retire','Retire zone'):''):'<p>Waiting for a manager proposal.</p>';
    const verified=d.state==='Verified';
    return `<div class="zn-proposal"><b>${d.state} · ${version(d)}</b><small>${coords(d)}</small>
      <p>${verified?'Ready for the operations manager to publish.':'Awaiting supervisor verification.'}</p></div>
      ${manager?(verified?button('publish','Publish zone',true):button('edit','Edit draft',true))+button('discard','Discard'):
      verified?'':button('verify','Verify draft',true)}`;
  }
  function render() {
    site.innerHTML=options(model.sites.map(r=>[r.site,r.name]));
    s=model.sites.find(r=>r.site===selected);
    if(!selected) s=model.sites[0];
    if(!s) {
      site.selectedIndex=-1;
      body.innerHTML='<p>Choose an assigned site or another profile to view this geofence.</p>';
      return;
    }
    site.value=selected=s.site;
    if(!s.consent) {
      body.innerHTML='<p>Location consent withdrawn. Zone details and checks are unavailable.</p>';
      return;
    }
    const last=s.history.find(h=>h.check?.version===s.active?.version && h.check)?.check;
    body.innerHTML=`<div class="zn-layout">
      <section class="panel zn-plan"><div class="zn-row"><h2>${esc(s.name)}</h2><a href="#posts/${s.site}">Guard posts →</a></div>
      <div id="zn-chart">${diagram(s,s.draft,last,false)}</div>
      ${s.mapAvailable?`<security-map data-site="${s.site}" data-route="zones" data-actor="${esc(profile.value)}"></security-map>`:''}</section>
      <section class="panel zn-current"><h3>${s.active?'Effective zone · v'+s.active.version:'No effective zone'}</h3>
        ${s.active?`<p class="zn-value">${s.active.radius} m <span>radius</span></p><small>${coords(s.active)}</small>`:''}
        <div id="zn-controls" class="zn-row">${controls(model.role==='operations_manager')}</div></section>
      </div>
      ${s.active?`<section class="panel zn-tests"><div class="zn-row"><label>Test effective zone · v${s.active.version}
        <select id="zn-sample">${options(Object.entries(samples))}</select></label>${button('check','Check location',true)}
        <small>Offsets measured from the site pin</small></div>
        ${last?`<div class="zn-result" data-state="${last.outcome}" role="status"><b>${last.outcome}${last.outside?' · Flagged for review':''}</b>
          <p>Last check · ${samples[last.sample]} · ${stamp.format(last.reading.at)} SAST</p>
          <p>${last.metres} m from centre · ${s.active.radius} m radius · ±${last.reading.accuracy} m</p>
          ${last.reasons.length?`<p>${last.reasons.join(' · ')}</p>`:''}</div>`:'<p>Choose a sample to check against the effective boundary.</p>'}</section>`:''}
        ${history(s,esc)}`;
    if(s.active) $('#zn-sample').value=sample;
  }
  function edit() {
    const tests=$('.zn-tests');
    if(tests) tests.hidden=true;
    const base=s.draft??s.active??{...s.anchor,radius:100};
    const box=$('#zn-controls'),chart=$('#zn-chart');
    const field=(key,label,min,max)=>`<label>${label}<input type="number" name="${key}" required min="${min}" max="${max}"
      step="${key==='radius'?1:'any'}" value="${base[key]}"></label>`;
    box.innerHTML=`<form><h3>Proposed boundary</h3>${field('lat','Latitude',-90,90)}${field('lng','Longitude',-180,180)}
      ${field('radius','Radius (m)',10,300)}<small>10–300 m · Centre within 200 m of the site.</small>
      <p class="zn-error" role="alert"></p><div class="zn-row"><button class="zn-primary">Save draft</button>${button('cancel','Cancel')}</div></form>`;
    const form=box.querySelector('form');
    const input=k=>form.elements.namedItem(k);
    function preview() {
      const lat=input('lat').valueAsNumber,lng=input('lng').valueAsNumber,radius=input('radius').valueAsNumber;
      const valid=form.checkValidity() && Math.hypot((lat-s.anchor.lat)*unit,(lng-s.anchor.lng)*unit*Math.cos(s.anchor.lat*Math.PI/180))<=200;
      chart.innerHTML=diagram(s,valid?{lat,lng,radius}:null,null,true);
      box.querySelector('[role=alert]').textContent=valid?'':errors.GEOMETRY;
      return valid?{lat,lng,radius}:null;
    }
    form.oninput=preview;
    chart.onclick=e=>{
      const svg=chart.querySelector('svg');
      if(!svg.contains(e.target)) return;
      const pt=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
      const ratio=unit*Number(svg.dataset.scale);
      input('lat').value=(s.anchor.lat-pt.y/ratio).toFixed(6);
      input('lng').value=(s.anchor.lng+pt.x/(ratio*Math.cos(s.anchor.lat*Math.PI/180))).toFixed(6);
      preview();
    };
    form.onsubmit=e=>{
      e.preventDefault();
      const values=preview();
      if(values) request('save',values);
    };
    preview();
    input('radius').focus();
  }
  async function request(op,values=null) {
    controller?.abort();
    controller=new AbortController();
    const {signal}=controller,actor=profile.value;
    body.inert=true;
    profile.disabled=refresh.disabled=!!op;
    site.disabled=true;
    if(!op) {body.replaceChildren();site.replaceChildren();}
    notice(op?'Saving…':'Loading…');
    try {
      const headers={'X-Demo-Actor':actor};
      if(op) Object.assign(headers,{'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()});
      const res=await fetch(endpoint,{method:op?'POST':'GET',headers,signal,body:op?
        JSON.stringify({op,values,org:model.org,site:s.site,revision:s.revision,shiftId}):undefined});
      const out=await res.json();
      if(signal.aborted) return;
      if(!res.ok) {
        storageStatus?.(root,op?'Unconfirmed':'Unavailable');
        if(out.code!=='GEOMETRY') {body.replaceChildren();site.replaceChildren();model=null;}
        notice(errors[out.code]??'Change unavailable. Refresh the zone.',true);
        status.focus();
        return;
      }
      if(out.actor!==actor || out.shiftId!==shiftId) throw new Error();
      storageStatus?.(root,op?(out.replay?'Recovered':'Saved'):'local demo',out.receipt?.requestId);
      model=out;
      remember(actor);
      render();
      notice(op && op!=='check'?titles[op]+' · '+s.name:'');
    } catch {
      if(!signal.aborted) {
        storageStatus?.(root,op?'Unconfirmed':'Unavailable');
        body.replaceChildren();site.replaceChildren();model=null;
        notice('Refresh to check the latest zone and history.',true);
      }
    } finally {
      if(!signal.aborted) {
        body.inert=profile.disabled=refresh.disabled=false;
        site.disabled=!model;
      }
    }
  }
  body.onclick=e=>{
    const op=e.target.closest('[data-action]')?.dataset.action;
    if(!op) return;
    notice('');
    if(op==='edit') return edit();
    if(op==='cancel') return render();
    if(op==='retire' || op==='discard') {
      $('#zn-controls').innerHTML=`<p>${op==='retire'?'Retiring stops all checks for this site.':'Discard this proposal and keep the current zone?'}</p>
        ${button('confirm-'+op,'Confirm '+(op==='retire'?'retirement':'discard'),true)}${button('cancel','Cancel')}`;
      return;
    }
    if(op==='check') {
      sample=$('#zn-sample').value;
      return request(op,{sample});
    }
    request(op.replace('confirm-',''));
  };
  profile.onchange=()=>{
    if(!model || !model.sites.some(r=>r.site===selected)) selected=requested;
    else if(!profile.value.endsWith('-'+model.org)) selected=0;
    request();
  };
  site.onchange=()=>{selected=Number(site.value);notice('');render();};
  refresh.onclick=()=>request();
  request();
  return ()=>controller?.abort();
}
