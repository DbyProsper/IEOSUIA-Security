import {startAttendanceDemo} from './attendance-demo.mjs';
import {randomUUID} from 'node:crypto';

const server=await startAttendanceDemo(53371,Date.now,'incidents');
const origin='http://127.0.0.1:'+server.address().port;
const api=origin+'/api/preview/operations';
const {shiftId}=await (await fetch(api)).json();
for(const [org,site,category,severity,note] of [
  ['A',1,'Door alarm','High','North entrance alarm sounded during the scheduled gate check. Verify the latch.'],
  ['A',1,'Equipment fault','Medium','The reception radio loses audio during a call. A spare is available.'],
  ['B',4,'Access query','Low','A visitor pass is missing a return time. Check the visitor register.']
]) {
  const commandId=randomUUID();
  const result=await fetch(api+'/site-incidents',{method:'POST',
    headers:{origin,'Content-Type':'application/json','X-Demo-Actor':'supervisor-'+org,'Idempotency-Key':commandId},
    body:JSON.stringify({shiftId,org,site,commandId,op:'report',id:'',version:0,category,severity,note})});
  if(!result.ok) { server.close(); throw new Error('Unable to prepare the site incident demo'); }
}
console.log('Site incidents at http://127.0.0.1:'+server.address().port+'/#incidents');
