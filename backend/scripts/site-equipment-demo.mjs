import {mkdirSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {startAttendanceDemo} from './attendance-demo.mjs';

const dir=new URL('../../.local/',import.meta.url);
mkdirSync(dir,{recursive:true});
let minutesAgo=0;
const server=await startAttendanceDemo(53381,()=>Date.now()-minutesAgo*60000,'site-equipment',
  fileURLToPath(new URL('sec036-drills.jsonl',dir)));
const origin='http://127.0.0.1:'+server.address().port;
const api=origin+'/api/preview/operations';
try {
  const {shiftId}=await (await fetch(api)).json();
  const logistics='logistics-A',guard='roster-A-0001';
  async function call(actor,command) {
    const response=await fetch(api+'/equipment/1',{method:command?'POST':'GET',
      headers:{origin,'Content-Type':'application/json','X-Demo-Actor':actor,'Idempotency-Key':randomUUID()},
      body:command?JSON.stringify({shiftId,org:'A',site:1,signed:true,...command}):undefined});
    if(!response.ok) throw new Error('Equipment fixture unavailable');
    return response.json();
  }
  // Only seed a pristine register. Never replay training actions over existing custody.
  if((await call(logistics)).rows.every(row=>row.version===0)) {
    minutesAgo=120;
    const issue=[logistics,{kind:'issue',guard}],accept=[guard,{kind:'accept'}];
    const handback=[guard,{kind:'return',condition:'Good'}];
    async function seed(serial,...steps) {
      for(const [version,[actor,command]] of steps.entries()) {
        minutesAgo-=8;
        await call(actor,{serial,version,...command});
      }
    }
    await seed('EQ-A-102',issue,accept);
    await seed('EQ-A-103',issue,accept,[guard,{kind:'loss',reason:'Missing at shift end'}]);
    await seed('EQ-A-104',issue,accept,handback,[logistics,{kind:'receive',condition:'Damaged'}]);
    await seed('EQ-A-105',issue,accept,handback);
  }
  console.log('Local equipment custody · '+origin+'/#equipment/1');
} catch(error) {
  server.close();
  throw error;
} finally {minutesAgo=0;}
