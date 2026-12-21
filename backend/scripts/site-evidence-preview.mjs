import {createHash,createCipheriv,createDecipheriv,createHmac,randomBytes,randomUUID} from 'node:crypto';
import {bookAccessError} from './occurrence-book-preview.mjs';
import {snapshot} from './evidence-preview.mjs';
import {gateSample} from './gate-sample.mjs';

const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const iso=time=>new Date(time).toISOString();
const samples=new Map([['gate','Gate camera sample'],['summary','Incident summary'],
  ['timeline','Case timeline'],['quarantine','Quarantine test']]);
const commands=new Map([['attach',['sample']],['preview',[]],['prepare',[]],['download',['ticket']],
  ['revoke',[]],['hold',['reason']],['release',['reason']]]);
const uuid=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const retention=30*86400000;

// The MariaDB demo restores sealed samples. Download grants are session-only. No external storage, file input, public URLs or live malware scanner.
export function siteEvidence(shift,readForm,clock,access,rows,staff) {
  const {shiftId}=shift,files=new Map(),receipts=new Map();
  const store=access.response;
  const key=store?access.vaultKey:randomBytes(32),signingKey=randomBytes(32);
  if(key?.length!==32) throw new Error('Missing vault key');
  const members=staff.filter(a=>a.role!=='operator');
  const auditors=members.filter(a=>a.role==='supervisor').map(({org,site})=>({
    id:'auditor-'+org,role:'auditor',label:'Auditor · '+org,org,site
  }));
  const people=[...members,...auditors];
  shift.custodyProfiles=people.map(({id,label,role,org,site,device})=>({id,label,role,org,site,device}));
  const scoped=row=>Array.from(files.values()).filter(f=>f.incident===row.id);
  const siteName=row=>shift.sites[row.site-1].name;
  function record(f,action,actor,now,requestId,reason='') {
    const prev=f.events.at(-1)?.hash??null;
    const entry={file:f.id,incident:f.incident,sha256:f.sha256,sequence:f.events.length+1,
      action,actor,at:iso(now),requestId,reason,prev};
    f.events=Object.freeze([...f.events,Object.freeze({...entry,hash:digest(JSON.stringify(entry))})]);
  }
  function open(f) {
    try {
      const decipher=createDecipheriv('aes-256-gcm',key,f.iv);
      decipher.setAAD(Buffer.from(f.id+':'+f.incident));
      decipher.setAuthTag(f.tag);
      const bytes=Buffer.concat([decipher.update(f.ciphertext),decipher.final()]);
      return digest(bytes)===f.sha256?bytes:null;
    } catch { return null; }
  }
  function capture(row,sample,actor,now,requestId,requiredTimeline=false) {
    // Case resolution needs a separate investigation snapshot even with a full gallery.
    if(!requiredTimeline && (files.size>=100 || scoped(row).length>=25)) return null;
    const at=iso(now),id='EV-'+String(1001+files.size),photo=sample==='gate';
    const bytes=photo?gateSample():Buffer.from(snapshot({id:row.id,name:row.category,loggedAt:row.loggedAt,
      priority:row.severity,state:row.state,assignee:staff.find(a=>a.id===row.assignee)?.label,
      history:row.history.map(e=>({state:e.to.state,actor:staff.find(a=>a.id===e.actor)?.label,at:e.at}))},
      siteName(row),sample,at));
    if(bytes.length>65536) return null;
    const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
    cipher.setAAD(Buffer.from(id+':'+row.id));
    const ciphertext=Buffer.concat([cipher.update(bytes),cipher.final()]);
    const f={id,incident:row.id,title:samples.get(sample),name:row.id+'-'+id+(photo?'.png':'.txt'),
      at,bytes:bytes.length,sha256:digest(bytes),iv,ciphertext,tag:cipher.getAuthTag(),
      state:sample==='quarantine'?'Quarantined':'Accepted',hold:false,events:[],grant:null};
    record(f,'Sample attached',actor.label,now,requestId);
    record(f,'SHA-256 recorded','Evidence service',now,requestId);
    record(f,'Scanned · simulation','Demo scanner',now,requestId);
    record(f,f.state,'Demo scanner',now,requestId);
    if(!store) files.set(id,f);
    return f;
  }
  function seal({iv,tag,ciphertext,grant,...metadata}) {
    return {...metadata,iv:iv.toString('base64'),tag:tag.toString('base64'),ciphertext:ciphertext.toString('base64')};
  }
  function history(file,changes,requestId,at) {
    for(const {hash,...entry} of changes) {
      if(entry.file!==file.id || entry.incident!==file.incident || entry.sha256!==file.sha256 ||
         entry.sequence!==file.events.length+1 || entry.prev!==(file.events.at(-1)?.hash??null) ||
         entry.requestId!==requestId || entry.at!==at || digest(JSON.stringify(entry))!==hash)
        throw new Error('Invalid custody history');
      file.events=Object.freeze([...file.events,Object.freeze({...entry,hash})]);
    }
  }
  function restore(row,packed,requestId,at) {
    const {iv,tag,ciphertext,events,...meta}=packed;
    const file={...meta,events:[],grant:null,iv:Buffer.from(iv,'base64'),tag:Buffer.from(tag,'base64'),
      ciphertext:Buffer.from(ciphertext,'base64')};
    if(files.has(file.id) || row.id!==file.incident || file.at!==at || events.length!==4 ||
      file.hold || !['Accepted','Quarantined'].includes(file.state) || events.at(-1).action!==file.state ||
      file.bytes!==open(file)?.length) throw new Error('Invalid sealed evidence');
    history(file,events,requestId,at);
    files.set(file.id,file);
    return file;
  }
  store?.register('custody',e=>{
    const {org,location,incident,actor,at,requestId,receipt,attachment,changes,hold,op}=e;
    const row=rows.get(incident);
    if(!row || row.org!==org || row.site!==location || row.version!==e.caseVersion ||
       !people.some(a=>a.id===actor && a.org===org && a.site===location) ||
       receipt.commandId!==e.key || receipt.requestId!==requestId || receipt.at!==at)
      throw new Error('Invalid custody scope');
    const file=op==='attach'?restore(row,attachment,requestId,at):files.get(receipt.file);
    if(!file || file.incident!==incident || file.id!==receipt.file) throw new Error('Unknown evidence');
    if(op!=='attach') {
      history(file,changes,requestId,at);
      file.hold=hold;
      if(op!=='preview') file.grant=null;
    }
    if(file.events.length!==receipt.sequence) throw new Error('Invalid custody sequence');
    receipts.set(org+'/'+e.key,{signature:e.signature,receipt});
  });
  function verify(row) {
    const f=files.get(row.evidence?.id);
    return f?.incident===row.id && f.state==='Accepted' && f.sha256===row.evidence.sha256 && !!open(f);
  }
  const ticketFor=(actor,f)=>createHmac('sha256',signingKey)
    .update(JSON.stringify([shiftId,actor.org,actor.site,actor.id,f.incident,f.id,f.sha256,f.grant])).digest('hex');

  async function handle(req,json,id) {
    const requestId=randomUUID(),fail=(status,code)=>json(status,{code,requestId});
    const deny=()=>fail(403,'UNAVAILABLE'),invalid=()=>fail(400,'INVALID_COMMAND');
    const conflict=()=>fail(409,'REVIEW_LATEST');
    if(!['GET','POST'].includes(req.method)) return fail(405,'METHOD_UNAVAILABLE');
    const form=req.method==='POST'?await readForm(req,2048):null;
    if(form?.error) return fail(form.status,'INVALID_COMMAND');
    const row=rows.get(id),actor=people.find(p=>p.id===req.headers['x-demo-actor']);
    if(!row || !actor || row.org!==actor.org || row.site!==actor.site) return deny();
    const b=form?.input,now=clock();
    if(actor.role!=='auditor') {
      const error=bookAccessError(access,actor,req,shiftId,b??null,now);
      if(error) return fail(403,error);
    }
    const supervisor=actor.role==='supervisor',canAdd=actor.role!=='auditor' && !['Resolved','Closed'].includes(row.state);
    const until=row.state==='Closed'?Date.parse(row.history.at(-1).at)+retention:null;
    const expired=f=>!!until && now>=until && !f.hold;
    const live=f=>f.grant && now<f.grant.expires;
    const permit=f=>!expired(f) && f.state==='Accepted';
    const listing=()=>({shiftId,actor:actor.id,org:row.org,site:row.site,siteName:siteName(row),
      incident:id,category:row.category,version:row.version,status:row.state,requestId,canAdd,supervisor,
      files:scoped(row).reverse().map(f=>({id:f.id,name:f.name,title:f.title,sha256:f.sha256,
        bytes:f.bytes,at:f.at,state:f.state,hold:f.hold,until:until?iso(until):null,expired:expired(f),
        canRead:permit(f),pending:supervisor && live(f)?iso(f.grant.expires):null,
        version:f.events.length,events:f.events}))});
    if(!form) return json(200,listing());
    const extra=commands.get(b?.op),commandId=req.headers['idempotency-key'];
    if(!extra || !uuid.test(commandId??'') || b.commandId!==commandId) return invalid();
    const fields=['op','commandId','shiftId','org','site','version','file','fileVersion',...extra];
    if(fields.length!==Object.keys(b).length || fields.some(k=>!Object.hasOwn(b,k)) ||
       !Number.isSafeInteger(b.version) || !Number.isSafeInteger(b.fileVersion) || typeof b.file!=='string') return invalid();
    if(b.org!==row.org || b.site!==row.site) return deny();
    if(b.shiftId!==shiftId) return conflict();
    const signature=digest(JSON.stringify([actor.id,id,...fields.map(k=>b[k])]));
    const previous=receipts.get(store?row.org+'/'+commandId:commandId);
    if(previous) {
      if(previous.signature!==signature) return conflict();
      // A retry confirms the original event. Never send a ticket or bytes twice.
      return json(200,{...listing(),receipt:previous.receipt,replay:true});
    }
    if(store?.used(row.org,commandId)) return conflict();
    if(receipts.size>=2000) return fail(409,'DEMO_FULL');
    if(b.version!==row.version) return conflict();
    let file,content,ticket;
    if(b.op==='attach') {
      if(!canAdd) return deny();
      if(b.file!=='' || b.fileVersion!==0 || !samples.has(b.sample)) return invalid();
      const saved=capture(row,b.sample,actor,now,requestId);
      if(!saved) return fail(409,'DEMO_FULL');
      file=saved;
    } else {
      file=files.get(b.file);
      if(!file || file.incident!==id || expired(file) || (!supervisor && b.op!=='preview')) return deny();
      if(file.events.length!==b.fileVersion) return conflict();
      if(store) file={...file};
      const log=(action,reason)=>record(file,action,actor.label,now,requestId,reason);
      if(['hold','release'].includes(b.op)) {
        if(typeof b.reason!=='string' || !b.reason.trim() || b.reason.length>180 || /[\x00-\x1f]/.test(b.reason)) return invalid();
        if(file.hold===(b.op==='hold')) return conflict();
        file.hold=b.op==='hold';
        if(file.grant) {file.grant=null;log('Download cancelled');}
        log(file.hold?'Hold placed':'Hold released',b.reason.trim());
      } else if(b.op==='revoke') {
        if(!live(file)) return conflict();
        file.grant=null;
        log('Download revoked');
      } else {
        if(!permit(file)) return deny();
        if(b.op==='prepare') {
          if(live(file)) return conflict();
          file.grant={nonce:randomUUID(),expires:now+60000};
          ticket=ticketFor(actor,file);
          log('Download prepared · 60 seconds');
        } else {
          if(b.op==='download' && (!live(file) || b.ticket!==ticketFor(actor,file))) return deny();
          const bytes=open(file);
          if(!bytes) return fail(409,'INTEGRITY_ERROR');
          if(b.op==='download') file.grant=null;
          content={id:file.id,base64:bytes.toString('base64')};
          log(b.op==='download'?'Download issued':'Preview issued');
        }
      }
    }
    const receipt={commandId,requestId,actor:actor.id,file:file.id,sequence:file.events.length,at:iso(now)};
    if(store) {
      const ok=await store.save(row.org,{kind:'custody',key:commandId,at:receipt.at,requestId,actor:actor.id,
        location:row.site,caseVersion:row.version,incident:id,signature,receipt,op:b.op,hold:file.hold,
        ...(b.op==='attach'?{attachment:seal(file)}:{changes:file.events.slice(b.fileVersion)})});
      if(!ok) return fail(409,'DEMO_FULL');
      // A committed preparation is auditable, but the usable grant never enters storage.
      if(ticket) files.get(file.id).grant=file.grant;
    } else receipts.set(commandId,{signature,receipt});
    return json(200,{...listing(),receipt,content,ticket});
  }
  function options(row) {
    return scoped(row).filter(f=>f.state==='Accepted').map(({id,title,sha256})=>({id,title,sha256}));
  }
  function cite(row,id,actor,now,requestId,task,checkOnly=false) {
    const f=files.get(id);
    if(row.state==='Closed' || f?.incident!==row.id || f.state!=='Accepted' || !open(f)) return null;
    if(!checkOnly) record(f,'Linked to '+task,actor.label,now,requestId);
    return {id,title:f.title,sha256:f.sha256};
  }
  return {handle,capture,seal,restore,verify,options,cite,count:row=>scoped(row).length};
}
