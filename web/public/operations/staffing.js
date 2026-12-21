const endpoint='/api/preview/operations/staffing';
const days=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
const dateFmt=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',timeZone:'UTC'});
const fmt=date=>dateFmt.format(new Date(date));
const stamp=new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Africa/Johannesburg'});
const weekday=date=>(new Date(date).getUTCDay()+6)%7;
const next=date=>new Date(Date.parse(date)+86400000).toISOString().slice(0,10);
const errors={EMPTY:'Select at least one weekday that falls within the dates.',
  STALE:'The register or guard capacity changed. Refresh before continuing.',
  OVERLAP:'This post already requires this skill during those hours. Edit the draft or revise the existing template.',
  DATES:'The start date has passed. Edit the draft to use current dates.',
  INVALID_COMMAND:'Check the dates, minimum and weekdays.',POST_INACTIVE:'Choose an active guard post.',
  SHORTAGE:'Review the shortage and acknowledge it before continuing.',FULL:'Demo limit reached for this site.',
  SHIFT_CHANGED:'The demo shift changed. Reload this page.'};
const changes={save:'Draft saved',discard:'Draft discarded',activate:'Template made effective',retire:'Template retired'};
const action=(op,text,id='',style='')=>`<button type="button" class="${style}" data-op="${op}" data-id="${id}">${text}</button>`;
const selected=(a,b)=>a===b?'selected':'';
const badge=(label,kind='')=>`<span class="sf-tag ${kind}">${label}</span>`;
const gap=n=>n?badge('Short '+n,'sf-alert'):badge('Within capacity','sf-ok');

export function mountStaffing(root,actors,shiftId,esc,initial,requestedSite,remember,storageStatus) {
  if(!document.querySelector('#sf-style')) {
    const css=document.createElement('link');
    css.id='sf-style';
    css.rel='stylesheet';
    css.href=new URL('./staffing.css',import.meta.url);
    document.head.append(css);
  }
  root.innerHTML=`<div class="sf-line sf-tools"><label>Demo profile<select id="sf-profile">${actors.map(a=>
    `<option value="${esc(a.id)}">${esc(a.label)}</option>`).join('')}</select></label>
    <label>Site<select id="sf-site"></select></label>${action('refresh','Refresh')}</div>
    <p tabindex="-1" role="status"></p><div id="sf-work"></div>`;
  const find=q=>root.querySelector(q),profile=find('#sf-profile'),site=find('#sf-site'),work=find('#sf-work'),
    notice=find('[role=status]'),tools=find('.sf-tools'),life=new AbortController();
  if(initial) profile.value=initial;
  let model,s,date,manager,busy=false,view='calendar',slot='day',editing;
  const postName=id=>esc(s.posts.find(p=>p.id===id)?.name??'Inactive post');
  const period=t=>`${fmt(t.from)} – ${fmt(t.until)} · ${t.days.length===7?'Daily':t.days.map(i=>days[i]).join(', ')}`;
  const name=t=>`${postName(t.postId)} · ${t.skill}`;
  const details=t=>`<b>${name(t)}</b><p>${model.slots[t.slot]} · Minimum ${t.minimum}</p><small>${period(t)}</small>`;
  const on=date=>s.calendar.flatMap(e=>e.date===date?[{...e,...e.first}]:
    e.carry && next(e.date)===date?[{...e,...e.carry}]:[]);
  function status(text='',warn=false) {
    notice.textContent=text;
    notice.classList.toggle('sf-warn',warn);
    if(text) {
      notice.focus({preventScroll:true});
      notice.scrollIntoView({block:'start'});
    }
  }
  function dates() {
    const start=model.dates.indexOf(date)<7?0:7,week=model.dates.slice(start,start+7);
    return `<div class="sf-line"><h2>${fmt(week[0])} – ${fmt(week.at(-1))}</h2>
      ${action('week',start?'← Previous week':'Next week →',start?'0':'7')}</div>
      <div class="sf-week">${week.map(d=>{
        const rows=on(d),short=rows.some(e=>e.gap);
        return `<button data-op="date" data-id="${d}" aria-pressed="${d===date}">
          ${days[weekday(d)]}<strong>${Number(d.slice(-2))}</strong>
          <small class="${short?'sf-warn':''}">${short?'Gap':rows.length?'OK':'—'}</small></button>`;
      }).join('')}</div>`;
  }
  function calendar() {
    const rows=on(date);
    return `<section class="panel">${dates()}
      <div class="sf-line"><h3>Requirements · ${fmt(date)}</h3>${badge(rows.length===1?'1 window':rows.length+' windows')}</div>
      ${rows.map(e=>`<article>
        <div class="sf-line"><b>${name(e)}</b>${gap(e.gap)}</div>
        <p>${e.date===date?(e.carry?'18:00 – 00:00 · Continues until 06:00':model.slots[e.slot]):'00:00 – 06:00 · From '+fmt(e.date)} · Minimum ${e.minimum}</p>
        <div class="sf-line"><small>${e.available} eligible for this window${e.demand>e.minimum?' · '+e.demand+' needed across posts at peak':''}</small>
        ${action('matrix','Check skills →',e.slot+'/'+e.date,'sf-link')}</div></article>`).join('')||
        '<p>No requirement starts or carries into this day.</p>'}
      <p class="sf-note">Gaps show the largest shortage for a skill at the same time across posts. Count shared gaps once. Capacity does not reserve a guard.</p>
      <div class="sf-actions"><a href="#schedule/${s.site}/${date}">Shift schedule →</a></div></section>`;
  }
  function matrix() {
    const part=slot==='night'?'night':'day',pool=s.matrix.filter(g=>!g.checks[date][part].length);
    return `<section class="panel"><div class="sf-line"><h2>Skills matrix</h2>${action('calendar','← Calendar')}</div>
      <div class="sf-line sf-tools"><label>Start date<select id="sf-date">${[...new Set([date,...model.dates])].sort().map(d=>
        `<option value="${d}" ${selected(d,date)}>${fmt(d)}</option>`).join('')}</select></label>
      <label>Service window<select id="sf-window">${options(slot)}</select></label></div>
      <div class="sf-totals">${model.skills.map(skill=>`<div><strong>${pool.filter(g=>g.skill===skill).length}</strong>${skill}</div>`).join('')}</div>
      ${s.matrix.map(g=>{
        const reasons=g.checks[date][part];
        return `<article><div class="sf-line"><b>${esc(g.name)} · ${esc(g.skill)}</b>
          ${reasons.length?badge('Unavailable','sf-alert'):badge('Eligible','sf-ok')}</div>
          ${reasons.length?`<p>${esc(reasons.join(' · '))}</p>`:''}</article>`;
      }).join('')||'<p>No guards in this branch.</p>'}
      <p class="sf-note">Checks cover employment, qualification, required credentials and approved demo leave for the whole window. Shift bookings are separate.</p></section>`;
  }
  function options(value) {
    return Object.entries(model.slots).map(([k,label])=>`<option value="${k}" ${selected(value,k)}>${label}</option>`).join('');
  }
  function templates() {
    const draft=s.draft;
    const conflicts=s.preview.filter(e=>e.conflict),short=s.preview.filter(e=>e.gap);
    const replaced=s.effective.find(t=>t.id===draft?.replaces);
    const warning=conflicts.length?'Overlapping requirement on '+fmt(conflicts[0].date)+'. Change the window or revise the existing template.':
      draft?.from<model.today?errors.DATES:'';
    return `${draft?`<section class="panel sf-draft"><div class="sf-line"><h2>Draft preview</h2>${badge('Draft')}</div>
      ${details(draft)}
      ${replaced?`<div class="sf-note">Replaces this entire template immediately, including dates outside the new range.
        <div>${details(replaced)}</div></div>`:''}
      ${warning?`<p class="sf-warn">${warning}</p>`:`<p>${short.length} of ${s.preview.length} windows with a shortage</p>`}
      <div class="sf-preview">${s.preview.map(e=>`<div class="sf-line"><b>${fmt(e.date)}</b>
        <small>${e.available} eligible · ${e.demand} needed${e.demand>e.minimum?' across posts':''} at peak</small>
        ${e.conflict?badge('Overlap','sf-alert'):gap(e.gap)}</div>`).join('')}</div>
      ${!warning && short.length?'<label class="sf-accept"><input type="checkbox" id="sf-ack"> I understand the shortage will remain visible. No guard will be assigned.</label>':''}
      <div class="sf-actions">${!warning?action('activate','Make effective',draft.id,'sf-primary'):''}
        ${action('edit','Edit draft')}${action('discard','Discard draft',draft.id,'sf-danger')}</div></section>`:''}
      <section class="panel"><div class="sf-line"><h2>Effective templates</h2>${badge(s.effective.length)}</div>
      ${s.effective.map(t=>`<article>${details(t)}
        ${t.until<model.today?badge('Date range ended'):''}
        ${manager && !draft?`<div class="sf-actions">${action('revise','Revise',t.id)}${action('retire','Retire',t.id,'sf-danger')}</div>`:''}
        </article>`).join('')||'<p>No effective templates.</p>'}</section>`;
  }
  function editor(t) {
    const replacement=t?.replaces??null;
    const first=model.dates.includes(date)?date:model.today;
    const from=t && t.from>=model.today?t.from:first;
    const until=t && t.until>=from?t.until:model.dates[Math.min(13,model.dates.indexOf(from)+6)];
    return `<section class="panel"><h2>${replacement?'Revise template':t?'Edit draft':'New template'}</h2>
      <form id="sf-editor"><div class="sf-fields">
        <label>Guard post<select name="postId">${s.posts.filter(p=>!replacement||p.id===t.postId).map(p=>
          `<option value="${p.id}" ${selected(p.id,t?.postId)}>${esc(p.name)} · ${esc(p.code)}</option>`).join('')}</select></label>
        <label>Required skill<select name="skill">${model.skills.map(k=>`<option ${selected(k,t?.skill)}>${k}</option>`).join('')}</select></label>
        <label>Service window<select name="slot">${options(t?.slot??'night')}</select></label>
        <label>Minimum guards<input required name="minimum" type="number" min="1" max="50" value="${t?.minimum??1}"></label>
        ${[['from','First start date',from],['until','Last start date',until]].map(([key,label,d])=>
          `<label>${label}<input name="${key}" type="date" required value="${d}" min="${model.today}" max="${model.dates.at(-1)}"></label>`).join('')}
      </div><fieldset><legend>Repeat on</legend>${days.map((day,i)=>`<label><input type="checkbox" name="days" value="${i}"
        ${!t || t.days.includes(i)?'checked':''}>${day}</label>`).join('')}</fieldset>
      <p>Dates include both ends. An overnight window continues into the next day. Save to check shortages before making a requirement effective.</p>
      <div class="sf-actions"><button class="sf-primary">Save draft</button>${action('templates','Cancel')}</div></form></section>`;
  }
  function draw(focus=false) {
    const daysShort=model.dates.filter(d=>on(d).some(e=>e.gap)).length;
    work.innerHTML=`<div class="sf-summary"><div><h2>${esc(s.name)}</h2>
      <small>${esc(s.branch)} team · SAST · ${manager?'Planning only':'Read only'}</small></div>
      <div>Effective plan · <strong>${daysShort}</strong> of 14 days with gaps</div></div>
      <div class="sf-tabs">${[['calendar','Calendar'],['templates','Templates'+(s.draft?' · Draft':'')],['matrix','Skills matrix']].map(([op,label])=>
        `<button data-op="${op}" aria-pressed="${view===op || op==='templates' && view==='edit'}">${label}</button>`).join('')}
        ${manager && !s.draft && view!=='edit' && s.posts.length?action('new','+ New template','','sf-primary'):''}</div>
      <div class="sf-grid"><div>${view==='calendar'?calendar():view==='matrix'?matrix():view==='edit'?editor(editing):templates()}</div>
      <aside class="panel"><h3>Site overview</h3>
        <p>${s.posts.length} active posts · ${s.effective.length} effective templates</p>
        ${manager?`<a href="#posts/${s.site}">Guard posts →</a>`:''}
        <details><summary>Change history (${s.history.length})</summary>
        ${s.history.map(h=>`<article><b>${h.replaced?'Template replaced':changes[h.op]}</b>
          <small>${esc(h.by)} · ${stamp.format(h.at)}</small><p>${name(h.after)} · Minimum ${h.after.minimum}</p>
          ${h.reason?`<p>${esc(h.reason)}</p>`:''}${h.acknowledged?'<p>Shortage acknowledged</p>':''}
          <small>Receipt · ${esc(h.requestId)}</small></article>`).join('')||'<p>No changes yet.</p>'}</details>
        <details><summary>How capacity works</summary><p>Each demo site uses one branch pool. A guard counts once per overlapping window. Different skills add separate requirements. A post cannot have two overlapping templates for the same skill.</p></details>
      </aside></div>`;
    if(focus) find('.sf-tabs').scrollIntoView({block:'start'});
  }
  async function request(op,values) {
    if(busy) return;
    busy=tools.inert=work.inert=true;
    storageStatus?.(root,op?'Saving':'Loading');
    status();
    const target=Number(site.value)||requestedSite;
    requestedSite=0;
    try {
      const headers={'X-Demo-Actor':profile.value};
      let body;
      if(op) {
        body=JSON.stringify({shiftId,org:model.org,site:s.site,version:s.version,op,values});
        Object.assign(headers,{'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()});
      }
      const res=await fetch(endpoint,{method:op?'POST':'GET',body,headers,
        signal:AbortSignal.any([life.signal,AbortSignal.timeout(8000)])});
      const data=await res.json();
      if(!root.isConnected) return;
      if(!res.ok) {
        storageStatus?.(root,res.status===503?'Unavailable':'Rejected');
        if(!op || ['STALE','SHIFT_CHANGED','UNAVAILABLE'].includes(data.code)) work.replaceChildren();
        status(errors[data.code]??'Action unavailable. Refresh and check the register.',true);
        return;
      }
      if(data.actor!==profile.value || data.shiftId!==shiftId || (op && data.receipt?.op!==op)) throw new Error();
      if(op && !data.receipt?.requestId) throw Error();
      storageStatus?.(root,op?(data.replay?'Recovered':'Saved'):'local demo',data.receipt?.requestId);
      model=data;
      s=model.sites.find(x=>x.site===target)??model.sites[0];
      site.innerHTML=model.sites.map(x=>`<option value="${x.site}" ${selected(s.site,x.site)}>${esc(x.name)}</option>`).join('');
      manager=model.role==='operations_manager';
      remember(model.actor);
      if(!model.dates.includes(date)) date=model.today;
      if(op) {
        view=op==='activate'?'calendar':'templates';
        if(op==='activate') date=s.calendar.find(e=>e.id===values.id)?.date??model.today;
      } else if(view==='edit') view='templates';
      draw();
      if(op) status(changes[op]+(data.receipt.acknowledged?'. Shortage still open.':'.'));
      else if(target && target!==s.site) status('Requested site unavailable for this profile. Showing '+s.name+'.',true);
    } catch {
      storageStatus?.(root,op?'Unconfirmed':'Unavailable');
      if(root.isConnected) {work.replaceChildren();status('Could not confirm. Refresh and check change history.',true);}
    } finally {busy=tools.inert=work.inert=false;}
  }
  profile.onchange=()=>{site.replaceChildren();work.replaceChildren();view='calendar';request();};
  site.onchange=()=>{view='calendar';request();};
  root.onchange=e=>{
    if(e.target.id==='sf-date') {date=e.target.value;draw();}
    if(e.target.id==='sf-window') {slot=e.target.value;draw();}
  };
  root.onclick=e=>{
    const btn=e.target.closest('button[data-op]');
    if(!btn || busy) return;
    const {op,id}=btn.dataset;
    status();
    if(op==='refresh') return request();
    if(op==='activate') {
      const ack=find('#sf-ack');
      if(ack && !ack.checked) return status(errors.SHORTAGE,true);
      return request(op,{id,acknowledged:!!ack});
    }
    if(op==='retire'||op==='discard') {
      const article=btn.closest('article,section');
      article.innerHTML=`<form data-command="${op}" data-id="${id}"><h3>${op==='retire'?'Retire this requirement?':'Discard this draft?'}</h3>
        ${details(op==='retire'?s.effective.find(t=>t.id===id):s.draft)}
        ${op==='retire'?'<label>Reason<input required name="reason" maxlength="120" autocomplete="off"></label>':''}
        <div class="sf-actions"><button class="sf-danger">${op==='retire'?'Confirm retirement':'Confirm discard'}</button>${action('templates','Cancel')}</div></form>`;
      article.querySelector('input,button').focus();
      return;
    }
    if(op==='date') date=id;
    else if(op==='week') date=model.dates[Number(id)];
    else if(['edit','revise','new'].includes(op)) {
      editing=op==='revise'?{...s.effective.find(t=>t.id===id),replaces:id}:op==='edit'?s.draft:null;
      view='edit';
    } else {
      view=op;
      if(id && view==='matrix') [slot,date]=id.split('/');
      if(view==='calendar' && !model.dates.includes(date)) date=model.today;
    }
    draw(op!=='date' && op!=='week');
  };
  work.onsubmit=e=>{
    e.preventDefault();
    const form=e.target,f=new FormData(form),{command,id}=form.dataset;
    if(command) return request(command,command==='retire'?{id,reason:f.get('reason').trim()}:{id});
    if(f.get('from')>f.get('until')) return status('Last start date must follow or equal the first.',true);
    if(!f.has('days')) return status(errors.EMPTY,true);
    request('save',{...Object.fromEntries(f),days:f.getAll('days').map(Number),minimum:Number(f.get('minimum')),
      replaces:editing?.replaces??null});
  };
  request();
  return ()=>life.abort();
}
