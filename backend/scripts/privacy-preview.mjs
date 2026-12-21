import {randomUUID} from 'node:crypto';

// SEC-048 synthetic, one assigned guard per site. No device input or real coordinates.
const hour=3600000,day=24*hour;
const roles={guard:'Guard',company_admin:'Company admin',auditor:'Auditor'};
export const permissions={
  guard:['allow','decline','withdraw','sample','end','dsar'],
  company_admin:['policy','advance','assign'],
  auditor:['export']
};
const fields={policy:['days','exports'],export:['purpose']};
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function privacyExample(now) {
  return ['A','B'].map((org,i)=>{
    const site=i?4:1;
    return {org,site,owner:'guard-'+org,
      actors:Object.entries(roles).map(([role,label])=>({id:role+'-'+org,label:label+' · '+org,role,org,site})),
      version:1,policy:{revision:1,days:1,exports:true},consent:'pending',
      duty:{number:1,start:now,end:now+8*hour},offset:0,records:[],audit:[],commands:new Map()};
  });
}
function snapshot(g) {
  return {duty:g.duty.number,end:g.duty.end,consent:g.consent,policy:{...g.policy},count:g.records.length};
}
function settle(g,now,log) {
  if (now>=g.duty.end && g.consent!=='ended') {
    const before=snapshot(g);
    g.consent='ended';
    g.version++;
    log('expireDuty',before);
  }
  if (g.records.some(r=>r.expires<=now)) {
    const before=snapshot(g);
    g.records=g.records.filter(r=>r.expires>now);
    g.version++;
    log('purge',before);
  }
}

// Keep synthetic attendance readings under the same expiry, disclosure and purge rules.
export function attendancePolicy(g,real,context,actor,requestId) {
  const now=real+g.offset;
  const log=(op,before)=>g.audit.push({...context,requestId,at:now,
    by:op==='attendance'?actor.label:'Policy clock',actor:op==='attendance'?actor.id:'system',
    op,reason:null,purpose:null,before,after:snapshot(g),version:g.version});
  settle(g,now,log);
  return {
    allowed:g.consent==='allowed' && now>=g.duty.start && now<g.duty.end,
    save(evidence,at) {
      const before=snapshot(g),id=randomUUID();
      g.records.push({id,duty:g.duty.number,notice:g.policy.revision,exportable:g.policy.exports,
        zone:'Duty zone v'+evidence.zoneVersion,source:'Synthetic attendance',accuracyMeters:evidence.accuracy,
        sourceAt:at+g.offset,receivedAt:now,expires:at+g.offset+g.policy.days*day,evidence});
      g.version++;
      log('attendance',before);
      return id;
    }
  };
}

export function privacyPreview(shift,readForm,clock,groups=privacyExample(clock())) {
  shift.privacyActors=groups.flatMap(g=>g.actors.map(({id,role,label,site})=>({id,role,label,site})));
  return async (req,json)=>{
    const requestId=randomUUID();
    const fail=(status,code)=>json(status,{requestId,code});
    if (!['GET','POST'].includes(req.method)) return fail(405,'METHOD_UNAVAILABLE');
    const form=req.method==='POST'?await readForm(req,1024):null;
    if (form?.error) return fail(form.status,'INVALID_COMMAND');
    const id=req.headers['x-demo-actor'];
    const g=groups.find(group=>group.actors.some(a=>a.id===id));
    const actor=g?.actors.find(a=>a.id===id);
    if (!actor || actor.revoked || actor.org!==g.org || actor.site!==g.site ||
        !Object.hasOwn(permissions,actor.role) || (actor.role==='guard' && id!==g.owner))
      return fail(403,'UNAVAILABLE');
    const context={shiftId:shift.shiftId,site:g.site,org:g.org};
    const real=clock();
    let now=real+g.offset;
    const log=(op,before,reason=null,purpose=null,disclosed=0)=>{
      const automatic=op==='expireDuty'||op==='purge';
      const row={...context,requestId,at:now,by:automatic?'Policy clock':actor.label,
        actor:automatic?'system':id,op,reason,purpose,before,after:snapshot(g),version:g.version};
      if (op==='export'||op==='dsar') row.disclosed=disclosed;
      g.audit.push(row);
      return row;
    };
    settle(g,now,log);
    const result=(receipt=null,report=null,replay=false)=>json(200,{...context,actor:id,now,
      requestId,version:g.version,policy:g.policy,duty:g.duty,consent:g.consent,
      count:g.records.length,exportable:g.records.filter(r=>r.exportable).length,
      nextExpiry:g.records.length?Math.min(...g.records.map(r=>r.expires)):null,
      access:g.audit.filter(r=>r.op==='export'||r.op==='dsar').slice(-30).reverse(),
      audit:g.audit.slice(-30).reverse(),receipt,report,replay});
    if (!form) return result();
    const b=form.input,key=req.headers['idempotency-key'];
    if (typeof b?.op!=='string'||!Object.values(permissions).flat().includes(b.op))
      return fail(400,'INVALID_COMMAND');
    const {op}=b;
    const reject=(status,reason)=>{
      log(op,snapshot(g),reason);
      return fail(status,reason);
    };
    const keys=['op','shiftId','site','version',...(fields[op]??[])];
    if (Object.keys(b).length!==keys.length || !keys.every(k=>Object.hasOwn(b,k)) ||
        !Number.isSafeInteger(b.version) || typeof key!=='string' || !uuid.test(key))
      return reject(400,'INVALID_COMMAND');
    if (b.site!==g.site || !permissions[actor.role].includes(op)) return reject(403,'UNAVAILABLE');
    if (b.shiftId!==shift.shiftId) return reject(409,'SHIFT_CHANGED');
    if (op==='policy' && (![1,7].includes(b.days)||typeof b.exports!=='boolean'))
      return reject(400,'INVALID_COMMAND');
    if (op==='export' && (!g.policy.exports || b.purpose!=='duty-compliance'))
      return reject(403,'PURPOSE_DENIED');

    const command=[g.org,id,op,key.toLowerCase()].join('/');
    const payload=JSON.stringify(keys.map(k=>b[k]));
    const prior=g.commands.get(command);
    // Never cache a copy of a disclosure or reissue one on a transport retry.
    if (prior) return prior.payload===payload?result(prior.receipt,null,true):reject(409,'KEY_CONFLICT');
    if (op==='sample') {
      if (now<g.duty.start || now>=g.duty.end) return reject(403,'OFF_DUTY');
      if (g.consent!=='allowed') return reject(403,'NO_CONSENT');
      if (g.records.length>=100) return reject(409,'SAMPLE_LIMIT');
    }
    if (b.version!==g.version) return reject(409,'REFRESH');
    const active=now>=g.duty.start && now<g.duty.end;
    const before=snapshot(g);
    let report=null;
    switch (op) {
      case 'allow':
      case 'decline':
      case 'withdraw':
        if (!active) return reject(403,'OFF_DUTY');
        if ((op==='withdraw')!==(g.consent==='allowed') || (op==='decline' && g.consent==='declined'))
          return reject(409,'REFRESH');
        g.consent={allow:'allowed',decline:'declined',withdraw:'withdrawn'}[op];
        g.allowedAt=op==='allow'?real:null;
        g.consentId=op==='allow'?requestId:null;
        break;
      case 'sample':
        g.records.push({id:randomUUID(),duty:g.duty.number,notice:g.policy.revision,exportable:g.policy.exports,
          zone:'Demo gate',source:'Synthetic site fixture',accuracyMeters:12,sourceAt:now,
          receivedAt:now,expires:now+g.policy.days*day});
        break;
      case 'end':
        if (!active) return reject(409,'REFRESH');
        g.duty.end=now;
        g.consent='ended';
        break;
      case 'assign':
        if (active) return reject(409,'REFRESH');
        g.duty={number:g.duty.number+1,start:now,end:now+8*hour};
        g.consent='pending';
        break;
      case 'policy':
        if (g.policy.days===b.days && g.policy.exports===b.exports) return reject(409,'UNCHANGED');
        g.policy={revision:g.policy.revision+1,days:b.days,exports:b.exports};
        if (active) g.consent='pending';
        // Shorten existing limits when necessary. Never extend an earlier promise.
        for (const r of g.records) {
          r.expires=Math.min(r.expires,r.sourceAt+b.days*day);
          if (!b.exports) r.exportable=false;
        }
        break;
      case 'advance':
        g.offset+=day;
        now+=day;
        break;
      case 'export':
      case 'dsar':
        report={...context,requestId,generatedAt:now,synthetic:true,
          purpose:op==='dsar'?'subject-access':b.purpose,
          records:op==='dsar'?g.records:g.records.filter(r=>r.exportable)};
        if (op==='dsar') {
          report.subject=g.owner;
          report.notice=g.policy;
          report.consent=g.consent;
          report.history=g.audit.map(({at,by,op,purpose,reason,after,disclosed})=>({at,by,op,purpose,reason,after,disclosed}));
        }
        break;
    }
    if (!report) g.version++;
    const receipt=log(op,before,null,report?.purpose,report?.records.length);
    g.commands.set(command,{payload,receipt});
    settle(g,now,log);
    return result(receipt,report);
  };
}
