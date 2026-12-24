// SEC-040. Historical publications for a standalone local client preview.
import { createServer } from 'node:http';
import {linda,lindaPage} from './linda-preview.mjs';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import createOperationsExample from '../../web/public/operations/example.cjs';
import {analyticsPreview,reportPath,weekRows} from './analytics-preview.mjs';
import {serviceDate,termsOn} from './contract-terms.mjs';
import {reportSnapshots} from './report-snapshots.mjs';

const weeks = ['2026-12-07', '2026-11-30'];
const day = 86400000;
const midnight = date => Date.parse(date + 'T00:00:00+02:00');
const dateAt = (week, n) => new Date(Date.parse(week) + n * day).toISOString().slice(0,10);
const scope = ({org, client, site}) => ({org, client, site});
const same = (a,b) => a.org === b.org && a.client === b.client && a.site === b.site;

export function portalExample() {
  const {sites} = createOperationsExample();
  const link = (org,client,sites,role='client',state='active') => ({org,client,sites,role,state});
  const actors = new Map([
    ['client-a',link(1,'A',[1,2,3])], ['client-b',link(2,'B',[4])],
    ['manager',link(1,'A',[2],'account_manager')],
    ['expired',link(1,'A',[3])], ['suspended',link(1,'A',[1],'client','suspended')],
    ['invited',link(1,'A',[1],'client','invited')], ['revoked',link(1,'A',[1],'client','revoked')],
  ]);
  const contract = (site, org, client, until='2027-12-31') => ({
    org, client, site, name:sites[site-1].name, number:'SVC-20'+site,
    state:'approved', from:'2026-01-01', until, contact:'desk-'+site+'@example.invalid',
    versions:[
      {from:'2026-01-01', version:1, coverage:90, patrols:90, minutes:10},
      {from:'2026-12-07', version:2, coverage:100, patrols:95, minutes:5}
    ],
    grants: site === 2 ? ['coverage','patrols','activity'] :
      ['coverage','patrols','activity','incidents','minutes','files','export']
  });
  const contracts = [contract(1,1,'A'),contract(2,1,'A'),contract(3,1,'A','2026-12-14'),
    contract(4,2,'B'),contract(5,1,'C')];
  const releases=[],events=[],files=[];
  for (const c of contracts) {
    for (const week of weeks) {
      if (c.site === 2 && week === weeks[1]) continue;
      const base={...scope(c),week,approved:true};
      const shifts=Array.from({length:7},(_,i)=>({
        date:dateAt(week,i), day:true, night:!(i===2 && c.site===1),
        completed:i===4 && c.site!==4 ? 3 : 4, planned:4
      }));
      releases.push({...base, shifts, internal:'PRIVATE_ROSTER'});
      const incident={...base,id:'IR-'+c.site+'01',kind:'Incident',at:dateAt(week,5)+'T14:10:00+02:00',
        title:c.site===4?'Warehouse lighting restored':'Access reader restored',
        summary:c.site===4?'The affected lighting was repaired and tested.':'A faulty reader was reset. Access checks passed after the repair.',
        minutes:c.site===4?4:7,internal:'PRIVATE_NOTES', media:'PRIVATE_RAW_IMAGE'};
      events.push(incident,
        {...base,id:'PR-'+c.site+'02',kind:'Patrol',at:dateAt(week,6)+'T18:00:00+02:00',
          title:'Evening patrol completed',summary:'All scheduled checks for the evening patrol were completed.'},
        {...incident,id:'IR-900',approved:false,title:'PRIVATE_DRAFT'});
      files.push({...base,event:incident.id,id:'F-1',text:'Service restored. The site representative confirmed the repair.',raw:'PRIVATE_MEDIA'},
        {...base,event:incident.id,id:'F-2',approved:false,text:'PRIVATE_ATTACHMENT'});
    }
  }
  return {actors,contracts,releases,events,files};
}

function access(db, actor, now) {
  const user=db.actors.get(actor);
  if (user?.state!=='active' || !['client','account_manager'].includes(user.role)) return;
  const sites=db.contracts.filter(c=>c.org===user.org && c.client===user.client &&
    user.sites.includes(c.site) && termsOn(c,serviceDate(now)));
  return {user,sites};
}

export function publication(db,contract,week) {
  const start=midnight(week), end=start+7*day;
  if(start<midnight(contract.from) || end>midnight(contract.until)+day) return;
  const terms=termsOn(contract,week);
  // Avoid projecting a single set of terms over an amended week.
  if(!terms || end>midnight(terms.end)+day) return;
  const allowed=key=>contract.grants.includes(key);
  const published=row=>same(contract,row) && row.approved===true && row.week===week;
  const releases=db.releases.filter(published);
  if(releases.length!==1) return;
  // A partial or duplicated week must not produce a misleading rate. Ignore
  // columns outside this contract's scope, including when validating the rows.
  const days=releases[0].shifts;
  if(!Array.isArray(days) || days.length!==7) return;
  const ordered=Array.from({length:7},(_,i)=>days.find(s=>s?.date===dateAt(week,i)));
  if(ordered.some(s=>!s ||
    (allowed('coverage') && (typeof s.day!=='boolean' || typeof s.night!=='boolean')) ||
    (allowed('patrols') && (!Number.isSafeInteger(s.completed) || !Number.isSafeInteger(s.planned) ||
      s.completed<0 || s.completed>s.planned)))) return;
  const kinds=[...(allowed('incidents')?['Incident']:[]),...(allowed('activity')?['Patrol']:[]),
    ...(allowed('activity') && allowed('occurrences')?['Occurrence']:[])];
  const events=db.events.filter(row=>published(row) && Date.parse(row.at)>=start && Date.parse(row.at)<end &&
    kinds.includes(row.kind))
    .map(row=>db.projectActivity?db.projectActivity(row):row).filter(Boolean)
    .map(({id,kind,at,title,summary,minutes,closedAt})=>({
      id,kind,at,title,summary,
      ...(kind==='Incident' && allowed('minutes') && Number.isSafeInteger(minutes) && minutes>=0?{minutes}:{}),
      ...(kind==='Incident' && closedAt && Date.parse(closedAt)>=Date.parse(at) && Date.parse(closedAt)<end?{closedAt}:{}),
      files:kind==='Incident' && allowed('files') ? db.files.filter(f=>published(f) && f.event===id).map(f=>f.id):[]
    })).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
  const shifts=ordered.map(row=>({
    date:row.date, ...(allowed('coverage')?{day:row.day,night:row.night}:{}),
    ...(allowed('patrols')?{completed:row.completed,planned:row.planned}:{})
  }));
  const metrics=[];
  function rate(key,label,actual,total,target,unit) {
    metrics.push({key,label, value:total?Math.round(1000*actual/total)/10+'%':'—',
      detail:actual+' of '+total+' '+unit, target:'≥ '+target+'%', met:total?100*actual>=target*total:null});
  }
  if(allowed('coverage')) rate('coverage','Shift coverage',shifts.reduce((n,s)=>n+s.day+s.night,0),shifts.length*2,terms.coverage,'shifts covered');
  if(allowed('patrols')) rate('patrols','Patrol completion',shifts.reduce((n,s)=>n+s.completed,0),
    shifts.reduce((n,s)=>n+s.planned,0),terms.patrols,'patrols completed');
  if(allowed('minutes') && allowed('incidents')) {
    const times=events.filter(e=>Number.isFinite(e.minutes)).map(e=>e.minutes);
    const worst=times.length?Math.max(...times):null;
    metrics.push({key:'minutes',label:'Longest acknowledgement',value:worst===null?'—':worst+' min',
      detail:times.length+' approved incident'+(times.length===1?'':'s'),target:'≤ '+terms.minutes+' min',
      met:worst===null?null:worst<=terms.minutes});
  }
  return {version:terms.version, effective:terms.from, metrics, shifts, events, kinds, exportable:allowed('export')};
}

// Rebuild evidence from the already scoped publication. A metric grant never
// grants the other columns, private operational records or file contents.
function slaEvidence(report,key,terms) {
  const metric=report.metrics.find(m=>m.key===key);
  if(!metric) return;
  let rows;
  if(key==='coverage') rows=report.shifts.map(({date,day,night})=>({date,day,night}));
  if(key==='patrols') rows=report.shifts.map(({date,completed,planned})=>({date,completed,planned}));
  if(key==='minutes') rows=report.events.filter(e=>e.kind==='Incident' && e.minutes!==undefined)
    .map(({id,at,minutes})=>({id,at,minutes,lateBy:Math.max(0,minutes-terms.minutes)}));
  return {version:report.version,effective:report.effective,end:terms.end,metric,rows};
}

function reportText(c,week,report) {
  return ['IEOSUIA Security · Simulated client report',c.name,c.number+' · SLA v'+report.version,
    week+' to '+dateAt(week,6)+' SAST','',
    ...report.metrics.map(m=>m.label+' · '+m.value+' · target '+m.target+' · '+m.detail),
    '',...report.shifts.map(s=>[s.date,
      ...(s.day===undefined?[]:['Day '+(s.day?'covered':'gap'),'Night '+(s.night?'covered':'gap')]),
      ...(s.completed===undefined?[]:['Patrols '+s.completed+'/'+s.planned])].join(' · ')),
    '',...report.events.map(e=>e.at+' · '+e.id+' · '+e.title+' · '+e.summary)].join('\n');
}

// Only project fields already approved for the requested contract and week.
function clientAnalytics(db,actor,clock,{from,to,site}) {
  const ctx=access(db,actor,clock());
  if(!ctx || ctx.user.role!=='client' || !weeks.includes(from) || to!==dateAt(from,6)) return;
  const contract=ctx.sites.find(s=>String(s.site)===site);
  if(!contract || !publication(db,contract,from)) return;
  const metrics=['coverage','patrols','incidents'].filter(k=>contract.grants.includes(k));
  const rows=[];
  for(const week of weeks) {
    const published=publication(db,contract,week);
    if(published) rows.push(...weekRows(contract,week,published.shifts,published.events));
  }
  return {org:contract.org,client:contract.client,sites:[contract],rows,metrics,canExport:contract.grants.includes('export')};
}

const assets=new Map([['/',['index.html','text/html']],['/portal.js',['portal.js','text/javascript']],
  ['/linda.js',['../operations/linda.js','text/javascript']],
  ['/linda-guides.js',['../operations/linda-guides.js','text/javascript']],
  ['/linda.css',['../operations/linda.css','text/css']],
  ['/analytics.js',['../operations/analytics.js','text/javascript']],
  ['/analytics.css',['../operations/analytics.css','text/css']],
  ['/portal.css',['portal.css','text/css']]]);
const root=new URL('../../web/public/client-portal/',import.meta.url);
export async function startClientPreview(port=0,{db=portalExample(),clock=Date.now,beforeRead,storage}={}) {
  const capture=reportSnapshots(storage,'portal');
  const analytics=analyticsPreview((actor,filters)=>clientAnalytics(db,actor,clock,filters),storage?.analytics);
  const server=createServer(async(req,res)=>{
    const requestId=randomUUID();
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Cross-Origin-Resource-Policy','same-origin');
    res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
    res.setHeader('X-Request-Id',requestId);
    function send(status,type,body) {
      res.writeHead(status,{'Content-Type':type+'; charset=utf-8'});
      res.end(body);
    }
    const json=data=>send(200,'application/json',JSON.stringify(data));
    const error=(status,code)=>send(status,'application/json',JSON.stringify({code,requestId}));
    const denied=()=>error(403,'ACCESS_UNAVAILABLE');
    const file=(name,text)=>{
      res.setHeader('Content-Disposition','attachment; filename="'+name+'.txt"');
      send(200,'text/plain',text);
    };
    async function serve() {
      const cloud=storage?.auth?.cloud;
      if(cloud && !cloud.prepare(req,server.address().port)) return denied();
      if(req.headers.host!=='127.0.0.1:'+server.address().port) return denied();
      if(storage?.auth) {
        res.setHeader('Content-Security-Policy',res.getHeader('Content-Security-Policy').replace("form-action 'none'","form-action 'self'"));
        if(await storage.auth.intercept(req,res,true)) return;
        const dell=!cloud && server.address().port===53402;
        if(dell && req.url==='/api/preview/linda')
          return linda(req,(status,value)=>send(status,'application/json',JSON.stringify(value)),true);
        if(req.url==='/'){
          const html=storage.auth.decorate(await readFile(new URL('index.html',root),'utf8'));
          return send(200,'text/html',dell?await lindaPage(html):html);
        }
      }
      if(req.method!=='GET') return error(405,'READ_ONLY');
      const asset=assets.get(req.url);
      if(asset) return send(200,asset[1],await readFile(new URL(asset[0],root)));
      if(req.url.startsWith(reportPath)) {
        if(beforeRead) await beforeRead(req.url);
        return analytics(req,(status,value)=>send(status,'application/json',JSON.stringify(value)));
      }
      const list=req.url==='/api/preview/client-portal';
      const match=/^\/api\/preview\/client-reports\/([1-9]\d*)\/(\d{4}-\d{2}-\d{2})(?:\/(export|events\/(IR-\d+|PR-\d+|OB-\d{2}-\d{4})(?:\/files\/(F-\d+))?|sla\/(coverage|patrols|minutes)))?$/.exec(req.url);
      if(!list && !match) return error(404,'UNAVAILABLE');
      if(beforeRead) await beforeRead(req.url);
      const now=clock(), context=access(db,req.headers['x-demo-actor'],now);
      if(!context) return denied();
      const {user,sites}=context;
      if(list) return json({role:user.role,client:user.client,sites:sites.map(({site,name})=>({site,name})),weeks});
      const [,id,week,operation,eventId,fileId,metric]=match;
      const c=sites.find(row=>String(row.site)===id);
      if(!c || !weeks.includes(week)) return denied();
      let report=publication(db,c,week),record;
      const expectedId=req.headers['x-demo-report'];
      if(capture && report && (!operation || expectedId!==undefined)) {
        const actor=req.headers['x-demo-actor'];
        const projection={org:c.org===1?'A':'B',client:user.client,site:c.site,contract:c.number,week,report};
        const saved=await capture(actor,projection,requestId,operation?expectedId:undefined);
        // Permission or the publication can change while the writer commits.
        const current=access(db,actor,clock());
        if(!current?.sites.includes(c) || current.user.client!==projection.client) return denied();
        if(!saved || c.number!==projection.contract || c.site!==projection.site ||
          JSON.stringify(publication(db,c,week))!==JSON.stringify(saved.data.report))
          return error(409,'REPORT_CHANGED');
        report=saved.data.report;
        record=saved.record;
      }
      if(!operation) return json({site:c.site,week,client:user.client,contract:c.number,until:c.until,analytics:user.role==='client',
        contact:c.contact,report,record,checkedAt:new Date(now).toISOString(),expiresAt:midnight(termsOn(c,serviceDate(now)).end)+day});
      if(!report) return denied();
      if(metric) {
        const evidence=slaEvidence(report,metric,termsOn(c,week));
        return evidence?json({site:c.site,week,contract:c.number,evidence}):denied();
      }
      if(operation==='export') return report.exportable?file('site-'+id+'-'+week,reportText(c,week,report)):denied();
      const event=report.events.find(e=>e.id===eventId);
      if(!event) return denied();
      if(!fileId) return json({site:c.site,week,event});
      if(!event.files.includes(fileId)) return denied();
      const attachment=db.files.find(f=>same(f,c) && f.week===week && f.event===eventId && f.approved===true && f.id===fileId);
      return attachment?file(eventId+'-'+week,c.name+' · '+week+' · '+event.title+'\n'+attachment.text):denied();
    }
    try {
      if(storage && !assets.has(req.url)) return await storage.run(req,(status,value)=>error(status,value.code),serve);
      await serve();
    } catch {error(503,'PREVIEW_UNAVAILABLE');}
  });
  await new Promise((resolve,reject)=>{
    server.once('error',reject);
    server.listen(port,'127.0.0.1',resolve);
  });
  return server;
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const server=await startClientPreview(53334);
  console.log('http://127.0.0.1:'+server.address().port+'/');
}
