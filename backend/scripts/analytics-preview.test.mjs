import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {fixture as patrolFixture} from './patrol-test-fixture.mjs';
import {validateAnalyticsSnapshot,analyticsPreview,operationsArchive,operationsScope,reportPath} from './analytics-preview.mjs';
import {portalExample,startClientPreview} from './client-portal-preview.mjs';
import {startOperationsPreview} from './operations-preview.mjs';

const filters={site:'all',from:'2026-12-07',to:'2026-12-13'};
const path=(action,params)=>reportPath+action+'?'+new URLSearchParams({...filters,...params});
function fixture() {
  const archive=operationsArchive(portalExample());
  const handle=analyticsPreview(actor=>operationsScope(archive,actor));
  function get(action='',params={},actor='manager-north',extra='') {
    let result;
    handle({url:path(action,params)+extra,headers:{'x-demo-actor':actor},method:'GET'},
      (status,body)=>{result={status,...body};});
    return result;
  }
  return {archive,get};
}

test('SEC-041 counts match service dates, raw rows, and paged sources across both periods',()=>{
  const {get}=fixture();
  const {selected,previous,snapshot,records,expectedSiteDays}=get();
  assert.deepEqual([selected.siteDays,previous.siteDays,expectedSiteDays,records],[14,7,14,130]);
  assert.deepEqual([previous.from,previous.to],['2026-11-30','2026-12-06']);
  assert.deepEqual(Object.values(selected.totals).map(m=>[m.actual,m.total]),[[27,28],[54,56],[25,27],[4,4]]);
  for(const [period,report] of Object.entries({selected,previous})) {
    for(const [metric,totals] of Object.entries(report.totals)) {
      const params={period,metric,snapshot};
      const rows=[];
      let next;
      do {
        const page=get('/rows',{...params,...(next?{cursor:next}:{})});
        assert.equal(page.offset,rows.length);
        if(page.back) assert.equal(get('/rows',{...params,cursor:page.back}).offset,page.offset-8);
        rows.push(...page.rows);
        next=page.next;
      } while(next);
      assert.equal(rows.length,totals.records);
      for(const field of ['actual','total']) {
        assert.equal(rows.reduce((sum,r)=>sum+r[field],0),totals[field]);
        assert.equal(report.days.reduce((sum,d)=>sum+d.values[metric][field],0),totals[field]);
      }
    }
  }
});

test('SEC-041 inclusive ranges, invalid or duplicate filters, empty days and missing weeks',()=>{
  const {get}=fixture();
  assert.equal(get('',{from:'2026-11-13'}).selected.days.length,31);
  for(const p of [{from:'2026-11-12'},{from:'2026-12-14'},{from:'2026-11-31'},{org:'2'},{site:'01'}])
    assert.equal(get('',p).status,400);
  assert.equal(get('',{},'owner-a','&site=4').status,400);
  assert.equal(get('',{from:'2026-12-07',to:'2026-12-07'}).selected.totals.incidents.actual,0);
  assert.equal(get('',{site:2}).previous.totals.incidents.records,0);
  assert.equal(get('',{from:'2026-10-01',to:'2026-10-02'}).exportable,false);
});

test('SEC-041 scope and continuation are bound to actor, company, site, dates, period and measure',()=>{
  const {get,archive}=fixture();
  assert.deepEqual(get().sites.map(s=>s.site),[1,2]);
  assert.equal(get('',{site:5}).status,403);
  assert.equal(get('',{site:5},'owner-a').status,200);
  assert.equal(get('',{site:4},'owner-a').status,403);
  assert.deepEqual(get('',{},'owner-b').sites.map(s=>s.site),[4]);
  const {snapshot}=get();
  const params={period:'selected',metric:'coverage',snapshot};
  const {next:cursor}=get('/rows',params);
  for(const diff of [{period:'previous'},{metric:'attendance'},{cursor:cursor+'x'}])
    assert.equal(get('/rows',{...params,cursor,...diff}).status,400);
  for(const diff of [{site:1},{from:'2026-12-06'}])
    assert.equal(get('/rows',{...params,cursor,...diff}).status,409);
  assert.equal(get('/export',{snapshot},'owner-b').status,409);
  archive.actors.get('manager-north').revoked=true;
  assert.equal(get('/export',{snapshot}).status,403);
});

test('SEC-041 revisions invalidate prior pages and exports and retain the latest corrected counts',()=>{
  const {archive,get}=fixture();
  const {snapshot}=get();
  const shift=archive.rows.find(r=>r.metric==='coverage' && r.actual && r.date>=filters.from);
  const incident=archive.rows.find(r=>r.metric==='incidents' && r.actual && r.date>=filters.from);
  const params={snapshot,period:'selected',metric:'coverage'};
  const {next}=get('/rows',params);
  archive.rows.push({...shift,revision:2,actual:0},{...incident,revision:2,reversed:true});
  assert.equal(get('/rows',{...params,cursor:next}).status,409);
  assert.equal(get('/export',{snapshot}).status,409);
  const {selected}=get();
  assert.equal(selected.totals.coverage.actual,26);
  assert.equal(selected.totals.incidents.actual,3);
  archive.rows.push({...shift,revision:2});
  assert.equal(get().code,'RECONCILIATION_FAILED');
});

test('SEC-041 CSV preserves periods, escapes cells and enforces byte limits',()=>{
  const {archive,get}=fixture();
  archive.sites[0].name='=1+"2"';
  const {records,snapshot}=get();
  const {csv,sha256}=get('/export',{snapshot});
  assert.equal(createHash('sha256').update(csv).digest('hex'),sha256);
  assert.equal(csv.trim().split('\r\n').length,records+1);
  assert.ok(csv.includes('"\'=1+""2"""'));
  assert.match(csv,/"Previous"/);
  assert.doesNotMatch(csv,/Westgate|PRIVATE_/);
  archive.sites[0].name='a'.repeat(7000);
  assert.equal(get('/export',{snapshot:get().snapshot}).status,413);
});

test('SEC-041 100,000 source rows reconcile and exceed the export cap',()=>{
  const {archive,get}=fixture();
  archive.rows=Array.from({length:100000},(_,i)=>({date:filters.from,org:1,site:1,metric:'patrols',
    ref:'P-'+i,actual:i%2,total:1,revision:1}));
  const {snapshot,selected,exportable}=get();
  assert.deepEqual(selected.totals.patrols,{actual:50000,total:100000,records:100000});
  assert.equal(exportable,false);
  assert.equal(get('/export',{snapshot}).status,413);
});

async function browserApi(t,server,defaultActor) {
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base='http://127.0.0.1:'+server.address().port;
  for(const asset of ['/analytics.js','/analytics.css']) {
    const response=await fetch(base+asset);
    assert.equal(response.status,200);
    await response.text();
  }
  return async (action='',params={},actor=defaultActor)=>{
    const res=await fetch(base+path(action,params),{headers:{'X-Demo-Actor':actor}});
    assert.equal(res.headers.get('cache-control'),'no-store');
    return {status:res.status,...await res.json()};
  };
}

test('SEC-041 source days stay inside their period and pagination cannot cross day boundaries',()=>{
  const {get,archive}=fixture();
  const seed=archive.rows.find(r=>r.metric==='coverage' && r.date===filters.from && r.site===1);
  for(let i=0;i<10;i++) archive.rows.push({...seed,ref:'Slot '+i});
  const {snapshot,selected}=get();
  const args={snapshot,metric:'coverage',period:'selected',date:filters.from};
  const page=get('/rows',args);
  assert.equal(page.total,selected.days[0].values.coverage.records);
  assert.ok(page.rows.every(r=>r.date===filters.from));
  const cursor=page.next;
  assert.equal(get('/rows',{...args,cursor}).offset,8);
  for(const diff of [{period:'previous'},{date:''},{date:'2026-12-14'},{cursor,date:'2026-12-08'}])
    assert.equal(get('/rows',{...args,...diff}).status,400);
  assert.equal(get('/export',{snapshot,date:filters.from}).status,400);
});

async function connected(t,now) {
  const f=await patrolFixture(t,'A','site-analytics',undefined,now);
  const {analyticsWindow}=await (await fetch(f.api)).json();
  async function report(action='',params={},actor='manager-north') {
    const res=await fetch(new URL(path(action,{...analyticsWindow,...params}),f.api),{headers:{'X-Demo-Actor':actor}});
    return {status:res.status,...await res.json()};
  }
  return {...f,report};
}

test('SEC-041 compare publications, exclude drafts and future attendance, recheck revised sources',async t=>{
  const {call,base,report}=await connected(t);
  const current=await report();
  assert.deepEqual(current.selected.totals.coverage,{actual:1,total:2,records:2});
  assert.equal(current.previous.totals.coverage.actual,1);
  assert.equal(current.selected.totals.attendance.actual,1);
  const planner=b=>call(b,'ops-A','schedule');
  let day=(await planner(null)).sites[0].days[1];
  async function change(op,values) {
    const response=await planner({...base,op,values,date:day.date,version:day.version});
    assert.equal(response.status,200,response.code);
    day=response.sites[0].days[1];
  }
  await change('assign',{requirement:day.requirements[0].id,guard:'A-0001'});
  await change('propose',{});
  assert.equal((await report()).snapshot,current.snapshot);
  await change('publish',{reason:'One open position'});
  const fresh=await report();
  assert.equal(fresh.selected.totals.coverage.total,4);
  assert.equal(fresh.selected.totals.attendance.total,1);
  assert.equal((await report('/export',{snapshot:current.snapshot})).status,409);
  await change('revise',{});
  await change('remove',{assignment:day.assignments[0].id});
  assert.equal((await report()).snapshot,fresh.snapshot);
  await change('propose',{});
  await change('publish',{reason:'Reopen the shift'});
  const changed=await report();
  assert.deepEqual(changed.selected.totals.coverage,{actual:1,total:4,records:4});
  const dayRows=await report('/rows',{snapshot:changed.snapshot,metric:'coverage',period:'selected',date:day.date});
  assert.equal(dayRows.total,2);
  assert.ok(dayRows.rows.every(r=>r.revision===2 && r.actual===0));
});

test('SEC-041 scoped incident receipts count once, invalidate stale CSV and exclude narratives',async t=>{
  const {report,call,base}=await connected(t);
  const first=await report();
  assert.deepEqual(first.sites.map(s=>s.site),[1]);
  assert.equal((await report('',{site:2})).status,403);
  assert.equal((await report('',{site:2},'owner-a')).records,0);
  assert.equal((await report('',{site:1},'owner-b')).status,403);
  assert.equal((await report('',{},'client-a')).status,403);
  const west=await report('',{},'owner-b');
  const commandId=randomUUID();
  const input={...base,commandId,op:'report',id:'',version:0,category:'Door alarm',severity:'Medium',note:'PRIVATE_NOTE'};
  for(let i=0;i<2;i++) assert.equal((await call(input,'operator-A','site-incidents',commandId)).status,200);
  assert.equal((await report('',{},'owner-b')).snapshot,west.snapshot);
  assert.equal((await report('/export',{snapshot:first.snapshot})).code,'STALE_REPORT');
  const {snapshot,selected,records}=await report();
  assert.equal(selected.totals.incidents.actual,1);
  const {csv}=await report('/export',{snapshot});
  assert.equal(csv.trim().split('\r\n').length,records+1);
  assert.match(csv,/INC-1001/);
  assert.doesNotMatch(csv,/Westgate|Alder|PRIVATE_NOTE|A-0001|guard-A|consentId|device/);
});

test('SEC-041 active patrol only contributes after finish and overnight check-ins keep their roster date',async t=>{
  const {report,call,guard,scan}=await connected(t,Date.UTC(2026,11,20,1));
  const {snapshot,selected}=await report();
  assert.equal(selected.days[0].values.attendance.actual,1);
  assert.equal(selected.days[1].values.patrols.total,1);
  const run=b=>call(b,guard,'patrol-runs');
  const command=({shiftId,org,site,device,patrol,route,version,session:{assignment,clockIn},execution},op)=>
    ({shiftId,org,site,device,assignment,clockIn,patrol,route,version,revision:execution.revision,op,reason:''});
  let m=await run(command(await run(null),'start'));
  assert.equal((await report('/rows',{snapshot,period:'selected',metric:'patrols'})).status,409);
  for(let i=0;i<m.total;i++) m=await call(scan(m));
  assert.equal(m.completed,m.total);
  assert.equal((await report()).selected.totals.patrols.actual,0);
  assert.equal((await run(command(m,'finish'))).state,'Complete');
  assert.equal((await report()).selected.totals.patrols.actual,1);
});

test('SEC-041 a correction changes the report snapshot even if the check-in count stays the same',async t=>{
  const {report,call,base,advance,clock,supervisor}=await connected(t);
  advance(7200000);
  await clock('out');
  const before=await report();
  const review=async(b,actor=supervisor)=>(await call(b,actor,'attendance-exceptions')).rows[0];
  const row=await review(null);
  const pending=await review({...base,op:'propose',assignment:row.assignment,version:row.version,
    reason:'PRIVATE_REASON',in:row.original.in,out:row.original.out-60000});
  const interim=await report();
  assert.notEqual(interim.snapshot,before.snapshot);
  assert.match((await report('/export',{snapshot:interim.snapshot})).csv,/Under review/);
  const done=await review({...base,op:'approve',assignment:row.assignment,version:pending.version,
    proposal:pending.pending.id,reason:'PRIVATE_REASON'},'staff-A-hr');
  assert.equal(done.status,'Applied');
  const final=await report();
  assert.notEqual(final.snapshot,before.snapshot);
  assert.equal(final.selected.totals.attendance.actual,1);
  assert.doesNotMatch((await report('/export',{snapshot:final.snapshot})).csv,/Under review|PRIVATE_REASON/);
});

test('SEC-041 operations preview serves the dashboard only for reporting actors',async t=>{
  const get=await browserApi(t,await startOperationsPreview(0),'manager-north');
  assert.equal((await get()).records,130);
  assert.equal((await get('',{},'client-a')).status,403);
});

test('SEC-041 client reads and CSV respect grants, current contracts and approved rows only',async t=>{
  const db=portalExample();
  const clock=()=>Date.parse('2026-12-16T10:00:00+02:00');
  const get=await browserApi(t,await startClientPreview(0,{db,clock}),'client-a');
  const report=await get('',{site:1});
  assert.equal(report.selected.totals.incidents.actual,1);
  assert.equal(report.selected.totals.coverage.actual,13);
  const {csv}=await get('/export',{site:1,snapshot:report.snapshot});
  assert.match(csv,/IR-101/);
  assert.doesNotMatch(csv,/IR-900|Westgate|PRIVATE_|attendance|Alder/);
  for(const site of ['all',3,4,5]) assert.equal((await get('',{site})).status,403);
  const alder=await get('',{site:2});
  assert.deepEqual(Object.keys(alder.selected.totals),['coverage','patrols']);
  assert.equal((await get('/export',{site:2,snapshot:alder.snapshot})).status,403);
  assert.equal((await get('/rows',{site:2,snapshot:alder.snapshot,metric:'incidents',period:'previous'})).status,400);
  assert.equal((await get('',{site:2},'manager')).status,403);
  db.releases.find(r=>r.site===1 && r.week===filters.from).approved=false;
  assert.equal((await get('/export',{site:1,snapshot:report.snapshot})).status,403);
});

test('SEC-041 client access is rechecked when an in-flight export resumes',async t=>{
  const db=portalExample();
  const get=await browserApi(t,await startClientPreview(0,{db,clock:()=>Date.parse('2026-12-16'),
    beforeRead:async route=>{if(route.startsWith(reportPath+'/export')) db.actors.get('client-a').state='revoked';}
  }),'client-a');
  const {snapshot}=await get('',{site:1});
  const download=await get('/export',{site:1,snapshot});
  assert.equal(download.status,403);
  assert.equal(download.csv,undefined);
});

test('SEC-041 recovery reconciles both periods and rejects a mismatched saved site',async()=>{
  const archive=operationsArchive(portalExample());
  let saved;
  const handle=analyticsPreview(actor=>operationsScope(archive,actor),async(actor,data)=>{
    saved=structuredClone(data);
    return {data};
  });
  await handle({url:path('',{site:'1'}),method:'GET',headers:{'x-demo-actor':'manager-north'}},
    status=>assert.equal(status,200));
  validateAnalyticsSnapshot(saved);
  const changed=structuredClone(saved);
  changed.summary.previous.totals.coverage.actual++;
  assert.throws(()=>validateAnalyticsSnapshot(changed),/Invalid analytics/);
  saved.rows[0].site=4;
  assert.throws(()=>validateAnalyticsSnapshot(saved),/Invalid analytics/);
});

test('SEC-041 duplicate earlier revisions fail even when a newer revision arrived first',()=>{
  const {archive,get}=fixture();
  const source=archive.rows.find(r=>r.site===1);
  archive.rows.unshift({...source,revision:3});
  archive.rows.push({...source});
  assert.equal(get().status,503);
});
