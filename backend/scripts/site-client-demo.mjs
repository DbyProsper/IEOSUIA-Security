// SEC-040. Historical samples only. The client server never exposes the operations API.
import {randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import example from '../../web/public/operations/example.cjs';
import {incidentDesk} from './incident-desk-preview.mjs';
import {prepareSiteBooks,redactedBook} from './occurrence-book-preview.mjs';
import {moveDate} from './contract-terms.mjs';
import {portalExample,startClientPreview} from './client-portal-preview.mjs';

// Run the SEC-026 lifecycle in memory. The acknowledgement is a separate
// published service time, never inferred from triage or witnessed closure.
async function closeCase(shift,org,site,at,category) {
  const supervisor=shift.bookActors.find(a=>a.role==='supervisor');
  const access={handsets:[{site,org,device:supervisor.device,guardian:supervisor.id,actors:[supervisor]}]};
  let now=Date.parse(at),row;
  const desk=incidentDesk(shift,req=>({input:req.input}),()=>now,access);
  const operator='operator-'+org;
  async function step(op,extra={}) {
    const commandId=randomUUID();
    const input={shiftId:shift.shiftId,org,site,id:row?.id??'',version:row?.version??0,op,commandId,
      ...(op==='evidence'?{}:{note:'PRIVATE_CASE_NOTE'}),...extra};
    const headers={'x-demo-actor':op==='close'?supervisor.id:operator,'idempotency-key':commandId};
    await desk.handle({method:'POST',headers,input},(status,result)=>{
      if(status!==200) throw new Error('Cannot prepare historical incident '+op);
      row=result.cases[0];
    });
    now+=10*60000;
  }
  await step('report',{category,severity:'Medium'});
  await step('triage');
  await step('assign',{target:operator});
  await step('investigate');
  await step('evidence');
  await step('resolve');
  await step('close',{witnessed:true});
  return row;
}

export async function siteClientExample() {
  const db=portalExample();
  // Bind each separately approved public summary to its exact private source.
  // Site-local case and book numbers may repeat between fixtures.
  const sources=new Map();
  for(const contract of db.contracts.filter(c=>c.site===1 || c.site===4)) {
    const {site,client,org}=contract;
    const company=org===1?'A':'B';
    contract.grants.push('occurrences');
    for(const incident of db.events.filter(e=>e.site===site && e.kind==='Incident' && e.approved)) {
      const {week}=incident;
      const shift={...example(),shiftId:randomUUID(),scanActors:['supervisor','guard'].map(role=>({
        role,org:company,site,id:role+'-'+company,label:'PRIVATE_STAFF',device:'demo-'+site
      }))};
      const books=shift.sites.map(()=>[]);
      prepareSiteBooks(shift,books,Date.parse(moveDate(week,2)+'T18:00:00+02:00'));
      const record=await closeCase(shift,company,site,incident.at,site===1?'Equipment fault':'Lighting issue');
      const binding={org,client,site,week,company};
      sources.set(incident,{...binding,record,id:record.id,version:record.version});
      const entries=books[site-1];
      const entry=redactedBook(entries,'all')[0];
      const occurrence={org,client,site,week,approved:true,kind:'Occurrence',id:entry.id,at:entry.at,
        title:'Key check completed',summary:'The site key check was completed. All keys were accounted for.'};
      db.events.push(occurrence);
      sources.set(occurrence,{...binding,entries,id:entry.id});
    }
  }
  db.sources=sources;
  db.projectActivity=row=>{
    if(row.kind==='Patrol') return row;
    const source=sources.get(row);
    if(!source || !['org','client','site','week'].every(k=>source[k]===row[k])) return;
    if(row.kind==='Occurrence' && source.entries) {
      const entry=redactedBook(source.entries,'all').find(e=>e.id===source.id);
      if(!entry || entry.id!==row.id || entry.at!==row.at || source.entries.some(e=>e.correctionOf===entry.id)) return;
      return row;
    }
    const r=source.record;
    if(row.kind!=='Incident' || !r || r.org!==source.company || r.site!==row.site || r.id!==source.id ||
       r.version!==source.version || r.state!=='Closed' || r.history.at(-1)?.witnessed!==true ||
       Date.parse(r.loggedAt)!==Date.parse(row.at)) return;
    return {...row,closedAt:r.history.at(-1).at};
  };
  return db;
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const server=await startClientPreview(53385,{db:await siteClientExample()});
  console.log('http://127.0.0.1:'+server.address().port+'/');
}
