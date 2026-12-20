import {mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {startAttendanceDemo} from './attendance-demo.mjs';

const dir=new URL('../../.local/',import.meta.url);
mkdirSync(dir,{recursive:true});
let minutesAgo=0;
const server=await startAttendanceDemo(53383,()=>Date.now()-minutesAgo*60000,'site-trips',
  fileURLToPath(new URL('sec038-drills.jsonl',dir)));
const origin='http://127.0.0.1:'+server.address().port;
const api=origin+'/api/preview/operations';
try {
  const headers={origin,'X-Demo-Actor':'fleet-01'};
  const url=api+'/trips/north';
  const first=await fetch(url,{headers});
  if(!first.ok) throw new Error('Trip register unavailable');
  const {rows,shiftId,vehicles,sites}=await first.json();
  const car=vehicles.find(v=>v.plate==='DEMO-103' && v.available);
  if(!rows.length && car) {
    async function step(age,body) {
      minutesAgo=age;
      const res=await fetch(url,{method:'POST',headers:{...headers,'Idempotency-Key':randomUUID(),
        'Content-Type':'application/json'},body:JSON.stringify({shiftId,org:'A',branch:'north',...body})});
      if(!res.ok) throw new Error('Trip example failed at '+body.kind);
      return (await res.json()).receipt;
    }
    const {id}=await step(14,{kind:'plan',version:car.version,plate:car.plate,from:0,to:sites[1].id,consent:true});
    await step(12,{kind:'start',id,version:1});
    await step(9,{kind:'timeout',id,version:2});
    await step(1,{kind:'retry',id,version:3});
  }
  minutesAgo=0;
  console.log(origin+'/#trips');
} catch(error) {
  server.close();
  throw error;
}
