import {createHash,randomUUID} from 'node:crypto';

// A historical report never confers permission. Only reuse it after the
// current authorised projection matches, including actor, filters and grants.
export function reportSnapshots(storage,module,validate) {
  if(!storage) return;
  const indexes=new Map();
  for(const org of ['A','B']) {
    const rows=new Map();
    const digest=(actor,data)=>createHash('sha256').update(JSON.stringify([org,module,actor,data])).digest('hex');
    const write=storage.open(org,'company',e=>{
      if(!e.actor || e.data.org!==org || e.hash!==digest(e.actor,e.data) || rows.has(e.hash))
        throw new Error('Invalid report snapshot');
      validate?.(e.data);
      rows.set(e.hash,e);
    },module);
    indexes.set(org,{rows,digest,write});
  }
  return async (actor,data,requestId,expectedId)=>{
    const {rows,digest,write}=indexes.get(data.org);
    const hash=digest(actor,data),reused=rows.has(hash);
    // A detail read may only refer to an existing, still identical projection.
    if(expectedId!==undefined && rows.get(hash)?.requestId!==expectedId) return;
    if(!reused && !await write({hash,actor,data,key:randomUUID(),requestId,at:new Date().toISOString()}))
      throw new Error('Report storage unavailable');
    const saved=rows.get(hash);
    return {data:saved.data,record:{id:saved.requestId,at:saved.at,reused}};
  };
}
