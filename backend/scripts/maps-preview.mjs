import {isDeepStrictEqual} from 'node:util';
import {createHmac,randomBytes,randomUUID,timingSafeEqual} from 'node:crypto';

// SEC-046 mock-v1. Local illustration coordinates in percentages, never latitude/longitude.
const provider='Demo Atlas';
const contract='mock-v1';
const limits={tiles:86400000,site:7*86400000,reading:120000,accuracy:50};
const samples=['current','outage','oldTiles','limited','timeout','poor','oldReading','nearExpiry','future','missing',
  'foreign','unsigned','duplicate','withdraw','restore','unconfigured','admitted'];
const keyPattern=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
// Independent synthetic readings keyed by site. Never derive a fix from a site pin.
const readings=[[34,42],[48,38],[62,34],[29,49],[54,42],[51,65]];

export function mapsExample(sites,now) {
  const actors=[
    {id:'operator-A',label:'Operator · A',role:'operator',org:'A',sites:[1,2,3,5]},
    {id:'supervisor-A',label:'Supervisor · A',role:'supervisor',org:'A',sites:[1,3]},
    {id:'operator-B',label:'Operator · B',role:'operator',org:'B',sites:[4,6]},
  ];
  const db={actors,rows:[],key:randomBytes(32),contract};
  sites.forEach(({name,area,x,y},i)=>{
    const id=i+1;
    const row={id,org:[4,6].includes(id)?'B':'A',name,area,x,y,version:1,consent:true,
      configured:true,cache:null,events:[],commands:new Map(),outcome:'READY',sequence:0};
    db.rows.push(row);
    row.outcome=simulate(db,row,'current',now);
  });
  return db;
}

function signature(db,body) {
  return createHmac('sha256',db.key).update(JSON.stringify(body)).digest();
}
function packet(db,row,sample,now) {
  const pair=readings[row.id-1];
  const body={id:randomUUID(),contract,provider,site:row.id,org:row.org,sequence:row.sequence+1,
    at:now,tilesAt:now-(sample==='oldTiles'?90000000:900000),
    geocode:{x:row.x,y:row.y,accuracy:8,at:now},
    reading:!pair || sample==='missing'?null:{x:pair[0],y:pair[1],accuracy:sample==='poor'?180:12,
      at:now-(sample==='oldReading'?600000:sample==='nearExpiry'?limits.reading-5000:sample==='future'?-60000:5000)}};
  return {body,mac:sample==='unsigned'?Buffer.alloc(32):signature(db,body)};
}
const validTime=(at,now)=>Number.isSafeInteger(at) && at>=0 && at<=now;
const point=p=>p && [p.x,p.y].every(n=>Number.isFinite(n) && n>=0 && n<=100) &&
  Number.isFinite(p.accuracy) && p.accuracy>0;

function trusted(db,row,entry,now) {
  const b=entry?.body;
  return b && b.org===row.org && b.site===row.id && b.provider===provider && b.contract===contract &&
    Buffer.isBuffer(entry.mac) && entry.mac.length===32 && timingSafeEqual(signature(db,b),entry.mac) &&
    validTime(b.at,now) && validTime(b.tilesAt,b.at) && point(b.geocode) &&
    validTime(b.geocode.at,b.at) && b.geocode.accuracy<=limits.accuracy;
}
function receive(db,row,entry,now) {
  if (!trusted(db,row,entry,now)) return 'REJECTED';
  const {id,sequence}=entry.body;
  if (id===row.lastId) return 'DUPLICATE';
  if (sequence!==row.sequence+1) return 'REJECTED';
  row.lastId=id;
  row.sequence=sequence;
  row.cache=entry;
  return 'READY';
}
function simulate(db,row,sample,now) {
  // A lookup cannot grant consent or configure a provider.
  if (['withdraw','restore','unconfigured','admitted'].includes(sample)) {
    row.cache=null;
    if (sample==='withdraw' || sample==='restore') row.consent=sample==='restore';
    else row.configured=sample==='admitted';
    return !row.configured?'NOT_CONFIGURED':row.consent?'ADMITTED':'NO_CONSENT';
  }
  if (!row.configured) return 'NOT_CONFIGURED';
  if (!row.consent) return 'NO_CONSENT';
  if (sample==='foreign') {
    // Exercise the cache guard with a signed, mismatched tenant fixture.
    row.cache=packet(db,{...row,org:'unrelated'},'current',now);
    return 'CACHE_REJECTED';
  }
  if (sample==='outage') return 'OFFLINE';
  if (sample==='limited') return 'RATE_LIMIT';
  if (sample==='timeout') return 'TIMEOUT';
  if (sample==='duplicate') return receive(db,row,row.cache,now);
  return receive(db,row,packet(db,row,sample,now),now);
}

export function project(db,row,now) {
  const empty={state:'DEGRADED',tiles:null,site:null,reading:null,fix:null,cached:false};
  if (!row.configured) return {...empty,state:'NOT_CONFIGURED',reason:'NOT_CONFIGURED'};
  if (!row.consent) return {...empty,reason:'NO_CONSENT'};
  if (!row.cache) return {...empty,state:row.outcome==='ADMITTED'?'ADMITTED':'DEGRADED',reason:row.outcome};
  const b=row.cache.body;
  if (!trusted(db,row,row.cache,now) || b.sequence!==row.sequence || b.id!==row.lastId) return {...empty,reason:'CACHE_REJECTED'};
  if (now-b.geocode.at>=limits.site) return {...empty,reason:'EXPIRED'};
  const stale=now-b.tilesAt>=limits.tiles;
  const cached=row.outcome!=='READY';
  const model={...empty,cached,site:b.geocode,tiles:{at:b.tilesAt,stale}};
  if (cached) return {...model,reason:row.outcome};
  const r=b.reading;
  if (point(r) && validTime(r.at,b.at)) model.reading={at:r.at,accuracy:r.accuracy};
  if (stale) return {...model,reason:'OLD_TILES'};
  if (!r) return {...model,reason:'MISSING'};
  if (r.at>b.at) return {...model,reason:'CLOCK_SKEW'};
  if (!model.reading || r.accuracy>limits.accuracy) return {...model,reason:'POOR'};
  if (now-r.at>=limits.reading) return {...model,reason:'OLD_READING'};
  return {...model,state:'ACTIVE',reason:'READY',fix:{x:r.x,y:r.y},
    visibleUntil:Math.min(r.at+limits.reading,b.tilesAt+limits.tiles,b.geocode.at+limits.site)};
}
const snapshot=({state,reason,cached,fix})=>({state,reason,cached,visible:!!fix});

function mapEvent(db,row,actor,sample,now,requestId) {
  const {id}=row;
  const before=snapshot(project(db,row,now));
  const outcome=simulate(db,row,sample,now);
  if (outcome!=='DUPLICATE') row.outcome=outcome;
  const event={requestId,org:row.org,id,actor:actor.id,by:actor.label,at:now,sample,outcome,
    version:++row.version,before,after:snapshot(project(db,row,now))};
  return event;
}

export function mapsPreview(shift,readForm,clock,db=mapsExample(shift.sites,clock()),storage) {
  // Replay fixture scenarios at their original times. No coordinates or signing keys in the log.
  const writers=new Map();
  if(storage) for(const org of ['A','B']) {
    writers.set(org,storage.open(org,'company',({kind,at,event,command,fingerprint,key})=>{
      if(kind==='seed') {
        if(!Number.isSafeInteger(Date.parse(at)) || db.rows.some(r=>r.org===org && r.version!==1))
          throw Error('Atlas seed mismatch');
        for(const row of db.rows.filter(r=>r.org===org)) {
          Object.assign(row,{sequence:0,lastId:null,cache:null});
          row.outcome=simulate(db,row,'current',Date.parse(at));
        }
        return;
      }
      const row=db.rows.find(r=>r.org===org && r.id===event.id);
      const actor=db.actors.find(a=>a.id===event.actor && a.org===org && a.sites.includes(event.id));
      const [shiftId,id,version,sample]=JSON.parse(fingerprint);
      const uuid=command.split('/').at(-1);
      const normalized=org+'/'+event.actor+'/'+uuid.toLowerCase();
      if(!row || !actor || !Number.isSafeInteger(at) || !samples.includes(sample) ||
         typeof shiftId!=='string' || id!==row.id || version!==row.version ||
         fingerprint!==JSON.stringify([shiftId,id,version,sample]) || !keyPattern.test(uuid) ||
         command!==org+'/'+actor.id+'/'+uuid || db.rows.some(r=>r.commands.has(normalized)))
        throw Error('Atlas history mismatch');
      const draft={...row};
      if(!isDeepStrictEqual(event,mapEvent(db,draft,actor,sample,at,key))) throw Error('Atlas receipt mismatch');
      Object.assign(row,draft);
      row.events.push(event);
      row.commands.set(normalized,{fingerprint,event});
    },'maps'));
  }
  shift.mapActors=db.actors.map(({id,label})=>({id,label}));
  return async (req,json)=>{
    const requestId=randomUUID();
    const fail=(status,code)=>json(status,{requestId,code});
    if (!['GET','POST'].includes(req.method)) return fail(405,'METHOD_UNAVAILABLE');
    const form=req.method==='POST'?await readForm(req,1536):null;
    if (form?.error) return fail(form.status,'INVALID_COMMAND');
    const actor=db.actors.find(a=>a.id===req.headers['x-demo-actor'] && !a.revoked);
    if (!['operator','supervisor'].includes(actor?.role)) return fail(403,'UNAVAILABLE');
    if (db.contract!==contract) return fail(503,'CONTRACT_UNAVAILABLE');
    const scope=db.rows.filter(r=>r.org===actor.org && actor.sites.includes(r.id));
    if (!scope.length) return fail(403,'UNAVAILABLE');
    const now=clock();
    const result=(receipt=null,replay=false)=>json(200,{requestId,actor:actor.id,shiftId:shift.shiftId,
      provider,contract,external:'BLOCKED_EXTERNAL',now,limits,samples,receipt,replay,
      sites:scope.map(r=>({id:r.id,name:r.name,area:r.area,version:r.version,consent:r.consent,
        ...project(db,r,now),events:r.events.slice().reverse()}))});
    if (!form) return result();
    const body=form.input,key=req.headers['idempotency-key'];
    if (!body || typeof body!=='object' || Array.isArray(body) || Object.keys(body).length!==4 ||
        !keyPattern.test(key??'') || !Number.isSafeInteger(body.id) || !Number.isSafeInteger(body.version) ||
        typeof body.shiftId!=='string' || !samples.includes(body.sample)) return fail(400,'INVALID_COMMAND');
    const {id,version,shiftId,sample}=body;
    let row=scope.find(r=>r.id===id);
    if (!row) return fail(403,'UNAVAILABLE');
    if (!storage && shiftId!==shift.shiftId) return fail(409,'REFRESH');
    const command=actor.org+'/'+actor.id+'/'+key.toLowerCase();
    const fingerprint=JSON.stringify([shiftId,id,version,sample]);
    const prior=db.rows.find(r=>r.commands.has(command))?.commands.get(command);
    if (prior) return prior.fingerprint===fingerprint?result(prior.event,true):fail(409,'KEY_CONFLICT');
    if (shiftId!==shift.shiftId || version!==row.version) return fail(409,'REFRESH');
    if (row.commands.size>=300) return fail(409,'PREVIEW_FULL');
    if(storage) row={...row};
    const event=mapEvent(db,row,actor,sample,now,requestId);
    if(storage) {
      const saved=await writers.get(actor.org)({key:requestId,at:now,command,fingerprint,event});
      return saved?result(event):fail(503,'STORAGE_UNAVAILABLE');
    }
    row.events.push(event);
    row.commands.set(command,{fingerprint,event});
    return result(event);
  };
}
