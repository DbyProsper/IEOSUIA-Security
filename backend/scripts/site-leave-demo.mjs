// Publish through SEC-015 before submitting either absence. No synthetic fallback shifts.
import {randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {startOperationsPreview} from './operations-preview.mjs';
import example from '../../web/public/operations/example.cjs';

export async function startLeaveDemo(port=53384,clock=Date.now) {
  const shift=example();
  shift.siteLeaveDemo=true;
  const server=await startOperationsPreview(port,shift,clock);
  const origin='http://127.0.0.1:'+server.address().port;
  async function call(route,actor,body) {
    const res=await fetch(origin+'/api/preview/operations/'+route,{
      method:body?'POST':'GET',headers:{origin,'Content-Type':'application/json',
        'X-Demo-Actor':actor,'Idempotency-Key':randomUUID()},body:JSON.stringify(body)});
    const data=await res.json();
    if(!res.ok) throw new Error(route+' '+actor+' '+(data.code??data.error));
    return data;
  }
  try {
    for(const org of ['A','B']) {
      const actor='ops-'+org;
      let schedule=await call('schedule',actor);
      const day=()=>schedule.sites[0].days[1];
      const date=day().date;
      async function edit(op,values) {
        schedule=await call('schedule',actor,{op,values,shiftId:shift.shiftId,org,
          site:schedule.sites[0].site,date,version:day().version});
      }
      for(const requirement of day().requirements) {
        const guards=requirement.guards.filter(g=>!g.reason).slice(0,requirement.minimum);
        for(const g of guards) await edit('assign',{requirement:requirement.id,guard:g.id});
      }
      await edit('propose',{});
      await edit('publish',{reason:''});
      if(org==='A') {
        const step=async(id,action)=>{
          const {revision,today}=await call('leave/north',id);
          return call('leave/north',id,{shiftId:shift.shiftId,revision,today,org,branch:'north',...action});
        };
        const request={kind:'request',from:date,to:date};
        const first=await step('leave-A-0001',request);
        await step('ops-A-north',{kind:'approve',id:first.receipt.id,acknowledged:true});
        await step('leave-A-0003',request);
      }
    }
    return server;
  } catch(error) {
    server.emit('preview-stop');
    server.close();
    throw error;
  }
}

if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  const temporary=process.argv.includes('--temporary');
  const server=await startLeaveDemo(temporary?0:53384);
  console.log('http://127.0.0.1:'+server.address().port+'/#leave');
  if(temporary) setTimeout(()=>{server.emit('preview-stop');server.close();},600000).unref();
}
