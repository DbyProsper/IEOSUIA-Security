const dates=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Johannesburg',day:'numeric',month:'short',year:'numeric'});
const times=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Johannesburg',hour:'2-digit',minute:'2-digit'});
const day=s=>dates.format(new Date(s));
const after=s=>new Date(Date.parse(s)+86400000).toISOString().slice(0,10);
const km=n=>n.toLocaleString('en-GB')+' km';
const branchName=id=>id==='north'?'North branch':'South branch';
const labels={register:'Register vehicle',inspect:'Record inspection',service:'Record service',renew:'Renew licence',
  transfer:'Transfer vehicle',hold:'Take off service',release:'Return to service',retire:'Retire vehicle'};
const past={register:'Registered',inspect:'Inspection',service:'Service completed',renew:'Licence renewed',
  transfer:'Transferred',hold:'Taken off service',release:'Returned to service',retire:'Retired'};
const tone=state=>({'New':'warn','Off service':'high','Retired':'high','Service due':'warn'})[state]||'';

export function mountVehicles(root,{api,shiftId,escapeText:e,badge,icon,actors,hasTrips}) {
  let actor=actors[0],branch=actor.branches[0],data,plate,calendar=false,kind,busy=false,pending;
  const find=s=>root.querySelector(s);
  const current=()=>data.rows.find(r=>r.plate===plate);
  const option=(value,text=value,on=false)=>`<option value="${e(value)}" ${on?'selected':''}>${e(text)}</option>`;
  function controls() {
    return `<div class="fl-tools">
      <label>Demo role<select id="fl-role">${actors.map(a=>option(a.id,a.label,a===actor)).join('')}</select></label>
      <label>Branch<select id="fl-branch">${actor.branches.map(b=>option(b,branchName(b),b===branch)).join('')}</select></label>
      <button data-refresh>Refresh</button>
      ${hasTrips?'<a href="#trips">Vehicle trips →</a>':''}
      ${actor.role==='fleet_officer'?'<button class="primary-action" data-action="register">+ Add vehicle</button>':''}
    </div>`;
  }
  function register() {
    const items=calendar?data.rows.filter(r=>!r.retired).sort((a,b)=>a.due.localeCompare(b.due)):data.rows;
    if (!items.some(r=>r.plate===plate)) plate=items[0]?.plate;
    return `<section class="panel fl-list">
      <div class="fl-tabs"><button data-view-mode="list" aria-pressed="${!calendar}">${icon('vehicles')} Fleet (${data.rows.length})</button>
      <button data-view-mode="calendar" aria-pressed="${calendar}">${icon('calendar')} Service calendar</button></div>
      ${items.map(r=>`<button class="fl-row" data-plate="${r.plate}" aria-pressed="${plate===r.plate && kind!=='register'}">
        <span class="fl-art">${calendar?`<b>${Number(r.due.slice(-2))}</b>${day(r.due).split(' ')[1]}`:icon('vehicles')}</span>
        <span><strong>${r.plate}</strong><small>${e(r.model)} · ${km(r.km)}</small></span>${badge(r.state,tone(r.state))}
        ${r.retired?'':`<span class="fl-dates"><span class="${r.due<=data.today?'late':''}">Service · ${day(r.due)}</span>
        <span class="${r.outcome==='Fail'||(r.expiry && r.expiry<data.today)?'late':''}">Inspection · ${r.expiry?day(r.expiry):r.outcome==='Fail'?'Failed':'Pending'}</span></span>`}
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
      case 'retire': inputs='<label class="fl-check"><input type="checkbox" required>Confirm permanent retirement for this shift</label>';break;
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
        <div><dt>Inspection expiry</dt><dd>${r.expiry?day(r.expiry):r.outcome==='Fail'?'Failed':'Pending'}</dd></div>
        <div><dt>Licence expiry</dt><dd>${day(r.licence)}</dd></div></dl>`}
        ${kind?editor(r):`<div class="fl-actions">${r.actions.map(k=>`<button data-action="${k}">${labels[k]}</button>`).join('')}</div>`}
        ${!r.retired && r.hold && !r.actions.includes('release')?'<p>Return to service requires current documents, a passing inspection, service up to date and manager approval.</p>':''}
        ${history(r)}
      </div></section>`;
  }
  function draw(focus,message='') {
    root.innerHTML=controls()+`<div class="fl-layout">${register()}<div class="fl-detail">
      <div id="fl-result" role="status" tabindex="-1">${e(message)}</div>${detail(current())}</div></div>`;
    if (focus) find(focus)?.focus();
  }
  async function load(focus,message='') {
    if (busy) return;
    busy=true;
    const save=pending;
    root.innerHTML='<p role="status">'+(save?'Saving…':'Loading vehicles…')+'</p>';
    try {
      const headers={'X-Demo-Actor':actor.id};
      if (save) Object.assign(headers,{'Content-Type':'application/json','Idempotency-Key':save.key});
      const res=await fetch(api+'/vehicles/'+branch,{headers,...(save?{method:'POST',body:JSON.stringify(save.body)}:{})});
      const response=await res.json();
      if (!root.isConnected) return;
      if (!res.ok && res.status<500) {
        pending=null;
        kind=null;
        root.innerHTML=`<p role="alert" tabindex="-1">${e(response.error)}</p><button data-refresh>Refresh register</button>`;
        find('p').focus();
        return;
      }
      const h=response.receipt;
      if (!res.ok || response.shiftId!==shiftId || response.branch!==branch || response.actor!==actor.id ||
          (save && (h?.plate!==save.body.plate || h.kind!==save.body.kind))) throw new Error();
      data=response;
      pending=null;
      kind=null;
      if (save) {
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
      load('#fl-role');
    } else if (el.id==='fl-branch') {
      branch=el.value;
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
    const button=event.target.closest('button');
    if (!button || busy || button.type==='submit' && button.form) return;
    const d=button.dataset;
    if ('retry' in d) return load('#fl-result');
    if ('refresh' in d) return load('[data-refresh]');
    kind=d.action;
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
    pending={key:crypto.randomUUID(),body:{shiftId,plate,kind,version:kind==='register'?0:current().version,...values}};
    load('#fl-result');
  };
  load();
}
