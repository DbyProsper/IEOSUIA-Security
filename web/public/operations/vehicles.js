const dates=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Johannesburg',day:'numeric',month:'short',year:'numeric'});
const times=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Johannesburg',hour:'2-digit',minute:'2-digit'});
const day=s=>dates.format(new Date(s));
const after=s=>new Date(Date.parse(s)+86400000).toISOString().slice(0,10);
const km=n=>n.toLocaleString('en-GB')+' km';
const serviceDue=(r,today)=>!r.retired && (r.due<=today || r.km>=r.dueKm);
function serviceWindow(r,today) {
  const days=(Date.parse(r.due)-Date.parse(today))/86400000,left=r.dueKm-r.km;
  const period=Math.abs(days)+(Math.abs(days)===1?' day':' days');
  return (days<0?period+' overdue':days===0?'Due today':period+' left')+' · '+
    (left<0?km(-left)+' over':left===0?'Mileage reached':km(left)+' left');
}
const branchName=id=>id==='north'?'North branch':'South branch';
const labels={register:'Register vehicle',inspect:'Record inspection',service:'Record service',renew:'Renew licence',
  transfer:'Transfer vehicle',hold:'Take off service',release:'Return to service',retire:'Retire vehicle'};
const past={register:'Registered',inspect:'Inspection',service:'Service completed',renew:'Licence renewed',
  transfer:'Transferred',hold:'Taken off service',release:'Returned to service',retire:'Retired'};
const tone=state=>({'New':'warn','Off service':'high','Retired':'high','Service due':'warn'})[state]||'';

export function mountVehicles(root,{storageStatus,api,shiftId,escapeText:e,badge,icon,actors,hasTrips}) {
  let actor=actors[0],branch=actor.branches[0],data,plate,calendar=false,kind,busy=false,pending;
  const local=!!actor.org,storageKey='fleet-view-'+shiftId;
  let filter='all';
  if(local) {
    try {
      const saved=JSON.parse(sessionStorage.getItem(storageKey));
      actor=actors.find(a=>a.id===saved?.actor)??actor;
      branch=actor.branches.includes(saved?.branch)?saved.branch:actor.branches[0];
      plate=saved?.plate;
      calendar=saved?.calendar===true;
    } catch { /* Storage is optional. */ }
  }
  const find=s=>root.querySelector(s);
  const current=()=>data.rows.find(r=>r.plate===plate);
  const option=(value,text=value,on=false)=>`<option value="${e(value)}" ${on?'selected':''}>${e(text)}</option>`;
  function controls(ready=true) {
    return `<div class="fl-tools">
      <label>Demo role<select id="fl-role">${actors.map(a=>option(a.id,a.label,a===actor)).join('')}</select></label>
      <label>Branch<select id="fl-branch">${actor.branches.map(b=>option(b,branchName(b),b===branch)).join('')}</select></label>
      <button data-refresh>Refresh</button>
      ${hasTrips && (!local || actor.org==='A' || actor.scopedTrips)?'<a href="#trips">Vehicle trips →</a>':''}
      ${ready && actor.role==='fleet_officer'?'<button class="primary-action" data-action="register">+ Add vehicle</button>':''}
    </div>`;
  }
  function register() {
    const rows=calendar?data.rows.filter(r=>!r.retired).sort((a,b)=>a.due.localeCompare(b.due)):data.rows;
    const groups=[
      ['all','All',rows],
      ['due','Service due',rows.filter(r=>serviceDue(r,data.today))],
      ['check','Inspection needed',rows.filter(r=>!r.retired && (r.outcome!=='Pass' || r.expiry<data.today))],
      ['off','Off service',rows.filter(r=>r.state==='Off service')]
    ];
    const items=groups.find(([id])=>filter===id)[2];
    if (!items.some(r=>r.plate===plate)) plate=items[0]?.plate;
    return `<section class="panel fl-list">
      <div class="fl-tabs"><button data-view-mode="list" aria-pressed="${!calendar}">${icon('vehicles')} Fleet (${data.rows.length})</button>
      <button data-view-mode="calendar" aria-pressed="${calendar}">${icon('calendar')} Service calendar</button></div>
      <div class="fl-filters" role="group" aria-label="Filter vehicles">${groups.map(([id,label,set])=>
        `<button data-filter="${id}" aria-pressed="${filter===id}">${label} <b>${set.length}</b></button>`).join('')}</div>
      ${items.map(r=>`<button class="fl-row" data-plate="${r.plate}" aria-pressed="${plate===r.plate && kind!=='register'}">
        <span class="fl-art">${calendar?`<b>${Number(r.due.slice(-2))}</b>${day(r.due).split(' ')[1]}`:icon('vehicles')}</span>
        <span><strong>${r.plate}</strong><small>${e(r.model)} · ${km(r.km)}</small></span>${badge(r.state,tone(r.state))}
        ${r.retired?'':`<span class="fl-dates"><span class="${serviceDue(r,data.today)?'late':''}">Service · ${day(r.due)}${r.km>=r.dueKm?' · Mileage reached':''}</span>
        <span class="${r.outcome!=='Pass'||r.expiry<data.today?'late':''}">Inspection · ${r.expiry?day(r.expiry):r.outcome==='Fail'?'Failed':'Pending'}</span>
        <span class="${r.licence<data.today?'late':''}">Licence · ${day(r.licence)}</span></span>`}
      </button>`).join('')||'<p>No vehicles to display.</p>'}
      <p>${calendar?'Next services in date order. Mileage may bring a service forward.':'Select a vehicle to manage maintenance and view its history.'}</p>
    </section>`;
  }
  function history(r) {
    return `<div class="fl-history"><h3>Vehicle history <small>SAST</small></h3>
      ${[...r.history].reverse().map(h=>`<article><b>${past[h.kind]}${h.outcome?' · '+h.outcome:''}</b>
        <small>${day(h.at)} · ${times.format(new Date(h.at))}</small>
        <p>${e(h.by)} · ${e(h.source)}${h.km!==undefined?' · '+km(h.km):''}</p>
        <p>${branchName(h.branch)}${h.destination?' → '+branchName(h.destination):''}${h.reason?' · '+e(h.reason):''}</p>
        ${h.due?`<p>Next service · ${day(h.due)} or ${km(h.dueKm)}</p>`:''}
        ${h.licence?`<p>Licence expires · ${day(h.licence)}</p>`:''}
        ${h.expiry?`<p>Inspection expires · ${day(h.expiry)}</p>`:''}
        ${h.evidence?`<p>Demo photo · ${e(h.evidence)}</p>`:''}</article>`).join('')||'<p>No history visible for this branch.</p>'}</div>`;
  }
  function editor(r) {
    const adding=kind==='register',minimum=after(data.today);
    const number=(name,label,min)=>`<label>${label}<input type="number" inputmode="numeric" name="${name}" min="${min}" max="9999999" required></label>`;
    const date=(name,label,min=minimum)=>`<label>${label}<input type="date" name="${name}" min="${min}" max="2099-12-31" required></label>`;
    const choices=(name,label,values)=>`<label>${label}<select name="${name}" required>${option('','Choose…')}${values.map(s=>option(s)).join('')}</select></label>`;
    const reading=number('km','Odometer (km)',adding?0:r.km);
    const schedule=`${reading}${number('dueKm','Next service (km)',adding?1:r.km+1)}${date('due','Next service date')}`;
    let inputs;
    switch(kind) {
      case 'register':
        inputs=`<label>DEMO- number<input name="number" inputmode="numeric" pattern="[0-9]{3}" maxlength="3" placeholder="3 digits" required></label>
          ${choices('model','Vehicle type',data.types)}${schedule}${date('licence','Licence expiry')}
          <p>Use a fictional fleet record. A new vehicle needs a passing inspection.</p>`;
        break;
      case 'service':
        inputs=`${schedule}<p>Use the workshop record for today, ${day(data.today)}. The next service falls due at the earlier limit.</p>`;
        break;
      case 'inspect':
        inputs=`${choices('outcome','Inspection result',['Pass','Fail'])}${reading}${date('expiry','Inspection expiry')}
          <label class="fl-check"><input type="checkbox" name="photo">Attach demo photo reference</label>
          <p>Use the current dashboard reading. A failed inspection takes the vehicle off service.</p>`;
        break;
      case 'renew': inputs=date('licence','New licence expiry',r.licence>data.today?after(r.licence):minimum);break;
      case 'transfer': inputs=`<label>Destination<select name="destination">${data.destinations.map(b=>option(b,branchName(b))).join('')}</select></label>
        <p>This removes ${plate} from ${branchName(branch)} and records the transfer.</p>`;break;
      case 'hold': inputs=choices('reason','Reason',['Workshop repair','Awaiting parts','Inspection required']);break;
      case 'release': inputs='<p>Clear the maintenance hold and restore this vehicle to active service.</p>';break;
      case 'retire': inputs='<label class="fl-check"><input type="checkbox" required>Confirm permanent retirement from this register</label>';break;
    }
    return `<form><h3>${labels[kind]}</h3>${inputs}<div class="fl-actions"><button class="primary-action">${labels[kind]}</button>
      <button type="button" data-cancel>Cancel</button></div></form>`;
  }
  function detail(r) {
    if (kind==='register') return `<section class="panel fl-body"><h2 tabindex="-1">Add vehicle · ${branchName(branch)}</h2>${editor()}</section>`;
    if (!r) return '<section class="panel fl-body"><h2 tabindex="-1">No vehicle selected</h2></section>';
    return `<section class="panel"><div class="fl-cover">
      <div><small>${branchName(branch)} &nbsp; / &nbsp; ${e(r.model)}</small><h2 tabindex="-1">${plate}</h2>${badge(r.state,tone(r.state))}</div>
      <div class="fl-km">${icon('vehicles')}<strong>${km(r.km)}</strong></div></div>
      <div class="fl-body">
        ${!r.retired && (r.warnings.length||r.hold)?`<div class="fl-warning">${icon('alert')} ${[...r.warnings,r.hold].filter(Boolean).map(e).join(' · ')}</div>`:''}
        ${r.reserved?'<p>Reserved for a trip. Finish or cancel it before transfer or retirement. <a href="#trips">View trips →</a></p>':''}
        ${r.state==='New'?'<p>Record a passing inspection to activate this vehicle.</p>':''}
        ${r.retired?'':`<dl>
        <div><dt>Next service</dt><dd>${day(r.due)} or ${km(r.dueKm)}</dd></div>
        <div class="fl-window ${serviceDue(r,data.today)?'late':''}"><dt>Service limits</dt><dd>${serviceWindow(r,data.today)}</dd></div>
        <div><dt>Inspection expiry</dt><dd>${r.expiry?day(r.expiry):r.outcome==='Fail'?'Failed':'Pending'}</dd></div>
        <div><dt>Licence expiry</dt><dd>${day(r.licence)}</dd></div></dl>`}
        ${kind?editor(r):`<div class="fl-actions">${r.actions.map(k=>`<button data-action="${k}">${labels[k]}</button>`).join('')}</div>`}
        ${!r.retired && r.hold && !r.actions.includes('release')?'<p>Return to service requires current documents, a passing inspection, service up to date and manager approval.</p>':''}
        ${history(r)}
      </div></section>`;
  }
  function draw(focus,message='') {
    const scope=local?`<div class="fl-scope"><strong>Company ${e(actor.org)} · ${branchName(branch)}</strong>
      <span>${day(data.today)} SAST · Saved locally</span></div>`:'';
    root.innerHTML=controls()+scope+`<div class="fl-layout">${register()}<div class="fl-detail">
      <div id="fl-result" role="status" tabindex="-1">${e(message)}</div>${detail(current())}</div></div>`;
    if(local) {
      try {sessionStorage.setItem(storageKey,JSON.stringify({actor:actor.id,branch,plate,calendar}));} catch {}
    }
    if (focus) find(focus)?.focus();
    if (matchMedia('(max-width:985px)').matches && (focus==='.fl-detail h2' || focus==='#fl-result' || kind==='register'))
      find('.fl-detail').scrollIntoView({block:'start'});
  }
  async function load(focus,message='') {
    if (busy) return;
    busy=true;
    const save=pending;
    root.innerHTML='<p role="status">'+(save?'Saving…':'Loading vehicles…')+'</p>';
    try {
      const headers={'X-Demo-Actor':actor.id};
      if (save) Object.assign(headers,{'Content-Type':'application/json','Idempotency-Key':save.key});
      storageStatus?.(root,pending?'Saving…':'Loading…');
      const res=await fetch(api+'/vehicles/'+branch,{headers,...(save?{method:'POST',body:JSON.stringify(save.body)}:{})});
      const response=await res.json();
      if (!root.isConnected) return;
      if (!res.ok && res.status<500) {
        storageStatus?.(root,'Rejected');
        pending=null;
        kind=null;
        root.innerHTML=`<p role="alert" tabindex="-1">${e(response.error)}</p>`+controls(false);
        find('[role=alert]').focus();
        return;
      }
      const h=response.receipt;
      if (!res.ok || response.shiftId!==shiftId || response.branch!==branch || response.actor!==actor.id ||
          response.org!==actor.org || !Array.isArray(response.rows) ||
          response.rows.some(r=>r.company!==actor.company || r.branch!==branch) ||
          (save && (h?.plate!==save.body.plate || h.kind!==save.body.kind || h.actor!==actor.id ||
            h.branch!==branch || h.org!==actor.org || h.version!==save.body.version+1 ||
            h.destination!==save.body.destination))) throw new Error();
      data=response;
      storageStatus?.(root,response.receipt?(response.replay?'Recovered':'Saved'):'local demo',response.receipt?.requestId);
      pending=null;
      kind=null;
      if (save) {
        filter='all';
        if(h.kind==='retire') calendar=false;
        plate=h.plate;
        message=plate+' · '+past[h.kind]+(h.destination?' to '+branchName(h.destination):'')+' by '+h.by;
        if (h.destination) {
          branch=h.destination;
          busy=false;
          return load('#fl-result',message);
        }
      }
      draw(focus,message);
    } catch {
      storageStatus?.(root,pending?'Unconfirmed':'Unavailable');
      if (!root.isConnected) return;
      root.innerHTML=pending?'<p role="alert">Save unconfirmed. Check the same receipt.</p><button data-retry>Retry save</button>':
        '<p role="alert">Register unavailable. Reload the local shift.</p><button data-refresh>Refresh</button>';
      find('button').focus();
    } finally {busy=false;}
  }
  root.onchange=event=>{
    const el=event.target;
    if (el.id==='fl-role') {
      actor=actors.find(a=>a.id===el.value);
      if (!actor.branches.includes(branch)) branch=actor.branches[0];
      filter='all';
      plate=null;
      load('#fl-role');
    } else if (el.id==='fl-branch') {
      branch=el.value;
      filter='all';
      plate=null;
      load('#fl-branch');
    } else if (el.name==='outcome') {
      const expiry=el.form.elements.expiry;
      expiry.disabled=expiry.parentElement.hidden=el.value==='Fail';
    }
  };
  root.oninput=event=>{
    const form=event.target.form;
    if (form?.elements.dueKm && event.target.name==='km')
      form.elements.dueKm.min=String(Math.max(Number(event.target.min),Number(event.target.value))+1);
  };
  root.onclick=event=>{
    if(actors[0].scopedTrips && event.target.closest('a[href="#trips"]')) {
      try {
        const id=actor.role==='fleet_officer'?actor.id:'operator-'+actor.org+'-'+branch;
        sessionStorage.setItem('trip-view-'+shiftId,JSON.stringify({actor:id,plate}));
      } catch {}
    }
    const button=event.target.closest('button');
    if (!button || busy || button.type==='submit' && button.form) return;
    const d=button.dataset;
    if ('retry' in d) return load('#fl-result');
    if ('refresh' in d) return load('[data-refresh]');
    kind=d.action;
    if (d.filter) {
      filter=d.filter;
      return draw('[data-filter="'+filter+'"]');
    }
    if (d.plate) plate=d.plate;
    if (d.viewMode) {
      calendar=d.viewMode==='calendar';
      draw('[data-view-mode="'+d.viewMode+'"]');
    } else draw(kind?'form input,form select,form button':'.fl-detail h2');
  };
  root.onsubmit=event=>{
    event.preventDefault();
    if (pending || busy) return;
    const values=Object.fromEntries(new FormData(event.target));
    for (const name of ['km','dueKm']) if (name in values) values[name]=Number(values[name]);
    if (kind==='register') {
      plate='DEMO-'+values.number;
      delete values.number;
    }
    if (kind==='inspect') {
      values.photo=!!values.photo;
      if (values.outcome==='Fail') values.expiry=null;
    }
    pending={key:crypto.randomUUID(),body:{shiftId,...(local?{org:actor.org,branch}:{}),plate,kind,
      version:kind==='register'?0:current().version,...values}};
    load('#fl-result');
  };
  load();
}
