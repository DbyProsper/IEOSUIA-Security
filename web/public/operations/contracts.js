const endpoint='/api/preview/operations/contracts';
const date=new Intl.DateTimeFormat('en-GB',{timeZone:'UTC',day:'numeric',month:'short',year:'numeric'});
const fmt=d=>date.format(new Date(d+'T00:00:00Z'));
const stamp=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Johannesburg',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
const addDays=(d,n)=>new Date(Date.parse(d)+86400000*n).toISOString().slice(0,10);
const money=cents=>'R'+(cents/100).toFixed(2);
const messages={save:'Draft saved',submit:'Submitted for company admin review',discard:'Draft discarded',
  approve:'Version approved',return:'Returned to the account manager'};
const errors={UNAVAILABLE:'This action or site is unavailable for this profile.',STALE:'The contract has changed. Refresh to see the latest revision.',
  SHIFT_CHANGED:'The demo restarted. Reload this page.',CUSTOMER_CHANGED:'Customer details changed or the customer is inactive. Refresh and revise the draft.',
  DATES:'Start after today and end on or after the start date.',OVERLAP:'This period overlaps an existing version. Check the dates.',
  AMEND_DATES:'An amendment must start during the latest term and retain its end date.',
  END_DATES:'Choose an earlier final service day. Rates and targets must stay the same.',
  LIMITS:'Check the rates and SLA limits.',FULL:'The local history limit has been reached.',
  TRANSITION:'This action is unavailable at the current review stage.'};
const action=(op,name,primary=false)=>`<button type="button" data-op="${op}" class="${primary?'ct-primary':''}">${name}</button>`;
const pill=(s)=>`<span class="ct-pill" data-state="${s}">${s}</span>`;
const choice=(v,text,selected)=>`<option value="${v}" ${selected?'selected':''}>${text}</option>`;
function targets(v) {
  return `<div class="ct-targets">${[['coverage','Shift coverage','%'],['patrols','Patrol completion','%'],['minutes','Acknowledgement',' min']]
    .filter(([key])=>v[key]!=null).map(([key,title,unit])=>`<div><small>${title}</small><strong>${key==='minutes'?'≤':'≥'} ${v[key]}${unit}</strong></div>`).join('')}</div>
    ${v.guardRate?`<p>Guard coverage · ${money(v.guardRate)} / hour &nbsp; · &nbsp; Mobile patrol · ${money(v.patrolRate)} / patrol</p>`:''}`;
}
const effective=(r,day)=>r.versions.find(v=>v.from<=day && v.end>=day);
function state(r,day) {
  if(effective(r,day)) return 'Effective';
  if(r.versions.some(v=>v.from>day)) return 'Scheduled';
  const last=r.versions.at(-1);
  return !last?'Uncovered':last.kind==='Termination'?'Terminated':'Expired';
}

export function mountContracts(root,actors,shiftId,esc,initial,remember,number,storageStatus) {
  if(!document.querySelector('#contracts-style')) {
    const link=document.createElement('link');
    link.id='contracts-style';
    link.rel='stylesheet';
    link.href=new URL('./contracts.css',import.meta.url);
    document.head.append(link);
  }
  const $=q=>root.querySelector(q);
  root.innerHTML=`<div class="ct-tools"><label>Demo profile<select id="ct-actor">
    ${actors.map(a=>choice(esc(a.id),esc(a.label),a.id===initial)).join('')}</select></label>
    <button id="ct-refresh">Refresh</button><small>Local demo · No signatures or charges</small>
    <label>View service on (SAST)<input id="ct-date" type="date" min="2000-01-01" max="2099-12-31"></label>
    <button id="ct-today">Today</button></div><p tabindex="-1" role="status"></p><div id="ct-body"></div>`;
  const actor=$('#ct-actor'),refresh=$('#ct-refresh'),asOf=$('#ct-date'),today=$('#ct-today'),body=$('#ct-body'),status=$('[role=status]');
  let model,current;
  function message(text,warn=false) {
    status.textContent=text;
    status.classList.toggle('ct-error',warn);
    if(text) status.focus();
  }
  function proposal(r) {
    const d=r.draft;
    if(!d) return '';
    const v=d.terms;
    const editing=d.state==='Draft',manager=model.role==='account_manager';
    const buttons=editing && manager?action('discard','Discard')+action('edit','Edit draft')+action('submit','Submit for review',true):
      !editing && !manager?action('return','Return for changes')+action('approve','Approve version',true):'';
    return `<section class="panel ct-proposal"><div class="ct-row"><h3>${v.kind} · proposed v${r.versions.length+1}</h3>${pill(d.state)}</div>
      <p>${esc(d.customer.name)} · ${fmt(v.from)} – ${fmt(v.until)}</p>${targets(v)}
      <div class="ct-actions">${buttons || `<small>${editing?'The account manager must submit this draft.':'Switch to Company admin · '+model.org+' to review.'}</small>`}</div></section>`;
  }
  function report(r) {
    if(!r.reports.length) return '';
    return `<section class="panel"><h3>Published SLA reports</h3>${r.reports.map(p=>`<details>
      <summary>Week of ${fmt(p.week)} · v${p.version}</summary>${p.metrics.map(m=>`<div class="ct-row"><span>${esc(m.label)} · ${esc(m.value)}</span>
      <span>${esc(m.target)} · ${m.met===null?'No data':m.met?'Met':'Missed'}</span></div>`).join('')}</details>`).join('')}</section>`;
  }
  function render() {
    const {records,role}=model,day=asOf.value;
    const r=records.find(c=>c.number===number)??records[0];
    if(!r) {body.innerHTML='<p>No approved sites available for this profile.</p>';return;}
    number=r.number;
    const v=effective(r,day),last=r.versions.at(-1);
    const manager=role==='account_manager';
    const changes=!manager || r.draft || r.archived?'':!last?action('New','New contract',true):
      ((last.end>addDays(model.today,1) && last.end>last.from?action('Amendment','Amend terms',true):'')+
      (last.end<'2099-12-31'?action('Renewal','Renew contract'):'')+
      (last.end>addDays(model.today,1) && last.end>addDays(last.from,1)?action('Termination','End early'):''));
    body.innerHTML=`<div class="ct-layout"><section class="panel ct-sites"><h2>Service sites</h2>
      <small>Company ${model.org} · ${fmt(day)}</small>
      ${records.map(s=>`<button data-site="${s.number}" aria-pressed="${s===r}"><b>${esc(s.name)}</b>
        <small>${s.number} · ${state(s,day)}${s.draft?' · '+s.draft.state:''}</small></button>`).join('')}
      ${role==='client'?'':'<a href="#customers">Customer directory →</a>'}</section>
      <div id="ct-record" tabindex="-1">
        <section class="panel ct-summary"><div class="ct-row"><small>${r.number}${v?' · v'+v.version:''}</small>${pill(state(r,day))}</div>
          <h2>${esc(r.name)}</h2>
          ${r.archived?'<p class="ct-gap">Site archived · Read only</p>':''}
          ${v?`<p>${esc(v.customer.name)} · ${esc(v.customer.reference)}<br>${fmt(v.from)} – ${fmt(v.end)}</p>
            ${v.until && v.until!==v.end?`<small>Originally approved through ${fmt(v.until)}. Superseded from ${fmt(addDays(v.end,1))}.</small>`:''}
            ${targets(v)}<p class="ct-verdict">Service covered on ${fmt(day)} under v${v.version}.</p>`:
            `<p class="ct-gap">No approved service or SLA on ${fmt(day)}.${last?'':' This site has no approved contract.'}</p>`}
          ${changes?`<div class="ct-actions">${changes}</div>`:''}
        </section>
        ${proposal(r)}
        ${last?`<section class="panel ct-versions"><h3>Approved versions</h3>
          <p>Select a version to see the terms on its first day.</p>
          ${r.versions.slice().reverse().map(t=>`<button data-from="${t.from}" aria-pressed="${t===v}">
            <b>v${t.version} · ${t.kind}</b><span>${fmt(t.from)} – ${fmt(t.end)}</span></button>`).join('')}</section>`:''}
        ${report(r)}
        ${r.history?.length?`<section class="panel"><h3>Review history</h3>${r.history.map(h=>`<details>
          <summary>${messages[h.op]} · ${stamp.format(h.at)} SAST</summary>
          <p>${esc(h.by)} · Revision ${h.revision} · ${esc(h.requestId)}</p></details>`).join('')}</section>`:''}
      </div></div>`;
    for(const btn of body.querySelectorAll('[data-site]')) btn.onclick=()=>{
      number=btn.dataset.site;message('');render();$('#ct-record').focus();
    };
    for(const btn of body.querySelectorAll('[data-from]')) btn.onclick=()=>{
      asOf.value=btn.dataset.from;message('');render();$('#ct-record').focus();
    };
    for(const btn of body.querySelectorAll('[data-op]')) btn.onclick=()=>{
      const op=btn.dataset.op;
      if(['submit','approve','discard','return'].includes(op)) save(r,op,null);
      else editor(r,op==='edit'?r.draft.terms.kind:op);
    };
  }
  function editor(r,kind) {
    message('');
    const last=r.versions.at(-1),draft=r.draft?.terms,ending=kind==='Termination',amend=kind==='Amendment';
    const earliest=addDays([model.today,kind==='Renewal'?last.end:last?.from??model.today].sort().at(-1),1);
    const from=draft?.from??earliest;
    const until=draft?.until??(amend?last.end:ending?earliest:[addDays(from,364),'2099-12-31'].sort()[0]);
    const values=draft??last??{coverage:100,patrols:95,minutes:5,guardRate:14500,patrolRate:26000};
    const field=(key,label,max,rate=false)=>`<label>${label}<input name="${key}" type="number" required
      step="${rate?'0.01':'1'}" min="${rate?'0.01':'1'}" max="${max}" value="${rate?(values[key]/100).toFixed(2):values[key]}" ${ending?'readonly':''}></label>`;
    const owner=model.customers.find(c=>c.id===r.customerId);
    $('#ct-record').innerHTML=`<form class="panel"><small>${r.number} · ${esc(r.name)}</small>
      <h2>${kind==='New'?'New contract':kind}</h2>
      ${owner?`<p>${esc(owner.name)} · ${esc(owner.reference)} · ${esc(owner.stage)}</p>`:
        `<label>Active customer<select required name="customerId"><option value="">Select a customer</option>
          ${model.customers.filter(c=>c.stage==='Active').map(c=>choice(c.id,esc(c.name)+' · '+esc(c.reference),draft?.customerId===c.id)).join('')}</select></label>`}
      <p>${ending?'Choose the last covered day. Existing targets and rates stay in force.':amend?'This change replaces the latest terms from the chosen date. The original expiry stays fixed.':
        'Dates include both the first and last day. A gap will have no coverage.'}</p>
      <div class="ct-fields"><label>Effective from<input type="date" name="from" required min="${earliest}" max="${amend?last.end:'2099-12-31'}" value="${ending?earliest:from}" ${ending?'readonly':''}></label>
      <label>Last service day<input type="date" name="until" required min="${earliest}" max="${ending?addDays(last.end,-1):'2099-12-31'}" value="${until}" ${amend?'readonly':''}></label></div>
      <h3>Service levels</h3><div class="ct-fields">
      ${field('coverage','Shift coverage (%)',100)}${field('patrols','Patrol completion (%)',100)}${field('minutes','Acknowledge within (min)',1440)}</div>
      <h3>Service rates · ZAR</h3><div class="ct-fields">${field('guardRate','Guard coverage per hour',100000,true)}${field('patrolRate','Mobile patrol per visit',100000,true)}</div>
      <div class="ct-actions"><button type="button" id="ct-cancel">Cancel</button><button class="ct-primary">Save draft</button></div></form>`;
    $('#ct-cancel').onclick=()=>{render();$('#ct-record').focus();};
    const form=$('form');
    form.onsubmit=e=>{
      e.preventDefault();
      const data=Object.fromEntries(new FormData(form));
      for(const key of ['guardRate','patrolRate']) data[key]=Math.round(Number(data[key])*100);
      for(const key of ['coverage','patrols','minutes']) data[key]=Number(data[key]);
      save(r,'save',{...data,kind,customerId:r.customerId??data.customerId});
    };
    form.querySelector('select,input:not([readonly])').focus();
  }
  function save(r,op,values) {
    if(!body.inert) load({org:model.org,shiftId,number:r.number,revision:r.revision,op,values});
  }
  async function load(input) {
    current?.abort();
    const controller=current=new AbortController(),id=actor.value;
    const active=()=>current===controller && actor.value===id && root.isConnected;
    remember(id);
    if(!input) {model=null;body.replaceChildren();}
    refresh.disabled=today.disabled=asOf.disabled=true;
    actor.disabled=body.inert=!!input;
    status.textContent=input?'Saving…':'Loading contracts…';
    try {
      const res=await fetch(endpoint,{method:input?'POST':'GET',cache:'no-store',signal:controller.signal,
        headers:{'X-Demo-Actor':id,...(input?{'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()}:{})},
        body:input?JSON.stringify(input):undefined});
      const data=await res.json();
      if(!active()) return;
      if(!res.ok) {
        storageStatus?.(root,input?'Unconfirmed':'Unavailable');
        if(['STALE','UNAVAILABLE','SHIFT_CHANGED','CUSTOMER_CHANGED'].includes(data.code)) {model=null;body.replaceChildren();}
        message(errors[data.code]??'Change refused. Refresh and check the schedule.',true);
        return;
      }
      if(data.actor!==id || data.org!==actors.find(a=>a.id===id).org || data.shiftId!==shiftId ||
          (input && data.receipt?.revision!==input.revision+1)) throw new Error();
      model=data;
      storageStatus?.(root,input?(data.replay?'Recovered':'Saved'):'local demo',data.receipt?.requestId);
      if(!asOf.value) asOf.value=model.today;
      if(input?.op==='approve') asOf.value=model.receipt.approved.from;
      render();
      message(input?messages[input.op]+' · '+input.number+(input.op==='approve'?' · Viewing the first effective day.':''):'');
    } catch {
      if(!active()) return;
      model=null;body.replaceChildren();
      storageStatus?.(root,input?'Unconfirmed':'Unavailable');
      message(input?'Save unconfirmed. Refresh and check review history.':'Contracts unavailable. Try Refresh.',true);
    } finally {
      if(active()) {
        actor.disabled=body.inert=refresh.disabled=false;
        today.disabled=asOf.disabled=!model;
      }
    }
  }
  asOf.onchange=()=>{if(!asOf.value || !asOf.validity.valid) asOf.value=model.today;message('');render();};
  today.onclick=()=>{asOf.value=model.today;asOf.onchange();};
  actor.onchange=()=>load();
  refresh.onclick=()=>load();
  load();
  return ()=>current?.abort();
}
