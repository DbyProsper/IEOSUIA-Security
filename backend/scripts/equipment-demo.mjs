import { randomUUID } from 'node:crypto';
import { startOperationsPreview } from './operations-preview.mjs';

const temporary=process.argv.includes('--temporary');
let elapsed=120;
const server=await startOperationsPreview(temporary?0:53330,undefined,()=>Date.now()-elapsed*60000);
const origin='http://127.0.0.1:'+server.address().port;
const api=origin+'/api/preview/operations';
try {
  const {shiftId}=await (await fetch(api)).json();
  const admin='logistics-01',guard='guard-01';
  async function seed(serial,...steps) {
    for (const [version,[actor,kind,extra]] of steps.entries()) {
      elapsed-=8;
      const response=await fetch(api+'/equipment/4',{method:'POST',headers:{
        origin,'Content-Type':'application/json','X-Demo-Actor':actor,'Idempotency-Key':randomUUID()},
        body:JSON.stringify({shiftId,serial,version,kind,signed:true,...extra})});
      if (!response.ok) throw new Error('Equipment example failed at '+kind);
      await response.json();
    }
  }
  const issue=[admin,'issue',{guard}],accept=[guard,'accept'];
  await seed('EQ-402',issue,accept);
  await seed('EQ-403',issue,accept,[guard,'loss',{reason:'Missing at shift end'}]);
  await seed('EQ-404',issue,accept,[guard,'return',{condition:'Good'}],[admin,'receive',{condition:'Damaged'}]);
  await seed('EQ-405',issue,accept,[guard,'return',{condition:'Good'}]);
  elapsed=0;
  console.log(origin+'/#equipment');
  if (temporary) setTimeout(()=>{server.emit('preview-stop');server.close();},600000).unref();
} catch(error) {
  server.close();
  throw error;
}
