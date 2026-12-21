const labels={coverage:'Shift coverage',patrols:'Patrol completion',attendance:'Attendance',incidents:'Incidents'};
const units={coverage:'shifts covered',patrols:'patrols completed',attendance:'assigned shifts attended'};
const deskHelp={
  coverage:'Shift schedule · Filled positions out of required positions in the latest published roster. Drafts are excluded.',
  patrols:'Patrol execution · Runs count on their due date. Only a finished run with all checkpoints counts as complete.',
  attendance:'Attendance · Started assignments with a check-in, by roster date. Only applied corrections change the result.',
  incidents:'Incident log · Each case counts once on its report date, including closed cases. The register marks a reporting day.'
};
const esc=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const short=date=>new Date(date).toLocaleDateString('en-GB',{timeZone:'UTC',day:'numeric',month:'short'});
const range=r=>r.from===r.to?short(r.to)+' '+r.to.slice(0,4):
  short(r.from)+(r.from.slice(0,4)!==r.to.slice(0,4)?' '+r.from.slice(0,4):'')+' – '+short(r.to)+' '+r.to.slice(0,4);
const amount=(key,m)=>key==='incidents'?(m.records?m.actual:null):(m.total?100*m.actual/m.total:null);
const display=(key,n)=>n===null?'—':key==='incidents'?String(n):Number(n.toFixed(1))+'%';
const value=(key,m)=>display(key,amount(key,m));
const detail=(key,m)=>!m.records?'No records':key==='incidents'?'Incidents logged':m.actual+' of '+m.total+' '+units[key];

function chart(report,key) {
  const days=report.selected.days, prior=report.previous.days;
  const pairs=days.map((d,i)=>[amount(key,d.values[key]),amount(key,prior[i].values[key])]);
  const table='<details><summary>Daily values</summary><div class="an-scroll"><table><thead><tr><th>Selected day</th><th>Result</th><th>Previous day</th><th>Result</th></tr></thead><tbody>'+
    pairs.map(([n,p],i)=>'<tr><td>'+short(days[i].date)+'</td><td>'+display(key,n)+'</td><td>'+short(prior[i].date)+'</td><td>'+display(key,p)+'</td></tr>').join('')+
    '</tbody></table></div></details>';
  return {table,draw:available=>drawBars(days,prior,key,pairs,available)};
}

function drawBars(days,prior,key,pairs,available) {
  const max=key==='incidents'?Math.max(1,...pairs.flat()):100;
  const width=Math.max(Math.min(1000,Math.floor(available)-2),days.length*36);
  const slot=width/days.length,bar=Math.min(23,slot*.33);
  const groups=pairs.map(([now,then],i)=>{
    const x=slot*(i+.5), label=short(days[i].date);
    const description=label+' · '+display(key,now)+' vs '+short(prior[i].date)+' · '+display(key,then);
    const rect=(n,left,style)=>n===null?'':'<rect class="'+style+'" x="'+left+'" y="'+(125-n/max*95)+
      '" width="'+bar+'" height="'+(n/max*95)+'" rx="2"/>';
    return '<g><title>'+description+'</title>'+rect(now,x-bar-1,'an-now')+rect(then,x+1,'an-then')+
      '<text x="'+x+'" y="18">'+display(key,now)+'</text><text x="'+x+'" y="145">'+(slot<52?Number(days[i].date.slice(-2)):label)+'</text></g>';
  });
  return '<svg class="an-chart" aria-hidden="true" viewBox="0 0 '+width+' 155" width="'+width+'" height="155">'+
    [30,77.5,125].map(y=>'<path d="M0 '+y+'H'+width+'"/>').join('')+groups.join('')+'</svg>';
}

function companyHeading(data) {
  const p=data.policy;
  if (!p) return '';
  const coverage=data.selected.totals.coverage;
  const low=p.notices && coverage.total>0 && 100*coverage.actual<p.target*coverage.total;
  return '<div class="an-policy"><b>'+esc(p.heading)+'</b><span>Coverage target '+p.target+'%</span>'+
    (low?'<strong>Below target · '+value('coverage',coverage)+' covered</strong>':'')+
    (p.csv?'':'<span>CSV exports off</span>')+'</div>';
}

export function mountAnalytics(root,{actors,client,org,analyticsWindow,storageStatus}) {
  if(!document.querySelector('#analytics-style')) {
    const link=document.createElement('link');
    link.id='analytics-style';
    link.rel='stylesheet';
    link.href=new URL('./analytics.css',import.meta.url);
    document.head.append(link);
  }
  const $=q=>root.querySelector(q);
  const connected=!!analyticsWindow && !client;
  const defaults=analyticsWindow??{from:'2026-12-07',to:'2026-12-13'};
  root.innerHTML=(connected?'<div class="an-origin"><b>Local operations</b> Generate a report to include the latest desk changes.</div>':'')+
    '<div class="an-tools">'+(client?'':'<label>Demo role<select id="an-role">'+
    actors.map(a=>'<option value="'+esc(a.id)+'">'+esc(a.label)+'</option>').join('')+'</select></label>'+
    '<label>Site<select id="an-site"><option value="all">All assigned sites</option></select></label>'+
    '<label>From<input id="an-from" type="date" required value="'+esc(defaults.from)+'"></label>'+
    '<label>Through<input id="an-to" type="date" required value="'+esc(defaults.to)+'"></label>')+
    '<button id="an-run">'+(client?'Refresh comparison':'Generate report')+'</button><button id="an-save" hidden>Export CSV</button></div>'+
    '<p class="an-status" role="status"></p><div class="an-results"></div>';
  const status=$('.an-status'),out=$('.an-results'),save=$('#an-save'),site=$('#an-site');
  if (!client && org && actors.some(a=>a.id==='owner-'+org.toLowerCase())) $('#an-role').value='owner-'+org.toLowerCase();
  let ctx,measure;
  function describe(key,m) {
    if(connected && m.records) {
      if(key==='coverage') return m.actual+' of '+m.total+' positions filled';
      if(key==='attendance') return m.actual+' of '+m.total+' checked in';
    }
    return detail(key,m);
  }
  function clear() {
    ctx?.controller.abort();
    ctx?.observer?.disconnect();
    ctx=null;
    save.hidden=true;
    save.removeAttribute('aria-disabled');
    out.replaceChildren();
  }
  function active(c) {return root.isConnected && c===ctx;}
  async function read(c,path='',extra={}) {
    const query=new URLSearchParams({...c.params,...extra});
    const res=await fetch('/api/preview/analytics'+path+'?'+query,{signal:c.controller.signal,
      cache:'no-store',headers:{'X-Demo-Actor':c.actor}});
    const data=await res.json();
    if(!res.ok) throw new Error(data.code);
    return data;
  }
  function fail(c,err) {
    if(!active(c)) return;
    clear();
    storageStatus?.(root,err.message==='STORAGE_UNAVAILABLE'?'Unavailable':'Rejected');
    const errors={INVALID_FILTER:'Use a valid range of 1–31 days.',STALE_REPORT:'Records or settings changed. Generate a fresh report.',
      REPORT_UNAVAILABLE:'Access unavailable for this selection.',EXPORT_LIMIT:'Export is too large. Narrow your dates.',
      RECONCILIATION_FAILED:'Totals could not be verified. Refresh the report.'};
    status.textContent=errors[err.message]||'Report unavailable. Check your connection and try again.';
  }
  async function generate() {
    clear();
    const {actor,site:id,from,to}=client??{actor:$('#an-role').value,site:site.value,from:$('#an-from').value,to:$('#an-to').value};
    const c={actor,params:{site:id,from,to},controller:new AbortController(),page:0,period:'selected'};
    ctx=c;
    storageStatus?.(root,'Reconciling…');
    status.textContent='Checking access and reconciling records…';
    try {
      const data=await read(c);
      if(!active(c)) return;
      c.data=data;
      if(data.record) storageStatus?.(root,data.record.reused?'Verified':'Saved',data.record.id);
      if(site) {
        site.replaceChildren(new Option('All assigned sites','all'));
        for(const s of data.sites) site.add(new Option(s.name,s.site));
        site.value=id;
      }
      if(!data.records) {
        status.textContent='No records in either period.'+(client?'':connected?' Try another site or '+range(defaults)+'.':' Try 7–13 December 2026.');
        return;
      }
      status.textContent='Reconciled · '+data.records+' source rows across both periods · SAST'+
        (data.record?' · MariaDB report '+data.record.id.slice(0,8):'')+
        (data.selected.siteDays<data.expectedSiteDays || data.previous.siteDays<data.expectedSiteDays?
          ' · Site days reported this period '+data.selected.siteDays+' of '+data.expectedSiteDays+
          ', previous '+data.previous.siteDays+' of '+data.expectedSiteDays+'. Missing days excluded.':'')+
        (data.policy?.csv!==false && data.records>data.exportCap?' · CSV limited to '+data.exportCap+' rows. Narrow the dates.':'');
      save.hidden=!data.exportable;
      const keys=Object.keys(data.selected.totals);
      out.innerHTML=companyHeading(data)+'<div class="an-cards">'+keys.map(key=>{
        const now=data.selected.totals[key],before=data.previous.totals[key];
        return '<button data-metric="'+key+'" aria-pressed="false">'+labels[key]+'<strong>'+value(key,now)+'</strong>'+
          '<small>'+describe(key,now)+'</small><span>Previous <b>'+value(key,before)+'</b></span></button>';
      }).join('')+'</div><section class="an-panel"><div class="an-head"><h2 id="an-heading"></h2><div class="an-key">'+
        '<span>'+range(data.selected)+'</span><span>'+range(data.previous)+'</span></div></div><div id="an-plot"></div></section>'+
        '<section class="an-panel"><div class="an-head"><h2>Source records</h2><div class="an-filters"><select aria-label="Source period" id="an-period">'+
        '<option value="selected">Selected period</option><option value="previous">Previous period</option></select>'+
        (data.dayFilter?'<select aria-label="Source day" id="an-day"></select>':'')+'</div></div>'+
        '<p id="an-help"></p><div id="an-summary"></div><div id="an-rows"></div><div class="an-pages"><button id="an-prev">Previous page</button>'+
        '<span role="status" id="an-count"></span><button id="an-next">Next page</button></div></section>';
      const plot=$('#an-plot');
      c.observer=new ResizeObserver(()=>{
        if(!active(c) || c.width===plot.clientWidth) return;
        c.width=plot.clientWidth;
        plot.firstElementChild.innerHTML=c.chart.draw(c.width);
      });
      c.observer.observe(plot);
      function select(key) {
        c.key=measure=key;
        for(const button of root.querySelectorAll('[data-metric]')) button.setAttribute('aria-pressed',String(key===button.dataset.metric));
        $('#an-heading').textContent=labels[key]+' by day';
        c.width=plot.clientWidth;
        c.chart=chart(data,key);
        plot.innerHTML='<div class="an-scroll" tabindex="0" role="region" aria-label="Daily comparison">'+
          c.chart.draw(c.width)+'</div>'+c.chart.table;
        $('#an-help').textContent=connected?deskHelp[key]:
          key==='incidents'?(client?'Only approved incidents count. ':'Includes internal drafts. ')+'Daily register rows establish reporting dates.':
          key==='attendance'?'Attendance counts assigned shifts with a check-in. Unassigned shifts appear in coverage.':
          key==='coverage'?'Each day and night shift counts once.':'Patrol logs show completed runs out of planned runs.';
        page(c);
      }
      for(const button of root.querySelectorAll('[data-metric]')) button.onclick=()=>select(button.dataset.metric);
      const day=$('#an-day');
      function loadDays() {
        day?.replaceChildren(new Option('All days',''),...data[c.period].days.map(d=>new Option(short(d.date),d.date)));
      }
      loadDays();
      if(day) day.onchange=()=>page(c);
      $('#an-period').onchange=e=>{c.period=e.target.value;loadDays();page(c);};
      select(keys.includes(measure)?measure:keys[0]);
    } catch(err) {fail(c,err);}
  }
  async function page(c,cursor) {
    const seq=++c.page;
    const prev=$('#an-prev'),next=$('#an-next'),rows=$('#an-rows'),count=$('#an-count');
    const date=$('#an-day')?.value,period=c.data[c.period];
    const summary=(date?period.days.find(d=>d.date===date).values:period.totals)[c.key];
    $('#an-summary').textContent='';
    count.textContent='Loading…';
    rows.replaceChildren();
    prev.onclick=next.onclick=null;
    try {
      const data=await read(c,'/rows',{metric:c.key,period:c.period,snapshot:c.data.snapshot,...(date?{date}:{}),...(cursor?{cursor}:{})});
      if(!active(c) || seq!==c.page) return;
      if(data.total!==summary.records) throw new Error('RECONCILIATION_FAILED');
      $('#an-summary').textContent=labels[c.key]+' · '+(date?short(date):range(period))+' · '+
        (c.key==='incidents' && data.total?summary.actual+' logged':describe(c.key,summary))+
        (date && c.data.exportable?' · CSV includes all measures for both periods.':'');
      const result=r=>c.key==='incidents'?(r.total?'1 incident':'Register'):c.key==='patrols'?r.actual+' / '+r.total:
        connected?(c.key==='coverage'?r.actual+' / '+r.total+(r.actual<r.total?' · Gap':' · Filled'):r.actual?'Checked in':'No check-in'):
        c.key==='coverage'?(r.actual?'Covered':'Gap'):(r.actual?'Attended':'Absent');
      rows.innerHTML=data.total?'<div class="an-scroll" tabindex="0" role="region" aria-label="Source rows"><table><thead><tr>'+
        '<th>Service date</th><th class="an-site-col">Site</th><th>Source</th><th>Result</th></tr></thead><tbody>'+
        data.rows.map(r=>'<tr><td>'+esc(r.date)+'<div class="an-site-inline">'+esc(r.name)+'</div></td><td class="an-site-col">'+
          esc(r.name)+'</td><td>'+esc(r.ref)+(connected?' <small>v'+r.revision+'</small>':'')+'</td><td>'+result(r)+'</td></tr>').join('')+
        '</tbody></table></div>':'';
      count.textContent=data.total?(data.offset+1)+'–'+(data.offset+data.rows.length)+' of '+data.total:'No records for this selection';
      for(const [button,token] of [[prev,data.back],[next,data.next]]) {
        button.setAttribute('aria-disabled',String(!token));
        button.onclick=token?()=>page(c,token):null;
      }
    } catch(err) {if(seq===c.page) fail(c,err);}
  }
  save.onclick=async()=>{
    const c=ctx;
    if(!c?.data?.exportable || save.hasAttribute('aria-disabled')) return;
    save.setAttribute('aria-disabled','true');
    status.textContent='Checking the full report before download…';
    try {
      const data=await read(c,'/export',{snapshot:c.data.snapshot});
      const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(data.csv));
      if(!active(c)) return;
      if(data.records!==c.data.records || data.snapshot!==c.data.snapshot || Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')!==data.sha256)
        throw new Error('RECONCILIATION_FAILED');
      const a=document.createElement('a');
      a.href=URL.createObjectURL(new Blob([data.csv],{type:'text/csv'}));
      a.download=['analytics',c.actor,c.params.site,c.params.from,c.params.to].join('-')+'.csv';
      a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),10000);
      status.textContent='CSV verified · '+c.data.records+' rows · All measures for both periods'+
        (c.data.record?' · MariaDB report '+c.data.record.id.slice(0,8):'');
    } catch(err) {fail(c,err);}
    finally {if(active(c)) save.removeAttribute('aria-disabled');}
  };
  $('#an-run').onclick=generate;
  if(!client) {
    $('#an-role').onchange=()=>{site.replaceChildren(new Option('All assigned sites','all'));generate();};
    site.onchange=generate;
    $('#an-from').oninput=$('#an-to').oninput=()=>{
      clear();
      status.textContent='Select up to 31 days and generate the report to compare with the preceding period.';
    };
  }
  generate();
  return clear;
}
