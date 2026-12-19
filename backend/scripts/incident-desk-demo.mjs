import {startAttendanceDemo} from './attendance-demo.mjs';
import {randomUUID} from 'node:crypto';

const custody=process.argv.includes('--custody');
const server=await startAttendanceDemo(custody?53372:53371,Date.now,custody?'custody':'incidents');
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
if(custody) {
  for(const sample of ['quarantine','gate']) {
    const commandId=randomUUID();
    const result=await fetch(api+'/site-incidents/INC-1001/evidence',{method:'POST',
      headers:{origin,'Content-Type':'application/json','X-Demo-Actor':'supervisor-A','Idempotency-Key':commandId},
      body:JSON.stringify({shiftId,org:'A',site:1,commandId,op:'attach',version:1,file:'',fileVersion:0,sample})});
    if(!result.ok) { server.close();throw new Error('Unable to prepare demo evidence'); }
  }
}
console.log('Site incidents at '+origin+'/#incidents'+(custody?'/INC-1001/evidence':''));
