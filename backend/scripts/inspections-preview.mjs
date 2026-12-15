// SEC-034. Isolated, fictional shift. No device, file or location access.
import { randomUUID } from 'node:crypto';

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

export function inspectionsPreview(shift,readForm,{clock = Date.now,catalog = approvedChecklists()} = {}) {
  const all = shift.sites.map((_,i) => i);
  const people = [
    {id:'supervisor-01',label:'Supervisor 01',sites:all.filter(i => [0,3].includes(i)),company},
    {id:'supervisor-02',label:'Supervisor 02',sites:all.filter(i => ![0,3].includes(i)),company},
    {id:'manager-01',label:'Operations manager',sites:all,manager:true,company},
    {id:'manager-02',label:'Operations manager B',sites:[0],manager:true,company:'demo-company-b'},
  ];
  shift.inspectionActors = people.filter(p => p.company === company).map(({id,label,sites,manager}) =>
    ({id,label,sites:[...sites],manager:!!manager}));
  const inspections = new Map(), commands = new Map();
  return async (request,site,json) => {
    const requestId = randomUUID();
    const fail = (status,error) => json(status,{error,requestId});
    const deny = () => fail(403,'Inspection unavailable for this session.');
    const invalid = () => fail(400,'Check the inspection details and try again.');
    const conflict = () => fail(409,'This record or shift has changed. Refresh before continuing.');
    const post = request.method === 'POST';
    if (!post && request.method !== 'GET') return fail(405,'Method unavailable.');
    const form = post && await readForm(request,12288);
    if (form?.error) return fail(form.status,form.error);
    const actor = people.find(p => p.company === company && p.id === request.headers['x-demo-actor'] && p.sites.includes(site));
    if (!actor) return deny();
    const now = clock(), at = new Date(now).toISOString(), today = sastDay(now);
    const scoped = row => row?.company === actor.company && row.site === site &&
      (actor.manager || row.inspector === actor.id);
    const result = (receipt = null) => json(200,{requestId,shiftId:shift.shiftId,site,actor:actor.id,today,receipt,
      catalog,rows:[...inspections.values()].filter(scoped).reverse().map(row => ({
        ...row,actions:row.actions.map(a => ({...a,overdue:!a.resolution && a.due < today})),
      }))});
    if (!post) return result();

    const input = form.input, key = request.headers['idempotency-key'];
    if (!uuid.test(key ?? '') || !input || typeof input !== 'object' || Array.isArray(input)) return invalid();
    if (input.shiftId !== shift.shiftId) return conflict();
    const {kind,id,version,checklist,planned,answers,evidence,comment,due,index} = input;
    if (!['schedule','start','save','submit','review','verify'].includes(kind)) return invalid();
    if (actor.manager === true ? !['review','verify'].includes(kind) : ['review','verify'].includes(kind)) return deny();
    const row = inspections.get(id);
    if (kind !== 'schedule' && !scoped(row)) return deny();
    const signature = JSON.stringify([actor.company,site,actor.id,Object.entries(input).sort(([a],[b]) => a.localeCompare(b))]);
    const prior = commands.get(key);
    if (prior) return signature === prior.signature ? result(prior.receipt) : conflict();
    if (commands.size >= 2000) return fail(409,'Demo shift full.');
    const fields = (...names) => exact(input,['shiftId','kind','id','version',...names]);
    const stamp = {by:actor.label,actor:actor.id,at};
    let next;
    if (kind === 'schedule') {
      const template = catalog.find(c => c.id === checklist);
      if (!exact(input,['shiftId','kind','checklist','planned']) || !template || !date(planned) || planned < today) return invalid();
      if ([...inspections.values()].filter(r => r.site === site).length >= 50) return fail(409,'Demo site full.');
      next = {id:'INS-'+String(inspections.size+1).padStart(3,'0'),site,company,inspector:actor.id,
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
        if (evidence && !row.evidence) next.evidence = {...stamp,site,company,
          photo:'DEMO-PHOTO-'+row.id,gps:'DEMO-GPS-SITE-'+(site+1),simulated:true};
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
        next.actions = row.actions.map(a => a === action ? {...a,resolution:{...stamp,comment}} : a);
        if (next.actions.every(a => a.resolution)) next.state = 'Remediated';
      }
    }
    const event = {...stamp,kind,requestId,version:next.version,state:next.state};
    if (kind === 'verify') event.index = index;
    next.history = [...next.history,event];
    const receipt = {id:next.id,version:next.version,requestId};
    // Copy-on-write. Preserve previous versions and original receipts inside the shift only.
    inspections.set(next.id,next);
    commands.set(key,{signature,receipt,before:row,after:next});
    return result(receipt);
  };
}
