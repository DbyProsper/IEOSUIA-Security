// SEC-005. Synthetic companies shared with the internal analytics and subscription previews.
import {randomUUID} from 'node:crypto';
import {isFeatureEnabled} from '../src/platform/settings/feature-flags.ts';

const knownFlags=new Set(['csv','notices']);
const fields=['heading','target','notices','csv','limit'];
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const exact=(obj,keys)=>obj && typeof obj==='object' && !Array.isArray(obj) &&
  Object.keys(obj).length===keys.length && keys.every(k=>Object.hasOwn(obj,k));
const bounded=(v,max)=>Number.isInteger(v) && v>=1 && v<=max;

export function settingsExample() {
  return ['A','B'].map((org,i)=>({
    org,analyticsId:i+1,version:1,log:[],commands:new Map(),
    // Preserve SEC-041's existing internal CSV grant explicitly for each fixture.
    values:{heading:'Company '+org,target:95,notices:false,csv:true,limit:2000},
    actors:['company_owner','company_admin'].map(role=>({id:'settings-'+org+'-'+role,org,role,
      label:(role==='company_owner'?'Company owner':'Company admin')+' · '+org}))
  }));
}

function flags(g) {
  const settings={knownFlags,overridesByOrganization:new Map([[g.org,new Map(
    [...knownFlags].map(key=>[key,g.values[key]]))]])};
  const enabled=key=>isFeatureEnabled(settings,g.org,key);
  return {csv:enabled('csv'),notices:enabled('notices'),tracking:enabled('tracking'),
    dispatch:enabled('dispatch'),externalMessaging:enabled('externalMessaging')};
}

export function settingsPreview(shift,readForm,planFor,groups=settingsExample(),storage) {
  const writers=new Map();
  function publish(g,{key,payload,receipt}) {
    if(receipt.org!==g.org || receipt.version!==g.version+1 ||
       !fields.every(k=>receipt.before[k]===g.values[k])) throw Error('Invalid settings history');
    g.log.push(receipt);
    g.commands.set(key,{payload,receipt});
    g.version=receipt.version;
    g.values=receipt.after;
  }
  if(storage) for(const g of groups)
    writers.set(g,storage.open(g.org,'company',change=>publish(g,change),'settings'));
  shift.settingsActors=groups.flatMap(g=>g.actors.map(({id,label,org})=>({id,label,org})));
  function reportScope(scope) {
    const g=groups.find(entry=>entry.analyticsId===scope?.org);
    if (!g) return;
    const {heading,target,limit}=g.values;
    const {csv,notices}=flags(g);
    return {...scope,canExport:scope.canExport && csv,exportLimit:limit,
      policy:{heading,version:g.version,target,notices,csv}};
  }
  async function handle(req,json) {
    const requestId=randomUUID();
    const fail=(status,code)=>json(status,{code,requestId});
    const denied=()=>fail(403,'UNAVAILABLE'),invalid=()=>fail(400,'INVALID_SETTINGS');
    if (!['GET','POST'].includes(req.method)) return fail(405,'METHOD_UNAVAILABLE');
    const form=req.method==='POST'?await readForm(req):null;
    if (form?.error) return fail(form.status,'INVALID_SETTINGS');
    const id=req.headers['x-demo-actor'];
    const g=groups.find(entry=>entry.actors.some(a=>a.id===id));
    const actor=g?.actors.find(a=>a.id===id);
    if (!actor || actor.revoked || actor.org!==g.org || !['company_admin','company_owner'].includes(actor.role)) return denied();
    const owner=actor.role==='company_owner';
    const result=(receipt=null,replay=false)=>json(200,{actor:id,org:g.org,shiftId:shift.shiftId,
      owner,version:g.version,values:g.values,flags:flags(g),history:g.log.slice().reverse(),
      plan:owner?planFor(g.org):null,requestId,receipt,replay});
    if (!form) return result();
    const b=form.input,key=req.headers['idempotency-key'];
    if (!exact(b,['org','shiftId','version','values']) || !Number.isSafeInteger(b.version) ||
        typeof key!=='string' || !uuid.test(key) || !exact(b.values,fields)) return invalid();
    if (b.org!==g.org) return denied();
    const {heading,target,notices,csv,limit}=b.values;
    if (typeof heading!=='string' || heading!==heading.trim() || !heading || heading.length>48 ||
        /[\p{Cc}\p{Cf}\p{Cs}<>]/u.test(heading) || !bounded(target,100) ||
        typeof notices!=='boolean' || typeof csv!=='boolean') return invalid();
    if (!bounded(limit,2000)) return fail(400,'LIMIT');
    const after={heading,target,notices,csv,limit};
    const command=key.toLowerCase(),payload=JSON.stringify([id,b.shiftId,b.version,after]);
    const previous=g.commands.get(command);
    if (previous) {
      if(previous.payload!==payload) return fail(409,'KEY_CONFLICT');
      const {before}=previous.receipt;
      if(!owner && (before.csv!==csv || before.limit!==limit)) return denied();
      return result(previous.receipt,true);
    }
    if (b.shiftId!==shift.shiftId) return fail(409,'SHIFT_CHANGED');
    if (b.version!==g.version) return fail(409,'STALE');
    const before=g.values;
    if (!owner && (csv!==before.csv || limit!==before.limit)) return denied();
    if (fields.every(k=>before[k]===after[k])) return fail(409,'UNCHANGED');
    if (g.log.length>=100) return fail(409,'FULL');
    const receipt={requestId,actor:id,by:actor.label,at:Date.now(),version:g.version+1,org:g.org,before,after};
    const change={kind:'settings',at:receipt.at,key:command,payload,receipt};
    if(storage) {
      if(!await writers.get(g)(change)) return fail(503,'STORAGE_UNAVAILABLE');
    } else publish(g,change);
    return result(receipt);
  }
  return {handle,reportScope};
}
