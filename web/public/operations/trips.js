const date=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Johannesburg',day:'numeric',month:'short',
  hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
const fmt=iso=>date.format(new Date(iso));
const buttons={start:'Start trip',complete:'Complete trip',cancel:'Cancel trip',import:'Import sample',
  duplicate:'Replay duplicate',older:'Send older point',timeout:'Simulate timeout',retry:'Retry delivery',
  invalid:'Bad signature',revoke:'Revoke device'};
const lifecycle=['start','complete','cancel'];
const open=t=>['Started','Planned'].includes(t.state);
const duration=ms=>ms<0?'Check timestamps':ms<1000?'Under 1 s':ms<60000?Math.floor(ms/1000)+' s':
  ms<3600000?Math.floor(ms/60000)+' min':Math.floor(ms/3600000)+' h '+Math.floor(ms/60000)%60+' min';

export function mountTrips(root,{storageStatus,api,shiftId,sites,escapeText:e,badge,icon,drawMap,actors}) {
  let actor=actors[0],data,selected,planning=false,busy=false,pending,received,elapsed,latency;
  const scoped=!!actor.scopedTrips,storageKey='trip-view-'+shiftId;
  let preferredPlate;
  if(scoped) {
    root.classList.add('tr-scoped');
    try {
      const saved=JSON.parse(sessionStorage.getItem(storageKey));
      actor=actors.find(a=>a.id===saved?.actor)??actor;
      selected=saved?.selected;
      preferredPlate=saved?.plate;
    } catch {}
  }
  const find=s=>root.querySelector(s);
  const branch=()=>actor.branches[0];
  const officer=()=>actor.role==='fleet_officer';
  const current=()=>data?.rows.find(t=>t.id===selected);
  const option=(value,label,on=false)=>`<option value="${e(value)}" ${on?'selected':''}>${e(label)}</option>`;
  const stop=id=>scoped?data.sites.find(s=>s.id===id):sites[id];
  const route=t=>e(stop(t.from).name)+' → '+e(stop(t.to).name);
  const rolePicker=()=>`<label>Demo role<select id="tr-role">${actors.map(a=>option(a.id,a.label,a===actor)).join('')}</select></label>`;
  const action=k=>`<button data-kind="${k}" class="${['start','complete','import','retry'].includes(k)?'primary-action':''}">${buttons[k]}</button>`;
  function toolbar() {
    return `<div class="tr-tools">
      ${rolePicker()}
      <label>Trip<select id="tr-select" ${data.rows.length?'':'disabled'}>${data.rows.map(t=>option(t.id,t.id+' · '+t.plate+' · '+t.state,t.id===selected)).join('')||option('','No trips')}</select></label>
      <button data-refresh>Refresh</button>${!scoped || officer()?'<a href="#vehicles">Vehicle register →</a>':''}
      ${officer()?'<button class="primary-action" data-plan>+ Plan trip</button>':''}
    </div>`;
  }
  function plan() {
    const ready=data.vehicles.filter(v=>v.available);
    const choices=i=>data.sites.map(s=>option(s.id,s.name,s.id===data.sites[i]?.id)).join('');
    return `<section class="panel tr-plan"><h2 tabindex="-1">Plan trip · ${branch()==='north'?'North':'South'} branch</h2>
      ${ready.length?`<form>
        <label>Vehicle<select name="plate">${ready.map(v=>option(v.plate,v.plate+' · '+v.model,v.plate===preferredPlate)).join('')}</select></label>
        <label>From<select name="from">${choices(0)}</select></label>
        <label>To<select name="to">${choices(1)}</select></label>
        <label class="tr-check"><input type="checkbox" name="consent">Allow simulated telematics for this trip</label>
        <p>Leave unchecked to record a manual trip. No real provider or device is connected.</p>
        <div class="tr-actions"><button class="primary-action">Save trip</button><button type="button" data-back>Back</button></div>
      </form>`:'<p>No active vehicles are free. Complete or cancel an open trip, or choose another branch officer.</p><button data-back>Back</button>'}
      <h3>Branch fleet</h3>${data.vehicles.map(v=>`<div class="tr-line"><strong>${v.plate} · ${e(v.model)}</strong>${badge(v.reserved?'Reserved':v.state,v.available?'':'warn')}</div>`).join('')}
      </section>`;
  }
  function map(t) {
    const a=stop(t.from),b=stop(t.to),m=t.telemetry.latest;
    const x=s=>s.x*6.6,y=s=>s.y*2.75;
    const p=(m?.progress??0)/100;
    const pin=(s,label)=>`<circle cx="${x(s)}" cy="${y(s)}" r="12" fill="#153e31" stroke="white" stroke-width="2"/>
      <text x="${x(s)}" y="${y(s)+4}" text-anchor="middle" fill="white" font-size="12" font-weight="700">${label}</text>`;
    return `<section class="panel tr-map"><div class="tr-cover">
      <div><small>${t.id} &nbsp; / &nbsp; ${scoped?'Company '+e(actor.org)+' · ':''}${branch()==='north'?'North':'South'} branch</small>
      <h2>${t.plate} ${badge(t.state,open(t)?'':'warn')}</h2></div>${icon('vehicles')}</div>
      <div class="tr-scene"><canvas aria-hidden="true"></canvas>
        <svg viewBox="0 0 660 275" preserveAspectRatio="none" aria-hidden="true">
          <path d="M${x(a)} ${y(a)} L${x(b)} ${y(b)}" stroke="#205e4b" stroke-width="4" stroke-dasharray="8 6" fill="none"/>
          ${pin(a,'A')}${pin(b,'B')}
          ${m && t.state==='Started'?`<g id="tr-point" transform="translate(${x(a)+(x(b)-x(a))*p} ${y(a)+(y(b)-y(a))*p})">
            <circle r="23" fill="currentColor" opacity=".2"/><circle r="12" fill="currentColor" stroke="white" stroke-width="4"/></g>`:''}
        </svg>
        <span class="tr-key">Simulated map</span>
      </div>
      ${scoped?[a,b].map((stop,i)=>stop.id?`<security-map data-site="${stop.id}" data-route="trips/${branch()}" data-actor="${e(actor.id)}" label="Google Maps · ${i?'B':'A'}"></security-map>`:'').join(''):''}
      <div class="tr-pad"><h3>${route(t)}</h3>
        <p>${m?'Last reported position · '+m.progress+'% along the planned route.':'Dashed line shows the planned journey.'} ${!t.consent?'Manual trip.':t.state==='Started'&&!m?'No position available.':''}</p>
        ${t.state==='Planned' && t.vehicleState!=='Active'?'<p>Start unavailable until the vehicle is active.</p>':''}
        ${open(t)&&officer()?`<div class="tr-actions">${t.actions.filter(k=>lifecycle.includes(k)).map(action).join('')}</div>`:''}
      </div></section>`;
  }
  function health(t) {
    const s=t.telemetry,m=s.latest;
    const tasks=t.actions.filter(k=>!lifecycle.includes(k));
    return `<section class="panel tr-pad tr-health">
      <div class="tr-line"><h2>Telematics</h2><span id="tr-status" role="status"></span></div>
      <p id="tr-warning"></p>
      <dl>${[['Provider',t.consent?s.provider:'None'],['Adapter',s.health],['Source · SAST',m?fmt(m.sourceAt):'—'],
        ['Received · SAST',m?fmt(m.receivedAt):'—'],
        ['Delivery delay',m?duration(Date.parse(m.receivedAt)-Date.parse(m.sourceAt)):'—']]
        .map(([label,value])=>`<dt>${label}</dt><dd>${e(value)}</dd>`).join('')}</dl>
      <div class="tr-counts">${[['Unique readings',s.count],['Duplicates',t.history.filter(h=>h.outcome==='Duplicate ignored').length],
        ['Older points',t.history.filter(h=>h.outcome==='Older point ignored').length]]
        .map(([label,value])=>`<div><strong>${value}</strong>${label}</div>`).join('')}</div>
      ${m?`<p>Last event · ${e(m.id.slice(0,8))}</p>`:''}
      ${tasks.length?`<div class="tr-demo"><h3>Test the adapter</h3>
        <div class="tr-actions">${tasks.map(action).join('')}</div>
        <p>${s.health==='Device revoked'?'Imports from this device are blocked for the rest of the trip.':s.health==='Timed out'?'Retry sends the original reading with its original time.':'Samples use a fictional device. Revocation lasts for this trip.'}</p></div>`:
        `<p>${!officer()?'Operators have read-only access.':!t.consent?'No telemetry consent for this trip.':t.state==='Planned'?'Start the trip to import samples.':open(t)?'Sample limit reached.':'This trip is closed.'}</p>`}
      </section>`;
  }
  function history(t) {
    return `<section class="panel tr-pad tr-log"><div class="tr-line"><h2>Trip history</h2><small>SAST</small></div>
      <ol>${[...t.history].reverse().map(h=>`<li><div class="tr-line"><strong>${e(h.outcome)}</strong><time datetime="${h.at}">${fmt(h.at)}</time></div>
        <p>${e(h.by)}${h.kind==='plan'?(t.consent?' · Simulation allowed':' · Manual only'):''}</p>
        ${h.eventId?`<p>${e(h.provider)} · ${e(h.eventId.slice(0,8))} · Source ${fmt(h.sourceAt)} · ${h.receivedAt?'First received '+fmt(h.receivedAt):'Delivery pending at timeout'}</p>`:
          h.provider?`<p>${e(h.provider)}</p>`:''}</li>`).join('')}</ol></section>`;
  }
  function freshness() {
    const el=find('#tr-status');
    if (!el) return;
    const s=current().telemetry;
    let status=s.status;
    if (s.latest && ['Recent','Last known'].includes(status)) {
      // Count the full request duration and elapsed wall time conservatively, including sleep.
      const age=Date.parse(data.at)-Date.parse(s.latest.sourceAt)+latency+
        Math.max(performance.now()-elapsed,Date.now()-received);
      if (age<0 || age>=s.staleMs) status='Stale';
    }
    if (el.dataset.state===status) return;
    el.dataset.state=status;
    el.innerHTML=badge(status,status==='Recent'?'':status==='Stale'?'high':'warn');
    const warning=find('#tr-warning');
    warning.textContent=({Stale:'Source time outside the 5-minute window. The marker shows a past position.',
      Recent:'Simulated reading under 5 minutes old. Refresh to check for changes.',
      'Last known':'Import interrupted. The marker shows the last accepted reading.',
      'No feed':'No provider reading received. No vehicle position shown.',
      'Device revoked':'Device access revoked. Position hidden.',
      'Manual only':'No provider feed requested.',Archived:'Saved readings are historical.'})[status];
    warning.classList.toggle('tr-warn',['Stale','Last known','Device revoked','No feed'].includes(status));
    const point=find('#tr-point');
    point?.classList.toggle('tr-recent',status==='Recent');
    find('.tr-key').textContent=(point?'● ':'')+status+' · Simulated map';
  }
  function draw(focus,receipt) {
    const t=current();
    const notice=receipt?receipt.id+' · '+receipt.outcome:'';
    if(scoped) {
      try {sessionStorage.setItem(storageKey,JSON.stringify({actor:actor.id,selected,plate:preferredPlate}));} catch {}
    }
    root.innerHTML=toolbar()+`<div id="tr-result" role="status" tabindex="-1">${e(notice)}</div>`+
      (planning?plan():!t?`<section class="panel tr-pad"><h2>No trips in this branch</h2><p>${officer()?'Plan a trip using an active vehicle.':'Choose a fleet officer to plan a trip.'}</p></section>`:
      `<div class="tr-layout">${map(t)}${health(t)}${history(t)}</div>`);
    if(receipt && receipt.kind!=='plan' && !lifecycle.includes(receipt.kind)) {
      const result=find('#tr-result');
      result.classList.toggle('tr-warn',receipt.outcome!=='Position imported');
      if(matchMedia('(max-width:945px)').matches) find('.tr-health').prepend(result);
    }
    drawMap();
    freshness();
    if (focus) find(focus)?.focus();
    if (focus==='#tr-result' || planning) find(planning?'.tr-plan':focus)?.scrollIntoView({block:'nearest'});
  }
  async function load(focus) {
    if (busy) return;
    busy=true;
    root.innerHTML='<p role="status">Updating trip register…</p>';
    try {
      const headers={'X-Demo-Actor':actor.id};
      if (pending) Object.assign(headers,{'Idempotency-Key':pending.key,'Content-Type':'application/json'});
      const start=performance.now(),wall=Date.now();
      storageStatus?.(root,pending?'Saving…':'Loading…');
      const res=await fetch(api+'/trips/'+branch(),{headers,...(pending?{method:'POST',body:JSON.stringify(pending.body)}:{})});
      const response=await res.json();
      if (!root.isConnected) return;
      if (!res.ok && res.status<500) {
        storageStatus?.(root,'Rejected');
        pending=null;
        root.innerHTML=`<p role="alert" tabindex="-1">${e(response.error)}</p>
          <div class="tr-tools">${rolePicker()}<button data-refresh>Refresh trips</button></div>`;
        find('[role=alert]').focus();
        return;
      }
      const h=response.receipt;
      if (!res.ok || response.actor!==actor.id || response.shiftId!==shiftId || response.branch!==branch() ||
          (scoped && response.org!==actor.org) ||
          (pending && (h?.kind!==pending.body.kind || h.actor!==actor.id ||
            (scoped && (h.org!==actor.org || h.branch!==branch())) ||
            (pending.body.id && (h.id!==pending.body.id || h.version!==pending.body.version+1))))) throw new Error();
      data=response;
      received=Date.now();
      elapsed=performance.now();
      latency=Math.max(elapsed-start,received-wall);
      storageStatus?.(root,response.receipt?(response.replay?'Recovered':'Saved'):'Ready',response.receipt?.requestId);
      pending=null;
      planning=false;
      if (h) selected=h.id;
      if(!selected && preferredPlate) selected=data.rows.find(t=>t.plate===preferredPlate && open(t))?.id;
      if (!current()) selected=(data.rows.find(open)??data.rows[0])?.id;
      draw(focus,h);
    } catch {
      storageStatus?.(root,pending?'Unconfirmed':'Unavailable');
      if (!root.isConnected) return;
      root.innerHTML=pending?'<p role="alert">Save unconfirmed.</p><button data-retry>Check same receipt</button>':
        '<p role="alert">Trips unavailable. Reload the local shift.</p><button data-refresh>Refresh trips</button>';
      find('button').focus();
    } finally {busy=false;}
  }
  function send(command) {
    pending={key:crypto.randomUUID(),body:{shiftId,...(scoped?{org:actor.org,branch:branch()}:{}),...command}};
    load('#tr-result');
  }
  root.onchange=event=>{
    const el=event.target;
    if (el.id==='tr-role') {
      preferredPlate=undefined;
      selected=undefined;
      actor=actors.find(a=>a.id===el.value);
      load('#tr-role');
    } else if (el.id==='tr-select') {
      selected=el.value;planning=false;draw('#tr-select');
    } else if (el.form) el.form.elements.to.setCustomValidity('');
  };
  root.onclick=event=>{
    if(scoped && officer() && event.target.closest('a[href="#vehicles"]')) {
      try {
        sessionStorage.setItem('fleet-view-'+shiftId,JSON.stringify({actor:actor.id,branch:branch(),plate:current()?.plate}));
      } catch {}
    }
    const button=event.target.closest('button');
    if (!button || busy || (button.form && button.type==='submit')) return;
    const d=button.dataset;
    if ('refresh' in d) return load('[data-refresh]');
    if ('retry' in d) return load('#tr-result');
    if ('plan' in d || 'back' in d) {
      planning='plan' in d;
      return draw(planning?'.tr-plan h2':'[data-plan]');
    }
    if (d.kind) send({kind:d.kind,id:selected,version:current().version});
  };
  root.onsubmit=event=>{
    event.preventDefault();
    if (busy || pending) return;
    const {plate,from,to,consent}=event.target.elements;
    if (from.value===to.value) {
      to.setCustomValidity('Choose a different destination.');
      to.reportValidity();
      return;
    }
    send({kind:'plan',plate:plate.value,version:data.vehicles.find(v=>v.plate===plate.value).version,
      from:Number(from.value),to:Number(to.value),consent:consent.checked});
  };
  const timer=setInterval(freshness,1000);
  document.addEventListener('visibilitychange',freshness);
  load();
  return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',freshness);};
}
