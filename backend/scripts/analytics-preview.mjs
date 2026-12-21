// SEC-041. All data is local and synthetic. This module never serves the raw shift.
import {randomBytes,randomUUID,createHmac,createHash} from 'node:crypto';
import {serviceDate} from './contract-terms.mjs';

const day=86400000, pageSize=8, maxRows=2000;
const iso=ms=>new Date(ms).toISOString().slice(0,10);
const metrics=['coverage','patrols','attendance','incidents'];
export const reportPath='/api/preview/analytics';

function valid(date) {
  return /^20\d\d-\d\d-\d\d$/.test(date) && Number.isFinite(Date.parse(date)) && iso(Date.parse(date))===date;
}

// Convert only the allowed fields of each service week to source rows.
// Dates are service days in SAST. Patrols use the day's published numerator and denominator.
export function weekRows(site,week,shifts,events,internal=false) {
  const rows=[];
  const add=(date,metric,ref,actual,total=1)=>rows.push({org:site.org,site:site.site,date,metric,
    ref,actual,total,revision:1});
  for(const shift of shifts) {
    const {date}=shift;
    if(shift.day!==undefined) {
      for(const slot of ['day','night']) {
        add(date,'coverage',slot,Number(shift[slot]));
        if(internal && shift[slot]) {
          const absent=slot==='night' && (Number(date.slice(-2))+site.site)%5===0;
          add(date,'attendance',slot,Number(!absent));
        }
      }
    }
    if(shift.completed!==undefined) add(date,'patrols','Patrol log',shift.completed,shift.planned);
  }
  for(const e of events) {
    if(e.kind==='Incident') add(iso(Date.parse(e.at)+2*3600000),'incidents',e.id,1);
  }
  // A zero incident count requires a published day. Missing days have no denominator.
  for(const shift of shifts) add(shift.date,'incidents','Daily register',0,0);
  if(rows.some(r=>!valid(r.date) || r.date<week || Date.parse(r.date)>=Date.parse(week)+7*day))
    throw new Error('Record outside service week');
  return rows;
}

export function reportActors() {
  return new Map([
    ['manager-north',{org:1,sites:[1,2],label:'Operations manager · North'}],
    ['owner-a',{org:1,sites:[1,2,5],label:'Company owner · A'}],
    ['owner-b',{org:2,sites:[4],label:'Company owner · B'}]
  ]);
}

export function operationsArchive(db) {
  const actors=reportActors();
  const rows=[];
  for(const release of db.releases) {
    const events=db.events.filter(e=>e.org===release.org && e.site===release.site && e.week===release.week);
    rows.push(...weekRows(release,release.week,release.shifts,events,true));
  }
  const sites=db.contracts.map(({org,site,name})=>({org,site,name}));
  return {actors,rows,sites};
}

export function operationsScope(archive,actor) {
  const entry=archive.actors.get(actor);
  if(!entry || entry.revoked) return;
  const sites=archive.sites.filter(s=>s.org===entry.org && entry.sites.includes(s.site));
  return {org:entry.org,sites,rows:archive.rows,metrics,canExport:true};
}

// Connected operations reports read the local ledgers together, without yielding between sources.
// Never use the historical client release as a fallback for an unreported service day.
export function siteAnalytics({actors,staffing,schedule,attendance,scans,desk,profiles,clock}) {
  return actor=>{
    const entry=actors.get(actor);
    if(!entry || entry.revoked) return;
    const {org}=entry,company=org===1?'A':org===2?'B':null,now=clock();
    const ctx=company && staffing.context('ops-'+company,now);
    if(!ctx?.manager || ctx.org!==company) return;
    const sites=ctx.scope.filter(p=>p.row.state==='Active' && entry.sites.includes(p.site) &&
      (actor!=='manager-north' || p.branch==='North')).map(p=>({org,site:p.site,name:ctx.project(p).name}));
    const allowed=new Set(sites.map(s=>s.site)),rows=[];
    const evidence=new Map();
    for(const e of attendance.timesheetSources(company,now)) {
      if(!allowed.has(e.site)) continue;
      if(evidence.has(e.assignment)) throw new Error('Duplicate attendance');
      evidence.set(e.assignment,e);
    }
    for(const r of schedule.analyticsRoster(company)) {
      const {site,date,number,post,slot}=r;
      if(!allowed.has(site)) continue;
      const ref=post+' · '+slot;
      rows.push({org,site,date,metric:'coverage',sourceId:[date,r.id],ref,
        actual:r.assigned.length,total:r.required,revision:number});
      for(const [i,a] of r.assigned.entries()) {
        if(now<a.start) continue;
        const e=evidence.get(a.assignment);
        if(e && (e.site!==site || e.number!==number || e.date!==date || e.member!==a.member ||
          e.start!==a.start || e.end!==a.end)) throw new Error('Mismatched attendance');
        evidence.delete(a.assignment);
        rows.push({org,site,date,metric:'attendance',sourceId:a.assignment,basis:e?.version,
          ref:ref+' · '+(i+1)+(e?.pending?' · Under review':''),revision:number,
          actual:e?.checkedIn?1:0,total:1});
      }
    }
    if(evidence.size) throw new Error('Unmatched attendance');
    for(const p of scans.analyticsRuns(company)) {
      if(allowed.has(p.site)) rows.push({org,site:p.site,date:serviceDate(p.dueAt),metric:'patrols',
        sourceId:p.id,ref:p.id+' · '+p.state,actual:Number(p.state==='Complete'),total:1,revision:p.revision});
    }
    for(const p of profiles) {
      if(p.org===company && allowed.has(p.site) && p.role==='operator') {
        rows.push({org,site:p.site,date:serviceDate(now),metric:'incidents',ref:'Daily register',actual:0,total:0,revision:1});
      }
    }
    for(const r of desk.analyticsCases(company)) {
      if(allowed.has(r.site)) rows.push({org,site:r.site,date:serviceDate(Date.parse(r.loggedAt)),metric:'incidents',
        ref:r.id,actual:1,total:1,revision:r.version});
    }
    return {org,sites,rows,metrics,canExport:true};
  };
}

function rollup(rows,keys,start,length) {
  const counts=()=>Object.fromEntries(keys.map(k=>[k,{actual:0,total:0,records:0}]));
  const days=Array.from({length},(_,i)=>({date:iso(start+day*i),values:counts()}));
  const totals=counts();
  for(const r of rows) {
    const i=(Date.parse(r.date)-start)/day;
    if(i<0 || i>=length) continue;
    const bucket=days[i].values[r.metric];
    bucket.actual+=r.actual;
    bucket.total+=r.total;
    bucket.records++;
  }
  // Independently count the source rows for each period before releasing the daily rollup.
  const from=days[0].date,to=days.at(-1).date;
  for(const key of keys) {
    const source=rows.filter(r=>r.metric===key && r.date>=from && r.date<=to);
    for(const field of ['actual','total','records']) {
      const value=days.reduce((n,d)=>n+d.values[key][field],0);
      const direct=field==='records'?source.length:source.reduce((n,r)=>n+r[field],0);
      if(!Number.isSafeInteger(value) || direct!==value) throw new Error('Reconciliation failed');
      totals[key][field]=value;
    }
  }
  const siteDays=new Set(rows.filter(r=>r.date>=from && r.date<=to).map(r=>r.site+'/'+r.date)).size;
  return {from,to,totals,days,siteDays};
}

// Reconcile historical snapshots against their own frozen rows. Current access
// and live totals are calculated separately for every request.
export function validateAnalyticsSnapshot({site,from,to,summary,rows}) {
  const start=Date.parse(from),length=1+(Date.parse(to)-start)/day;
  const keys=Object.keys(summary.selected.totals);
  const sites=new Map(summary.sites.map(s=>[String(s.site),s.name]));
  const count=site==='all'?sites.size:Number(sites.has(site));
  const earlier=start-length*day;
  if(!valid(from) || !valid(to) || length<1 || length>31 || !count || sites.size!==summary.sites.length ||
    !keys.length || keys.some(k=>!metrics.includes(k)) || summary.records!==rows.length ||
    summary.expectedSiteDays!==count*length || rows.some(r=>
      !valid(r.date) || r.date<iso(earlier) || r.date>to || !keys.includes(r.metric) ||
      !sites.has(String(r.site)) || sites.get(String(r.site))!==r.name || (site!=='all' && site!==String(r.site)) ||
      !Number.isSafeInteger(r.revision) || r.revision<1 || !Number.isSafeInteger(r.actual) ||
      !Number.isSafeInteger(r.total) || r.actual<0 || r.actual>r.total) ||
    JSON.stringify(rollup(rows,keys,start,length))!==JSON.stringify(summary.selected) ||
    JSON.stringify(rollup(rows,keys,earlier,length))!==JSON.stringify(summary.previous))
    throw new Error('Invalid analytics snapshot');
}

function csvCell(value) {
  const text=String(value);
  return '"'+(/^\s*[=+@-]/.test(text)?"'":'')+text.replaceAll('"','""')+'"';
}

export function analyticsPreview(resolve,capture) {
  const secret=randomBytes(32);
  const sign=value=>createHmac('sha256',secret).update(JSON.stringify(value)).digest('hex');
  return function handle(req,json) {
    const requestId=randomUUID();
    const error=(status,code)=>json(status,{code,requestId});
    const invalid=()=>error(400,'INVALID_FILTER');
    const denied=()=>error(403,'REPORT_UNAVAILABLE');
    try {
      if(req.method!=='GET') return error(405,'READ_ONLY');
      const actor=req.headers['x-demo-actor'];
      if(!actor) return denied();
      const [route,query,extra]=req.url.split('?');
      const action=route.slice(reportPath.length);
      if(extra!==undefined || !['','/rows','/export'].includes(action) || req.url.length>1024) return invalid();
      const params=new URLSearchParams(query);
      const allowed=['site','from','to'];
      if(action) allowed.push('snapshot');
      if(action==='/rows') allowed.push('metric','period','cursor','date');
      for(const key of params.keys()) if(!allowed.includes(key) || params.getAll(key).length!==1) return invalid();
      const {site,from,to,snapshot,metric,period,cursor,date}=Object.fromEntries(params);
      if(!(site==='all'||/^[1-9]\d{0,7}$/.test(site)) || !valid(from) || !valid(to)) return invalid();
      const length=1+(Date.parse(to)-Date.parse(from))/day;
      if(length<1 || length>31) return invalid();
      const start=Date.parse(from), earlier=start-length*day;
      const scope=resolve(actor,{from,to,site});
      if(!scope) return denied();
      const sites=scope.sites.filter(s=>s.org===scope.org && (site==='all' || String(s.site)===site));
      if(!sites.length || !scope.metrics.length) return denied();
      const names=new Map(sites.map(s=>[s.site,s.name]));
      // Apply latest revisions before the date filter so a moved or reversed row cannot reappear.
      const latest=new Map(),revisions=new Set();
      for(const r of scope.rows) {
        if(r.org!==scope.org || !names.has(r.site) || !scope.metrics.includes(r.metric)) continue;
        const key=JSON.stringify([r.site,r.metric,r.sourceId??[r.date,r.ref]]);
        const previous=latest.get(key);
        if(!Number.isSafeInteger(r.revision) || r.revision<1 || revisions.has(key+'/'+r.revision)) throw new Error('Ambiguous source');
        revisions.add(key+'/'+r.revision);
        if(!previous || previous.revision<r.revision) latest.set(key,r);
      }
      const first=iso(earlier);
      const rows=[],sources=[];
      for(const r of latest.values()) {
        if(r.reversed) continue;
        if(!valid(r.date)) throw new Error('Invalid date');
        if(r.date<first || r.date>to) continue;
        if(!Number.isSafeInteger(r.actual) || !Number.isSafeInteger(r.total) || r.actual<0 || r.actual>r.total) throw new Error('Invalid counts');
        // Bind private source identities and corrections without sending them to the browser.
        if(r.sourceId!==undefined) sources.push([r.site,r.metric,r.sourceId,r.basis]);
        rows.push({date:r.date,site:r.site,name:names.get(r.site),metric:r.metric,ref:r.ref,
          actual:r.actual,total:r.total,revision:r.revision});
      }
      rows.sort((a,b)=>b.date.localeCompare(a.date)||a.site-b.site||a.metric.localeCompare(b.metric)||a.ref.localeCompare(b.ref));
      const exportCap=Math.min(maxRows,scope.exportLimit??maxRows);
      const binding=sign([actor,scope.org,scope.client,sites.map(s=>[s.site,s.name]),site,from,to,scope.metrics,
        scope.canExport,scope.policy,exportCap,rows,sources]);
      if(action && snapshot!==binding) return error(409,'STALE_REPORT');
      const selected=rollup(rows,scope.metrics,start,length);
      const previous=rollup(rows,scope.metrics,earlier,length);
      const exportable=scope.canExport && rows.length>0 && rows.length<=exportCap;
      if(!action) {
        const summary={selected,previous,records:rows.length,exportable,exportCap,expectedSiteDays:sites.length*length,
          dayFilter:true,...(scope.policy?{policy:scope.policy}:{}),
          sites:scope.sites.filter(s=>s.org===scope.org).map(({site,name})=>({site,name}))};
        if(!capture) return json(200,{...summary,snapshot:binding,requestId});
        // Keep private source identifiers and the per-process signing key out of the archive.
        const basis=createHash('sha256').update(JSON.stringify(sources)).digest('hex');
        return capture(actor,{org:scope.org===1?'A':scope.org===2?'B':null,client:scope.client,
          site,from,to,summary,basis,rows},requestId).then(({data,record})=>
          json(200,{...data.summary,snapshot:binding,requestId,record}),()=>error(503,'STORAGE_UNAVAILABLE'));
      }
      if(action==='/rows') {
        if(!scope.metrics.includes(metric) || !['selected','previous'].includes(period)) return invalid();
        const range=period==='selected'?selected:previous;
        if(date!==undefined && (!valid(date) || date<range.from || date>range.to)) return invalid();
        const filtered=rows.filter(r=>r.metric===metric && (r.date>=from)===(period==='selected') &&
          (date===undefined || r.date===date));
        const token=n=>n+'.'+sign([binding,metric,period,date,n]);
        const offset=cursor===undefined?0:Number(cursor.split('.')[0]);
        if(cursor!==undefined && (!Number.isSafeInteger(offset) || cursor!==token(offset))) return invalid();
        return json(200,{rows:filtered.slice(offset,offset+pageSize),offset,total:filtered.length,
          next:offset+pageSize<filtered.length?token(offset+pageSize):null,
          back:offset?token(offset-pageSize):null,requestId});
      }
      if(!scope.canExport) return denied();
      if(!exportable) return error(413,'EXPORT_LIMIT');
      const lines=[['Period','From','To','Service date (SAST)','Site ID','Site','Metric','Source','Actual','Total','Revision']];
      for(const r of rows) {
        const range=r.date>=from?selected:previous;
        lines.push([range===selected?'Selected':'Previous',range.from,range.to,r.date,r.site,r.name,r.metric,r.ref,r.actual,r.total,r.revision]);
      }
      const csv=lines.map(line=>line.map(csvCell).join(',')).join('\r\n')+'\r\n';
      if(Buffer.byteLength(csv)>512*1024) return error(413,'EXPORT_LIMIT');
      return json(200,{csv,records:rows.length,sha256:createHash('sha256').update(csv).digest('hex'),snapshot:binding,requestId});
    } catch {return error(503,'RECONCILIATION_FAILED');}
  };
}
