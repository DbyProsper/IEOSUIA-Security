// Optional SEC-017 fixture. Publish through the planner while its clock is before cutoff.
import {pathToFileURL} from 'node:url';
import {randomUUID} from 'node:crypto';
import {startOperationsPreview} from './operations-preview.mjs';
import {moveDate,serviceDate} from './contract-terms.mjs';
import createOperationsExample from '../../web/public/operations/example.cjs';

export async function startAttendanceDemo(port=53362,clock=Date.now,scanDemo=false,sosJournal,storage) {
  const start=clock(),hour=new Date(start+7200000).getUTCHours();
  const midnight=Date.parse(serviceDate(start)+'T00:00:00+02:00');
  const slot=hour<6 || hour>=18?'night':hour>=16?'evening':'day';
  let planning=hour<6?midnight-1:start;
  const serviceDay=serviceDate(planning);
  const shift=createOperationsExample();
  if(storage) shift.siteLeaveDemo=true;
  if(scanDemo==='site-analytics' || storage) shift.siteAnalyticsDemo=true;
  if(scanDemo) shift.scanDemo=true;
  if(scanDemo==='site-trips') shift.siteTripDemo=true;
  if(scanDemo==='site-vehicles' || shift.siteTripDemo) shift.siteVehicleDemo=true;
  if(scanDemo==='site-equipment' || shift.siteVehicleDemo) shift.siteEquipmentDemo=true;
  if(scanDemo==='site-visitors' || shift.siteEquipmentDemo) shift.siteVisitorDemo=true;
  if(scanDemo==='site-inspections' || shift.siteVisitorDemo) shift.siteInspectionDemo=true;
  if(scanDemo==='site-stream' || shift.siteInspectionDemo) shift.siteStreamDemo=true;
  if(scanDemo==='site-communications' || shift.siteStreamDemo) shift.siteCommunicationDemo=true;
  if(scanDemo==='site-responses' || shift.siteCommunicationDemo) shift.siteResponseDemo=true;
  if(scanDemo==='site-alerts' || shift.siteResponseDemo) shift.siteAlertDemo=true;
  if(scanDemo==='site-sos' || shift.siteAlertDemo) shift.siteSosDemo=true;
  if(scanDemo==='investigations' || shift.siteSosDemo) shift.investigationDemo=true;
  if(scanDemo==='custody' || shift.investigationDemo) shift.custodyDemo=true;
  if(scanDemo==='incidents' || shift.custodyDemo || shift.siteAnalyticsDemo) shift.incidentDemo=true;
  if(scanDemo==='handovers' || shift.incidentDemo) shift.handoverDemo=true;
  if(scanDemo==='book' || shift.handoverDemo) shift.bookDemo=true;
  shift.escalationDemo=scanDemo==='escalations' || shift.bookDemo===true;
  if(scanDemo==='runs' || shift.escalationDemo) {
    shift.runDemo=true;
    for(const patrol of shift.patrols.filter(p=>p.state==='In progress')) {
      patrol.progress=patrol.progress.replace(/^\d+/, '0');
      patrol.state='Scheduled';
      patrol.scanRequired=true;
      if(shift.escalationDemo) {
        patrol.dueAt=(Math.ceil(start/60000)+15)*60000;
        patrol.time=new Date(patrol.dueAt+7200000).toISOString().slice(11,16);
      }
    }
  }
  const planningKey=storage?randomUUID():null;
  const server=await startOperationsPreview(port,shift,()=>planning??clock(),undefined,undefined,sosJournal,storage,planningKey);
  const origin='http://127.0.0.1:'+server.address().port;
  try {
    const dates=shift.siteAnalyticsDemo?[moveDate(serviceDay,-3),serviceDay]:[serviceDay];
    if(storage) dates.push(moveDate(serviceDay,1));
    for(const date of dates) for(const org of ['A','B']) {
      planning=Date.parse(date+'T05:00:00+02:00');
      const plannedSlot=date===serviceDay?slot:'day';
      async function call(route,body) {
        const response=await fetch(origin+'/api/preview/operations/'+route,{
          method:body?'POST':'GET',headers:{origin,'Content-Type':'application/json',
            ...(planningKey?{'X-Demo-Planning':planningKey}:{}),
            'X-Demo-Actor':'ops-'+org,'Idempotency-Key':randomUUID()},body:JSON.stringify(body)});
        const data=await response.json();
        if(!response.ok) throw new Error(route+' '+org+' '+data.code);
        return data;
      }
      const initial=await call('staffing'),s=initial.sites[0];
      if(storage && (!s || !s.posts.length)) continue;
      // A restored roster belongs to the operator, including unpublished revisions.
      if(storage && (await call('schedule')).sites[0].days[0].history.length) continue;
      const base={shiftId:initial.shiftId,org,site:s.site};
      if(plannedSlot!=='day' && !(storage && s.calendar.some(e=>e.date===date && e.slot===plannedSlot))) {
        const post=s.posts[plannedSlot==='evening'?1:0];
        if(storage && (!post || s.draft || s.history.some(e=>e.after?.slot===plannedSlot && e.after.from===date))) continue;
        const saved=await call('staffing',{...base,version:s.version,op:'save',values:{
          postId:post.id,from:date,until:date,slot:plannedSlot,skill:'Patrol',minimum:1,
          days:[0,1,2,3,4,5,6],replaces:null}});
        const draft=saved.sites[0];
        await call('staffing',{...base,version:draft.version,op:'activate',
          values:{id:draft.draft.id,acknowledged:draft.preview.some(r=>r.gap)}});
      }
      let day=(await call('schedule')).sites[0].days[0];
      const apply=async(op,values)=>{
        day=(await call('schedule',{...base,date,op,values,version:day.version})).sites[0].days[0];
      };
      const requirement=day.requirements.find(r=>r.slot===plannedSlot && r.skill==='Patrol');
      // A restored termination or licence with a later start date can rule
      // out a demo guard, especially on the historical analytics day.
      // Keep those gaps instead of inventing cover or failing startup.
      if(storage && !requirement) continue;
      const fixtures=[org+'-0001'];
      if(storage && org==='A' && requirement.minimum===2) fixtures.push('A-0003');
      for(const guard of fixtures) {
        if(storage && !requirement.guards.some(g=>g.id===guard && !g.reason)) continue;
        await apply('assign',{requirement:requirement.id,guard});
      }
      if(storage && !day.assignments.length) continue;
      await apply('propose',{});
      await apply('publish',{reason:day.missing?'Attendance demo covers one guard only':''});
    }
    planning=null;
    server.finishPlanning?.();
    return server;
  } catch(error) {
    server.close();
    throw error;
  }
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  const server=await startAttendanceDemo();
  console.log('Attendance demo at http://127.0.0.1:'+server.address().port+'/#attendance');
}
