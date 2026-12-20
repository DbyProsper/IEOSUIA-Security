// SEC-050. Each drill gets disposable fixtures. No transport, shared shift or external storage.
import {createHash,randomUUID} from 'node:crypto';
import {analyticsPreview,operationsArchive,operationsScope,reportPath} from './analytics-preview.mjs';
import {portalExample} from './client-portal-preview.mjs';
import {offlineExample,offlinePreview} from './offline-preview.mjs';
import {appProof,createAppKey} from '../../web/public/operations/device-proof.js';
import {notificationsPreview} from './notifications-preview.mjs';

export const checksum=text=>createHash('sha256').update(text).digest('hex');
const elapsed=start=>Number((performance.now()-start).toFixed(3));
const read=async req=>({input:req.input});
async function invoke(handler,actor,input,key=randomUUID(),proof={}) {
  let result;
  await handler({method:input?'POST':'GET',headers:{...proof,'x-demo-actor':actor,'idempotency-key':key},input},
    (status,body)=>{result={status,...body};});
  return result;
}
function reports(org) {
  const archive=operationsArchive(portalExample());
  const handler=analyticsPreview(id=>operationsScope(archive,id));
  const actor=org==='A'?'owner-a':'owner-b',site=org==='A'?1:4,other=org==='A'?4:1;
  function query(id=actor,target=site,path='',options={}) {
    let result;
    const params=new URLSearchParams({site:target,from:'2026-12-07',to:'2026-12-13',...options});
    handler({method:'GET',url:reportPath+path+'?'+params,headers:{'x-demo-actor':id}},
      (status,body)=>{result={status,...body};});
    return result;
  }
  return {query,archive,actor,site,other};
}
function isolation(org) {
  const {query,archive,actor,other}=reports(org);
  const own=query();
  const refused=[query(actor,other),query(actor,other,'/export',{snapshot:own.snapshot}),
    query(actor,other,'/rows',{snapshot:own.snapshot,metric:'coverage',period:'selected'})];
  archive.actors.get(actor).revoked=true;
  refused.push(query());
  const denied=refused.filter(r=>r.status===403 && r.code==='REPORT_UNAVAILABLE' &&
    Object.keys(r).every(k=>['status','requestId','code'].includes(k))).length;
  return {ok:own.status===200 && own.records>0 && denied===4,
    summary:denied+' / 4 denied',detail:'Own report HTTP '+own.status+'. Checked foreign totals, export, source rows and a revoked profile.'};
}
async function load(org) {
  const {query}=reports(org);
  const timings=[];
  // A bounded local work list accepts only eight reports per burst.
  const queue=[],limit=8;
  let shed=0,completed=0;
  for (let batch=0;batch<3;batch++) {
    for (let i=0;i<12;i++) {
      if (queue.length===limit) shed++;
      else queue.push(query);
    }
    while (queue.length) {
      const start=performance.now();
      const result=queue.shift()();
      timings.push(elapsed(start));
      if (result.status===200 && result.records>0) completed++;
    }
    await new Promise(resolve=>setImmediate(resolve));
  }
  timings.sort((a,b)=>a-b);
  return {ok:completed===24 && shed===12 && queue.length===0,
    summary:'p95 '+timings[Math.ceil(.95*timings.length)-1]+' ms',
    detail:'3 bursts of 12 reports · '+completed+' completed · '+shed+' shed at the demo queue limit of 8. Measured handler time only. No signed latency target.'};
}
async function offline(org,mode,damaged) {
  const now=Date.now(),clock=()=>now;
  const shift={shiftId:randomUUID()};
  const group=offlineExample(now).find(g=>g.org===org);
  const primary=offlinePreview(shift,read,clock,[group]);
  const context={shiftId:shift.shiftId,site:group.site,device:group.device};
  const input={...context,op:'sync',event:{id:randomUUID(),kind:'incident',at:now,seq:1}};
  const key=randomUUID();
  const pair=await createAppKey(),actor=shift.offlineActors.find(a=>a.id===group.owner);
  const signed=async(handler,body,commandKey=key)=>invoke(handler,actor.id,body,commandKey,
    await appProof(shift.shiftId,actor,body,commandKey,pair,now));
  const initial=await signed(primary,input);
  if (initial.receipt?.after!=='APPLIED') throw new Error('Seed failed');
  const restore=mode==='restore';
  let decision;
  if (restore) {
    const event={id:randomUUID(),kind:'clock',at:now,seq:2};
    const conflict=await signed(primary,{...context,op:'sync',event},event.id);
    if (conflict.receipt?.after!=='CONFLICT') throw new Error('Conflict missing');
    decision=await invoke(primary,'supervisor-'+org,{...context,op:'resolve',target:event.id,
      decision:'retain',version:group.version});
    if (decision.receipt?.after!=='RETAINED') throw new Error('Review missing');
  }
  const snapshot=JSON.stringify({rows:group.rows,version:group.version,commands:[...group.commands]});
  const digest=checksum(snapshot);
  if (restore) {
    const revocation=await invoke(primary,'supervisor-'+org,{...context,op:'revoke',version:group.version});
    if (!revocation.revocation) throw new Error('Revocation failed');
  }
  const start=performance.now();
  const copy=damaged?snapshot.slice(0,-1):snapshot;
  if (checksum(copy)!==digest) return {ok:false,summary:'Restore blocked',
    detail:'Damaged demo copy. Checksum mismatch stopped the restore before import. Repeat with an intact snapshot.'};
  const parsed=JSON.parse(copy);
  // Recover event data only. Rebind access from the current authority after the snapshot.
  const recovered={...structuredClone(group),rows:parsed.rows,commands:new Map(parsed.commands),
    version:Math.max(group.version,parsed.version)};
  const standby=offlinePreview({shiftId:shift.shiftId},read,clock,[recovered]);
  const replay=await signed(standby,input);
  const visible=await signed(standby,null);
  const audit=await invoke(standby,'supervisor-'+org);
  const intact=audit.rows?.length===(restore?2:1) && JSON.stringify(audit.rows)===JSON.stringify(group.rows);
  if (restore) {
    const denied=replay.status===403 && replay.code==='DEVICE_REVOKED' &&
      visible.blocked==='REVOKED' && visible.rows?.length===0 && visible.delivery===null;
    const preserved=intact && audit.rows[1].review?.requestId===decision.receipt.requestId &&
      audit.delivery?.through===2 && audit.delivery.applied===1 && audit.delivery.retained===1 && audit.delivery.open===0;
    return {ok:preserved && denied,summary:preserved?'2 / 2 recovered':'Recovery incomplete',
      detail:'SHA-256 matched. '+(preserved?'One applied event and one evidence-only decision preserved. ':'Review mismatch. ')+
        'Revoked device access '+(denied?'blocked':'check failed')+
        '. In-memory restore and readback took '+elapsed(start)+' ms. No database recovery targets assessed.'};
  }
  const same=replay.status===200 && replay.replay && replay.receipt?.requestId===initial.requestId &&
    visible.status===200 && visible.rows?.length===1 && !visible.blocked;
  return {ok:intact && same,summary:audit.rows.length+' event after replay',
    detail:'Lost response simulated. Standby handler '+(same?'returned the original receipt':'could not confirm the receipt')+
      '. Separate in-memory copy, same process.'};
}
async function outage(org) {
  const shift={shiftId:randomUUID(),sites:Array.from({length:4},()=>({name:'Test site'}))};
  const provider=notificationsPreview(shift,read,Date.now);
  const actor='admin-'+org.toLowerCase();
  const before=await invoke(provider,actor);
  const failed=await invoke(provider,actor,{op:'send',id:org+'-shift',version:1,shiftId:shift.shiftId,
    recipient:before.recipients[0].id,channel:'push',outcome:'outage'});
  const recovered=await invoke(provider,actor,{op:'retry',id:failed.receipt.id,version:failed.receipt.version,
    shiftId:shift.shiftId,outcome:'normal'});
  const ok=failed.receipt.state==='FAILED' && failed.quota===before.quota &&
    recovered.receipt.state==='SENT' && recovered.quota===before.quota-1 &&
    recovered.history.length===1 && recovered.history[0].attempts===2 && recovered.receipt.id===failed.receipt.id;
  return {ok,summary:ok?'1 job · 2 attempts':'Retry mismatch',
    detail:'Mock push provider. Checked failure without quota use and one retry on the same job. No message left this process.'};
}
export async function runDrills(org,scenario) {
  const results=[];
  for (const [id,run] of Object.entries({isolation,load,restore:o=>offline(o,'restore',scenario==='damaged'),
    failover:o=>offline(o,'failover',false),outage})) {
    const start=performance.now();
    let result;
    try {result=await run(org);}
    catch {result={ok:false,summary:'Check interrupted',detail:'No verifiable result. Review the fixture and repeat the drill.'};}
    results.push({id,...result,durationMs:elapsed(start)});
  }
  return results;
}
