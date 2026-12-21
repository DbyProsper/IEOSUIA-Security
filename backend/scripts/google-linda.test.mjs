import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {mapsExample} from './maps-preview.mjs';
import {browserKey,serveGoogleFrame,siteContext} from './google-maps-preview.mjs';
import {answer,destinations} from '../../web/public/operations/linda.js';

const pages=Object.entries(destinations).map(([id,label])=>({id,label}));
test('Linda knows the active DELL menu and can route by label',async()=>{
  const index=await readFile(new URL('../../web/public/operations/index.html',import.meta.url),'utf8');
  const ids=[...index.matchAll(/data-view="([^"]+)"/g)].map(m=>m[1]);
  // Patrol execution replaces the standalone scanner in the integrated workspace.
  assert.deepEqual(pages.map(p=>p.id),ids.filter(id=>id!=='scans').concat('incidents/new'));
  for(const p of pages)assert.equal(answer(p.label,pages).choices[0]?.id,p.id);
});
test('Linda matches common tasks, offers choices and never invents destinations',()=>{
  for(const [input,id] of Object.entries({
    'report an incident':'incidents/new','show me the site map':'maps','where do I clock in?':'attendance',
    'patrol routes':'routes','swap shifts':'swaps','payroll':'timesheets','request leave':'leave',
    'missed patrols':'escalations','acknowledge alert':'alerts','scan a checkpoint':'runs'
  }))assert.equal(answer(input,pages).choices[0]?.id,id,input);
  assert.ok(answer('shift',pages).choices.length>1);
  assert.deepEqual(answer('https://example.invalid',pages).choices,[]);
  assert.deepEqual(answer('site map',pages.filter(p=>p.id==='overview')).choices,[]);
  assert.match(answer('SOS',pages).text,/cannot send help/);
});
test('Only an explicitly separate, syntactically safe Maps browser key is admitted',()=>{
  const secret='private'.repeat(6);
  const key='browser'.repeat(6);
  for(const value of [undefined,'',secret,123,key+'">']) {
    assert.equal(browserKey({GOOGLE_MAPS_BROWSER_KEY:value,GEMINI_API_KEY:secret}),null);
  }
  assert.equal(browserKey({GOOGLE_MAPS_BROWSER_KEY:key,GEMINI_API_KEY:secret}),key);
});
const now=1800000000000;
test('Renderer limits embedding to the workspace, sends only the origin and starts without keys',async()=>{
  const render=async()=>{
    const headers={};
    let html;
    await serveGoogleFrame({
      removeHeader:name=>assert.equal(name,'X-Frame-Options'),
      setHeader:(name,value)=>{headers[name]=value;},
      writeHead:status=>assert.equal(status,200),
      end:body=>{html=body;}
    },assert.fail,'http://127.0.0.1:53400');
    assert.equal(headers['Referrer-Policy'],'origin');
    const policy=headers['Content-Security-Policy'].split('; ');
    assert.ok(policy.includes('frame-ancestors http://127.0.0.1:53400'));
    assert.ok(policy.includes('sandbox allow-scripts allow-same-origin'));
    const nonce=html.match(/<script nonce="([^"]+)"/)[1];
    assert.ok(headers['Content-Security-Policy'].includes("'nonce-"+nonce+"'"));
    assert.doesNotMatch(html,/GEMINI_API_KEY|GOOGLE_MAPS_BROWSER_KEY|[?&]key=/);
    return nonce;
  };
  assert.notEqual(await render(),await render());
});
const fixture=()=>mapsExample([1,2,3,4].map(id=>({name:'Site '+id,x:20,y:40})),now);
test('Geographic context is limited to authorized, consented, current site references',()=>{
  const atlas=fixture();
  const model={sites:[{id:1,site:{x:20,y:40},consent:true}]};
  const read=(id=1,time=now)=>siteContext('maps',model,id,atlas,time);
  assert.deepEqual(read(),{point:{lat:-26.201,lng:28.042},ttl:300000});
  assert.equal(read(2),null);
  assert.equal(read(3),null);
  assert.equal(read(1,now+86400000),null);
  const row=atlas.rows[0];
  row.consent=false;
  assert.equal(read(),null);
  row.consent=true;
  row.outcome='OFFLINE';
  assert.equal(read(),null);
  row.outcome='READY';
  row.cache.body.geocode.x=42;
  assert.equal(read(),null);
});
test('Views cannot substitute another site or send operational records to the frame',()=>{
  const atlas=fixture();
  for(const [route,model] of Object.entries({
    'patrol-routes':{sites:[{site:1}]},zones:{sites:[{site:1,mapAvailable:true,consent:true}]},
    trips:{sites:[{id:1}],rows:[{from:0,to:1}]},'response-drill':{site:1,rows:[{site:0}]},
    attendance:{site:1,policy:{consentId:'test'},samples:[{metres:4}]}
  })){
    const read=(org,site)=>siteContext(route,{...model,org},site,atlas,now);
    assert.deepEqual(Object.keys(read('A',1)),['point','ttl']);
    assert.equal(read('B',1),null);
    assert.equal(read('A',2),null);
  }
  assert.equal(siteContext('attendance',{site:1,org:'A',samples:[]},1,atlas,now),null);
});
