import { randomUUID } from 'node:crypto';
import { startOperationsPreview } from './operations-preview.mjs';

const temporary=process.argv.includes('--temporary');
let minutesAgo=120;
const server=await startOperationsPreview(temporary?0:53329,undefined,()=>Date.now()-minutesAgo*60000);
const origin='http://127.0.0.1:'+server.address().port;
const api=origin+'/api/preview/operations';
try {
  const {shiftId}=await (await fetch(api)).json();
  async function post(kind,fields) {
    const res=await fetch(api+'/visitors/4-main',{method:'POST',headers:{
      origin,'Content-Type':'application/json','X-Demo-Actor':'guard-01','Idempotency-Key':randomUUID()},
      body:JSON.stringify({kind,shiftId,...fields})});
    if (!res.ok) throw new Error('Visitor example failed at '+kind);
    return (await res.json()).receipt.id;
  }
  const expect=(alias,type,reason,vehicle,hours)=>post('expect',{alias,type,reason,vehicle,hours,consent:true});
  await expect('Mika S','Visitor','Collection','On foot',1);
  minutesAgo=100;
  const id=await expect('Lee R','Contractor','Maintenance','Van · DEMO 02',1);
  minutesAgo=98;
  await post('arrive',{id,version:1});
  minutesAgo=97;
  await post('verify',{id,version:2,identityChecked:true});
  minutesAgo=96;
  await post('admit',{id,version:3,entryConfirmed:true});
  minutesAgo=25;
  const arrived=await expect('Alex B','Contractor','Delivery','Truck · DEMO 03',4);
  minutesAgo=8;
  await post('arrive',{id:arrived,version:1});
  minutesAgo=0;
  await expect('Jamie K','Visitor','Meeting','On foot',4);
  console.log(origin+'/#visitors');
  if (temporary) setTimeout(()=>{server.emit('preview-stop');server.close();},600000).unref();
} catch(error) {
  server.close();
  throw error;
}
