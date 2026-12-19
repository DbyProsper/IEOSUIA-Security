import {appendFileSync,readFileSync,statSync} from 'node:fs';
import {createHash} from 'node:crypto';

const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const limit=8*1024*1024;

// A new demo shift gets new alerts. Preserve earlier timelines as read-only evidence,
// never as current assignments or retry grants for a reused synthetic alert ID.
export function responseJournal(path,org,site) {
  const previous=new Map();
  let head=null,size=0,count=0,failed=false;
  try {
    const stat=statSync(path);
    if(!stat.isFile() || !stat.size || stat.size>limit) throw new Error();
    size=stat.size;
    const lines=readFileSync(path,'utf8').split('\n');
    if(lines.pop()!=='') throw new Error();
    for(const line of lines) {
      const {entry,hash}=JSON.parse(line);
      if(hash!==digest(entry) || entry.prev!==head || entry.seq!==count+1 ||
        entry.org!==org || entry.site!==site || !Number.isFinite(Date.parse(entry.at))) throw new Error();
      const {shiftId,alertId,reference,responder,actor,state,at}=entry;
      const key=shiftId+'/'+reference;
      const row=previous.get(key)??{shiftId,alertId,reference,responder,history:[]};
      if(row.responder!==responder || row.alertId!==alertId || (row.state??null)!==entry.from) throw new Error();
      row.state=state;
      row.history.push({state,actor,at,reference,responder});
      previous.delete(key);
      previous.set(key,row);
      count++;
      head=hash;
    }
  } catch(error) {
    if(error.code!=='ENOENT') throw new Error('Response history unavailable. Preserve the local drill journal for review.');
  }
  return {
    prior:[...previous.values()].reverse(),
    append(receipt) {
      if(failed) return false;
      try {
        const entry={...receipt,seq:count+1,prev:head};
        const hash=digest(entry),line=JSON.stringify({entry,hash})+'\n';
        const bytes=Buffer.byteLength(line);
        if(size+bytes>limit || (size && statSync(path).size!==size)) throw new Error();
        appendFileSync(path,line,{flag:size?'a':'wx',mode:0o600,flush:true});
        size+=bytes;
        head=hash;
        count++;
        return true;
      } catch {
        failed=true;
        return false;
      }
    }
  };
}
