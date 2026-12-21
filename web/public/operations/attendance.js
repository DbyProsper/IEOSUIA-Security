import {appProof} from './device-proof.js';

const api='/api/preview/operations/';
const stamp=(n,short=false)=>new Date(n).toLocaleString('en-GB',{timeZone:'Africa/Johannesburg',
  ...(short?{}:{day:'numeric',month:'short'}),hour:'2-digit',minute:'2-digit',second:short?undefined:'2-digit'});
const errors={
  ASSIGNMENT_CHANGED:'Your published assignment changed. Check the schedule.',
  NO_CONSENT:'Location permission changed. Check your duty and consent.',
  ZONE_CHANGED:'The site zone changed. Refresh for a new reading.',
  SHIFT_TIME:'The event falls outside this shift or precedes clock-in.',
  SESSION_CHANGED:'Attendance already changed. Check the history before continuing.',
  DEVICE_REVOKED:'This handset was revoked.',DEVICE_LOST:'This handset was reported lost.',
  DEVICE_EXPIRED:'Device enrollment expired.',DEVICE_EMPLOYMENT:'This guard is unavailable.',
  WRONG_APP:'Use the browser that enrolled this handset.',CLOCK_SKEW:'Check the demo device time.',
  SHIFT_CHANGED:'The preview restarted. Reload this page.',REVIEWED:'This event has already been reviewed.',
  FULL:'The demo record limit has been reached.',REFRESH:'The location notice changed. Refresh to check it.',
  STORAGE:'Local storage is unavailable. Check browser permissions.'
};
const opLabel=op=>op==='in'?'Clock in':'Clock out';
const badge=(s,warn=false)=>`<span class="sf-tag ${warn?'sf-alert':'sf-ok'}">${s}</span>`;
const button=(op,label,primary=false)=>`<button type="button" data-action="${op}" class="${primary?'sf-primary':''}">${label}</button>`;

function map(s) {
  const factor=62/Math.max(s.radius,s.metres+s.accuracy),x=160+s.metres*factor*.8,y=80-s.metres*factor*.6;
  const color=s.flags.length?'#b34a28':'#126548';
  return `<div class="at-map"><svg viewBox="0 0 320 160" aria-hidden="true">
    <path fill="#dae8da" d="M-240 0H95L45 94H-240ZM243 160l42-79h250v79Z"/>
    <path fill="none" stroke="white" stroke-width="9" d="M-240 23L535 185M26 170L121 -10M210 170L306 -10M71 38L535 132M-48 170L47 -10M320 170L415 -10"/>
    <path fill="#cddbd5" d="M125 5l52 11-15 30-52-11ZM72 108l84 18-15 29-84-18ZM225 24l28 6-16 30-28-6Z"/>
    <circle cx="160" cy="80" r="${s.radius*factor}" fill="#238761" fill-opacity=".13" stroke="#277655" stroke-dasharray="5 3" stroke-width="1.7"/>
    <path stroke="#234234" stroke-width="2" d="M154 80h12m-6-6v12"/>
    <circle cx="${x}" cy="${y}" r="${s.accuracy*factor}" fill="${color}" fill-opacity=".14" stroke="${color}"/>
    <circle cx="${x}" cy="${y}" r="6" stroke="white" stroke-width="2" fill="${color}"/>
    </svg><span>Simulated GPS</span></div>
    <div class="sf-line">${badge(s.outcome,s.outcome!=='Inside zone')}<small>Zone v${s.zoneVersion}</small></div>
    <div class="at-metrics">${[['Distance',s.metres],['Radius',s.radius],['Accuracy','±'+s.accuracy]].map(([k,v])=>
      `<div><small>${k}</small><strong>${v} m</strong></div>`).join('')}</div>
    ${s.flags.length?`<p class="sf-warn">${s.flags.join(' · ')}. This will go to review. Duty status stays unchanged.</p>`:''}`;
}

export function mountAttendance(root,actors,shiftId,esc,initial,remember,storageStatus) {
  for(const [id,file] of [['sf-style','staffing'],['at-style','attendance']]) {
    if(document.getElementById(id)) continue;
    const link=document.createElement('link');
    link.id=id;
    link.rel='stylesheet';
    link.href=new URL('./'+file+'.css',import.meta.url);
    if(id==='at-style') link.onload=()=>{
      if(!root.isConnected) return;
      const current=document.querySelector('#nav a[data-view="attendance"]');
      const nav=current.parentElement;
      if(nav.scrollHeight>nav.clientHeight) nav.scrollTop+=current.getBoundingClientRect().top-
        nav.getBoundingClientRect().top-(nav.clientHeight-current.offsetHeight)/2;
    };
    document.head.append(link);
  }
  const life=new AbortController();
  root.innerHTML=`<div class="sf-line sf-tools"><label>Demo profile<select id="at-person">
    ${actors.map(a=>`<option value="${esc(a.id)}">${esc(a.label)}</option>`).join('')}</select></label>
    ${button('refresh','Refresh')}<a href="#schedule">Shift schedule →</a></div>
    <p role="status" tabindex="-1"></p><div id="at-work"></div>`;
  const find=q=>root.querySelector(q),profile=find('#at-person'),work=find('#at-work'),notice=find('[role=status]');
  if(initial) profile.value=initial;
  let actor,m,busy=false,sample='gate',pending,offline=false;
  const slot=()=>'attendance/'+shiftId+'/'+actor.id;
  function status(message,warn=false) {
    notice.textContent=message;
    notice.classList.toggle('sf-warn',warn);
    if(message) notice.focus({preventScroll:false});
  }
  function history(e) {
    const warn=e.status==='Exception';
    return `<article><div class="sf-line"><strong>${opLabel(e.op)}</strong>
      ${badge(e.status,warn)}${e.review?badge('Reviewed'):''}</div>
      <p>${esc(e.siteName)} · ${esc(e.post)} · v${e.number}<br>${esc(e.device)}<br>
      Device · ${stamp(e.at)}<br>Server · ${stamp(e.received)}</p>
      ${warn?`<p class="sf-warn">${esc(e.flags.join(' · '))}</p>`:''}
      ${actor.role==='guard'?`<small>${e.retained?'GPS sample held in Location privacy':'Location sample expired'}</small>`:''}
      ${e.adjustment?`<p class="sf-note">Corrected shift · ${stamp(e.adjustment.in)} – ${stamp(e.adjustment.out)}</p>`:''}
      ${e.review?`<p class="sf-note">Reviewed by ${esc(e.review.actor)} · ${stamp(e.review.at)}<br>${esc(e.review.reason)}</p>`:
        actor.role==='supervisor' && warn && !e.adjustment?`<form data-target="${esc(e.id)}">
          <label>Review note<input required maxlength="160" placeholder="Use a fictional reason"></label>
          ${button('review','Mark reviewed',true)}</form>`:''}</article>`;
  }
  function guardPanel() {
    const {policy:p,assignment:a,samples,session,complete,now}=m;
    if(pending) return `<h3>Pending sync</h3><p>${opLabel(pending.body.op)} · ${stamp(pending.body.at)}<br>
      Saved in this tab. Check the server receipt before assuming duty changed.</p>
      <div class="sf-actions">${button('sync','Sync now',true)}${button('discard','Discard local copy')}</div>`;
    if(!a) return session?'<p class="sf-warn">An earlier session remains open. Ask the supervisor to check the history.</p>':
      '<p>No current published assignment at this handset’s site. Check the shift schedule.</p>';
    if(complete) return m.adjustment?`<p>Shift complete · HR correction applied.<br>${stamp(m.adjustment.in)} – ${stamp(m.adjustment.out)}</p>`:
      '<p>Clock-out recorded. Your shift is complete.</p>';
    if(a.problem) return `<p class="sf-warn">${esc(a.problem)}. Contact the supervisor.</p>`;
    if(now<a.start || now>=a.end) return `<p>${now<a.start?'Clock-in opens at the scheduled start.':'This shift has ended. Ask the supervisor to review any missing events.'}</p>`;
    if(p.consent==='ended') return '<p>Location duty ended. Check Location privacy.</p>';
    if(!p.consentId) return `<h3>Allow simulated GPS?</h3><p>Verify presence for this duty using fictional readings. Your real location stays private.
      Each tap records zone distance, accuracy and times for up to ${p.days} day${p.days===1?'':'s'}.
      Supervisors see attendance times and flags. See Location privacy for export rules.</p>
      <div class="sf-actions">${button('allow','Allow for this duty',true)}${p.consent==='declined'?badge('Declined',true):button('decline','Decline')}</div>`;
    if(!samples.length) return '<p class="sf-warn">No effective zone available. Check Geofences and site permission.</p>';
    const s=samples.find(r=>r.sample===sample)??samples[0];
    return `<label>GPS scenario<select id="at-sample">${samples.map(r=>`<option value="${r.sample}" ${s===r?'selected':''}>${esc(r.label)}</option>`).join('')}</select></label>
      ${map(s)}
      ${offline?'':`<security-map data-site="${m.site}" data-route="attendance" data-actor="${esc(actor.id)}"></security-map>`}
      <div class="sf-line"><label class="sf-accept"><input type="checkbox" id="at-offline" ${offline?'checked':''}> Simulate offline</label>
      ${button('clock',opLabel(session?'out':'in'),true)}</div>
      ${session && actor.id==='guard-'+actor.org && document.querySelector('a[data-view="occurrence-book"][data-duty]')?
        '<div class="sf-actions"><a href="#occurrence-book">Open occurrence book →</a></div>':''}
      ${session && actor.id==='guard-'+actor.org?
        document.querySelector('a[data-view="runs"]:not([hidden])')?'<div class="sf-actions"><a href="#runs">Open patrol execution →</a></div>':
        document.querySelector('a[data-view="scans"]:not([hidden])')?'<div class="sf-actions"><a href="#scans">Open checkpoint scanner →</a></div>':'':''}`;
  }
  function draw() {
    const {assignment:a,events,session,complete,blocked}=m,guard=actor.role==='guard';
    const outstanding=e=>e.flags.length && !e.review && !e.adjustment;
    const count=events.filter(outstanding).length;
    const title=session?(!a || m.now>=a.end?'Missing clock-out':'On duty'):complete?'Clocked out':'Off duty';
    work.innerHTML=`<div class="at-head"><div><small>${esc(m.name)} · ${guard?esc(actor.device):'Attendance review'} · SAST</small>
      <h2>${esc(a?.siteName??'No current assignment')}</h2>
      ${a?`<p>${esc(a.post)} · ${esc(a.date)} · ${stamp(a.start,true)} – ${stamp(a.end,true)} · v${a.number}</p>`:''}</div>
      <div>${badge(title,title==='Missing clock-out')}${session?`<small>Since ${stamp(session,true)}</small>`:''}</div></div>
      <div class="sf-grid"><section class="panel">${guard?guardPanel():`<h2>Supervisor review · ${count} pending</h2>
        <p>Reviewing an exception keeps the original event and duty state unchanged. Location samples stay private.</p>
        <a href="#corrections">Review attendance corrections →</a>
        ${blocked?`<p class="sf-warn">Primary device · ${esc(blocked)}</p>`:''}
        ${events.filter(outstanding).map(history).join('')||'<p class="sf-note">No outstanding exceptions.</p>'}`}
        <div class="sf-actions"><a href="#privacy">Location privacy →</a><a href="#devices">Devices →</a>
        ${guard && m.policy.consentId?button('withdraw','Withdraw consent'):''}</div></section>
      <aside class="panel"><h2>Attendance history</h2>${events.filter(e=>guard || !outstanding(e)).map(history).join('')||
        '<p>No accepted or reviewed events yet.</p>'}</aside></div>`;
    const context=work.querySelector('security-map');
    if(context){
      const handset=actor;
      context.proof=async()=>{
        const key=crypto.randomUUID();
        return {'Idempotency-Key':key,...await appProof(shiftId,handset,null,key)};
      };
    }
  }
  async function send(route,body=null,key=crypto.randomUUID()) {
    storageStatus?.(root,body?'Saving':'Loading');
    const proof=route==='attendance' && actor.role==='guard'?await appProof(shiftId,actor,body,key):{};
    const id=route==='location-policy'?'guard-'+actor.org:actor.id;
    const response=await fetch(api+route,{method:body?'POST':'GET',signal:AbortSignal.any([life.signal,AbortSignal.timeout(8000)]),
      headers:{'Content-Type':'application/json','X-Demo-Actor':id,'Idempotency-Key':key,...proof},
      body:body?JSON.stringify(body):undefined});
    const data=await response.json();
    if(!response.ok) {
      storageStatus?.(root,response.status===503?'Unavailable':'Rejected');
      throw Object.assign(new Error(data.code),{rejected:true});
    }
    if(data.shiftId!==shiftId || data.actor!==id) throw new Error('SHIFT_CHANGED');
    if(body && !data.receipt) throw Error();
    storageStatus?.(root,body?(data.replay?'Recovered':'Saved'):'local demo',data.receipt?.requestId??data.receipt?.id);
    return data;
  }
  async function run(op,control) {
    if(busy) return;
    busy=true;
    status('');
    root.querySelectorAll('button,select,input').forEach(el=>el.disabled=true);
    try {
      if(op==='refresh') {
        work.replaceChildren();
        actor=actors.find(a=>a.id===profile.value);
        remember(actor.id);
        sample='gate';
        offline=false;
        pending=actor.role==='guard'?JSON.parse(sessionStorage.getItem(slot())):null;
        m=await send('attendance');
      } else if(['allow','decline','withdraw'].includes(op)) {
        await send('location-policy',{shiftId,site:m.site,op,version:m.policy.version});
        m=await send('attendance');
        status(op==='allow'?'Simulated GPS enabled for this duty.':'Location sharing is off.');
      } else if(op==='discard') {
        sessionStorage.removeItem(slot());
        pending=null;
        m=await send('attendance');
        status('Local copy discarded. Check the history for any prior delivery.');
      } else {
        const {org,site}=actor;
        if(op==='review') {
          const form=control.closest('form'),reason=form.querySelector('input').value.trim();
          if(!reason) return status('Enter a review note.',true);
          m=await send('attendance',{op,org,site,shiftId,target:form.dataset.target,reason});
        } else {
          if(op==='clock') {
            const body={org,site,shiftId,device:actor.device,assignment:m.assignment.id,number:m.assignment.number,
              consentId:m.policy.consentId,zoneVersion:m.samples[0].zoneVersion,at:Date.now(),sample,op:m.session?'out':'in'};
            pending={body,key:crypto.randomUUID()};
            sessionStorage.setItem(slot(),JSON.stringify(pending));
            if(offline) {
              offline=false;
              draw();
              storageStatus?.(root,'Pending sync');
              return status('Saved offline in this tab. Sync when ready.');
            }
          }
          m=await send('attendance',pending.body,pending.key);
          sessionStorage.removeItem(slot());
          pending=null;
          sample='gate';
        }
        const outcome=m.receipt.status;
        status(outcome==='Exception'?'Flagged for supervisor review. Duty status is unchanged.':
          outcome==='Reviewed'?'Review saved. Original evidence preserved.':
          m.events.find(e=>e.id===m.receipt.id)?.op==='in'?'Clock-in accepted.':'Clock-out accepted.',
          outcome==='Exception');
      }
      draw();
    } catch(e) {
      if(life.signal.aborted) return;
      if(!e.rejected) storageStatus?.(root,op==='refresh'?'Unavailable':'Unconfirmed');
      if(pending && m?.actor===actor.id && !e.message.startsWith('DEVICE_') && op!=='refresh') draw();
      else if(op!=='review') work.innerHTML='<div class="sf-actions"><a href="#devices">Check enrollment →</a></div>';
      status((errors[e.message]??(e.message.startsWith('DEVICE_')?'Activate this handset before clocking.':'Unable to confirm. Refresh and check history.'))+
        (pending?' Local copy pending.':''),true);
    } finally {
      busy=false;
      root.querySelectorAll('button,select,input').forEach(el=>el.disabled=false);
    }
  }
  root.onchange=e=>{
    if(e.target===profile) run('refresh');
    if(e.target.id==='at-sample') {sample=e.target.value;status('');draw();find('#at-sample').focus({preventScroll:true});}
    if(e.target.id==='at-offline') {offline=e.target.checked;draw();find('#at-offline').focus({preventScroll:true});}
  };
  root.onclick=e=>{
    const control=e.target.closest('[data-action]');
    if(control) run(control.dataset.action,control);
  };
  root.onsubmit=e=>{e.preventDefault();run('review',e.target);};
  run('refresh');
  return ()=>life.abort();
}
