const endpoint='/api/preview/operations/maps';
const pending=new Map();
const samples={current:'Current reading',outage:'Provider outage',oldTiles:'Outdated map tiles',
  limited:'Rate limit',timeout:'Provider timeout',poor:'Poor accuracy',oldReading:'Stale reading',
  nearExpiry:'Reading expires in 5 seconds',future:'Future device timestamp',
  missing:'No reading',foreign:'Wrong company cache',unsigned:'Invalid signature',
  duplicate:'Repeat last response',withdraw:'Consent withdrawn',restore:'Restore demo consent',
  unconfigured:'No provider',admitted:'Provider admitted'};
const states={ACTIVE:'Active',DEGRADED:'Degraded',ADMITTED:'Admitted',NOT_CONFIGURED:'Not configured'};
const reasons={READY:'Site and sample reading verified.',NO_CONSENT:'Location consent withdrawn. Cached data cleared.',
  NOT_CONFIGURED:'No provider configured.',ADMITTED:'Provider admitted. Waiting for a lookup.',
  OFFLINE:'Provider offline. Live overlay hidden.',TIMEOUT:'Provider timed out. Live overlay hidden.',
  RATE_LIMIT:'Rate limit reached. Live overlay hidden.',REJECTED:'Signature or data rejected. Live overlay hidden.',
  POOR:'Reading exceeds the accuracy limit or is invalid.',MISSING:'No reading received. Live overlay hidden.',
  OLD_READING:'Reading expired. Run a current lookup to show the overlay.',
  CLOCK_SKEW:'Device time is ahead of the provider. Overlay hidden until a fresh reading arrives.',
  EXPIRED:'Site reference expired. Run a current lookup.',CACHE_REJECTED:'Cache rejected. No location displayed.',
  OLD_TILES:'Outdated tiles. Live overlay hidden.'};
const stamp=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Johannesburg',day:'numeric',month:'short',
  hour:'2-digit',minute:'2-digit',second:'2-digit'});
function age(ms) {
  const s=Math.max(0,Math.floor(ms/1000));
  return (s<60?s+'s':s<3600?Math.floor(s/60)+'m':s<86400?Math.floor(s/3600)+'h':Math.floor(s/86400)+'d')+' ago';
}
function layer(title,data,label) {
  return `<div class="geo-layer"><div><b>${title}</b><span>${label}</span></div>
    ${data?`<small>${stamp.format(data.at)} SAST · <span data-at="${data.at}"></span></small>`:''}</div>`;
}
function chart(s) {
  if (!s.site) return '<div class="geo-chart geo-empty"><b>Map unavailable</b></div>';
  const position=p=>`left:${p.x}%;top:${p.y}%`;
  return `<div class="geo-chart${s.tiles.stale || s.cached?' geo-muted':''}" role="img"
      aria-label="Illustrated site reference${s.fix?' and separate sample reading':', live overlay hidden'}">
    <canvas aria-hidden="true"></canvas>
    <span class="geo-pin" style="${position(s.site)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V4h14v17M3 21h18M9 8h1m4 0h1M9 12h1m4 0h1M11 21v-5h2v5"/></svg></span>
    ${s.fix?`<span class="geo-fix" style="${position(s.fix)}"></span>`:''}
    <span class="geo-chip">${s.tiles.stale?'Outdated tiles':s.cached?'Cached map':'Illustrated map'}</span>
    </div>`;
}
function historyPanel(s,esc) {
  return `<section class="geo-card geo-history"><h2>Lookup history <span>${s.events.length}</span></h2>
    ${s.events.map(e=>`<details><summary><b>${samples[e.sample]}</b> · ${esc(e.by)} · ${stamp.format(e.at)} SAST</summary>
      <p>${states[e.before.state]} → ${states[e.after.state]} · ${e.outcome==='DUPLICATE'?'Duplicate ignored. ':''}${reasons[e.after.reason]}</p>
      <small>Version ${e.version} · Request ${esc(e.requestId)}</small></details>`).join('') ||
      '<p>Run a demo lookup to record the result here.</p>'}</section>`;
}

export function mountMaps(root,actors,drawMap,esc,storageStatus) {
  if (!document.querySelector('#maps-style')) {
    const link=document.createElement('link');
    link.id='maps-style';
    link.rel='stylesheet';
    link.href=new URL('./maps.css',import.meta.url);
    document.head.append(link);
  }
  root.innerHTML=`<div class="geo-tools">
    <label>Demo profile<select id="geo-actor">${actors.map(a=>`<option value="${esc(a.id)}">${esc(a.label)}</option>`).join('')}</select></label>
    <label>Site<select id="geo-site" disabled></select></label><button id="geo-refresh">Refresh</button>
    <p>Synthetic locations · No GPS</p></div>
    <p role="status" tabindex="-1"></p><button id="geo-recover" hidden>Recover result</button><div id="geo-work"></div>`;
  const $=q=>root.querySelector(q);
  const actor=$('#geo-actor'),site=$('#geo-site'),work=$('#geo-work'),refresh=$('#geo-refresh');
  const notice=$('[role=status]'),recover=$('#geo-recover');
  const observer=new ResizeObserver(()=>{if (root.isConnected) drawMap();});
  let controller,timer,selected=location.hash.split('/')[1]??'';
  function status(message='') {
    notice.textContent=message;
    if (message) notice.focus();
  }
  function clear() {
    clearInterval(timer);
    observer.disconnect();
    work.replaceChildren();
  }
  function draw(m,s,started) {
    work.innerHTML=`<div class="geo-grid"><section class="geo-card">
      <div class="geo-head"><div><small>${esc(s.area)} · ${s.state==='NOT_CONFIGURED'?'No provider':esc(m.provider)}</small><h2>${esc(s.name)}</h2></div>
        <b class="geo-state ${s.state}">${states[s.state]}</b></div>
      ${chart(s)}
      ${s.consent && s.site && !s.cached && !s.tiles.stale?`<security-map data-site="${s.id}" data-route="maps" data-actor="${esc(actor.value)}"></security-map>`:''}
      <div class="geo-legend"><span class="${s.site?'':'absent'}">${s.cached?'Cached site':'Site pin'}${s.site?'':' hidden'}</span>
      <span class="blue ${s.fix?'':'absent'}">Sample overlay${s.fix?'':' hidden'}</span></div>
      <p class="geo-message ${s.state}" role="status" tabindex="-1">${reasons[s.reason]}</p></section>
      <section class="geo-card geo-info"><h2>Location quality</h2>
      ${layer('Map tiles',s.tiles,s.tiles?(s.tiles.stale?'Outdated':'Current'):'Unavailable')}
      ${layer('Site geocode',s.site,s.site?(s.cached?'Cached · ':'')+'±'+s.site.accuracy+' m':'Unavailable')}
      ${layer('Sample reading',s.reading,s.reading?'±'+s.reading.accuracy+' m':'Unavailable')}
      <p>Overlay limit · ${m.limits.reading/1000} s / ±${m.limits.accuracy} m</p>
      ${s.fix && s.visibleUntil?'<small id="geo-countdown"></small>':''}
      <label>Demo scenario<select id="geo-sample">${m.samples.map(k=>`<option value="${k}">${samples[k]}</option>`).join('')}</select></label>
      <button id="geo-run">Run lookup</button>
      <small>${s.consent?'Demo consent on':'Consent off'} · Local simulation</small></section></div>${historyPanel(s,esc)}`;
    const scenario=$('#geo-sample');
    scenario.onchange=()=>{
      $('#geo-run').textContent=['withdraw','restore','unconfigured','admitted'].includes(scenario.value)?
        'Apply demo setting':'Run lookup';
    };
    $('#geo-run').onclick=()=>{
      if (work.inert || pending.has(actor.value)) return;
      const input={id:s.id,shiftId:m.shiftId,version:s.version,sample:$('#geo-sample').value};
      pending.set(actor.value,{input,key:crypto.randomUUID()});
      load(true);
    };
    const canvas=$('canvas');
    if (canvas) observer.observe(canvas);
    function tick() {
      const now=m.now+Math.max(performance.now()-started.mono,Date.now()-started.wall);
      const countdown=$('#geo-countdown');
      if (countdown) countdown.textContent='Overlay expires in '+Math.max(0,Math.ceil((s.visibleUntil-now)/1000))+' s';
      work.querySelectorAll('[data-at]').forEach(el=>{el.textContent=age(now-Number(el.dataset.at));});
      if ((s.fix && now-s.reading.at>=m.limits.reading) || (s.tiles && !s.tiles.stale && now-s.tiles.at>=m.limits.tiles) ||
          (s.site && now-s.site.at>=m.limits.site)) {
        load(false,true);
      }
    }
    timer=setInterval(tick,1000);
    tick();
  }
  async function load(write=false,automatic=false) {
    const choice=automatic && $('#geo-sample')?.value;
    const focused=choice && document.activeElement===$('#geo-sample');
    controller?.abort();
    controller=new AbortController();
    const {signal}=controller,id=actor.value,request=write?pending.get(id):null;
    const active=()=>!signal.aborted && root.isConnected && actor.value===id;
    clear();
    status();
    actor.disabled=refresh.disabled=!!request;
    site.disabled=recover.hidden=true;
    work.textContent='Loading site map…';
    storageStatus?.(root,request?'Saving…':'Loading…');
    const started={mono:performance.now(),wall:Date.now()};
    try {
      const headers={'X-Demo-Actor':id};
      if (request) Object.assign(headers,{'Idempotency-Key':request.key,'Content-Type':'application/json'});
      const res=await fetch(endpoint,{method:request?'POST':'GET',headers,signal,body:request?JSON.stringify(request.input):undefined});
      const m=await res.json();
      if (!active()) return;
      if (!res.ok) {
        if (request && res.status<500) pending.delete(id);
        throw new Error(m.code);
      }
      if (m.actor!==id || m.contract!=='mock-v1' || m.external!=='BLOCKED_EXTERNAL' || (request &&
          (m.receipt?.actor!==id || m.receipt.id!==request.input.id || m.receipt.sample!==request.input.sample ||
           m.receipt.version!==request.input.version+1 || !m.sites.find(r=>r.id===m.receipt.id)?.events.some(
             e=>e.requestId===m.receipt.requestId && e.outcome===m.receipt.outcome)))) throw new Error();
      if (request || (!storageStatus && pending.get(id)?.input.shiftId!==m.shiftId)) pending.delete(id);
      storageStatus?.(root,m.receipt?(m.replay?'Recovered':'Saved'):'Ready',m.receipt?.requestId);
      const s=selected?m.sites.find(r=>String(r.id)===selected):m.sites[0];
      site.innerHTML=(s?'':'<option value="">Choose a site</option>')+
        m.sites.map(r=>`<option value="${r.id}">${esc(r.name)}</option>`).join('');
      if (!s) {
        work.replaceChildren();
        status('Site unavailable for this profile. Choose an assigned site or switch profile.');
        return;
      }
      selected=site.value=String(s.id);
      work.inert=pending.has(id);
      draw(m,s,started);
      if (!active()) return;
      if (choice && m.samples.includes(choice)) {
        $('#geo-sample').value=choice;
        $('#geo-sample').onchange();
        if (focused) $('#geo-sample').focus();
      }
      if (pending.has(id)) status('Recover the previous result to continue.');
      else if (request) {
        if (m.replay) status('Previous result recovered. Showing current state.');
        else if (m.receipt.outcome==='DUPLICATE') status('Repeated response ignored. Timestamps unchanged.');
        else $('.geo-message').focus();
      }
    } catch (error) {
      if (!active()) return;
      clear();
      storageStatus?.(root,pending.has(id)?'Unconfirmed':'Unavailable');
      status(pending.has(id)?'Result unknown. Recover the same request.':error.message==='REFRESH'?
        'Site changed. Refresh before continuing.':'Map unavailable. Refresh to try again.');
    } finally {
      if (active()) {
        work.inert=pending.has(id);
        recover.hidden=!work.inert;
        site.disabled=work.inert || !site.options.length;
        refresh.disabled=actor.disabled=false;
      }
    }
  }
  actor.onchange=()=>{
    site.replaceChildren();
    selected=location.hash.split('/')[1]??'';
    load();
  };
  site.onchange=()=>{
    selected=site.value;
    history.replaceState(null,'','#maps/'+selected);
    load();
  };
  refresh.onclick=()=>load();
  recover.onclick=()=>{selected=String(pending.get(actor.value).input.id);load(true);};
  function visibility() {
    if (!document.hidden && !refresh.disabled) load(false,true);
  }
  document.addEventListener('visibilitychange',visibility);
  load();
  return ()=>{
    controller?.abort();
    clear();
    document.removeEventListener('visibilitychange',visibility);
  };
}
