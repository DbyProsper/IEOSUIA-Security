// SEC-034. Fictional visits and evidence references only. No device or location access.
import { createHash,randomUUID } from 'node:crypto';
import {siteJournal,journalTarget} from './site-journal.mjs';

const company = 'demo-company-a';
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const exact = (obj,keys) => obj && typeof obj === 'object' && !Array.isArray(obj) &&
  Object.keys(obj).length === keys.length && keys.every(k => Object.hasOwn(obj,k));
const note = value => typeof value === 'string' && !!value.trim() && value.length <= 300 &&
  !/[\x00-\x1f\x7f]/.test(value);
const date = value => typeof value === 'string' && /^20\d\d-\d\d-\d\d$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;
export const sastDay = ms => new Date(ms+7200000).toISOString().slice(0,10);
export function approvedChecklists() {
  return [
    {id:'post-v2',name:'Post readiness',version:2,items:[
      'Shift register is up to date','Post instructions are available','Equipment log is complete']},
    {id:'office-v1',name:'Site records',version:1,items:[
      'Duty roster is current','Briefing notes are filed','Training records are current','Open actions have owners']},
  ];
}

// The staffing register owns the site and company grants. Re-evaluate them for every request.
function profile(staffing,id,now) {
  const access=staffing.context(id,now);
  if(!access) return;
  const {actor,org,manager,scope}=access;
  return {id,label:actor.label,company:org,manager,sites:scope.map(p=>p.site-1)};
}

// Check the saved result against the frozen checklist, even if the catalog has since changed.
function validInspection(record,prior,event) {
  const {answers,checklist,evidence,actions,state,inspector,site,company,id}=record;
  if(!answers.length || answers.length!==checklist.items.length ||
     (prior && (prior.planned!==record.planned || prior.supervisor!==record.supervisor)) ||
     (prior?.evidence && JSON.stringify(prior.evidence)!==JSON.stringify(evidence))) return false;
  if(evidence && (evidence.company!==company || evidence.site!==site || evidence.actor!==inspector ||
     evidence.simulated!==true || evidence.photo!=='DEMO-PHOTO-'+id || evidence.gps!=='DEMO-GPS-'+id)) return false;
  const manager=['review','verify'].includes(event.kind);
  if(manager===(event.actor===inspector)) return false;
  if(['Scheduled','In progress'].includes(state)) return record.score===null && !actions.length;
  const findings=answers.flatMap((a,i)=>a.outcome==='Finding'?[i]:[]);
  if(!evidence || answers.some(a=>!['Pass','Finding'].includes(a.outcome)) ||
     record.score!==Math.round(100*(answers.length-findings.length)/answers.length)) return false;
  if(state==='Submitted') return !actions.length && !record.review;
  if(!record.review || !['Reviewed','Remediated'].includes(state) || actions.length!==findings.length) return false;
  return actions.every((a,i)=>a.index===findings[i] && a.fix===answers[a.index].fix &&
    a.owner===record.supervisor && date(a.due) && (!a.report || a.report.actor===inspector) &&
    (!a.resolution || (a.report && a.resolution.actor!==inspector))) &&
    (state==='Remediated')===(actions.length>0 && actions.every(a=>a.resolution));
}

function inspectionStore(path,actors,inspections,commands) {
  if (!path) throw new Error('Local inspection journal path required');
  const writers=new Map();
  for (const {company:org,sites} of actors.filter(p=>p.manager)) for (const site of sites) {
    const number=site+1;
    const apply=({at,key,signature,record,event})=>{
      const prior=inspections.get(record.id);
      if(!uuid.test(key) || commands.has(key.toLowerCase()) || record.company!==org || record.site!==site ||
          !record.id.startsWith('INS-'+org+'-'+number+'-') || event.at!==at ||
          event.version!==(prior?.version??0)+1 || event.version!==record.version ||
          event.state!==record.state || !validInspection(record,prior,event) || !uuid.test(event.requestId) ||
          (prior && (prior.inspector!==record.inspector ||
            JSON.stringify(prior.checklist)!==JSON.stringify(record.checklist))))
        throw new Error('Invalid inspection history');
      const receipt={id:record.id,version:event.version,requestId:event.requestId,
        org,site,actor:event.actor,kind:event.kind,key};
      inspections.set(record.id,{...record,history:[...(prior?.history??[]),event]});
      commands.set(key.toLowerCase(),{signature,receipt});
    };
    const file=journalTarget(path,'.inspections-'+org+'-'+number+'.jsonl');
    writers.set(org+'/'+site,siteJournal(file,org,number,apply,'inspections'));
  }
  return writers;
}

export function inspectionsPreview(shift,readForm,{clock = Date.now,catalog = approvedChecklists(),staffing,path} = {}) {
  const all = shift.sites.map((_,i) => i);
  const people = [
    {id:'supervisor-01',label:'Supervisor 01',sites:all.filter(i => [0,3].includes(i)),company},
    {id:'supervisor-02',label:'Supervisor 02',sites:all.filter(i => ![0,3].includes(i)),company},
    {id:'manager-01',label:'Operations manager',sites:all,manager:true,company},
    {id:'manager-02',label:'Operations manager B',sites:[0],manager:true,company:'demo-company-b'},
  ];
  shift.inspectionActors = staffing ? shift.staffingActors.map(p=>profile(staffing,p.id,clock()))
    .filter(Boolean).sort((a,b)=>Number(a.manager)-Number(b.manager)) :
    people.filter(p => p.company === company).map(({id,label,sites,manager}) =>
      ({id,label,sites:[...sites],manager:!!manager}));
  const inspections = new Map(), commands = new Map();
  const writers=staffing && inspectionStore(path,shift.inspectionActors,inspections,commands);
  return async (request,site,json) => {
    const requestId = randomUUID();
    const fail = (status,error) => json(status,{error,requestId,...(staffing ? {code:({
      400:'INVALID_COMMAND',403:'UNAVAILABLE',405:'METHOD_UNAVAILABLE',409:'REVIEW_LATEST',
      413:'TOO_LARGE',503:'SAVE_UNCONFIRMED'})[status]??'INVALID_REQUEST'} : {})});
    const deny = () => fail(403,'Inspection unavailable for this session.');
    const invalid = () => fail(400,'Check the inspection details and try again.');
    const conflict = () => fail(409,'This record or shift has changed. Refresh before continuing.');
    const post = request.method === 'POST';
    if (!post && request.method !== 'GET') return fail(405,'Method unavailable.');
    const form = post && await readForm(request,12288);
    if (form?.error) return fail(form.status,form.error);
    const now = clock(), at = new Date(now).toISOString(), today = sastDay(now);
    const actorId=request.headers['x-demo-actor'];
    const actor = staffing ? profile(staffing,actorId,now) : people.find(p=>p.company===company && p.id===actorId);
    if (!actor?.sites.includes(site)) return deny();
    const writer=writers?.get(actor.company+'/'+site);
    if(staffing && !writer) return deny();
    const scoped = row => row?.company === actor.company && row.site === site &&
      (actor.manager || row.inspector === actor.id);
    const result = (receipt = null,replay=false) => json(200,{requestId,shiftId:shift.shiftId,site,actor:actor.id,today,receipt,
      ...(staffing?{org:actor.company,replay}:{}),
      catalog,rows:[...inspections.values()].filter(scoped).reverse().map(row => ({
        ...row,actions:row.actions.map(a => ({...a,overdue:!a.resolution && a.due < today})),
      }))});
    if (!post) return result();

    const body = form.input, key = request.headers['idempotency-key'];
    if (!uuid.test(key ?? '') || !body || typeof body !== 'object' || Array.isArray(body)) return invalid();
    if (body.shiftId !== shift.shiftId) return conflict();
    if (staffing && (body.org!==actor.company || body.site!==site)) return deny();
    const {shiftId,...input}=body;
    if (staffing) {delete input.org;delete input.site;}
    const {kind,id,version,checklist,planned,answers,evidence,comment,due,index} = input;
    if (!['schedule','start','save','submit','review','verify'].includes(kind) && !(staffing && kind==='report')) return invalid();
    if (actor.manager === true ? !['review','verify'].includes(kind) : ['review','verify'].includes(kind)) return deny();
    const row = inspections.get(id);
    if (kind !== 'schedule' && !scoped(row)) return deny();
    const signature = createHash('sha256').update(JSON.stringify([actor.company,site,actor.id,
      Object.entries(input).sort(([a],[b]) => a.localeCompare(b))])).digest('hex');
    const prior = commands.get(staffing?key.toLowerCase():key);
    if (prior) return signature === prior.signature ? result(prior.receipt,true) : conflict();
    if (commands.size >= 2000) return fail(409,'Demo shift full.');
    const fields = (...names) => exact(input,['kind','id','version',...names]);
    const stamp = {by:actor.label,actor:actor.id,at};
    let next;
    if (kind === 'schedule') {
      const template = catalog.find(c => c.id === checklist);
      if (!exact(input,['kind','checklist','planned']) || !template || !date(planned) || planned < today) return invalid();
      const count=[...inspections.values()].filter(r=>r.company===actor.company && r.site===site).length;
      if (count >= 50) return fail(409,'Demo site full.');
      const reference=staffing ? 'INS-'+actor.company+'-'+(site+1)+'-'+String(count+1).padStart(3,'0')
        : 'INS-'+String(inspections.size+1).padStart(3,'0');
      next = {id:reference,site,company:actor.company,inspector:actor.id,
        supervisor:actor.label,planned,checklist:structuredClone(template),state:'Scheduled',version:1,
        answers:template.items.map(() => ({outcome:'',finding:'',fix:''})),score:null,actions:[],history:[]};
    } else {
      if (row.version !== version) return conflict();
      next = {...row,version:version+1};
      if (kind === 'start') {
        if (!fields()) return invalid();
        if (row.state !== 'Scheduled') return conflict();
        if (row.planned > today) return fail(409,'This inspection starts on its scheduled date.');
        next.state = 'In progress';
      } else if (kind === 'save' || kind === 'submit') {
        if (row.state !== 'In progress') return conflict();
        if (!fields('checklist','answers','evidence') || checklist !== row.checklist.id ||
            !Array.isArray(answers) || answers.length !== row.checklist.items.length || typeof evidence !== 'boolean' ||
            answers.some(a => !exact(a,['outcome','finding','fix']) || !['','Pass','Finding'].includes(a.outcome) ||
              (a.outcome === 'Finding' ? !(note(a.finding) && note(a.fix)) : a.finding !== '' || a.fix !== ''))) return invalid();
        next.answers = answers;
        if (evidence && !row.evidence) next.evidence = {...stamp,site,company:actor.company,
          photo:'DEMO-PHOTO-'+row.id,gps:staffing?'DEMO-GPS-'+row.id:'DEMO-GPS-SITE-'+(site+1),simulated:true};
        if (kind === 'submit') {
          if (!next.evidence || answers.some(a => !a.outcome)) return fail(400,'Complete all checks and attach demo evidence.');
          next.score = Math.round(100*answers.filter(a => a.outcome === 'Pass').length/answers.length);
          next.state = 'Submitted';
        }
      } else if (kind === 'review') {
        if (row.state !== 'Submitted') return conflict();
        if (!fields('comment','due') || !note(comment)) return invalid();
        const hasIssues = row.answers.some(a => a.outcome === 'Finding');
        if (hasIssues ? !date(due) || due < today : due !== '') return invalid();
        next.review = {...stamp,comment};
        next.actions = row.answers.flatMap((a,i) => a.outcome === 'Finding' ?
          [{index:i,owner:row.supervisor,due,fix:a.fix}] : []);
        next.state = 'Reviewed';
      } else {
        if (row.state !== 'Reviewed') return conflict();
        if (!fields('comment','index') || !note(comment) || !Number.isInteger(index)) return invalid();
        const action = row.actions.find(a => a.index === index);
        if (!action || action.resolution) return conflict();
        if (kind==='report' && action.report) return conflict();
        if (staffing && kind==='verify' && !action.report) return fail(409,'Wait for the supervisor to report the fix.');
        const field=kind==='report'?'report':'resolution';
        next.actions = row.actions.map(a => a === action ? {...a,[field]:{...stamp,comment}} : a);
        if (next.actions.every(a => a.resolution)) next.state = 'Remediated';
      }
    }
    const event = {...stamp,kind,requestId,version:next.version,state:next.state};
    if (kind === 'verify' || kind==='report') event.index = index;
    if (writer) {
      // Append the full new version before publishing it. Rebuild history and receipts on restart.
      const {history,...record}=next;
      if(!await writer({at,key,signature,record,event})) return fail(503,'Inspection save unconfirmed. Check the register.');
      return result(commands.get(key.toLowerCase()).receipt);
    }
    next.history = [...next.history,event];
    const receipt = {id:next.id,version:next.version,requestId};
    // Copy-on-write. Preserve previous versions and original receipts inside the shift only.
    inspections.set(next.id,next);
    commands.set(key,{signature,receipt,before:row,after:next});
    return result(receipt);
  };
}
