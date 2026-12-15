// SEC-032. In-process training mailboxes only. No outbound adapter or real credentials.
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const organization = 'demo-company-a';
const stamp = () => new Date().toISOString();
const exact = (input,fields) => Object.keys(input).length === fields.length && fields.every(k => Object.hasOwn(input,k));

export function communicationsPreview(shift,readForm) {
  const staff = [
    {id:'operator-01',label:'Operator 01',sites:shift.sites.map((_,i) => i)},
    ...shift.bookActors.filter(p => ['guard-01','guard-02','supervisor-01'].includes(p.id)),
  ].map(p => ({...p,organization}));
  // A second demo company reuses the same site index. It must never appear in this shift.
  staff.push({id:'company-b-guard',label:'Guard B',sites:[3],organization:'demo-company-b'});
  shift.communicationActors = staff.filter(p => p.organization === organization).map(({id,label,sites}) => ({id,label,sites}));
  const entries = new Map(), commands = new Map();
  const member = (id,site) => staff.find(p => p.organization === organization && p.id === id && p.sites.includes(site));
  const canPublish = p => ['operator-01','supervisor-01'].includes(p.id);
  function project(row,actor) {
    if (row.organization !== actor.organization) return [];
    const {id,kind,text,author,at,direction,targets,version} = row;
    const events = row.events.map(({key,...event}) => event);
    const base = {id,kind,text,author,at,direction};
    if (kind === 'radio' || author.id === actor.id) return [{...base,targets,events,version}];
    // Only the recipient's confirmed copy and their own receipt are visible.
    const own = targets.find(t => t.id === actor.id && t.state === 'Delivered');
    if (!own) return [];
    return [{...base,targets:[own],events:events.filter(e => !e.recipient || e.recipient === actor.id)}];
  }
  return async function handle(request,site,json) {
    const post = request.method === 'POST';
    if (!post && request.method !== 'GET') return json(405,{error:'Method unavailable'});
    const form = post && await readForm(request,4096);
    if (form?.error) return json(form.status,{error:form.error});
    const deny = () => json(403,{error:'Communication unavailable'});
    const invalid = () => json(400,{error:'Invalid communication'});
    const conflict = () => json(409,{error:'Review the current site and delivery history'});
    const actor = member(request.headers['x-demo-actor'],site);
    if (!actor) return deny();
    const peers = staff.filter(p => p.id !== actor.id && member(p.id,site) === p)
      .map(({id,label}) => ({id,label}));
    const result = (receipt = null) => json(200,{shiftId:shift.shiftId,site,actor:actor.id,peers,
      canPublish:canPublish(actor),receipt,
      rows:[...entries.values()].filter(r => r.site === site).flatMap(r => project(r,actor)).reverse()});
    if (!post) return result();
    const key = request.headers['idempotency-key'];
    const input = form.input;
    if (!uuid.test(key ?? '') || !input || typeof input !== 'object' || Array.isArray(input)) return invalid();
    if (input.shiftId !== shift.shiftId) return conflict();
    const {kind,text,recipients,direction,lost,id,version,target,outcome} = input;
    if (kind === 'receipt') {
      if (!exact(input,['shiftId','kind','id','version','target','outcome']) ||
          typeof id !== 'string' || !Number.isSafeInteger(version) || typeof target !== 'string' ||
          !['deliver','fail'].includes(outcome)) return invalid();
    } else if (!exact(input,['shiftId','kind','text','recipients','direction','lost']) ||
        !['chat','bulletin','radio'].includes(kind) || typeof text !== 'string' || !text.trim() ||
        text.length > 500 || /[\x00-\x09\x0b-\x1f\x7f]/.test(text) || typeof lost !== 'boolean' ||
        !Array.isArray(recipients) || !recipients.length || recipients.some(t => typeof t !== 'string') ||
        new Set(recipients).size !== recipients.length || (kind !== 'bulletin' && recipients.length !== 1) ||
        (kind === 'radio' ? !['Incoming','Outgoing'].includes(direction) || lost : direction !== '')) return invalid();

    const signature = JSON.stringify([organization,site,actor.id,...Object.keys(input).sort().map(k => [k,input[k]])]);
    const prior = commands.get(key);
    if (prior) return signature === prior.signature ? result(prior.receipt) : conflict();
    if (commands.size >= 2000) return conflict();
    // Check site rights and version again at the simulated receipt boundary. No awaits through publication.
    let next;
    const at = stamp();
    if (kind === 'receipt') {
      const row = entries.get(id);
      if (!row || row.site !== site || row.organization !== actor.organization ||
          row.author.id !== actor.id || row.kind === 'radio') return deny();
      const recipient = row.targets.find(t => t.id === target);
      if (!recipient) return deny();
      if (row.version !== version || recipient.state !== 'Sent') return conflict();
      const state = !member(target,site) ? 'Withheld' : outcome === 'deliver' ? 'Delivered' : 'Failed';
      const event = {state,at,source:'Demo provider',recipient:target,requestedBy:actor.label,key,outcome};
      next = {...row,version:version+1,events:[...row.events,event],
        targets:row.targets.map(t => t === recipient ? {...t,state} : t)};
    } else {
      if (kind === 'bulletin' && !canPublish(actor)) return deny();
      if (recipients.some(t => !peers.some(p => p.id === t))) return deny();
      if (kind === 'bulletin' && recipients.length !== peers.length) return conflict();
      const state = kind === 'radio' ? 'Recorded' : 'Sent';
      const reference = (kind === 'radio' ? 'RAD-' : 'MSG-') + String(entries.size+1).padStart(3,'0');
      const targets = peers.filter(p => recipients.includes(p.id)).map(p => ({...p,state}));
      next = {organization,site,id:reference,version:1,kind,at,text:text.trim(),direction,
        author:{id:actor.id,label:actor.label},targets,events:[{state,at,source:actor.label,key}]};
    }
    const receipt = {key,id:next.id,version:next.version,at};
    entries.set(next.id,next);
    commands.set(key,{signature,receipt});
    // Exercise an ambiguous response only on first publication. Exact replay returns the stored receipt.
    if (lost) return json(503,{error:'Simulated confirmation loss'});
    return result(receipt);
  };
}
