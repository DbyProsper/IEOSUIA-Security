// SEC-011. Employment is one prerequisite for access. No real shifts or devices are issued.
import {randomUUID} from 'node:crypto';

const transitions={
  Applicant:{activate:'Active'},
  Active:{suspend:'Suspended',terminate:'Terminated'},
  Suspended:{reinstate:'Active',terminate:'Terminated'},
  Terminated:{}
};
const exact=(v,keys)=>v && typeof v==='object' && !Array.isArray(v) &&
  Object.keys(v).length===keys.length && keys.every(k=>Object.hasOwn(v,k));
const reference=n=>'DEMO-'+String(n).padStart(3,'0');
const localId=(org,n)=>org+'-'+String(n).padStart(4,'0');
export const eligible=r=>r?.state==='Active' && r.documents && r.qualification!=='Pending';
const snapshot=({history,...r})=>({...r});
const day=at=>new Date(at+7200000).toISOString().slice(0,10);

export function staffExample(now) {
  return ['A','B'].map(org=>{
    const actors=['hr','company_admin'].map(role=>({org,role,id:'staff-'+org+'-'+role,
      label:(role==='hr'?'HR':'Company admin')+' · '+org}));
    const rows=(org==='A'?[11,12,13,21,22,23,14]:[31,32]).map((n,i)=>{
      const applicant=n===14;
      return {org,id:localId(org,i+1),person:reference(n),name:'Guard '+n,
        branch:n>=20 && n<30?'South':'North',contract:i%2?'Fixed term':'Permanent',
        qualification:applicant?'Pending':i%2?'Access control':'Patrol',documents:!applicant,
        state:applicant?'Applicant':'Active',started:applicant?null:day(now-90*86400000),
        ended:null,version:1,history:[]};
    });
    return {org,actors,rows,commands:new Map()};
  });
}

export function staffPreview(shift,readForm,clock,groups=staffExample(clock()),shiftCheck,storage) {
  shift.staffActors=groups.flatMap(g=>g.actors.map(({id,label})=>({id,label})));
  const member=(org,person)=>groups.find(g=>g.org===org)?.rows.find(r=>r.person===person);
  // These aliases connect the original fixed roster and handset fixtures to demo people only.
  const roster=new Map([11,12,13,21,22,23].map(n=>['Guard '+n,reference(n)]));
  const rosterActive=guard=>!!eligible(member('A',roster.get(guard)));
  const handsetActive=(org,owner)=>owner==='guard-'+org &&
    !!eligible(member(org,reference(org==='A'?11:31)));
  const revisions={north:0,south:0};
  const branchRevision=branch=>revisions[branch];
  const rosterLabel=r=>r.org==='A'?[...roster].find(([,person])=>person===r.person)?.[0]??null:null;

  const writers=new Map();
  function apply(group,{kind,initial,receipt,token,fingerprint}) {
    const {rows,commands,org}=group;
    if(kind==='seed') {
      rows.splice(0,rows.length,...initial);
      return;
    }
    const {before,after,op}=receipt;
    let row=rows.find(r=>r.id===after.id);
    if(after.org!==org || commands.has(token) || (before?row?.version!==before.version:
      row || member(org,after.person) || after.id!==localId(org,rows.length+1)))
      throw new Error('Invalid staff history');
    if(!row) {
      row={history:[]};
      rows.push(row);
    }
    Object.assign(row,after);
    if(rosterLabel(row) && ['activate','reinstate','suspend','terminate'].includes(op))
      revisions[row.branch.toLowerCase()]++;
    row.history.push(receipt);
    commands.set(token,{receipt,fingerprint});
  }
  const ready=(async()=>{
    if(storage) for(const group of groups)
      writers.set(group.org,await storage.openSeeded(group.org,'staff',group.rows,e=>apply(group,e)));
  })();

  async function handle(req,json) {
    const requestId=randomUUID();
    const fail=(status,code)=>json(status,{requestId,code});
    const deny=()=>fail(403,'UNAVAILABLE'),invalid=()=>fail(400,'INVALID_COMMAND');
    const conflict=code=>fail(409,code);
    if(!['GET','POST'].includes(req.method)) return fail(405,'METHOD_UNAVAILABLE');
    const form=req.method==='POST'?await readForm(req,1024):null;
    if(form?.error) return fail(form.status,'INVALID_COMMAND');
    const actorId=req.headers['x-demo-actor'];
    const group=groups.find(g=>g.actors.some(a=>a.id===actorId));
    const actor=group?.actors.find(a=>a.id===actorId);
    if(!actor || actor.revoked || actor.org!==group.org || !['hr','company_admin'].includes(actor.role)) return deny();
    const {org,rows,commands}=group;
    const result=(receipt=null,replay=false)=>json(200,{requestId,shiftId:shift.shiftId,org,actor:actorId,
      rows:rows.map(r=>({...r,eligible:eligible(r),shiftCheck:shiftCheck?.(r),actions:Object.keys(transitions[r.state]),
        roster:rosterLabel(r),
        handset:r.person===reference(org==='A'?11:31)?'Demo handset '+org:null,
        history:r.history.slice().reverse()})),receipt,replay});
    if(!form) return result();
    const b=form.input,key=req.headers['idempotency-key'];
    if(!exact(b,['shiftId','org','id','version','op','values']) ||
       !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(key??'') ||
       !Number.isSafeInteger(b.version) ||
       !['create','edit','activate','suspend','reinstate','terminate','shift','device'].includes(b.op)) return invalid();
    if(b.org!==org) return deny();
    if(!storage && b.shiftId!==shift.shiftId) return conflict('SHIFT_CHANGED');
    const {op,values:v}=b;
    const create=op==='create',check=op==='shift'||op==='device';
    let row=rows.find(r=>r.id===b.id);
    if(!create && !row) return deny();
    if(create && (b.id!==null || b.version!==0)) return invalid();
    let fields;
    if(create || op==='edit') {
      if(!exact(v,create?['person','name','contract','branch','qualification','documents']:
        ['name','contract','qualification','documents']) ||
        typeof v.name!=='string' || !v.name.trim() || v.name.length>48 || /[\x00-\x1f\x7f]/.test(v.name) ||
        !['Permanent','Fixed term','Relief'].includes(v.contract) ||
        !['Pending','Patrol','Access control','Response'].includes(v.qualification) ||
        typeof v.documents!=='boolean') return invalid();
      fields={...v,name:v.name.trim()};
      if(create) {
        if(typeof v.person!=='string' || !/^DEMO-(?!000)[0-9]{3}$/i.test(v.person.trim()) ||
          !['North','South'].includes(v.branch)) return invalid();
        fields.person=v.person.trim().toUpperCase();
      }
    } else if(check) {
      if(v!==null) return invalid();
    } else if(!exact(v,['reason']) || typeof v.reason!=='string' || !v.reason.trim() ||
      v.reason.length>120 || /[\x00-\x1f\x7f]/.test(v.reason)) return invalid();

    const token=[actorId,actor.role,key].join('/');
    const fingerprint=JSON.stringify([b.shiftId,op,b.id,b.version,...Object.keys(v??{}).sort().map(k=>[k,v[k]])]);
    const prior=commands.get(token);
    if(prior) {
      if(prior.fingerprint!==fingerprint) return conflict('KEY_CONFLICT');
      // A past positive check cannot be replayed after an employment change.
      if(check && row.version!==b.version) return conflict('STALE');
      if(op==='shift' && shiftCheck && shiftCheck(row).stamp!==prior.receipt.policy.stamp) return conflict('STALE');
      return result(prior.receipt,true);
    }
    if(b.shiftId!==shift.shiftId) return conflict('SHIFT_CHANGED');
    if(!create && row.version!==b.version) return conflict('STALE');
    if(!create && row.history.length>=100 && !['terminate','suspend'].includes(op)) return conflict('FULL');
    const before=create?null:snapshot(row);
    if(!create) row={...row};
    const at=clock();
    if(create) {
      if(member(org,fields.person)) return conflict('DUPLICATE_PERSON');
      if(rows.length>=50) return conflict('FULL');
      row={...fields,org,id:localId(org,rows.length+1),state:'Applicant',version:0,started:null,ended:null,history:[]};
    } else if(op==='edit') {
      if(row.state==='Terminated') return conflict('TRANSITION');
      if(row.state==='Active' && !eligible({...row,...fields})) return conflict('DOCUMENTS');
      Object.assign(row,fields);
    } else if(!check) {
      if(!Object.hasOwn(transitions[row.state],op)) return conflict('TRANSITION');
      const state=transitions[row.state][op];
      if(state==='Active' && !eligible({...row,state})) return conflict('DOCUMENTS');
      row.state=state;
      if(op==='activate') row.started=day(at);
      if(op==='terminate') row.ended=day(at);
    }
    if(!check) row.version++;
    const policy=op==='shift'?shiftCheck?.(row):undefined;
    const receipt={requestId,org,id:row.id,actor:actorId,by:actor.label,at,op,before,after:snapshot(row),policy,
      reason:v?.reason?.trim()??null,decision:check?((policy?.allowed??eligible(row))?'Eligible':'Blocked'):null};
    const change={key:requestId,at,receipt,token,fingerprint};
    if(!storage) apply(group,change);
    else if(!await writers.get(org)(change)) return fail(503,'STORAGE_UNAVAILABLE');
    return result(receipt);
  }
  return {handle,ready,rosterActive,branchRevision,handsetActive,rosterLabel};
}
