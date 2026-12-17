import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {startOperationsPreview} from './operations-preview.mjs';

const day=(m,i=1)=>m.sites[0].days[i];
const cmd=(m,op,values={},i=1)=>({org:m.org,shiftId:m.shiftId,site:m.sites[0].site,
  date:day(m,i).date,version:day(m,i).version,op,values});
const assign=(m,guard='A-0001',index=0,i=1)=>cmd(m,'assign',{guard,requirement:day(m,i).requirements[index].id},i);
const publish=(m,reason='Relief required')=>cmd(m,'publish',{reason});
async function fixture(t) {
  let now=Date.parse('2026-12-17T18:00:00Z');
  const server=await startOperationsPreview(0,undefined,()=>now);
  t.after(()=>new Promise(done=>server.close(done)));
  const origin='http://127.0.0.1:'+server.address().port;
  async function call(body=null,actor='ops-A',route='schedule',key=randomUUID()) {
    const res=await fetch(origin+'/api/preview/operations/'+route,{method:body?'POST':'GET',
      headers:{origin,'Content-Type':'application/json','X-Demo-Actor':actor,'Idempotency-Key':key},
      body:body?JSON.stringify(body):undefined});
    const data=await res.json();
    assert.equal(res.headers.get('cache-control'),'no-store');
    if(!res.ok && ['schedule','shift-swaps'].includes(route)) assert.deepEqual(Object.keys(data).sort(),['code','requestId']);
    return {status:res.status,...data};
  }
  const start=await call();
  async function template(slot,i=1,post=1,minimum=1) {
    const plan=(body)=>call(body,'ops-A','staffing');
    const m=await plan(),date=m.dates[i],s=m.sites[0];
    const base={shiftId:m.shiftId,site:s.site,org:m.org};
    const draft=await plan({...base,version:s.version,op:'save',values:{slot,skill:'Patrol',minimum,
      postId:s.posts[post].id,from:date,until:date,days:[0,1,2,3,4,5,6],replaces:null}});
    const d=draft.sites[0];
    const live=await plan({...base,version:d.version,op:'activate',values:{id:d.draft.id,
      acknowledged:d.preview.some(e=>e.gap>0)}});
    assert.equal(live.status,200);
    return call();
  }
  return {start,call,template,at:time=>{now=Date.parse(time);}};
}
export {fixture,day,cmd,assign,publish};
