import {randomUUID} from 'node:crypto';
import {startAttendanceDemo} from './attendance-demo.mjs';
import {startClientPreview} from './client-portal-preview.mjs';
import {siteClientExample} from './site-client-demo.mjs';

const operations=await startAttendanceDemo(53386,Date.now,'site-analytics');
const origin='http://127.0.0.1:'+operations.address().port;
try {
  const api=origin+'/api/preview/operations';
  const {shiftId}=await (await fetch(api)).json();
  const commandId=randomUUID();
  const result=await fetch(api+'/site-incidents',{method:'POST',
    headers:{origin,'Content-Type':'application/json','X-Demo-Actor':'operator-A','Idempotency-Key':commandId},
    body:JSON.stringify({shiftId,org:'A',site:1,commandId,op:'report',id:'',version:0,
      category:'Door alarm',severity:'Medium',note:'Check the latch on the north entrance.'})});
  if(!result.ok) throw new Error('Could not prepare the incident register');
  await startClientPreview(53387,{db:await siteClientExample()});
  console.log('Operations '+origin+'/#analytics and clients http://127.0.0.1:53387/');
} catch(error) {
  operations.close();
  throw error;
}
