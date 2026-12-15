import { randomUUID } from 'node:crypto';
import { startOperationsPreview } from './operations-preview.mjs';

const temporary=process.argv.includes('--temporary');
const server=await startOperationsPreview(temporary?0:53333);
const origin='http://127.0.0.1:'+server.address().port;
const url=origin+'/api/preview/operations/leave/north';
try {
  let data=await (await fetch(url,{headers:{'X-Demo-Actor':'ops-north'}})).json();
  async function step(actor,command) {
    const {shiftId,revision,today}=data;
    const res=await fetch(url,{method:'POST',headers:{origin,'X-Demo-Actor':actor,
      'Content-Type':'application/json','Idempotency-Key':randomUUID()},
      body:JSON.stringify({shiftId,revision,today,...command})});
    if (!res.ok) throw new Error('Leave example failed at '+command.kind);
    data=await res.json();
  }
  const tomorrow=data.dates[8];
  await step('guard-11',{kind:'request',from:tomorrow,to:tomorrow});
  await step('ops-north',{kind:'approve',id:data.receipt.id,acknowledged:true});
  await step('guard-12',{kind:'request',from:tomorrow,to:data.dates[9]});
  console.log(origin+'/#leave');
  if (temporary) setTimeout(()=>{server.emit('preview-stop');server.close();},600000).unref();
} catch(error) {
  server.close();
  throw error;
}
