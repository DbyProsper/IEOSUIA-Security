import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {startAttendanceDemo} from './attendance-demo.mjs';
import {createAppKey,appProof} from '../../web/public/operations/device-proof.js';

export async function fixture(t,org='A',mode=true,sosJournal,now=Date.UTC(2026,11,19,10)) {
  const server=await startAttendanceDemo(0,()=>now,mode,sosJournal);
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const origin='http://127.0.0.1:'+server.address().port,api=origin+'/api/preview/operations';
  const {shiftId,scanActors}=await (await fetch(api)).json();
  const guard='guard-'+org,supervisor='supervisor-'+org;
  const actor=scanActors.find(a=>a.id===guard),pair=await createAppKey();
  async function call(body=null,id=guard,route='checkpoint-scans',key=randomUUID(),signer=pair) {
    const proof=id===guard && signer?await appProof(shiftId,actor,body,key,signer,now):{};
    const res=await fetch(api+'/'+route,{method:body?'POST':'GET',headers:{origin,'Content-Type':'application/json',
      'X-Demo-Actor':id,'Idempotency-Key':key,...proof},body:body?JSON.stringify(body):undefined});
    const data=await res.json();
    if(!res.ok && ['checkpoint-scans','patrol-runs'].includes(route)) assert.deepEqual(Object.keys(data).sort(),['code','requestId']);
    return {...data,status:res.status};
  }
  const {site,device}=actor,base={shiftId,org,site};
  const initial=await call();
  assert.equal(initial.capture,undefined);
  const policy=await call(null,guard,'location-policy');
  await call({shiftId,site,version:policy.version,op:'allow'},guard,'location-policy');
  const m=await call(null,guard,'attendance');
  const clock=op=>call({...base,device,op,sample:'gate',at:now,consentId:m.policy.consentId,
    zoneVersion:m.samples[0].zoneVersion,assignment:m.assignment.id,number:m.assignment.number},guard,'attendance');
  assert.equal((await clock('in')).receipt.status,'Accepted');
  const start=await call();
  if(mode===true) assert.ok(start.capture,start.code);
  const scan=(s=start,sample='current',method='QR')=>({...s.capture,at:now,method,sample});
  return {api,base,call,supervisor,guard,clock,scan,start,server,advance:ms=>{now+=ms;}};
}
