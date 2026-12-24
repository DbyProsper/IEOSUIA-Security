// SEC-033. The database preview rebuilds the feed from committed company records.
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { acceptStream } from './stream-socket.mjs';

const pageSize = 6;
const actions = {new:'Alert raised',claim:'Alert claimed',acknowledge:'Alert acknowledged',
  resolve:'Alert resolved',reopen:'Alert reopened',reassign:'Alert reassigned',escalate:'Alert escalated',note:'Alert note added'};
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const samples = ['Shift briefing available','Training register updated','Equipment check logged','Site report received'];

export function demoSessions(sites) {
  const all = sites.map(({name},index) => ({id:String(index+1),name}));
  return [
    {id:'operator-01',company:'A',label:'Operator 01',sites:[all[3],all[0]]},
    {id:'manager-01',company:'A',label:'Operations manager',sites:all},
    {id:'manager-02',company:'B',label:'Operations manager',sites:[{id:'1',name:'Hillcrest Plaza'}]},
  ];
}

export function siteStreamSessions(sites,roster,managers) {
  const site = n => ({id:String(n),name:sites[n-1].name});
  return roster.flatMap(({org,index,people}) => [
    ...people.filter(p=>!p.supervisor).map(({id,label})=>({
      id,label,company:org,sites:[site(index+1)],queue:true
    })),
    ...managers.filter(m=>m.org===org && m.role==='operations_manager').map(m=>({
      id:m.id,label:m.label,company:org,sites:m.sites.map(site),queue:false
    }))
  ]);
}

export function eventStreamPreview(shift,readForm,sessions = demoSessions(shift.sites),store,storage) {
  const secret = randomBytes(32), log = [], clients = new Set(), commands = new Map();
  const path = '/api/preview/operations/events';
  // Only the demo selector is public. Site lists travel on the scoped socket.
  shift.streamProfiles = sessions.map(({id,company,label,queue}) => ({id,company,label,queue}));
  function scope(session,site) {
    const p = sessions.find(s => s.id === session && !s.revoked);
    if (!p || !p.sites.length || (site !== 'all' && !p.sites.some(s => s.id === site))) return;
    const allowed = p.sites.filter(s => site === 'all' || s.id === site);
    const identity = JSON.stringify([shift.shiftId,p.company,session,site,p.sites.map(s => s.id)]);
    return {identity,company:p.company,session,site,allowed};
  }
  const cursor = (s,n) => n + '.' + createHmac('sha256',secret).update(s.identity + ':' + n).digest('base64url');
  function position(s,token) {
    const n = Number(token.split('.')[0]);
    return Number.isSafeInteger(n) && n >= 0 && token === cursor(s,n) ? n : -1;
  }
  function visible(s,e) {
    return s.company === e.company && s.allowed.some(site => site.id === e.site);
  }
  function packet(s,rows,start,end,type) {
    return {type,session:s.session,site:s.site,shiftId:shift.shiftId,company:s.company,
      ...(['snapshot','ready'].includes(type) ? {sites:s.allowed} : {}),
      start,end,cursor:cursor(s,end),older:start ? cursor(s,start) : null,
      rows:rows.slice(start,end).map(({company,...row},i) => ({...row,seq:start+i+1,
        siteName:s.allowed.find(site => site.id === row.site).name}))};
  }
  function active(client) {
    const {s,ws} = client;
    if (client.authorized() && scope(s.session,s.site)?.identity === s.identity) return true;
    clients.delete(client);
    ws.close(4403);
    return false;
  }
  function publish(company,site,fields) {
    // A restored snapshot keeps the same IDs and times. Cursor permissions still expire with the shift.
    const id=store ? createHash('sha256').update(JSON.stringify([company,site,fields.category,
      fields.reference,fields.detail,fields.version,fields.at])).digest('hex') : randomUUID();
    const event = {company,site,id,publishedAt:store?fields.at:new Date().toISOString(),...fields};
    log.push(event);
    for (const client of clients) {
      if (!active(client) || !visible(client.s,event)) continue;
      client.rows.push(event);
      const n = client.rows.length;
      client.ws.send(packet(client.s,client.rows,n-1,n,'update'));
    }
    return event.id;
  }
  // Project only approved display fields. Exclude note contents and all command keys.
  function announce(row,response,company) {
    const event = response ?? row.history.at(-1);
    publish(company ?? 'A',String(row.site+1),{category:response ? 'Response' : 'Alert',
      title:response ? 'Response ' + response.state.toLowerCase().replaceAll('_',' ') : actions[event.action],
      reference:response?.reference ?? row.id,detail:company ? row.id : row.name,priority:row.priority,
      at:event.at,version:event.version,actor:event.actor});
  }
  function sample(company,site,at=new Date().toISOString()) {
    const index = log.filter(e => e.company === company && e.site === site && e.category === 'Training').length;
    return publish(company,site,{category:'Training',title:samples[index%samples.length],
      reference:'DEMO-' + site + '-' + (index+1),detail:'Simulated site update',priority:null,
      at,version:1,actor:'Demo feed'});
  }
  store?.register('stream-sample',({org,actor,key,requestId,at,location,filter})=>{
    const s=scope(actor,filter);
    if(!s || s.company!==org || s.allowed[0].id!==location || commands.has(key))
      throw new Error('Invalid stream sample');
    commands.set(key,{identity:s.identity,id:sample(org,location,at),requestId});
  });
  if (!shift.siteStreamDemo) sample('B','1');

  async function handle(request,json) {
    if (request.method !== 'POST') return json(405,{error:'Method unavailable'});
    const {input,error,status} = await readForm(request);
    if (error) return json(status,{error});
    const {shiftId,site,before} = input ?? {};
    const s = scope(request.headers['x-demo-actor'],site);
    if (!s || shiftId !== shift.shiftId) return json(403,{error:'Stream unavailable'});
    const invalid = () => json(400,{error:'Invalid stream request'});
    if (request.url === path + '/history') {
      if (typeof before !== 'string' || Object.keys(input).length !== 3) return invalid();
      const end = position(s,before);
      const rows = log.filter(e => visible(s,e));
      if (end <= 0 || end > rows.length) return json(409,{error:'Invalid history position'});
      return json(200,packet(s,rows,Math.max(0,end-pageSize),end,'history'));
    }
    const key = request.headers['idempotency-key'];
    if (!uuid.test(key ?? '') || Object.keys(input).length !== 2) return invalid();
    const prior = commands.get(key);
    if (prior && prior.identity !== s.identity || !prior && commands.size >= 1000)
      return json(409,{error:'Sample unavailable'});
    if(store) {
      if(!prior && (store.used(s.company,key) || !await store.save(s.company,{kind:'stream-sample',key,
        actor:s.session,filter:s.site,location:s.allowed[0].id,at:new Date().toISOString(),requestId:randomUUID()})))
        return json(409,{error:'Sample unavailable'});
      const {id,requestId}=commands.get(key);
      return json(200,{id,requestId});
    }
    if (!prior) commands.set(key,{identity:s.identity,id:sample(s.company,s.allowed[0].id)});
    return json(200,{id:commands.get(key).id});
  }
  function attach(server,auth) {
    let stopped=false;
    server.on('upgrade',(request,socket,head) => {
      if(auth?.cloud && !auth.cloud.prepare(request,server.address().port)) return socket.destroy();
      if(!storage) return open(request,socket,head);
      if(!auth?.current(request)) return socket.destroy();
      socket.on('error',()=>socket.destroy());
      storage.run(null,()=>socket.destroy(),()=>open(request,socket,head));
    });
    function open(request,socket,head) {
      if(stopped || socket.destroyed) return socket.destroy();
      const authorized=()=>!auth || auth.current(request);
      if(!authorized()) return socket.destroy();
      if (!request.url.startsWith(path + '?') || clients.size >= 32) return socket.destroy();
      const ws = acceptStream(request,socket,head,'127.0.0.1:' + server.address().port);
      if (!ws) return;
      const params = new URLSearchParams(request.url.slice(path.length+1));
      const s = scope(params.get('session'),params.get('site'));
      if (!s || params.get('shift') !== shift.shiftId || params.size !== 4 || !params.has('after')) return ws.close(4403);
      const rows = log.filter(e => visible(s,e));
      const after = params.get('after');
      const start = after ? position(s,after) : Math.max(0,rows.length-pageSize);
      if (start < 0 || start > rows.length) return ws.close(4409);
      // Snapshot, replay and registration are synchronous. Catch up in bounded batches.
      for (let i=start;i<rows.length;i+=pageSize) {
        if (!ws.send(packet(s,rows,i,Math.min(i+pageSize,rows.length),after ? 'replay' : 'snapshot'))) return;
      }
      if (!ws.send(packet(s,rows,rows.length,rows.length,'ready'))) return;
      const client = {s,ws,rows,socket,authorized};
      clients.add(client);
      socket.on('close',() => clients.delete(client));
    }
    const disconnect=()=>{for(const c of clients) c.socket.destroy();};
    function beat() {
      for (const c of clients) if (active(c)) c.ws.send({type:'heartbeat',end:c.rows.length});
    }
    const heartbeat = setInterval(() => {
      if(!clients.size || stopped) return;
      if(storage) storage.run(null,disconnect,beat);
      else beat();
    },3000);
    heartbeat.unref();
    server.once('close',() => clearInterval(heartbeat));
    server.on('preview-stop',() => { stopped=true;disconnect(); });
  }
  return {handle,announce,attach};
}
