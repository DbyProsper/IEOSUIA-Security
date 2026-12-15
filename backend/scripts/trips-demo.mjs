import { randomUUID } from 'node:crypto';
import { startOperationsPreview } from './operations-preview.mjs';

const temporary=process.argv.includes('--temporary');
let minutes=18;
const server=await startOperationsPreview(temporary?0:53332,undefined,()=>Date.now()-minutes*60000);
const origin='http://127.0.0.1:'+server.address().port;
const api=origin+'/api/preview/operations';
try {
  const {shiftId}=await (await fetch(api)).json();
  async function step(body) {
    const result=await fetch(api+'/trips/north',{method:'POST',headers:{origin,'Content-Type':'application/json',
      'X-Demo-Actor':'fleet-01','Idempotency-Key':randomUUID()},body:JSON.stringify({shiftId,...body})});
    if (!result.ok) throw new Error('Trip example failed at '+body.kind);
    return (await result.json()).receipt;
  }
  const {id}=await step({kind:'plan',plate:'DEMO-103',from:0,to:2,consent:true,version:1});
  minutes=14;
  await step({kind:'start',id,version:1});
  minutes=9;
  await step({kind:'timeout',id,version:2});
  minutes=1;
  await step({kind:'retry',id,version:3});
  minutes=0;
  console.log(origin+'/#trips');
  if (temporary) setTimeout(()=>{server.emit('preview-stop');server.close();},600000).unref();
} catch(error) {
  server.close();
  throw error;
}
