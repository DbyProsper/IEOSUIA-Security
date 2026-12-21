import {appProof} from './device-proof.js';
const endpoint='/api/preview/operations/offline-sync';
const kinds={incident:'Incident report',checkpoint:'Checkpoint scan',clock:'Clock-in',sos:'SOS drill'};
const details={incident:'Routine demo report',checkpoint:'Same checkpoint each time',clock:'Missing location evidence',sos:'Training only · No dispatch'};
const reasons={MISSING_EVIDENCE:'Clock-in lacks location evidence.',REPEAT_SCAN:'This checkpoint already has a scan.',
  REPEAT_DRILL:'Earlier SOS drill on this device.',CLOCK_SKEW:'Device clock needs review.'};
const labels={APPLIED:'Received',CONFLICT:'Needs review',RETAINED:'Evidence only',REJECTED:'Excluded'};
const errors={GAP:'Sequence gap. Reconnect in order to deliver the missing event first.',
  SEQUENCE_TAKEN:'Sequence already used. Upload stopped. Keep the original for review.',
  ID_COLLISION:'Event ID already used with other details. Upload stopped.',
  KEY_CONFLICT:'Different details for the same request. Original preserved.',
  REFRESH:'Server records changed. Refresh before reviewing.',
  SHIFT_CHANGED:'The demo shift changed. Reload to open the new shift. Old events remain isolated.',
  PREVIEW_FULL:'Demo limit reached. No new delivery confirmed.',DEVICE_REVOKED:'Device revoked. Upload blocked.',
  DEVICE_EMPLOYMENT:'Guard inactive. Upload blocked.',
  DEVICE_LOST:'Handset reported lost. Upload blocked.',
  WRONG_APP:'Use the browser that enrolled this handset. Pending events are still saved.',
  CLOCK_SKEW:'Check your device clock and reconnect.',
  INVALID_PROOF:'Device signature rejected. Check enrollment.',
  DEVICE_EXPIRED:'Enrollment expired. Upload blocked.',STORAGE:'Device storage unavailable. No queue change confirmed.',
  LOST:'Receipt lost. Reconnect to retry the same event safely.',UNAVAILABLE:'This profile cannot access the device.'};
const time=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Johannesburg',day:'numeric',month:'short',
  hour:'2-digit',minute:'2-digit',second:'2-digit'});
const stamp=ms=>time.format(ms)+' SAST';
const same=(a,b)=>a && b && ['id','seq','at','kind'].every(k=>a[k]===b[k]);

// A single IndexedDB transaction allocates each sequence and stores its original envelope.
// Concurrent tabs can retry the same head. Only remove an exact acknowledged match.
function queue(key,change=()=>{}) {
  return new Promise((resolve,reject)=>{
    const fail=()=>reject(new Error('STORAGE'));
    let open,cancelled=false;
    try {open=indexedDB.open('ieosuia-demo-offline',1);}
    catch {return fail();}
    open.onupgradeneeded=()=>open.result.createObjectStore('queues');
    open.onerror=fail;
    open.onblocked=()=>{cancelled=true;fail();};
    open.onsuccess=()=>{
      const db=open.result;
      if (cancelled) return db.close();
      const tx=db.transaction('queues','readwrite');
      const store=tx.objectStore('queues'),get=store.get(key);
      let state;
      get.onsuccess=()=>{
        state=get.result??{events:[],cursor:0,blocked:null};
        if (!Array.isArray(state.events) || !Number.isSafeInteger(state.cursor) ||
            state.events.some(e=>!Number.isSafeInteger(e.seq) || !Object.hasOwn(kinds,e.kind) ||
              typeof e.id!=='string' || !Number.isSafeInteger(e.at) || e.at<0 || e.at>8640000000000000)) {
          tx.abort();
          return;
        }
        change(state);
        store.put(state,key);
      };
      tx.oncomplete=()=>{db.close();resolve(state);};
      tx.onabort=()=>{db.close();fail();};
    };
  });
}

export function mountOffline(root,actors,shiftId,sites,esc,initial,remember,storageStatus) {
  if (!document.querySelector('#offline-style')) {
    const link=document.createElement('link');
    link.rel='stylesheet';
    link.id='offline-style';
    link.href=new URL('./offline.css',import.meta.url);
    document.head.append(link);
  }
  root.innerHTML=`<div class="oq-tools"><label>Demo profile<select id="oq-profile">
    ${actors.map(a=>`<option value="${esc(a.id)}">${esc(a.label)}</option>`).join('')}</select></label>
    <a href="#devices">Device enrollment →</a><p>Training only · No live reporting or dispatch</p></div>
    <p tabindex="-1" role="status"></p><div id="oq-main"></div>`;
  const $=q=>root.querySelector(q);
  const profile=$('#oq-profile'),main=$('#oq-main'),notice=$('[role=status]');
  if(initial) profile.value=initial;
  const life=new AbortController();
  let actor,key,device,server,working=false;
  const guard=()=>actor.role==='guard';
  function status(text,warning=false,focus=true) {
    notice.textContent=text;
    notice.classList.toggle('oq-warning',warning);
    if (text && focus) notice.focus();
  }
  async function request(command,commandKey=crypto.randomUUID()) {
    storageStatus?.(root,command?'Saving…':'Loading…');
    const headers={'X-Demo-Actor':actor.id};
    const input=command?{shiftId,device:actor.device,site:actor.site,...command}:null;
    const body=command?JSON.stringify(input):undefined;
    if(guard()) Object.assign(headers,await appProof(shiftId,actor,input,commandKey));
    if (command) Object.assign(headers,{'Content-Type':'application/json','Idempotency-Key':commandKey});
    const res=await fetch(endpoint,{method:command?'POST':'GET',headers,body,
      signal:AbortSignal.any([life.signal,AbortSignal.timeout(8000)])});
    const data=await res.json();
    if (!res.ok) throw new Error(data.code);
    if (data.shiftId!==shiftId) throw new Error('SHIFT_CHANGED');
    if (data.actor!==actor.id || data.device!==actor.device || data.site!==actor.site ||
        !Array.isArray(data.rows) || (command && !data.receipt)) throw new Error();
    if(command && !guard()) {
      const r=data.receipt;
      const decision=command.op==='resolve'?data.rows.find(row=>row.event.id===command.target)?.review:data.revocation;
      const expected=command.op==='revoke'?'REVOKED':command.decision==='retain'?'RETAINED':'REJECTED';
      if(!r.requestId || decision?.requestId!==r.requestId || r.actor!==actor.id || r.device!==actor.device ||
          r.site!==actor.site || r.version!==command.version+1 || r.target!==command.target ||
          r.after!==expected || decision.after!==expected) throw new Error();
    }
    if(command?.op!=='sync') storageStatus?.(root,command?'Saved':device?.events.length?'Unconfirmed':'Ready',data.receipt?.requestId);
    return data;
  }

  function eventRow(event,row) {
    const state=row?.review?.after??row?.receipt.after;
    const review=row?.review,receipt=row?.receipt;
    return `<article class="oq-event">
      <div class="oq-line"><span class="oq-seq">#${event.seq}</span><b>${kinds[event.kind]}</b>
      <span class="oq-tag ${state??'queued'}">${state?labels[state]:'Queued'}</span></div>
      <small>Device · ${stamp(event.at)}</small>
      ${receipt?`<small>Server · ${stamp(receipt.at)}</small>`:''}
      ${receipt?.reason?`<p class="oq-reason">${reasons[receipt.reason]}</p>`:''}
      ${review?`<p>${esc(review.by)} · ${stamp(review.at)} · ${labels[review.after]}</p>`:''}
      <details><summary>Event details</summary><p>Original ID · ${esc(event.id)}</p>
        <p>Source time · ${new Date(event.at).toISOString()}</p>
        ${receipt?`<p>${esc(receipt.by)} · ${receipt.before} → ${receipt.after}</p>
        <p>Receipt · ${esc(receipt.requestId)}</p>`:''}
        ${review?`<p>Review · ${esc(review.requestId)}</p>`:''}</details>
      ${!guard() && state==='CONFLICT'?`<div class="oq-actions">
        <button class="oq-primary" data-action="retain" data-target="${esc(event.id)}">Keep as evidence</button>
        <button data-action="exclude" data-target="${esc(event.id)}">Exclude event</button></div>`:''}</article>`;
  }
  function draw() {
    const pending=device?.events??[];
    const rows=server?.rows??[];
    const conflicts=rows.filter(r=>r.receipt.after==='CONFLICT' && !r.review);
    const blocked=server?.blocked??device?.blocked;
    const state=({EMPLOYMENT:'Guard inactive',REVOKED:'Revoked',LOST:'Reported lost',EXPIRED:'Expired',
      AVAILABLE:'Not enrolled',REQUESTED:'Awaiting approval',ENROLLED:'Awaiting activation'})[blocked]??(server?'Connected':'Offline');
    const heading=guard()?'On this device':'Supervisor review';
    const count=guard()?pending.length:conflicts.length;
    const caption=guard()?'awaiting receipt':count===1?'open conflict':'open conflicts';
    const controls=guard()?`<section class="oq-card"><h2>Capture an event</h2>
      <p>${blocked?'This device cannot submit events.':server?'Go offline to queue more samples.':
        device.cursor>=150?'Demo capture limit reached.':'Saved on this browser until the server confirms delivery.'}</p>
      <div class="oq-buttons">${Object.entries(kinds).map(([k,name])=>`<button data-action="capture" data-kind="${k}"
        ${blocked || server || device.cursor>=150?'disabled':''}><b>${name}</b><small>${details[k]}</small></button>`).join('')}</div>
      <p class="oq-note">SOS drills never request help. Use the site’s emergency procedure for a real emergency.</p>
      </section>
      <section class="oq-card"><div class="oq-line"><h2>Device queue</h2><b class="oq-count">${pending.length}</b></div>
      ${pending.length?pending.map(e=>eventRow(e)).join(''):'<p>No events awaiting a receipt.</p>'}</section>`:'';
    const delivery=server?.delivery;
    const receipts=server && !(guard() && blocked)?`<section class="oq-card oq-receipts"><div class="oq-line">
      <h2>Server receipts</h2><b class="oq-count">${rows.length}</b><button data-action="refresh">Refresh</button></div>
      ${delivery?.through?`<div class="oq-line"><b>Confirmed through #${delivery.through}</b>
        <span>${delivery.applied} applied</span><span>${delivery.open} awaiting review</span>
        <span>${delivery.retained} kept as evidence</span><span>${delivery.excluded} excluded</span></div>`:''}
      <p>Receipts confirm demo delivery only. No attendance, patrol credit or live incident is created.</p>
      ${conflicts.length && guard()?'<p>Switch to the matching supervisor to review conflicts.</p>':''}
      ${rows.length?[...conflicts,...rows.slice().reverse().filter(r=>!conflicts.includes(r))].map(r=>eventRow(r.event,r)).join(''):
        '<p>No receipts available.</p>'}</section>`:'';
    main.innerHTML=`<section class="oq-banner"><div><div class="oq-line"><span class="oq-status ${server && !blocked?'on':''}">${state}</span>
      <span>${esc(actor.device)} · ${esc(sites[actor.site-1].name)}</span></div>
      <h2>${heading}</h2><p><strong>${count}</strong> ${caption}</p></div>
      <div class="oq-connect">
      ${guard()?blocked?'<button data-action="refresh">Check enrollment</button>':server?'<button data-action="disconnect">Go offline</button>':`
        <label>Connection test<select id="oq-mode"><option value="normal">In sequence</option>
        <option value="lost" ${pending.length?'':'disabled'}>Lose first receipt</option>
        <option value="gap" ${pending.length>1?'':'disabled'}>Second event first</option></select></label>
        <button data-action="sync">Reconnect &amp; sync</button>`:
        '<p>Review each conflict without changing the original event.</p>'}
      </div></section>
      ${blocked?'<p class="oq-block">Device inactive. New uploads are blocked. Pending events stay on the device.</p>':''}
      ${guard()?'<div class="oq-grid">'+controls+'</div>':''}${receipts}
      ${!guard() && server?`<details class="oq-card oq-device"><summary>Demo device settings</summary>
      <p>${esc(actor.device)}${server.expires?' · Expires '+stamp(server.expires):''}</p>
      ${server.revocation?`<p>Revoked by ${esc(server.revocation.by)} · ${stamp(server.revocation.at)}</p>`:
        blocked && !['EMPLOYMENT','LOST'].includes(blocked)?'':'<p>Revocation blocks this handset.</p><button data-action="revoke">Revoke demo device</button>'}</details>`:''}`;
  }

  async function sync(mode) {
    let model=await request();
    device=await queue(key,d=>{d.blocked=model.blocked;d.cursor=Math.max(d.cursor,model.rows.length);});
    if (model.blocked) {
      server=model;
      status('Enrollment inactive. Upload blocked.',true);
      return;
    }
    const batch=device.events.slice();
    if (mode==='gap' && batch.length>1) batch.unshift(batch.splice(1,1)[0]);
    let confirmed=0;
    for (const event of batch) {
      status('Syncing event #'+event.seq+'…',false,false);
      model=await request({op:'sync',event},event.id);
      if (mode==='lost') throw new Error('LOST');
      const row=model.rows.find(r=>r.event.id===event.id);
      if (!same(row?.event,event) || !model.receipt.requestId || row.receipt.requestId!==model.receipt.requestId ||
          model.receipt.actor!==actor.id || model.receipt.device!==actor.device || model.receipt.site!==actor.site ||
          (model.receipt.shiftId!==shiftId && !(storageStatus && model.replay && row.receipt.shiftId===model.receipt.shiftId)) || !['APPLIED','CONFLICT'].includes(model.receipt.after) ||
          model.receipt.target!==event.id || model.receipt.seq!==event.seq) throw new Error();
      device=await queue(key,d=>{
        d.events=d.events.filter(e=>!same(e,event));
        d.cursor=Math.max(d.cursor,model.rows.length);
      });
      storageStatus?.(root,device.events.length?'Unconfirmed':model.replay?'Recovered':'Saved',model.receipt.requestId);
      confirmed++;
    }
    server=model;
    const n=model.delivery.open;
    status((confirmed?confirmed+' confirmed. ':'Connected. ')+(n?n+' awaiting supervisor review.':'No open conflicts.'),n>0);
  }

  async function perform(action,button) {
    if (working) return;
    working=true;
    profile.disabled=main.inert=true;
    status('');
    try {
      if (action==='open') {
        actor=actors.find(a=>a.id===profile.value);
        remember?.(actor);
        key=[document.querySelector('meta[name="device-epoch"]')?.content??shiftId,actor.id,actor.device,actor.site].join('/');
        server=device=null;
        main.textContent='Loading…';
        if (guard()) {
          device=await queue(key);
          const current=await request();
          device=await queue(key,d=>{d.blocked=current.blocked;d.cursor=Math.max(d.cursor,current.rows.length);});
          if(current.blocked) server=current;
        }
        else server=await request();
      } else if (action==='capture') {
        const kind=button.dataset.kind;
        let added=false;
        device=await queue(key,d=>{
          if (d.blocked || d.cursor>=150) return;
          d.events.push({id:crypto.randomUUID(),seq:++d.cursor,at:Date.now(),kind});
          added=true;
        });
        if(added) storageStatus?.(root,'Unconfirmed');
        status(added?kinds[kind]+' queued on this device. Delivery unconfirmed.':'Capture unavailable.',!added);
      } else if (action==='sync') await sync($('#oq-mode').value);
      else if (action==='disconnect') {
        server=null;
        device=await queue(key);
        status('Offline simulation. Capture events, then reconnect.');
      } else if (action==='refresh') {
        if (guard()) await sync('normal');
        else {server=await request();status('Review list refreshed.');}
      } else {
        const cmd={op:action==='revoke'?'revoke':'resolve',version:server.version};
        if (cmd.op==='resolve') Object.assign(cmd,{target:button.dataset.target,decision:action});
        server=await request(cmd);
        status(action==='revoke'?'Demo device revoked.':'Decision recorded. Original event preserved.');
      }
      if (root.isConnected) draw();
    } catch (err) {
      if (!root.isConnected) return;
      server=null;
      storageStatus?.(root,err.message==='LOST' || device?.events.length?'Unconfirmed':'Unavailable');
      status(errors[err.message]??'Connection interrupted. Check the server before retrying.',true);
      if (guard() && device) draw();
      else main.innerHTML='<button data-action="open">Refresh</button>';
    } finally {
      working=false;
      profile.disabled=main.inert=false;
    }
  }
  profile.onchange=()=>perform('open');
  main.onclick=e=>{
    const button=e.target.closest('button[data-action]');
    if (button) perform(button.dataset.action,button);
  };
  perform('open');
  return ()=>life.abort();
}
