import {randomUUID} from 'node:crypto';
import {attendancePolicy} from './privacy-preview.mjs';

const policyState=({version,policy,duty,offset,consent,consentId,allowedAt})=>
  ({version,policy,duty,offset,consent,consentId,allowedAt});

// Both attendance and privacy can settle expiry, including during a read or denial.
// Run inside storage.run. Hold the response (especially disclosures) until commit.
export function privacyRegister(storage,groups,shift,clock) {
  if(!storage) return {wrap:handler=>handler};
  const writers=new Map();
  for(const g of groups) {
    const apply=({previous,state,decisions,command})=>{
      if(previous!==g.version || !decisions.length || decisions.at(-1).version!==state.version ||
         decisions.some(d=>d.site!==g.site || d.org!==g.org)) throw Error('Policy history mismatch');
      Object.assign(g,state);
      g.audit.push(...decisions);
      if(command) {
        const receipt=decisions.find(d=>d.op===command.op && !d.reason);
        if(!receipt || g.commands.has(command.id)) throw Error('Policy command mismatch');
        g.commands.set(command.id,{payload:command.payload,receipt});
      }
    };
    writers.set(g,storage.open(g.org,'company',apply,'privacy'));
    g.records=storage.liveSamples.get(g.org);
    if(g.records.length!==(g.audit.at(-1)?.after.count??0)) throw Error('Sample count mismatch');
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
