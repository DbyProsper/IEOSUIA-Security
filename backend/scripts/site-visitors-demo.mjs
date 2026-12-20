import {mkdirSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {startAttendanceDemo} from './attendance-demo.mjs';

const dir=new URL('../../.local/',import.meta.url);
mkdirSync(dir,{recursive:true});
let minutesAgo=0;
const server=await startAttendanceDemo(53380,()=>Date.now()-minutesAgo*60000,'site-visitors',
  fileURLToPath(new URL('sec035-drills.jsonl',dir)));
const origin='http://127.0.0.1:'+server.address().port;
const api=origin+'/api/preview/operations';
try {
  // Use the same commands as the page, only on the first run with an empty main gate.
  const {shiftId}=await (await fetch(api)).json();
  async function visit(command) {
    const response=await fetch(api+'/visitors/1-main',{method:command?'POST':'GET',
      headers:{origin,'Content-Type':'application/json','X-Demo-Actor':'guard-A','Idempotency-Key':randomUUID()},
      body:command?JSON.stringify({shiftId,org:'A',gateId:'1-main',...command}):undefined});
    if(!response.ok) throw new Error('Visitor fixture unavailable');
    return response.json();
  }
  if(!(await visit()).rows.length) {
    const expect=(alias,type,reason,vehicle,hours)=>visit({kind:'expect',alias,type,reason,vehicle,hours,consent:true});
    minutesAgo=130;
    await expect('Mika S','Visitor','Collection','On foot',1);
    minutesAgo=100;
    const {receipt:{id}}=await expect('Lee R','Contractor','Maintenance','Van · DEMO 02',1);
    minutesAgo=96;
    await visit({kind:'arrive',id,version:1});
    minutesAgo=95;
    await visit({kind:'verify',id,version:2,identityChecked:true});
    minutesAgo=94;
    await visit({kind:'admit',id,version:3,entryConfirmed:true});
    minutesAgo=0;
    await expect('Jamie K','Visitor','Meeting','On foot',8);
  }
  console.log('Local visitor register · '+origin+'/#visitors/1-main');
} catch(error) {
  server.close();
  throw error;
} finally {minutesAgo=0;}
