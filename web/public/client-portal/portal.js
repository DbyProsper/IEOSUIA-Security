const $=selector=>document.querySelector(selector);
const actor=$('#actor'), site=$('#site'), week=$('#week'), view=$('#view'), status=$('#status');
const controls=$('.controls'), download=$('#export'), dialog=$('dialog');
const esc=value=>String(value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const format=(value,opts)=>new Date(value).toLocaleString('en-GB',{timeZone:'Africa/Johannesburg',...opts});
const date=value=>format(value,{day:'numeric',month:'short',year:'numeric'});
const time=value=>format(value,{hour:'2-digit',minute:'2-digit'});
const weekLabel=value=>format(value,{day:'numeric',month:'short'})+' – '+date(Date.parse(value)+6*86400000);
let current, expiry;

function reset(clearChoices) {
  current?.unmount?.();
  current?.controller.abort();
  current=undefined;
  clearTimeout(expiry);
  dialog.close();
  $('#detail').replaceChildren();
  $('#detail-title').textContent=$('#reference').textContent=$('#notice').textContent='';
  download.hidden=true;
  download.onclick=null;
  download.removeAttribute('aria-disabled');
  view.replaceChildren();
  if(clearChoices) {
    controls.hidden=true;
    site.replaceChildren();
    week.replaceChildren();
  }
}

async function read(ctx,path,asFile=false) {
  const response=await fetch(path,{signal:ctx.controller.signal,cache:'no-store',headers:{'X-Demo-Actor':ctx.actor,
    ...(ctx.record?{'X-Demo-Report':ctx.record}:{})}});
  if(!response.ok) throw new Error(response.status===403?'denied':response.status===409?'changed':'failed');
  const result=asFile?await response.blob():await response.json();
  if(current!==ctx) throw new Error('stale');
  return result;
}
function failed(ctx,err) {
  if(current!==ctx) return;
  reset(true);
  status.textContent=err.message==='denied'?'Access unavailable. Check your demo profile or refresh your access.':
    err.message==='changed'?'The published report changed. Refresh to review the current figures.':
    'Unable to load the local report. Check the connection and select Refresh.';
  $('#refresh').focus();
}
async function load(change) {
  const previousSite=site.value, previousWeek=week.value;
  const list=change!=='selection';
  reset(list);
  if(!navigator.onLine) {
    status.textContent='Offline. Reconnect and refresh to check access.';
    return;
  }
  status.textContent='Checking access and loading your report…';
  const ctx={actor:actor.value,controller:new AbortController()};
  current=ctx;
  try {
    if(list) {
      const menu=await read(ctx,'/api/preview/client-portal');
      if(current!==ctx) return;
      if(!menu.sites.length) {
        status.textContent='No active contracted sites for this profile.';
        return;
      }
      for(const s of menu.sites) site.add(new Option(s.name,s.site));
      for(const w of menu.weeks) week.add(new Option(weekLabel(w),w));
      if(change==='refresh' && menu.sites.some(s=>String(s.site)===previousSite)) site.value=previousSite;
      if(menu.weeks.includes(previousWeek)) week.value=previousWeek;
      controls.hidden=false;
    }
    ctx.path='/api/preview/client-reports/'+site.value+'/'+week.value;
    const data=await read(ctx,ctx.path);
    if(current!==ctx) return;
    if(String(data.site)!==site.value || data.week!==week.value) throw new Error('stale');
    ctx.site=data.site;
    ctx.week=data.week;
    ctx.contract=data.contract;
    ctx.report=data.report;
    ctx.record=data.record?.id;
    const remaining=data.expiresAt-Date.now();
    if(remaining<=0) throw new Error('denied');
    expiry=setTimeout(()=>load('refresh'),Math.min(remaining,2147483647));
    status.textContent='Access checked at '+time(data.checkedAt)+' SAST';
    render(ctx,data);
  } catch(err) {failed(ctx,err);}
}

function metric(m) {
  const tone=m.met===null?'neutral':m.met?'good':'warn';
  return '<article><div class="row"><h3>'+esc(m.label)+'</h3><span class="tag '+tone+'">'+
    (m.met===null?'No data':m.met?'Met':'Missed')+'</span></div><div class="value">'+esc(m.value)+
    '</div><p>'+esc(m.detail)+'</p><div class="target">Target <b>'+esc(m.target)+'</b></div>'+
    '<button class="inspect" data-metric="'+esc(m.key)+'" aria-label="View evidence for '+esc(m.label)+
    '" aria-controls="evidence" aria-expanded="false">View evidence <span aria-hidden="true">↓</span></button></article>';
}

function evidenceRows({metric,rows}) {
  const key=metric.key;
  if(key==='minutes') {
    if(!rows.length) return '<p>No approved acknowledgement times for this week.</p>';
    return rows.map(r=>'<button class="event" data-event="'+esc(r.id)+'"><span><small>'+esc(r.id)+' · '+
      date(r.at)+' · '+time(r.at)+' SAST</small>Open approved incident →</span><b class="tag '+
      (r.lateBy?'warn':'good')+'">'+r.minutes+' min · '+(r.lateBy?r.lateBy+' min late':'Within target')+'</b></button>').join('');
  }
  const coverage=key==='coverage';
  const mark=ok=>ok?'Covered':'Gap';
  return '<div class="proof-days">'+rows.map(r=>{
    const gap=coverage?!r.day||!r.night:r.completed<r.planned;
    return '<div class="'+(gap?'exception':'')+'"><strong>'+format(r.date,{weekday:'short',day:'numeric',month:'short'})+
      '</strong>'+(coverage?'<span>Day · '+mark(r.day)+'</span><span>Night · '+mark(r.night)+'</span>':
      '<span>'+r.completed+' of '+r.planned+'</span><span>'+(gap?(r.planned-r.completed)+' missed':r.planned?'Complete':'None planned')+'</span>')+'</div>';
  }).join('')+'</div>';
}

function mountEvidence(ctx) {
  const panel=$('#evidence');
  let trigger;
  function close() {
    panel.hidden=true;
    panel.replaceChildren();
    trigger.setAttribute('aria-expanded','false');
    trigger.focus();
    trigger=null;
  }
  panel.onkeydown=event=>{
    if(event.key==='Escape' && !dialog.open && trigger) close();
  };
  for(const button of view.querySelectorAll('.inspect')) button.onclick=async()=>{
    if(trigger===button) return close();
    trigger?.setAttribute('aria-expanded','false');
    trigger=button;
    button.setAttribute('aria-expanded','true');
    panel.hidden=false;
    panel.textContent='Checking evidence access…';
    const key=button.dataset.metric;
    const request=Symbol();
    ctx.evidenceRequest=request;
    try {
      const data=await read(ctx,ctx.path+'/sla/'+key);
      if(current!==ctx || trigger!==button || ctx.evidenceRequest!==request) return;
      const evidence=data.evidence;
      const {version,metric,effective,end}=evidence;
      const prior=ctx.report.metrics.find(m=>m.key===key);
      if(data.site!==ctx.site || data.week!==ctx.week || data.contract!==ctx.contract ||
        version!==ctx.report.version || effective!==ctx.report.effective || metric.key!==key ||
        Object.keys(prior).some(k=>metric[k]!==prior[k])) throw new Error('changed');
      const explanation={
        coverage:'Each covered day or night shift counts toward the weekly target.',
        patrols:'Completed patrols are divided by all planned patrols for the week.',
        minutes:'The longest approved acknowledgement time is compared with the contract limit.'
      };
      panel.innerHTML='<div class="row"><h2 id="proof-title" tabindex="-1">'+esc(metric.label)+
        ' evidence</h2><button aria-label="Close evidence">×</button></div><p>'+esc(site.selectedOptions[0].text)+' · '+
        weekLabel(ctx.week)+' · '+esc(ctx.contract)+'</p><div class="proof-result"><b>'+esc(metric.value)+
        ' · Target '+esc(metric.target)+'</b><span>SLA v'+esc(version)+' · '+date(effective)+' – '+date(end)+
        '</span></div><p>'+explanation[key]+'</p>'+evidenceRows(evidence);
      panel.querySelector('button').onclick=close;
      for(const item of panel.querySelectorAll('[data-event]')) item.onclick=()=>openEvent(ctx,item.dataset.event,item);
      $('#proof-title').focus();
      panel.scrollIntoView({block:'nearest'});
    } catch(err) {
      if(trigger===button && ctx.evidenceRequest===request) failed(ctx,err);
    }
  };
}
function schedule(shifts) {
  const covered=shifts[0]?.day!==undefined, patrols=shifts[0]?.completed!==undefined;
  if(!covered && !patrols) return '';
  const row=(name,cell)=>'<tr><th scope="row">'+name+'</th>'+shifts.map(s=>'<td>'+cell(s)+'</td>').join('')+'</tr>';
  const flag=ok=>ok?'<span class="good" aria-label="Covered" role="img">✓</span>':'<span class="warn">Gap</span>';
  return '<article><h2>Weekly coverage</h2><table aria-label="Shift and patrol results by day"><thead><tr><th scope="col">Day</th>'+
    shifts.map(s=>'<th scope="col">'+format(s.date,{weekday:'short'})+'<b>'+Number(s.date.slice(-2))+'</b></th>').join('')+
    '</tr></thead><tbody>'+(covered?row('Day shift',s=>flag(s.day))+row('Night shift',s=>flag(s.night)):'')+
    (patrols?row('Patrols',s=>'<span class="'+(s.completed===s.planned?'good':'warn')+'">'+s.completed+'/'+s.planned+'</span>'):'')+
    '</tbody></table><p class="hint">'+(covered?'✓ Covered · Gap means an uncovered shift. ':'')+
    (patrols?'Patrols show completed / planned.':'')+'</p></article>';
}
function activity(ctx,events) {
  const filter=$('#filter'), list=$('#events');
  function show() {
    list.replaceChildren();
    for(const e of events.filter(e=>!filter.value || filter.value===e.kind)) {
      const button=document.createElement('button');
      button.className='event';
      button.innerHTML='<span><small>'+esc(e.kind)+' · '+esc(e.id)+' · '+format(e.at,{day:'numeric',month:'short'})+
        ', '+time(e.at)+'</small>'+esc(e.title)+'</span><span aria-hidden="true">›</span>';
      button.onclick=()=>openEvent(ctx,e.id,button);
      list.append(button);
    }
    if(!list.children.length) list.textContent='No approved activity for this filter.';
  }
  filter.onchange=show;
  show();
}
async function openEvent(ctx,id,button) {
  if(ctx.busy) return;
  ctx.busy=true;
  status.textContent='Checking report access…';
  try {
    const path=ctx.path+'/events/'+id;
    const data=await read(ctx,path);
    if(current!==ctx) return;
    const {event}=data;
    if(data.site!==ctx.site || data.week!==ctx.week || event.id!==id) throw new Error('changed');
    status.textContent='Access checked · '+id;
    if(!button.isConnected) return;
    $('#reference').textContent=event.kind+' · '+event.id;
    $('#detail-title').textContent=event.title;
    $('#notice').textContent='';
    $('#detail').innerHTML='<p>'+esc(site.selectedOptions[0].text)+' · '+date(event.at)+' · '+time(event.at)+
      ' SAST</p><p>'+esc(event.summary)+'</p>'+(event.minutes!==undefined?'<p>Acknowledged in '+esc(event.minutes)+' min</p>':'')+
      (event.closedAt?'<p>Closed · '+date(event.closedAt)+' · '+time(event.closedAt)+' SAST</p>':'');
    for(const file of event.files) {
      const link=document.createElement('button');
      link.className='primary';
      link.textContent='Download approved file';
      link.onclick=()=>save(ctx,path+'/files/'+file,id+'-'+week.value+'.txt',link,$('#notice'));
      $('#detail').append(link);
    }
    dialog.showModal();
  } catch(err) {failed(ctx,err);}
  finally {ctx.busy=false;}
}
async function save(ctx,path,name,button,notice) {
  if(button.hasAttribute('aria-disabled')) return;
  button.setAttribute('aria-disabled','true');
  notice.textContent='Preparing file…';
  try {
    const blob=await read(ctx,path,true);
    if(current!==ctx || !button.isConnected || (button!==download && !dialog.open)) return;
    const link=document.createElement('a');
    link.href=URL.createObjectURL(blob);
    link.download=name;
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),10000);
    notice.textContent='Download requested · '+name;
  } catch(err) {failed(ctx,err);}
  finally {if(current===ctx) button.removeAttribute('aria-disabled');}
}
function render(ctx,{report,contract,until,contact,client,analytics,record}) {
  const terms=report?' · SLA v'+esc(report.version)+' from '+date(report.effective):'';
  view.innerHTML='<div class="subhead"><h2>Contract SLA</h2><p>Client '+esc(client)+' · '+esc(contract)+terms+'</p></div>'+
    (record?'<p title="'+esc(record.id)+'">MariaDB · '+(record.reused?'Verified saved report':'Report saved')+' · '+esc(record.id.slice(0,8))+'</p>':'')+
    (report?'<div class="metrics">'+report.metrics.map(metric).join('')+'</div><article id="evidence" hidden></article>'+
      '<div class="panels">'+schedule(report.shifts)+
      '<article><div class="row"><h2>Approved activity</h2><select id="filter" aria-label="Activity type"><option value="">All types</option>'+
      report.kinds.map(k=>'<option value="'+esc(k)+'">'+(k==='Occurrence'?'Occurrence book':esc(k)+'s')+'</option>').join('')+
      '</select></div><div id="events"></div></article></div>':
      '<article>No approved report for this week. Choose a different reporting week.</article>')+
    '<div class="support"><span>Contract through '+date(until)+'</span><span>Account support · '+esc(contact)+' (demo)</span></div>';
  if(!report) return;
  mountEvidence(ctx);
  activity(ctx,report.events);
  if(analytics) {
    const section=document.createElement('details');
    section.innerHTML='<summary>Compare weekly performance</summary><section class="analytics"></section>';
    view.querySelector('.support').before(section);
    const target=section.querySelector('section');
    section.ontoggle=async()=>{
      if(!section.open) {
        ctx.unmount?.();
        target.replaceChildren();
        return;
      }
      try {
        const {mountAnalytics}=await import('/analytics.js');
        if(current===ctx && section.open) ctx.unmount=mountAnalytics(target,{client:{
          actor:ctx.actor,site:site.value,from:week.value,to:new Date(Date.parse(week.value)+6*86400000).toISOString().slice(0,10)
        }});
      } catch {target.textContent='Comparison unavailable. Refresh to try again.';}
    };
  }
  download.hidden=!report.exportable;
  download.onclick=()=>save(ctx,ctx.path+'/export','site-'+site.value+'-'+week.value+'.txt',download,status);
}
actor.onchange=()=>load('profile');
site.onchange=week.onchange=()=>load('selection');
$('#refresh').onclick=()=>load('refresh');
$('#close').onclick=()=>dialog.close();
window.addEventListener('offline',()=>load('refresh'));
window.addEventListener('online',()=>load('refresh'));
window.addEventListener('pagehide',()=>reset(true));
window.addEventListener('pageshow',e=>{if(e.persisted) load('profile');});
load('profile');
