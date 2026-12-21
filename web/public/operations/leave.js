const format=options=>new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Johannesburg',...options});
const short=format({day:'numeric',month:'short'});
const weekday=format({weekday:'short'});
const stamp=format({day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const date=d=>short.format(new Date(d));
const range=r=>date(r.from)+(r.from===r.to?'':' – '+date(r.to));
const includes=(r,d)=>r.from<=d && r.to>=d;
const pending=r=>r.status==='Requested';

export function mountLeave(root,{storageStatus,persistent,api,shiftId,escapeText:e,icon,badge,actors,openRoster,initial,remember}) {
  let actor=actors[0],data,week=1,selected,command,busy=false;
  const scoped=!!actor.org;
  if(scoped && initial) actor=actors.find(a=>a.id===initial)??actor;
  const name=g=>e(data.names?.[g]??g);
  const rosterLink=s=>scoped && actor.role==='operations_manager' && s.from>=data.today?
    `<a class="lv-roster" href="#schedule/${s.siteId}/${s.from}">Review roster · v${s.number} →</a>`:'';
  const find=s=>root.querySelector(s);
  const reviewer=()=>actor.role!=='guard';
  const days=()=>data.dates.slice(week*7,week*7+7);
  const shifts=()=>data.shifts.filter(s=>days().some(d=>includes(s,d)));
  const current=()=>data.rows.find(r=>r.id===selected);
  const goTo=r=>{if (r) week=Math.max(0,Math.floor(data.dates.indexOf(r.from)/7));};
  const calendar=()=>{
    const weekDays=days();
    const cell=(guard,d)=>{
      if(d>=data.today && data.inactive?.includes(guard))
        return '<td><span class="lv-slot lv-request" title="Staff inactive">×<span class="lv-sr">Staff inactive</span></span></td>';
      const leave=data.rows.find(r=>r.guard===guard && r.status!=='Denied' && includes(r,d));
      const assigned=data.shifts.some(s=>includes(s,d) && (!reviewer() || s.assigned.includes(guard)));
      const key=leave?(pending(leave)?'request':'away'):assigned?'shift':'free';
      const label={request:'Requested',away:'On leave',shift:'Published shift',free:scoped?'No published shift':'Available'}[key];
      const symbol={request:'?',away:'L',shift:'S',free:'·'}[key];
      const title=label+(leave && assigned?' · Published shift':'');
      return `<td><span class="lv-slot lv-${key}" title="${title}"><span aria-hidden="true">${symbol}</span>
        <span class="lv-sr">${title}</span></span></td>`;
    };
    return `<section class="panel lv-calendar">
      <div class="lv-bar"><h2>Leave calendar</h2><div class="lv-nav">
        <button data-week="-1" aria-label="Previous week" ${week===0?'disabled':''}>‹</button>
        <strong>${date(weekDays[0])} – ${date(weekDays[6])}</strong>
        <button data-week="1" aria-label="Next week" ${week===3?'disabled':''}>›</button>
      </div></div>
      <table aria-label="Weekly availability in SAST"><thead><tr><th scope="col">Guard</th>${weekDays.map(d=>
        `<th scope="col" ${d===data.today?'aria-current="date"':''}>${weekday.format(new Date(d))}<b>${Number(d.slice(-2))}</b></th>`).join('')}</tr></thead>
      <tbody>${data.guards.map(g=>`<tr><th scope="row">${name(g)}</th>${weekDays.map(d=>cell(g,d)).join('')}</tr>`).join('')}</tbody></table>
      <div class="lv-legend"><span><b class="lv-away">L</b> Leave</span><span><b class="lv-request">?</b> Requested</span>
        <span><b class="lv-shift">S</b> Shift</span><span><b class="lv-free">·</b> ${scoped?'No shift':'Available'}</span>
        ${data.inactive?.length?'<span><b class="lv-request">×</b> Staff inactive</span>':''}</div>
      </section>`;
  };
  function staffing() {
    const all=data.shifts.filter(s=>s.absent?.length || s.required>s.assigned.length);
    const uncovered=all.filter(s=>s.absent.length===s.assigned.length);
    const line=s=>{
      const remaining=s.assigned.length-s.absent.length,required=s.required??s.assigned.length;
      return `<div class="lv-shift-row"><div><strong>${e(s.site)}</strong>
        <p>${range(s)} · ${s.hours} SAST</p><p>Assigned · ${s.assigned.map(name).join(', ')||'None'}</p>
        ${s.absent.length?`<p>${s.blocked?.length || (s.to>=data.today && s.absent.some(g=>data.inactive?.includes(g)))?'Unavailable':'On leave'} · ${s.absent.map(name).join(', ')}</p>`:''}
        ${rosterLink(s)}</div>
        <div>${badge(!remaining?'Uncovered':remaining<required?'Short staffed':'Covered',!remaining?'high':remaining<required?'warn':'')}
        <p>${remaining} of ${required} available</p>${s.to<data.today?'<small>Past shift</small>':''}</div></div>`;
    };
    return `<section class="panel lv-coverage">
      <div class="lv-bar"><h2>Staffing conflicts</h2>${badge('All 4 weeks','')}</div>
      ${all.length?`<div class="lv-summary ${uncovered.length?'lv-danger':''}">${icon('alert')}<div>
        <strong>${uncovered.length} uncovered · ${all.length-uncovered.length} short staffed</strong>
        <p>Published assignments stay in place. Coverage needs review.</p></div></div>
        ${all.map(line).join('')}`:data.shifts.length?'<p>No approved leave conflicts with published shifts.</p>':
          '<p>No shifts published for these four weeks. Coverage cannot be assessed.</p>'}
      <details><summary>Published shifts · selected week</summary>${shifts().map(line).join('')||'<p>No published shifts this week.</p>'}</details></section>`;
  }
  function requestForm() {
    const first=data.dates.find(d=>d>=data.today && !data.rows.some(r=>r.status!=='Denied' && includes(r,d)))??'';
    const input=(name,label)=>`<label>${label}<input type="date" name="${name}" required value="${first}"
      min="${data.dates[0]}" max="${data.dates.at(-1)}"></label>`;
    return `<section class="panel lv-card"><h2>Request leave</h2><p>${name(actor.guard)} · Full days in SAST, including the end date.</p>
      <form>${input('from','Start date')}${input('to','End date')}
        <p id="lv-dates" role="status"></p><button class="primary-action">Submit request</button>
      </form></section>`;
  }
  function review(r) {
    if (!pending(r) || !reviewer()) return '';
    const past=r.from<data.today;
    const blocked=data.inactive.includes(r.guard) || r.from<data.dates[0];
    const affected=r.impact.map(c=>{
      const s=data.shifts.find(x=>x.id===c.shift);
      return `<div class="lv-impact ${c.after===0?'lv-danger':''}">
        <strong>${e(s.site)}</strong><p>${range(s)} · ${s.hours} SAST</p>
        <p>Available now · ${c.before} of ${c.required}</p>
        <strong>After approval · ${c.after} of ${c.required}${c.after===0?' · Uncovered':' · Short staffed'}</strong>
        ${rosterLink(s)}</div>`;
    }).join('');
    return `<div class="lv-review"><h3>Approval impact</h3>
      ${past?'<p class="lv-retro">Retroactive leave includes past dates. Attendance will stay unchanged.</p>':''}
      ${affected||'<p>No published shift affected.</p>'}
      ${blocked?'<p class="lv-retro">Approval unavailable. Check employment status and calendar dates.</p>':past||affected?`<label class="lv-check"><input type="checkbox" id="lv-ack">
        I reviewed ${past?'the past dates':''}${past&&affected?' and ':''}${affected?'the staffing impact':''}.</label>`:''}
      <div class="lv-buttons"><button class="primary-action" data-decision="approve" ${blocked||past||affected?'disabled':''}>Approve leave</button>
        <button data-decision="deny">Deny</button></div></div>`;
  }
  function requests() {
    const r=current();
    const rows=[...data.rows].sort((a,b)=>Number(pending(b))-Number(pending(a)));
    return `<section class="panel lv-card"><div class="lv-bar"><h2>${reviewer()?'Leave requests':'My requests'}</h2>
      ${badge(rows.filter(pending).length+' pending',rows.some(pending)?'warn':'')}</div>
      ${!r?'<p>No leave requests yet.</p>':`<div class="lv-list">${rows.map(item=>
        `<button class="lv-row" aria-pressed="${item===r}" data-id="${item.id}">
          <span><strong>${name(item.guard)}</strong> · ${range(item)}<small>${item.id}</small></span>
          ${badge(item.status,pending(item)?'warn':item.status==='Denied'?'high':'')}</button>`).join('')}</div>
        <div class="lv-selected"><h3>${name(r.guard)} · ${range(r)}</h3><p>${r.id} · ${r.status}</p></div>
        ${review(r)}
        <details><summary>Request history · SAST</summary>${r.history.map(h=>
          `<div class="lv-entry"><strong>${h.after}${h.retroactive?' · Retroactive':''}</strong>
          <p>${e(h.by)} · ${stamp.format(new Date(h.at))}</p>
          ${h.acknowledged?'<p>Impact reviewed before approval</p>':''}
          ${scoped && h.impact?h.impact.map(c=>`<p>${e(c.site)} · v${c.number} · ${range(c)}<br>
            ${c.before} → ${c.after} of ${c.required} available at approval</p>`).join(''):''}</div>`).join('')}</details>`}</section>`;
  }
  function ownShifts() {
    return `<section class="panel lv-card lv-coverage"><h2>My published shifts</h2>${shifts().map(s=>{
      const clash=data.rows.some(r=>!pending(r) && r.status!=='Denied' && r.from<=s.to && r.to>=s.from);
      return `<div class="lv-shift-row"><div><strong>${e(s.site)}</strong><p>${range(s)} · ${s.hours} SAST</p></div>
        ${clash?badge('Leave conflict','high'):badge('Scheduled')}</div>`;
    }).join('')||'<p>No published shifts this week.</p>'}</section>`;
  }
  function checkDates() {
    const form=find('form');
    if (!form) return;
    const {from,to}=form.elements;
    const backwards=to.value && to.value<from.value;
    const clash=from.value && to.value && data.rows.find(r=>r.status!=='Denied' && r.from<=to.value && r.to>=from.value);
    const error=backwards?'End date must be on or after the start date.':
      clash?'Overlaps '+clash.id+' ('+range(clash)+'). Choose different dates.':'';
    to.setCustomValidity(error);
    const past=from.value && from.value<data.today;
    const hint=find('#lv-dates');
    hint.classList.toggle('lv-retro',!!past || !!error);
    hint.textContent=error || (past?'Retroactive leave will be flagged for review.':
      'Choose dates between '+date(data.dates[0])+' and '+date(data.dates.at(-1))+'.');
  }
  function draw(focus,message='') {
    root.innerHTML=`<div class="lv-tools"><label>Demo role<select id="lv-role">${actors.map(a=>
      `<option value="${a.id}" ${a.id===actor.id?'selected':''}>${e(a.label)}</option>`).join('')}</select></label>
      <button data-refresh>Refresh</button><span>${icon('calendar')} ${scoped?'Published demo rosters · SAST · '+(persistent?'Leave saved locally':'Resets on restart'):'Simulated roster · SAST'}</span></div>
      <div role="status" tabindex="-1" id="lv-result">${e(message)}</div>
      <div class="lv-layout">${calendar()}${reviewer()?requests():requestForm()}${reviewer()?staffing():ownShifts()}
      ${reviewer()?'':requests()}</div>`;
    checkDates();
    if (focus) find(focus)?.focus();
  }
  async function load(focus) {
    if (busy) return;
    busy=true;
    storageStatus?.(root,command?'Saving…':'Loading…');
    root.innerHTML='<p role="status">Updating leave calendar…</p>';
    try {
      const headers={'X-Demo-Actor':actor.id};
      if (command) Object.assign(headers,{'Idempotency-Key':command.key,'Content-Type':'application/json'});
      const res=await fetch(api+'/leave/'+actor.branch,{headers,...(command?{method:'POST',body:JSON.stringify(command.body)}:{})});
      const fresh=await res.json();
      if (!root.isConnected) return;
      if (!res.ok && res.status<500) {
        storageStatus?.(root,'Rejected');
        command=null;
        root.innerHTML=`<p role="alert" tabindex="-1">${e(fresh.error)}</p><button data-refresh>Refresh leave</button>
          <label>Demo role<select id="lv-role">${actors.map(a=>
            `<option value="${a.id}" ${a.id===actor.id?'selected':''}>${e(a.label)}</option>`).join('')}</select></label>`;
        find('[role=alert]').focus();
        return;
      }
      const h=fresh.receipt;
      if (!res.ok || fresh.actor!==actor.id || fresh.branch!==actor.branch || fresh.shiftId!==shiftId ||
          (scoped && (fresh.org!==actor.org || (command && (h?.org!==actor.org || h.branch!==actor.branch || h.actor!==actor.id)))) ||
          (command && (h?.kind!==command.body.kind || (command.body.id && h.id!==command.body.id)))) throw new Error();
      if(persistent && command && (!h.requestId || !fresh.rows.some(r=>r.id===h.id && r.guard===h.guard &&
        r.history.some(event=>event.at===h.at && event.after===h.after &&
          (!reviewer() || event.requestId===h.requestId))))) throw new Error();
      data=fresh;
      storageStatus?.(root,h?(fresh.replay?'Recovered':'Saved'):'Ready',h?.requestId);
      command=null;
      if (h) selected=h.id;
      if (!current()) selected=(data.rows.find(pending)??data.rows[0])?.id;
      if (h || !focus || focus==='#lv-role') goTo(current());
      const uncovered=h?.impact?.filter(c=>c.after===0).length;
      const warning=uncovered?' · '+uncovered+(uncovered===1?' shift is':' shifts are')+' uncovered. Review staffing conflicts.':
        h?.impact?.length?' · Review staffing conflicts.':'';
      draw(focus,h?h.id+' · '+h.after+warning:'');
      if (uncovered) find('#lv-result').classList.add('lv-danger');
    } catch {
      storageStatus?.(root,command?'Unconfirmed':'Unavailable');
      if (!root.isConnected) return;
      root.innerHTML=command?'<p role="alert">Save unconfirmed.</p><button data-retry>Check same receipt</button>':
        '<p role="alert">Calendar unavailable. Reload the local shift.</p><button data-refresh>Refresh leave</button>';
      find('button').focus();
    } finally {busy=false;}
  }
  root.onchange=event=>{
    if (event.target.id==='lv-role') {
      actor=actors.find(a=>a.id===event.target.value);
      if(scoped) remember?.(actor.id);
      week=1;
      selected=null;
      load('#lv-role');
    } else if (event.target.id==='lv-ack') find('[data-decision=approve]').disabled=!event.target.checked;
  };
  root.oninput=event=>{if (event.target.form) checkDates();};
  root.onclick=event=>{
    if(scoped && event.target.closest('.lv-roster')) openRoster(actor);
    const button=event.target.closest('button');
    if (!button || busy) return;
    const d=button.dataset;
    if ('refresh' in d) return load('[data-refresh]');
    if ('retry' in d) return load('#lv-result');
    if (d.week) {
      week+=Number(d.week);
      const other=week===0?1:week===3?-1:d.week;
      find('.lv-calendar').outerHTML=calendar();
      find('.lv-coverage').outerHTML=reviewer()?staffing():ownShifts();
      find('[data-week="'+other+'"]').focus();
    } else if (d.id) {
      selected=d.id;
      goTo(current());
      draw('[data-id="'+selected+'"]');
    } else if (d.decision) {
      send({kind:d.decision,id:selected,acknowledged:d.decision==='approve' && !!find('#lv-ack')?.checked});
    }
  };
  function send(body) {
    command={key:crypto.randomUUID(),body:{shiftId,today:data.today,revision:data.revision,
      ...(scoped?{org:actor.org,branch:actor.branch}:{}),...body}};
    load('#lv-result');
  }
  root.onsubmit=event=>{
    event.preventDefault();
    if (busy || command) return;
    const {from,to}=event.target.elements;
    send({kind:'request',from:from.value,to:to.value});
  };
  load();
}
