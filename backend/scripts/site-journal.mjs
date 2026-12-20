import {appendFileSync,readFileSync,statSync} from 'node:fs';
import {createHash} from 'node:crypto';

// One local preview writer per site journal. These checks detect accidental damage.
// A file on the demo PC is not a production audit store.
const limit=4*1024*1024;
const digest=event=>createHash('sha256').update(JSON.stringify(event)).digest('hex');

export function journalTarget(base,suffix) {
  return typeof base==='string'?base+suffix:base;
}

export function siteJournal(path,org,site,apply,subject) {
  if(typeof path?.open==='function') return path.open(org,site,apply,subject);
  let size=0,seq=0,prev=null,failed=false;
  try {
    const file=statSync(path);
    if(!file.isFile() || !file.size || file.size>limit) throw new Error();
    size=file.size;
    const lines=readFileSync(path,'utf8').split('\n');
    if(lines.pop()!=='') throw new Error();
    for(const line of lines) {
      const {event,hash}=JSON.parse(line);
      if(hash!==digest(event) || event.prev!==prev || event.seq!==seq+1 ||
          event.org!==org || event.site!==site || !Number.isFinite(Date.parse(event.at))) throw new Error();
      apply(event);
      prev=hash;
      seq++;
    }
  } catch(error) {
    if(error.code!=='ENOENT') throw new Error('Preserve the site '+subject+' journal for review.');
  }
  return change=>{
    if(failed) return false;
    try {
      const event={...change,org,site,prev,seq:seq+1};
      const hash=digest(event),line=JSON.stringify({event,hash})+'\n';
      const bytes=Buffer.byteLength(line);
      if(size+bytes>limit || (size && statSync(path).size!==size)) throw new Error();
      appendFileSync(path,line,{flag:size?'a':'wx',mode:0o600,flush:true});
      size+=bytes;
      prev=hash;
      seq++;
    } catch {
      failed=true;
      return false;
    }
    apply(change);
    return true;
  };
}
