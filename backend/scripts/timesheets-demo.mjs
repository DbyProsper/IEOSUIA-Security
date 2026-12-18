// Optional SEC-019 fixture. Use the planner and signed spare handsets so browser handsets remain available.
import {randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {startAttendanceDemo} from './attendance-demo.mjs';
import {serviceDate} from './contract-terms.mjs';
import {createAppKey,appProof} from '../../web/public/operations/device-proof.js';

export async function startTimesheetsDemo(port=53364,clock=Date.now) {
  const date=serviceDate(clock()-6*3600000);
  const start=Date.parse(date+'T00:00:00+02:00')-3*3600000;
  let at=start;
  const server=await startAttendanceDemo(port,()=>at??clock());
  const origin='http://127.0.0.1:'+server.address().port,api=origin+'/api/preview/operations';
  try {
    const {shiftId,attendanceActors}=await (await fetch(api)).json();
    const sessions=[];
    for(const org of ['A','B']) {
      const pair=await createAppKey(),guard='guard-'+org,supervisor='supervisor-'+org;
      const spare=attendanceActors.find(a=>a.id==='guard-spare-'+org);
      const {site,device}=spare,base={shiftId,org,site};
      async function send(route,id,body=null) {
        const key=randomUUID();
        const proof=route==='attendance'||(route==='devices' && ['request','activate'].includes(body?.op))?
          await appProof(shiftId,{...spare,id},body,key,pair,at):{};
        const res=await fetch(api+'/'+route,{method:body?'POST':'GET',headers:{origin,...proof,
          'X-Demo-Actor':id,'Content-Type':'application/json','Idempotency-Key':key},
          body:body?JSON.stringify(body):undefined});
        const data=await res.json();
        if(!res.ok) throw new Error([org,route,body?.op,data.code].join(' '));
        return data;
      }
      const enroll=async(id,values)=>{
        const m=await send('devices',guard),row=m.rows.find(r=>r.device===device);
        return send('devices',id,{...base,device,version:row.version,staffVersion:m.owner.version,
          ...values,...(values.op==='activate'?{challenge:row.challenge}:{})});
      };
      await enroll(guard,{op:'request',attestation:'pass'});
      await enroll(supervisor,{op:'approve',guardian:supervisor,days:1});
      await enroll(guard,{op:'activate'});
      const policy=await send('location-policy',guard);
      await send('location-policy',guard,{shiftId,site,version:policy.version,op:'allow'});
      const m=await send('attendance',spare.id);
      const event=(op,sample)=>send('attendance',spare.id,{...base,device,op,sample,at,
        assignment:m.assignment.id,number:m.assignment.number,consentId:m.policy.consentId,
        zoneVersion:m.samples[0].zoneVersion});
      sessions.push({event,base,send,supervisor});
    }
    at=start+15*60000;
    for(const s of sessions) await s.event('in','gate');
    at+=7*3600000;
    for(const s of sessions) await s.event('out',s.base.org==='A'?'outside':'gate');
    const {send,supervisor,base}=sessions[0],route='attendance-exceptions';
    const row=(await send(route,supervisor)).rows[0],assignment=row.assignment;
    const proposed=await send(route,supervisor,{...base,assignment,version:row.version,op:'propose',
      in:start,out:at,reason:'Demo gate log confirms 21:00 arrival and 04:15 departure.'});
    const pending=proposed.rows[0];
    await send(route,'staff-A-hr',{...base,assignment,version:pending.version,op:'approve',
      proposal:pending.pending.id,reason:'Checked both simulated register entries.'});
    at=null;
    return server;
  } catch(e) {
    server.close();
    throw e;
  }
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  const server=await startTimesheetsDemo();
  console.log('Timesheet demo at http://127.0.0.1:'+server.address().port+'/#timesheets');
}
