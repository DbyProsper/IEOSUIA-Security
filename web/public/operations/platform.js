const $=id=>document.getElementById(id);
const start=$('start');
const destination=location.hash.slice(1);
if(destination && !['platform','workflow','teams','faq'].includes(destination)){
  start.action='/auth/start?page='+encodeURIComponent(destination);
}
const menu=$('menu');
function collapse(){menu.setAttribute('aria-expanded','false')}
menu.onclick=()=>menu.setAttribute('aria-expanded',String(menu.getAttribute('aria-expanded')!=='true'));
$('links').onclick=collapse;
document.addEventListener('keydown',e=>{if(e.key==='Escape'){collapse();menu.focus()}});
const features=[
  ['Give every alert an owner','When several sites call at once, see which alarms still need a response and who has taken responsibility.','Acknowledge SOS and overdue patrol alerts','Track dispatch, arrival and resolution times','Hand over open incidents with the radio log','alerts','alert queue'],
  ['Find coverage gaps before shift change','Replace the roster spreadsheet and the last-minute phone tree with a single view of who can cover each post.','Set staffing levels and required skills','Check for conflicts, leave and expired credentials','Approve replacements and review clock exceptions','schedule','shift schedule'],
  ['Know which patrols actually happened','Answer a client’s question about a missed round with a checkpoint history instead of searching through messages.','Define routes and checkpoint windows','Verify scans and flag late or missed visits','Review offline events and resolve conflicts','routes','patrol routes'],
  ['Keep the evidence with the incident','Follow each case from the initial occurrence book entry to investigation and closure.','Record the incident and its severity','Follow evidence custody and review actions','Assign follow-ups and check outstanding work','incidents','incident log'],
  ['Show clients the work behind the invoice','Turn coverage, attendance and response records into service reviews that explain where a target was missed.','Compare site activity with agreed SLA terms','Review attendance before payroll handoff','Share scoped service reports through the client portal','analytics','analytics']
];
const links=[...$('modules').children];
function choose(i){
  const [title,body,a,b,c,route,label]=features[i];
  Array.from($('choices').children).forEach((btn,n)=>btn.setAttribute('aria-pressed',String(n===i)));
  $('detail').innerHTML=`<h3>${title}</h3><p>${body}</p><ul><li>${a}</li><li>${b}</li><li>${c}</li></ul><form method="post" action="/auth/start?page=${route}"><button>Try the ${label} demo →</button></form>`;
}
links.forEach((a,i)=>{
  const btn=document.createElement('button');
  btn.innerHTML=a.innerHTML;
  btn.onclick=a.onclick=()=>choose(i);
  $('choices').append(btn);
});
choose(0);
const steps=[
  ['22:10','Patrol overdue','The guard’s scan at Gate 04 is late. The controller sees the site, missed checkpoint and time due in the alert queue.','Acknowledge alert'],
  ['22:11','Controller assigned','The acknowledgement records who took the call and when. A radio check gets no answer, so the controller requests a site visit.','Dispatch responder'],
  ['22:16','Responder on site','The responder finds a jammed gate and confirms the guard is safe. The controller logs the arrival and assigns a repair follow-up.','Record handover'],
  ['22:30','The next shift has the details','The supervisor takes over the repair. The client report shows the missed scan and response timeline. The missed checkpoint stays on record.','Replay example']
];
let active=0;
function show(n){
  active=n;
  const [time,title,body,action]=steps[n];
  $('step').innerHTML=`<p class="kicker">0${n+1} / 04 &nbsp; · &nbsp; ${time} SAST</p><h3>${title}</h3><p>${body}</p>`;
  $('prev').disabled=n===0;
  $('next').textContent=action+' →';
  $('beacon').style.fill=['#ffb260','#feea8d','#bafa77','#bafa77'][n];
  $('beacon').style.transform=n===1?'translate(415px,121px)':'translate(319px,165px)';
}
$('prev').onclick=()=>show(active-1);
$('next').onclick=()=>show((active+1)%steps.length);
show(0);
if('IntersectionObserver' in window){
  const observer=new IntersectionObserver(entries=>entries.forEach(e=>{
    if(e.isIntersecting){e.target.classList.remove('pending');observer.unobserve(e.target)}
  }));
  document.querySelectorAll('.reveal').forEach(el=>{el.classList.add('pending');observer.observe(el)});
}
document.addEventListener('submit',e=>{
  const button=e.submitter;
  if(!button)return;
  button.disabled=true;
  button.setAttribute('aria-busy','true');
});
window.addEventListener('pageshow',()=>{
  document.querySelectorAll('[aria-busy]').forEach(btn=>{btn.disabled=false;btn.removeAttribute('aria-busy')});
});
function progress(){
  $('progress').style.transform='scaleX('+scrollY/Math.max(1,document.documentElement.scrollHeight-innerHeight)+')';
}
addEventListener('scroll',progress,{passive:true});
progress();
