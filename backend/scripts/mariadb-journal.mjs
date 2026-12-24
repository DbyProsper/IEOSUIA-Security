import {createHash,randomUUID} from 'node:crypto';
import mariadb from 'mariadb';
import {customerExample} from './customers-preview.mjs';
import {streamCount} from './mariadb-streams.mjs';

const limit=4*1024*1024;
const hash=s=>createHash('sha256').update(s).digest('hex');
const scopeKey=({org,module_id,scope_id})=>[org,module_id,scope_id].join('/');
const utc=at=>new Date(at).toISOString().slice(0,23).replace('T',' ');
const fields=event=>{
  const receipt=event.event??event.receipt??event;
  return [event.key,receipt.actor,receipt.requestId,utc(event.at)];
};
function requireValid(ok) {
  if(!ok) throw new Error('MariaDB preview state mismatch');
}

export async function connectPreview(mode,password,socketPath) {
  requireValid(['check','dell'].includes(mode) && /^[0-9A-F]{64}$/.test(password));
  return mariadb.createConnection({...(socketPath?{socketPath}:{host:'127.0.0.1',port:53406}),database:'sec_preview_'+mode,
    user:'sec_'+mode,password,dateStrings:true,timezone:'+00:00',connectTimeout:3000,
    socketTimeout:0,queryTimeout:5000,allowLocalInfile:false,trace:false});
}

// The existing preview projects several related registers in memory. Keep one
// writer per database and serialize version checks through commit and publish.
export async function openJournal(mode,password,socketPath) {
  const db=await connectPreview(mode,password,socketPath);
  const streams=new Map(),liveSamples=new Map();
  let failed=false,tail=Promise.resolve(),pending=0;
  db.on('error',()=>{ failed=true; });
  const heads='SELECT org,module_id,scope_id,version,digest FROM preview_streams';
  const where=' WHERE org=? AND module_id=? AND scope_id=?';
  async function checkHeads() {
    requireValid(!failed);
    const rows=await db.query('SELECT org,module_id,scope_id,version,digest,IS_USED_LOCK(DATABASE())=CONNECTION_ID() owned FROM preview_streams');
    requireValid(rows.length===streams.size && rows.every(row=>{
      const s=streams.get(scopeKey(row));
      return row.owned===1 && s && row.version===s.version && row.digest===s.digest;
    }));
  }
  function prepare(s,change,apply,samples) {
    requireValid(!failed);
    const event={...change,org:s.org,site:s.site,module:s.module,prev:s.digest,seq:s.version+1};
    const privacy=s.module==='privacy';
    const current=privacy?JSON.stringify(samples):null;
    if(privacy) {
      requireValid(Array.isArray(samples) && samples.length<=100);
      event.samplesDigest=hash(current);
    }
    const payload=JSON.stringify(event),digest=hash(payload);
    const size=s.size+Buffer.byteLength(payload);
    if(size>limit) return false;
    const scope=[s.org,s.module,String(s.site)];
    return {s,change,async insert(){
      const updated=await db.query('UPDATE preview_streams SET version=version+1,digest=?'+where+
        ' AND version=? AND digest <=> ? AND IS_USED_LOCK(DATABASE())=CONNECTION_ID()',
        [digest,...scope,s.version,s.digest]);
      requireValid(updated.affectedRows===1);
      await db.query('INSERT INTO preview_events (org,module_id,scope_id,seq,digest,command_id,actor_id,request_id,event_utc,payload) VALUES (?,?,?,?,?,?,?,?,?,?)',
        [...scope,event.seq,digest,...fields(event),payload]);
      if(privacy) {
        await db.query('DELETE FROM preview_location_samples WHERE org=?',[s.org]);
        if(samples.length) await db.query('INSERT INTO preview_location_samples(org,samples) VALUES (?,?)',[s.org,current]);
      }
    },publish(){
      s.version=event.seq;
      s.digest=digest;
      s.size=size;
      apply(event);
    }};
  }
  // A duty sample, its retention audit and the attendance decision share a commit.
  async function append(s,change,apply,samples,clockEntry) {
    const primary=prepare(s,change,apply,samples);
    if(!primary) return false;
    if(clockEntry) requireValid(s.module==='privacy' && clockEntry.s.module==='attendance' &&
      s.org===clockEntry.s.org && change.requestId===clockEntry.change.requestId &&
      change.actor===clockEntry.change.actor);
    try {
      await db.beginTransaction();
      await primary.insert();
      if(clockEntry) await clockEntry.insert();
      await db.commit();
      primary.publish();
      if(clockEntry) clockEntry.publish();
      return true;
    } catch {
      failed=true;
      await db.rollback().catch(()=>{});
      if(s.module==='response') throw new Error('Response save unconfirmed');
      return false;
    }
  }
  try {
    const [lease]=await db.query('SELECT GET_LOCK(DATABASE(),0) acquired');
    requireValid(lease.acquired===1);
    const rows=await db.query(heads);
    requireValid(rows.length===streamCount);
    for(const {org,module_id:module,scope_id:id,version,digest} of rows) {
      const site=/^\d+$/.test(id)?Number(id):id;
      const s={org,module,site,version:0,digest:null,size:0,events:[]};
      streams.set([org,module,site].join('/'),s);
      const args=[org,module,id];
      const [stats]=await db.query('SELECT COUNT(*) n,COALESCE(SUM(OCTET_LENGTH(payload)),0) bytes FROM preview_events'+where,args);
      requireValid(Number(stats.n)===version && Number(stats.bytes)<=limit);
      const history=await db.query('SELECT * FROM preview_events'+where+' ORDER BY seq',args);
      for(const row of history) {
        const e=JSON.parse(row.payload);
        requireValid(e.org===org && e.site===site && e.module===module && e.prev===s.digest &&
          e.seq===s.version+1 && e.seq===row.seq && hash(row.payload)===row.digest &&
          fields(e).every((v,i)=>v===[row.command_id,row.actor_id,row.request_id,row.event_utc][i]));
        s.version=e.seq;
        s.digest=row.digest;
        s.size+=Buffer.byteLength(row.payload);
        s.events.push(e);
      }
      requireValid(version===s.version && digest===s.digest);
      if(module==='privacy') {
        const [row]=await db.query('SELECT samples FROM preview_location_samples WHERE org=?',[org]);
        const data=row?.samples??'[]';
        requireValid(version?hash(data)===s.events.at(-1).samplesDigest:!row);
        const records=JSON.parse(data);
        requireValid(Array.isArray(records) && records.length<=100);
        liveSamples.set(org,records);
      }
    }
    await checkHeads();
    for(const s of streams.values()) if(['vehicle','maps','offline','customers'].includes(s.module) && !s.version) {
      requireValid(await append(s,{kind:'seed',at:new Date().toISOString(),key:randomUUID(),
        actor:'fixture',requestId:randomUUID(),
        rows:s.module==='customers'?customerExample().find(g=>g.org===s.org).rows:undefined},e=>s.events.push(e)));
    }
  } catch(error) {
    await db.end();
    throw error;
  }
  // socketTimeout would also terminate a healthy connection between clicks.
  const heartbeat=setInterval(()=>{
    if(!pending && !failed) db.ping().catch(()=>{ failed=true; });
  },60000).unref();
  return {
    liveSamples,
    validateBindings() {
      // Inspections use the three staffed sites. The other two site
      // registers cover all six fixture sites, including unstaffed sites.
      for(const s of streams.values()) {
        const unstaffed=s.module==='inspections' && [3,5,6].includes(s.site);
        requireValid(unstaffed ? s.events?.length===0 : s.events===null);
      }
    },
    async openSeeded(org,module,initial,apply) {
      let seeded=false;
      const write=this.open(org,'company',event=>{
        requireValid((event.kind==='seed')===!seeded);
        apply(event);
        seeded=true;
      },module);
      if(!seeded) requireValid(await write({kind:'seed',actor:'fixture',key:randomUUID(),
        requestId:randomUUID(),at:Date.now(),initial:structuredClone(initial)}));
      return write;
    },
    open(org,site,apply,module) {
      const s=streams.get([org,module,site].join('/'));
      requireValid(s && s.events && s.site===site);
      for(const e of s.events) apply(e);
      s.events=null;
      const write=(change,samples,clockEntry)=>append(s,change,apply,samples,clockEntry);
      if(module==='attendance') write.prepareClock=change=>prepare(s,change,apply);
      return write;
    },
    run(request,json,handle) {
      const unavailable=()=>json(503,{requestId:randomUUID(),code:'STORAGE_UNAVAILABLE',
        error:'Database unavailable. Restart the preview and check the register.'});
      if(pending>=32 || failed) return unavailable();
      pending++;
      request?.setTimeout(10000,()=>request.destroy());
      tail=tail.then(async()=>{
        if(request?.socket.destroyed) return;
        try {
          await checkHeads();
          await handle();
        } catch {
          failed=true;
          unavailable();
        }
      }).finally(()=>{pending--;});
      return tail;
    },
    async close() {
      clearInterval(heartbeat);
      await tail;
      // Wait for the server to release our writer lock before a rapid restart.
      // A lost connection already releases its session locks.
      const healthy=!failed;
      failed=true;
      try {
        if(healthy) await db.query('SELECT RELEASE_LOCK(DATABASE())');
      } finally {
        await db.end();
      }
    }
  };
}
