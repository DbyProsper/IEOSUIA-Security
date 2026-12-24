import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {codespaceOrigins} from './codespace-origin.mjs';
import {createPreviewAuth} from './security-auth-preview.mjs';
import {provisionDatabase} from './mariadb-schema.mjs';
import {streamCount} from './mariadb-streams.mjs';

const env={CODESPACES:'true',CODESPACE_NAME:'synthetic-security-1234',
  GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:'app.github.dev'};
const cloud=codespaceOrigins(env);
const desk=cloud.origin(53400);
const request=(origin,host='localhost:53400')=>({method:'POST',url:'/auth/start',headers:{host,origin}});

test('Only the two preview ports are forwarded, and only in a Codespace',()=>{
  const config=JSON.parse(readFileSync(new URL('../../.devcontainer/devcontainer.json',import.meta.url)));
  assert.deepEqual(config.forwardPorts,[53400,53402]);
  assert.equal(config.otherPortsAttributes.onAutoForward,'ignore');
  assert.throws(()=>cloud.origin(53406));
  for(const overrides of [{CODESPACES:'false'},{CODESPACE_NAME:'x.example'},
    {GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:'example.org'}])
    assert.throws(()=>codespaceOrigins({...env,...overrides}));
  assert.equal(desk,'https://synthetic-security-1234-53400.app.github.dev');
});

test('Cross-origin forms and streams fail before loopback dispatch',()=>{
  for(const origin of [undefined,'null',cloud.origin(53402),desk+'.example','http://localhost:53400']) {
    const req=request(origin);
    req.headers['x-forwarded-host']=new URL(desk).host;
    assert.equal(cloud.prepare(req,53400),false);
    req.method='GET';
    req.headers.upgrade='websocket';
    assert.equal(cloud.prepare(req,53400),false);
  }
  assert.equal(cloud.prepare(request(desk,'unrelated.example'),53400),false);
  const same=request(desk);
  same.method='GET';
  same.headers.upgrade='websocket';
  assert.equal(cloud.prepare(same,53400),true);
  assert.equal(same.headers.origin,'http://127.0.0.1:53400');
});

test('Two independent browsers can sign in, sign out separately and use private portal redirects',async()=>{
  const auth=createPreviewAuth({cloud});
  auth.register(53402);
  auth.register(53400);
  async function call(port,method,url,cookie) {
    const origin=cloud.origin(port);
    const req={method,url,headers:{cookie,host:new URL(origin).host,origin:method==='POST'?origin:undefined}};
    assert.ok(cloud.prepare(req,port));
    const res={cookies:[],setHeader(){},appendHeader(k,v){this.cookies.push(v);},
      writeHead(status,headers){this.status=status;this.location=headers.Location;},
      end(body){this.body=body;}};
    await auth.intercept(req,res,port===53402);
    return res;
  }
  async function login(port) {
    const start=await call(port,'POST','/auth/start?page=incidents');
    const approval=start.body.match(/action="(\/auth\/approve\?state=[\w-]+)"/)[1];
    const flow=start.cookies[0].split(';')[0];
    const confirm=await call(port,'POST',approval,flow);
    const callback=await call(port,'GET',confirm.location,flow);
    assert.equal(callback.location,port===53400?'/#incidents':'/');
    const cookie=callback.cookies.find(value=>!value.includes('_flow='));
    assert.match(cookie,/^__Host-.*HttpOnly; SameSite=Strict; Path=\/; Max-Age=1800; Secure$/);
    return cookie.split(';')[0];
  }
  assert.equal((await call(53400,'GET','/auth/session')).status,401);
  const a=await login(53400),b=await login(53400),portal=await login(53402);
  assert.notEqual(a,b);
  await call(53400,'POST','/auth/logout',a);
  assert.equal((await call(53400,'GET','/auth/session',a)).status,401);
  assert.equal((await call(53400,'GET','/auth/session',b)).status,200);
  assert.equal((await call(53402,'GET','/auth/session',portal)).status,200);
});

test('Socket and Windows provisioning use the same streams and host-specific grants',async()=>{
  for(const host of ['localhost','127.0.0.1']) {
    const grants=[];
    let added=0;
    const db={async beginTransaction(){},async commit(){},async query(sql) {
      if(sql.includes('GET_LOCK'))return [{acquired:1}];
      if(sql.includes('FOR UPDATE'))return [];
      if(sql.startsWith('INSERT INTO preview_streams('))added++;
      if(sql.includes('COUNT(*)'))return [{n:22+added}];
      if(sql.startsWith('GRANT '))grants.push(sql);
    }};
    await provisionDatabase(db,'dell','A'.repeat(64),host);
    assert.equal(added,streamCount-22);
    assert.equal(grants.length,3);
    assert(grants.every(sql=>sql.endsWith("TO 'sec_dell'@'"+host+"'")));
    await assert.rejects(provisionDatabase(db,'dell','A'.repeat(64),'%'));
  }
});
