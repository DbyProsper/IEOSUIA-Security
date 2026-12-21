import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createPreviewAuth,demoLink} from './security-auth-preview.mjs';
import {signInPreview,startLogin} from './preview-login-helper.mjs';

async function setup(t) {
  let now=Date.now();
  const links=[{...demoLink}];
  const auth=createPreviewAuth({clock:()=>now,links,testPorts:true});
  const server=createServer(async(req,res)=>{
    if(!await auth.intercept(req,res)) res.end('protected');
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  auth.register(server.address().port);
  return {origin:'http://127.0.0.1:'+server.address().port,links,advance:ms=>now+=ms};
}

test('DELL registration only binds its two approved loopback callbacks',()=>{
  const auth=createPreviewAuth();
  assert.throws(()=>auth.register(53401),/Unregistered/);
  auth.register(53400);
  auth.register(53402);
});
test('Public platform loads locally and leaves the operations API protected',async t=>{
  const {origin}=await setup(t);
  const html=await (await fetch(origin+'/platform')).text();
  assert.match(html,/In control/);
  for(const path of ['/platform.css','/platform.js','/shield.js']){
    assert(html.includes(path));
    const asset=await fetch(origin+path);
    assert.equal(asset.status,200);
    assert.match(asset.headers.get('content-type'),path.endsWith('.js')?/javascript/:/css/);
  }
  assert.equal((await fetch(origin+'/api/preview/operations')).status,401);
  const cookie=await signInPreview(origin);
  assert.equal(await (await fetch(origin+'/platform',{headers:{cookie}})).text(),html);
});
test('SEC-002 preview requires consent, same origin and a current session',async t=>{
  const {origin,advance}=await setup(t);
  const read=cookie=>fetch(origin+'/api',{headers:{cookie}});
  assert.equal((await fetch(origin)).headers.get('referrer-policy'),'same-origin');
  assert.equal((await read('')).status,401);
  assert.equal((await fetch(origin+'/auth/start',{method:'POST'})).status,401);
  const cookie=await signInPreview(origin);
  assert.equal(await (await read(cookie)).text(),'protected');
  const out=await fetch(origin+'/auth/logout',{method:'POST',headers:{cookie,origin},redirect:'manual'});
  assert.equal(out.status,303);
  assert.equal((await read(cookie)).status,401);
  const second=await signInPreview(origin);
  advance(1800000);
  assert.equal((await read(second)).status,401);
});
test('SEC-002 preview rejects replay, missing binding, wrong state and expired authorization',async t=>{
  const {origin,advance}=await setup(t);
  const {callback,cookie}=await startLogin(origin);
  const redeem=(url,header=cookie)=>fetch(url,{headers:{cookie:header},redirect:'manual'});
  const failed=async response=>assert.match(await response.text(),/data-stage="expired"/);
  await failed(await redeem(callback,''));
  await failed(await redeem(callback.replace('state=','state=wrong')));
  assert.equal((await redeem(callback)).status,303);
  await failed(await redeem(callback));
  const next=await startLogin(origin);
  advance(300001);
  await failed(await redeem(next.callback,next.cookie));
});
test('SEC-002 preview rejects swapped codes, disabled accounts and identity collisions',async t=>{
  const {origin,links}=await setup(t);
  const a=await startLogin(origin),b=await startLogin(origin);
  const swapped=new URL(a.callback);
  swapped.searchParams.set('code',new URL(b.callback).searchParams.get('code'));
  assert.match(await (await fetch(swapped,{headers:{cookie:a.cookie}})).text(),/data-stage="expired"/);
  const cookie=await signInPreview(origin);
  links[0].enabled=false;
  assert.equal((await fetch(origin+'/api',{headers:{cookie}})).status,401);
  links[0].enabled=true;
  links.push({...demoLink});
  const attempt=await startLogin(origin);
  assert.match(await (await fetch(attempt.callback,{headers:{cookie:attempt.cookie}})).text(),/data-stage="expired"/);
});
