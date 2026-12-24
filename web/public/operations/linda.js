import {guideFor,introduction} from './linda-guides.js';
// Only catalog entries can become destinations. Text never becomes markup or a URL.
// Public demo deep links. The signed-in menu remains the source for active pages.
export const destinations = {
  'overview':'Overview',
  'stream':'Live feed',
  'alerts':'Alert queue',
  'sos':'SOS drill',
  'responses':'Response drill',
  'communications':'Messages & radio',
  'occurrence-book':'Occurrence book',
  'handover':'Shift handover',
  'incidents':'Incident log',
  'board':'Incident board',
  'activity':'Incident activity',
  'investigations':'Investigations',
  'follow-ups':'Follow-ups',
  'patrols':'Patrols',
  'routes':'Patrol routes',
  'runs':'Patrol execution',
  'escalations':'Patrol escalations',
  'qr':'QR credentials',
  'sites':'Sites',
  'posts':'Guard posts',
  'zones':'Geofences',
  'maps':'Site map',
  'inspections':'Inspections',
  'visitors':'Visitor log',
  'staff':'Guard profiles',
  'certifications':'Licences & training',
  'staffing':'Post staffing',
  'schedule':'Shift schedule',
  'swaps':'Shift swaps',
  'leave':'Leave & availability',
  'attendance':'Attendance',
  'corrections':'Corrections',
  'timesheets':'Timesheets',
  'vehicles':'Vehicles',
  'trips':'Vehicle trips',
  'equipment':'Equipment',
  'devices':'Device enrollment',
  'customers':'Customers',
  'contracts':'Contracts',
  'billing':'Client billing',
  'analytics':'Analytics',
  'report':'Shift report',
  'settings':'Company settings',
  'subscriptions':'Subscription',
  'sla':'SLA rules',
  'notifications':'SMS & push',
  'outbox':'Outbox',
  'offline':'Offline queue',
  'privacy':'Location privacy',
  'readiness':'Readiness',
  'incidents/new':'New incident',
};
export const portalDestinations={site:'Contracted site',week:'Reporting week',view:'Site report',
  filter:'Approved activity',export:'Download report'};
export const questionLimit=400,replyLimit=700,historyLimit=3;
export function localOnly(text){
  return /\b(sos|panic|distress|emergency|passwords?|tokens?|secrets?|credentials?|api[ _-]?key|dispatch help|send help|immediate danger)\b|@|https?:|\d{3}|[a-z0-9_.-]{24}|[\r\n]/i.test(text);
}
const aliases = {
  overview:'home dashboard sign in login demo start',
  stream:'realtime live feed events updates', alerts:'alarm acknowledge acknowledgement alerts queue',
  sos:'emergency panic sos distress', responses:'dispatch responder response eta',
  communications:'messaging chat radio messages', 'occurrence-book':'ob occurrence book logbook',
  handover:'handoff hand over briefing handover', incidents:'incidents cases evidence custody attachments',
  'incidents/new':'report incident new incident create incident log incident raise incident',
  board:'kanban board following', activity:'history activity audit', investigations:'investigate inquiry',
  'follow-ups':'actions tasks follow up', patrols:'round patrol patrols', routes:'routes setup checkpoint stops',
  runs:'execute start patrol scan scanner progress', scans:'scan scanner', escalations:'missed late overdue',
  qr:'qr codes tokens', sites:'locations premises sites', posts:'buildings posts property',
  zones:'geofence geofences zones radius boundary perimeter', maps:'google map maps gps location',
  inspections:'inspection supervisor checklist', visitors:'visit visitor access contractors',
  staff:'guard staff employee profile officer', certifications:'licence license psira renewal expiry training documents',
  staffing:'templates requirements coverage staffing', schedule:'roster rota shifts schedule scheduling conflict',
  swaps:'swap replace replacement', leave:'vacation absence availability time off',
  attendance:'clock in clock out check in check out attendance', corrections:'exception correct correction',
  timesheets:'payroll hours timesheet', vehicles:'fleet vehicle car maintenance', trips:'trip tracking telematics journey',
  equipment:'kit equipment inventory assets return issue', devices:'device phone enrol enroll revoke',
  customers:'clients customer contact', contracts:'agreement contract terms', billing:'accounting invoices charges',
  analytics:'analytics statistics metrics performance reports', report:'summary shift report',
  settings:'preferences company configuration', subscriptions:'payment payos plan subscription',
  sla:'sla automation deadlines', notifications:'sms push notify notifications', outbox:'delivery retries outbox',
  offline:'sync conflicts offline', privacy:'consent retention privacy lawful', readiness:'backup restore disaster recovery readiness',
  portal:'client portal', platform:'features modules platform capabilities', workflow:'tour how it works',
  teams:'teams roles', faq:'faqs questions pricing', site:'site location', week:'date period week',
  view:'report metrics sla coverage', filter:'activity events filter', export:'download export csv'
};
const phrases = [
  [/\b(new|create|report|file|raise|add|log) (an? )?incident\b/, 'incidents/new'],
  [/\b(clock|check|sign) (in|out)\b/, 'attendance'],
  [/\b(shift swap|swap shifts?|replacement)\b/, 'swaps'],
  [/\b(scheduled|on duty|duty roster|shift planning|plan shifts|working next week|overlaps?|overlapping|double booking)\b/,'schedule'],
  [/\b(investigate|investigation|investigations)\b/,'investigations'],
  [/\b(incident|case) (log|history|details|evidence)\b/, 'incidents'],
  [/\b(patrol routes?|route setup|add checkpoints?)\b/,'routes'],
  [/\b(start (a )?patrol|scan|scanner)\b/,'runs'],
  [/\b(late|missed|overdue) patrols?\b/,'escalations'],
  [/\b(client portal|customer portal)\b/,'portal'],
  [/\b(site map|google maps?)\b/,'maps'],
  [/\b(shift handover|hand over)\b/,'handover'],
  [/\b(time off|request leave)\b/,'leave']
];
export const hints = {
  incidents:'Choose an incident to see its case details and available evidence actions.',
  'incidents/new':'Open the incident form. You decide when to submit it.',
  alerts:'Select an alert to review its status and available acknowledgement actions.',
  attendance:'Clock actions depend on your current published assignment and the time of your shift.',
  maps:'Choose a site and check the provider and reading time before using the map.',
  schedule:'Choose a site and week to review coverage and scheduling conflicts.',
  routes:'Select a site to review routes and ordered checkpoints.',
  handover:'Check open items and occurrence book entries before handing over.'
};
const normalize = text=>text.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
export function answer(input,pages,previousId) {
  const query=normalize(input);
  const urgent=/\b(panic|sos|emergency|distress|dispatch help|send help|immediate danger)\b/.test(query);
  const greeting=query.replace(/^(?:(?:hi|hey|hello|good morning|good afternoon|good evening|linda|there)\b\s*)+/,'').trim();
  if(query&&!greeting)return {text:'Hey! It’s good to hear from you. What’s on your mind?',choices:[]};
  if(/^(how are you( doing)?|how s it going|how have you been)( today| linda)?$/.test(greeting))
    return {text:'I’m doing well, thanks for asking! How’s your day going?',choices:[]};
  if(/^(thanks|thank you|cheers)( so much| linda| a lot)?$/.test(greeting))
    return {text:'You’re welcome! I’m here if you need anything else.',choices:[]};
  if(/^(i m |i am |doing |pretty )?(good|well|fine|great|okay)( thanks)?$/.test(greeting))
    return {text:'Glad to hear it! What would you like to work on today?',choices:[]};
  const words=[...new Set(query.split(' ').filter(t=>t.length>1 && !/^(i|me|my|to|it|go|in|on|an|the|where|can|is|do|how|please|show|take|find|open|for|want|need|with|linda)$/.test(t)))];
  const followUp=/^(?:and |what about |how about )?(?:then what|what next|what s next|how do i do (?:it|that)|show me (?:the )?steps|step [123]|what does step [123] mean|where is that|what if (?:it|that) .*)$/.test(query);
  const preferred=urgent?'sos':phrases.find(([regex])=>regex.test(query))?.[1] ?? (followUp?previousId:null);
  const stem=t=>t.replace(/s$/,'');
  const results=pages.map(p=>{
    const label=normalize(p.label);
    const terms=new Set((label+' '+(aliases[p.id]||'')).split(' ').map(stem));
    let score=words.reduce((s,t)=>s+Number(terms.has(stem(t))),0);
    if (label===query) score+=20;
    else if ((' '+query+' ').includes(' '+label+' ')) score+=4;
    if (p.id===preferred) score+=12;
    if (p.id==='incidents/new' && preferred!==p.id) score=0;
    return {p,score};
  }).filter(r=>r.score).sort((a,b)=>b.score-a.score);
  const top=results[0];
  const choices=results.filter(r=>r.score>=top.score/2).slice(0,4).map(r=>r.p);
  const text=urgent?'This demo cannot send help or dispatch a response. For a real emergency, contact local emergency services.':
    !top?'Could you tell me a little more about what you’d like to do? I can help you find the right page.':
    choices.length>1?'Which of these pages do you need?':
    hints[top.p.id] || 'Choose '+top.p.label+' to continue.';
  return {text,choices};
}

// Keep the guide tied to the primary validated destination, including on a
// numbered follow-up. Never include chat text or server-supplied markup in steps.
export function guidance(query,choices,previous){
  const id=choices[0]?.id;
  if(!id || id==='sos')return;
  const reference=normalize(query).match(/\bstep (\d+)\b/);
  const reuse=previous?.id===id && (reference || /^(?:then what|what next|what s next|show me (?:the )?steps|where is that)$/.test(normalize(query)));
  const guide=reuse?previous:guideFor(id,query);
  if(!guide)return;
  return {id,...guide,highlight:reference&&reuse?Number(reference[1]):0};
}

export function guidedReply(query,text,choices,previous){
  const guide=guidance(query,choices,previous);
  return {text:guide?introduction(guide,choices[0].label):text,guide};
}

function mountLinda() {
  const nav=document.querySelector('#nav');
  const landing=document.querySelector('#start');
  const local=(id,label)=>({id,label,local:true});
  function pages(){
    if(landing) return [
      local('platform','Platform'),local('workflow','How it works'),local('teams','For teams'),local('faq','FAQs'),
      ...Object.entries(destinations).map(([id,label])=>({id,label:id==='overview'?'Sign in':label}))
    ];
    if(!nav) return Object.entries(portalDestinations).map(([id,label])=>local(id,label)).filter(p=>{
      const el=document.getElementById(p.id);
      return el && !el.hidden && !el.disabled;
    });
    const items=Array.from(nav.querySelectorAll('a:not([hidden])'),link=>({
      id:link.dataset.view||'portal',label:link.textContent.trim(),link,
      group:link.closest('.nav-group')?.querySelector('button').textContent.trim()
    }));
    if(document.querySelector('meta[name="operations-api"]') && items.some(p=>p.id==='incidents'))
      items.push({id:'incidents/new',label:'New incident',group:'Incidents'});
    return items;
  }
  const host=document.createElement('div');
  document.body.append(host);
  const ui=host.attachShadow({mode:'open'});
  ui.innerHTML='<link rel="stylesheet" href="/linda.css">'+
    '<button id="launcher" aria-expanded="false" aria-controls="panel"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 17a9 9 0 1 1 5 3l-6 1zM8 10h8m-8 4h5"/></svg>Ask Linda</button>'+
    '<div id="panel" hidden role="dialog" aria-label="Linda">'+
    '<div class="top"><b aria-hidden="true">L</b><div>Linda<small>Your AI assistant</small></div>'+
    '<button id="shortcuts" aria-label="Open shortcuts" title="Shortcuts">☷</button>'+
    '<button id="reset" aria-label="Start over" title="Start over">↺</button><button id="close" aria-label="Close Linda">×</button></div>'+
    '<div id="log" role="log" aria-label="Conversation"></div>'+
    '<form><input aria-label="Ask Linda a question" autocomplete="off" placeholder="Message Linda…" required><button aria-label="Send question">↑</button></form>'+
    '<small>Leave out private details. <button id="privacy" aria-expanded="false" aria-controls="notice">Chat privacy</button></small>'+
    '<p id="notice" hidden></p></div>';
  const el=s=>ui.querySelector(s);
  const log=el('#log'), panel=el('#panel'), launcher=el('#launcher'), input=el('form input');
  input.maxLength=questionLimit;
  const model=document.querySelector('meta[name="linda-model"]')?.content;
  const history=[];
  let pending,paused=false,lastGuide;
  el('#notice').textContent=model?
    'Linda sends your message and up to three recent exchanges to Google for replies. Keep names, incident details and credentials out of chat. Start over clears this page’s conversation.':
    'This page answers locally. Start over clears the conversation.';
  el('#privacy').onclick=()=>{
    const notice=el('#notice');
    notice.hidden=!notice.hidden;
    el('#privacy').setAttribute('aria-expanded',String(!notice.hidden));
  };
  function cancel(){
    pending?.abort();
    pending=null;
    el('#waiting')?.remove();
    el('form button').disabled=false;
  }
  function close(){
    cancel();
    panel.hidden=true;
    launcher.hidden=false;
    launcher.setAttribute('aria-expanded','false');
    launcher.focus({preventScroll:true});
  }
  function navigate(id){
    const page=pages().find(p=>p.id===id);
    if(!page) return reply('That page is unavailable here. Choose another destination.',[]);
    close();
    if(page.local){
      const target=document.getElementById(id);
      target.scrollIntoView({block:'start'});
      if(target.tabIndex<0)target.tabIndex=-1;
      target.focus({preventScroll:true});
    }else if(landing){
      landing.action='/auth/start?page='+encodeURIComponent(id);
      landing.requestSubmit();
    }else if(page.link) page.link.click();
    else location.hash=id;
  }
  function message(text,byUser=false){
    const row=document.createElement('div');
    row.className=byUser?'mine':'reply';
    row.textContent=text;
    log.append(row);
    while(log.childElementCount>24)log.firstChild.remove();
    return row;
  }
  function reply(text,options,menu='',guide){
    log.querySelectorAll('button').forEach(button=>button.remove());
    const row=message(text);
    function add(label,click){
      const button=document.createElement('button');
      button.textContent=label;
      button.onclick=click;
      row.append(button);
    }
    for(const p of options){
      add((landing&&!p.local&&p.id!=='overview'?'Sign in for ':'')+p.label+' →',()=>navigate(p.id));
      if(guide?.id===p.id){
        const list=document.createElement('ol');
        list.setAttribute('aria-label',p.label+' steps');
        for(const [i,step] of guide.steps.entries()){
          const item=document.createElement('li');
          item.textContent=step;
          if(i+1===guide.highlight)item.setAttribute('aria-current','step');
          list.append(item);
        }
        row.append(list);
      }
    }
    if(menu==='shortcuts' && nav){
      add('Browse sections ›',()=>{
        message('Browse sections',true);
        reply('Which part of the workspace do you need?',[],'sections');
        input.focus();
      });
    }
    if(menu==='sections'){
      const items=pages();
      for(const group of new Set(items.map(p=>p.group).filter(Boolean))){
        add(group+' ›',()=>{
          message(group,true);
          reply('Choose a page in '+group+'.',pages().filter(p=>p.group===group));
          input.focus();
        });
      }
      add('Show shortcuts',shortcuts);
    }
    log.scrollTop=Math.max(0,row.offsetTop-(guide?12:48));
  }
  function respond(query,raw,choices,online=false){
    const {guide,text}=guidedReply(query,raw,choices,lastGuide);
    if(guide)lastGuide=guide;
    if(online && !localOnly(text)){
      // Only eligible exchanges go back to the provider. Keep the actual list
      // available for questions like “what does step 2 mean?”.
      const context=guide?[text,choices[0].label,...guide.steps.map((s,i)=>(i+1)+'. '+s)].join(' '):text;
      history.push({question:query,reply:context.length<=replyLimit&&!localOnly(context)?context:text});
      if(history.length>historyLimit)history.shift();
    }
    reply(text,choices,'',guide);
  }
  function shortcuts(){
    const initial=nav?['maps','incidents','attendance']:landing?['workflow','platform','faq','overview']:null;
    const welcome=landing?'Hi, I’m Linda! Want a quick tour or help finding a feature?':
      nav?'Hi, I’m Linda! How can I help with your shift today?':'Hi, I’m Linda! What would you like to know about your site report?';
    reply(log.childElementCount?'Here are a few places to start.':welcome,
      pages().filter(p=>!initial||initial.includes(p.id)),'shortcuts');
  }
  function reset(){
    cancel();
    lastGuide=undefined;
    history.length=0;
    log.replaceChildren();
    input.value='';
    shortcuts();
    input.focus();
  }
  launcher.onclick=()=>{
    launcher.hidden=true;
    launcher.setAttribute('aria-expanded','true');
    panel.hidden=false;
    if(!log.querySelector('.mine'))reset();
    input.focus();
  };
  el('#close').onclick=close;
  el('#reset').onclick=reset;
  el('#shortcuts').onclick=()=>{cancel();shortcuts();input.focus();};
  ui.addEventListener('keydown',e=>{
    if(e.key==='Escape'){e.stopPropagation();close();}
  });
  el('form').onsubmit=async e=>{
    e.preventDefault();
    e.stopPropagation();
    const query=input.value.trim();
    if(!query||pending)return;
    input.value='';
    const currentPages=pages();
    const result=answer(query,currentPages,lastGuide?.id);
    // A direct reference to a numbered step can be resolved exactly here,
    // even when the previous exchange was local. Recheck the current menu.
    const referenced=lastGuide && /^(?:what (?:does|is) |(?:please )?(?:explain|show me|repeat) )?step \d{1,2}(?: mean)?$/.test(normalize(query))
      && currentPages.find(p=>p.id===lastGuide.id);
    message(query,true);
    if(referenced){
      respond(query,'',[referenced]);
      input.focus();
      return;
    }
    const wantsMenu=/^(show shortcuts|browse sections|shortcuts)$/i.test(query);
    if(!model||paused||localOnly(query)||wantsMenu){
      if(wantsMenu)shortcuts();
      else respond(query,result.text,result.choices);
      input.focus();
      return;
    }
    const controller=pending=new AbortController();
    el('form button').disabled=true;
    log.querySelectorAll('button').forEach(button=>button.remove());
    message('Linda is typing…').id='waiting';
    log.scrollTop=log.scrollHeight;
    let answered=false;
    try{
      const response=await fetch('/api/preview/linda',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({question:query,history}),signal:AbortSignal.any([controller.signal,AbortSignal.timeout(15000)])});
      const data=await response.json();
      if(controller.signal.aborted)return;
      if(response.ok && data.model===model && typeof data.reply==='string' && data.reply.trim() && Array.isArray(data.pages)){
        const current=pages();
        const choices=data.pages.map(id=>current.find(p=>p.id===id)).filter(Boolean);
        if(choices.length===data.pages.length){
          respond(query,data.reply,choices,true);
          answered=true;
        }
      }else if(data.code==='PAYMENT_REQUIRED')paused=true;
    }catch{/* Local suggestions remain available offline. */}
    finally{
      if(pending===controller){
        cancel();
        if(!answered)respond(query,result.text,result.choices);
        input.focus();
      }
    }
  };
  window.addEventListener('pagehide',()=>{lastGuide=undefined;history.length=0;log.replaceChildren();input.value='';close();});
}

if(typeof document!=='undefined')mountLinda();
