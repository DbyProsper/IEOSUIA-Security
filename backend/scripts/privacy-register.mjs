import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {attendancePolicy,permissions} from './privacy-preview.mjs';

const policyState=({version,policy,duty,offset,consent,consentId,allowedAt})=>
  ({version,policy,duty,offset,consent,consentId,allowedAt});

const day=86400000;
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
function checkHistory(g,{previous,state,decisions,command,actor,requestId,at}) {
  const fail=()=>{throw Error('Policy history mismatch');};
  if(previous!==g.version || !decisions.length || decisions.at(-1).actor!==actor ||
     decisions.at(-1).at!==at || !uuid.test(requestId)) fail();
  let version=previous,offset=g.offset,consentId=g.consentId,allowedAt=g.allowedAt;
  let duty=g.audit.length?{...g.duty}:{number:1,end:decisions[0].before.end,start:decisions[0].before.end-8*3600000};
  let snapshot=g.audit.at(-1)?.after??{duty:1,end:duty.end,consent:'pending',policy:g.policy,count:0};
  let result;
  for(const d of decisions) {
    if(d.site!==g.site || d.org!==g.org || d.requestId!==requestId || !Number.isSafeInteger(d.at) ||
       !isDeepStrictEqual(d.before,snapshot)) fail();
    const next={...snapshot},active=d.at>=duty.start && d.at<duty.end;
    const member=g.actors.find(a=>a.id===d.actor);
    if(!d.reason) {
      if(['expireDuty','purge'].includes(d.op)) {
        if(d.actor!=='system') fail();
      } else if(d.op!=='attendance') {
        if(!member || !permissions[member.role].includes(d.op) || result || command?.op!==d.op) fail();
        const [op,shiftId,site,v,...extra]=JSON.parse(command.payload);
        const key=command.id.split('/').at(-1);
        const id=[g.org,d.actor,op,key.toLowerCase()].join('/');
        if(op!==d.op || shiftId!==d.shiftId || site!==g.site || v!==version || !uuid.test(key) ||
           command.id!==[g.org,d.actor,op,key].join('/') || g.commands.has(id)) fail();
        if(op==='policy' && (!([1,7].includes(extra[0])) || typeof extra[1]!=='boolean' ||
           extra[0]!==d.after.policy.days || extra[1]!==d.after.policy.exports)) fail();
        if(op==='export' && (extra[0]!=='duty-compliance' || !snapshot.policy.exports)) fail();
        result={id,payload:command.payload,receipt:d};
      }
      if(!['dsar','export'].includes(d.op)) version++;
      switch(d.op) {
        case 'allow': case 'decline': case 'withdraw':
          if(!active || (d.op==='withdraw')!==(next.consent==='allowed')) fail();
          next.consent={allow:'allowed',decline:'declined',withdraw:'withdrawn'}[d.op];
          consentId=d.op==='allow'?requestId:null;
          allowedAt=d.op==='allow'?d.at-offset:null;
          break;
        case 'sample': case 'attendance':
          if(!active || next.consent!=='allowed' || next.count>=100) fail();
          next.count++;
          break;
        case 'policy':
          next.policy={...d.after.policy,revision:snapshot.policy.revision+1};
          if(active) next.consent='pending';
          break;
        case 'advance': offset+=day; break;
        case 'expireDuty':
          if(d.at<duty.end) fail();
          next.consent='ended';
          break;
        case 'end':
          if(!active) fail();
          duty.end=next.end=d.at;
          next.consent='ended';
          break;
        case 'assign':
          if(active) fail();
          duty={number:++next.duty,start:d.at,end:d.at+8*3600000};
          next.end=duty.end;
          next.consent='pending';
          break;
        case 'purge':
          if(!Number.isSafeInteger(d.after.count) || d.after.count<0 || d.after.count>=next.count) fail();
          next.count=d.after.count;
          break;
        case 'dsar': case 'export':
          if(d.purpose!==(d.op==='dsar'?'subject-access':'duty-compliance') ||
             !Number.isSafeInteger(d.disclosed) || d.disclosed<0 || d.disclosed>next.count) fail();
          break;
        default: fail();
      }
    }
    if(d.version!==version || !isDeepStrictEqual(d.after,next)) fail();
    snapshot=next;
  }
  const expected={version,policy:snapshot.policy,duty,offset,consent:snapshot.consent,consentId,allowedAt};
  if(!!command!==!!result || !isDeepStrictEqual(JSON.parse(JSON.stringify(state)),JSON.parse(JSON.stringify(expected)))) fail();
  return result;
}

// Both attendance and privacy can settle expiry, including during a read or denial.
// Run inside storage.run. Hold the response (especially disclosures) until commit.
export function privacyRegister(storage,groups,shift,clock) {
  if(!storage) return {wrap:handler=>handler};
  const writers=new Map();
  for(const g of groups) {
    const apply=row=>{
      const saved=checkHistory(g,row);
      Object.assign(g,row.state);
      g.audit.push(...row.decisions);
      if(saved) g.commands.set(saved.id,{payload:saved.payload,receipt:saved.receipt});
    };
    writers.set(g,storage.open(g.org,'company',apply,'privacy'));
    g.records=storage.liveSamples.get(g.org);
    if(g.records.length!==(g.audit.at(-1)?.after.count??0)) throw Error('Sample count mismatch');
    for(const r of g.records) {
      if(!uuid.test(r.id) || !Number.isSafeInteger(r.sourceAt) || !Number.isSafeInteger(r.expires) ||
         r.expires<=r.sourceAt || r.expires>r.sourceAt+g.policy.days*day ||
         (r.exportable && !g.policy.exports)) throw Error('Sample policy mismatch');
    }
    storage.liveSamples.delete(g.org);
  }
  async function stage(work) {
    const originals=groups.slice();
    const drafts=groups.map(g=>({...g,policy:{...g.policy},duty:{...g.duty},
      records:structuredClone(g.records),audit:g.audit.slice(),commands:new Map(g.commands)}));
    groups.splice(0,groups.length,...drafts);
    try {
      await work();
    } finally {
      groups.splice(0,groups.length,...originals);
    }
    for(const [i,g] of groups.entries()) {
      const draft=drafts[i],decisions=draft.audit.slice(g.audit.length);
      if(!decisions.length) continue;
      let command;
      if(draft.commands.size!==g.commands.size) {
        const [id,{payload,receipt}]=Array.from(draft.commands).at(-1);
        command={id,payload,op:receipt.op};
      }
      const {actor,requestId,at}=decisions.at(-1);
      const saved=await writers.get(g)({key:randomUUID(),actor,requestId,at,
        previous:g.version,state:policyState(draft),decisions,command},draft.records,draft.clockEntry);
      if(!saved) throw Error('Policy write unavailable');
      g.records=draft.records;
    }
  }
  let busy=false;
  return {
    wrap:handler=>async(req,json)=>{
      let response;
      await stage(()=>handler(req,(...args)=>{ response=args; }));
      return json(...response);
    },
    tick() {
      if(busy || !groups.some(g=>g.records.some(r=>r.expires<=clock()+g.offset))) return;
      busy=true;
      storage.run(null,()=>{},()=>stage(()=>{
        for(const g of groups) attendancePolicy(g,clock(),
          {shiftId:shift.shiftId,org:g.org,site:g.site},null,randomUUID());
      })).finally(()=>{busy=false;});
    }
  };
}
