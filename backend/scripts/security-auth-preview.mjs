// SEC-002. Explicit local IEOSUIA Auth simulator for the two loopback demo surfaces.
// No external trust anchors, credentials, account linking or production fallback.
import {createHash,generateKeyPairSync,randomBytes,sign,verify} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import client from './ieosuia-auth.dell.json' with {type:'json'};

if(client.environment!=='local-simulator' || client.issuer!=='https://ieosuia-auth.invalid' ||
   client.algorithm!=='RS256' || client.method!=='S256' || client.status!=='BLOCKED_EXTERNAL')
  throw Error('Only the simulated IEOSUIA Auth registration is supported');
const registration=Object.freeze(client);
const root=new URL('../../web/public/operations/',import.meta.url);
const random=()=>randomBytes(32).toString('base64url');
const challenge=value=>createHash('sha256').update(value).digest('base64url');
const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
const sameSubject=(a,b)=>a.iss===b.iss && a.account_type===b.account_type && a.sub===b.sub;
const account={iss:registration.issuer,account_type:'fixture',sub:'9fd96dc7-7434-4d0a-a073-6509c9fc6423'};
export const demoLink=Object.freeze({...account,localId:'desk-preview',enabled:true});
const header=encode({typ:'JWT',alg:registration.algorithm,kid:'dell-ephemeral'});
const publicFiles=new Map([['/linda.js','text/javascript'],['/linda.css','text/css'],['/platform.css','text/css'],['/platform.js','text/javascript'],['/shield.js','text/javascript'],['/welcome.css','text/css'],['/welcome.js','text/javascript'],['/session.js','text/javascript']]);
publicFiles.set('/linda-guides.js','text/javascript');

export function createPreviewAuth({clock=Date.now,links=[demoLink],testPorts=false,cloud}={}) {
  const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
  const flows=new Map(),codes=new Map(),sessions=new Map(),origins=new Set();
  let name;
  function register(port) {
    if(!Number.isInteger(port)||port<1024||port>65535||origins.size>=2) throw Error('Invalid preview port');
    const origin='http://127.0.0.1:'+port;
    if(!testPorts && (!registration.redirectUris.includes(origin+'/auth/callback') ||
        !registration.postLogoutRedirectUris.includes(origin+'/'))) throw Error('Unregistered local callback');
    origins.add(origin);
    name??=(cloud?'__Host-':'')+'security_demo_'+port;
  }
  function resolve(identity) {
    const matches=links.filter(link=>sameSubject(link,identity));
    return matches.length===1 && matches[0].enabled && matches[0].localId===demoLink.localId;
  }
  function cookie(req,key) {
    return req.headers.cookie?.split(/;\s*/).find(item=>item.startsWith(key+'='))?.slice(key.length+1);
  }
  function set(res,key,value,seconds) {
    res.appendHeader('Set-Cookie',key+'='+value+'; HttpOnly; SameSite=Strict; Path=/; Max-Age='+seconds+(cloud?'; Secure':''));
  }
  function current(req) {
    const id=cookie(req,name),session=sessions.get(id);
    if(!session) return false;
    if(session.until<=clock() || !resolve(session.identity)) { sessions.delete(id); return false; }
    return true;
  }
  function store(map,key,value) {
    for(const [id,item] of map) if(item.until<=clock()) map.delete(id);
    if(map.size>=128) map.delete(map.keys().next().value);
    map.set(key,value);
  }
  // In-process authorization server. Only the fixed fictional desk can consent.
  function authorize(flow) {
    const code=random();
    store(codes,code,{redirect:flow.redirect,nonce:flow.nonce,hash:flow.hash,until:flow.until});
    return code;
  }
  function exchange(code,verifier,redirect) {
    const grant=codes.get(code);
    codes.delete(code);
    if(!grant || grant.until<=clock() || grant.hash!==challenge(verifier) || grant.redirect!==redirect) return;
    const iat=Math.floor(clock()/1000);
    const payload=header+'.'+encode({...account,aud:registration.clientId,nonce:grant.nonce,iat,exp:iat+300});
    return payload+'.'+sign('RSA-SHA256',Buffer.from(payload),privateKey).toString('base64url');
  }
  function validate(token,nonce) {
    if(!token) return;
    const [meta,body,sig]=token.split('.');
    if(meta!==header || !verify('RSA-SHA256',Buffer.from(meta+'.'+body),publicKey,Buffer.from(sig,'base64url'))) return;
    const claims=JSON.parse(Buffer.from(body,'base64url'));
    const now=Math.floor(clock()/1000);
    if(claims.aud!==registration.clientId || claims.nonce!==nonce || !sameSubject(claims,account) ||
        !Number.isInteger(claims.iat) || claims.iat>now || claims.exp!==claims.iat+300 || claims.exp<=now ||
        !resolve(claims)) return;
    return {...account};
  }
  async function intercept(req,res,portal=false) {
    const origin='http://'+req.headers.host;
    const url=new URL(req.url,origin);
    const send=(status,type,body)=>{
      res.writeHead(status,{'Content-Type':type+'; charset=utf-8'});
      res.end(body);
      return true;
    };
    const reject=()=>send(401,'application/json','{"code":"AUTHENTICATION_REQUIRED"}');
    const go=path=>{res.writeHead(303,{Location:path});res.end();return true;};
    const render=async(stage,state='')=>{
      if(!portal && stage==='welcome')return send(200,'text/html',await readFile(new URL('platform.html',root)));
      const html=await readFile(new URL('welcome.html',root),'utf8');
      return send(200,'text/html',html.replaceAll('{{stage}}',stage).replaceAll('{{state}}',state)
        .replace('{{headline}}',portal?'Your sites,<br><em>at a glance.</em>':'One desk for<br><em>every shift.</em>')
        .replace('{{summary}}',portal?'Review coverage, patrols and incident reports for your contracted sites.':
          'Coordinate your guards, track patrols and follow incidents from the first alert to handover.')
        .replaceAll('{{destination}}',portal?'Client portal':'Operations workspace'));
    };
    if(!origins.has(origin) || url.origin!==origin) return reject();
    // Preserve the Origin header on same-origin form submissions.
    res.setHeader('Referrer-Policy','same-origin');
    const get=req.method==='GET' || req.method==='HEAD';
    const post=req.method==='POST' && req.headers.origin===origin;
    const binding=name+'_flow';
    const redirect=origin+'/auth/callback';
    if(get && publicFiles.has(req.url)) return send(200,publicFiles.get(req.url),await readFile(new URL(req.url.slice(1),root)));
    if(get && req.url==='/auth/session') return current(req)?send(200,'application/json','{"mode":"demo"}'):reject();
    if(post && req.url==='/auth/logout') {
      sessions.delete(cookie(req,name));
      flows.delete(cookie(req,binding));
      set(res,name,'',0);
      set(res,binding,'',0);
      return go('/');
    }
    if(post && url.pathname==='/auth/start') {
      const verifier=random(),state=random(),id=random();
      const target=url.searchParams.get('page')??'';
      const next=!portal && /^[a-z][a-zA-Z0-9/-]{0,150}$/.test(target)?'/#'+target:'/';
      store(flows,id,{verifier,hash:challenge(verifier),state,nonce:random(),until:clock()+300000,redirect,next});
      set(res,binding,id,300);
      return render('confirm',state);
    }
    if(url.pathname==='/auth/approve' || url.pathname==='/auth/callback') {
      const id=cookie(req,binding),flow=flows.get(id);
      if(!flow || flow.redirect!==redirect || flow.until<=clock() || url.searchParams.get('state')!==flow.state)
        return render('expired');
      if(post && url.pathname==='/auth/approve' && !flow.issued) {
        flow.issued=true;
        return go('/auth/callback?state='+flow.state+'&code='+authorize(flow));
      }
      if(!get || url.pathname!=='/auth/callback' || !flow.issued) return render('expired');
      flows.delete(id);
      set(res,binding,'',0);
      const identity=validate(exchange(url.searchParams.get('code'),flow.verifier,redirect),flow.nonce);
      if(!identity) return render('expired');
      sessions.delete(cookie(req,name));
      const sessionId=random();
      store(sessions,sessionId,{identity,until:clock()+1800000});
      set(res,name,sessionId,1800);
      return go(flow.next);
    }
    if(!portal && get && url.pathname==='/platform')return render('welcome');
    if(current(req)) return false;
    if(get && (url.pathname==='/' || (!portal && ['/index.html','/operations/','/operations/index.html'].includes(url.pathname))))
      return render('welcome');
    return reject();
  }
  function decorate(html) {
    return html.replace('</head>','<script defer src="/session.js"></script></head>')
      .replace('<!-- session -->','<form class="logout" method="post" action="/auth/logout"><button type="submit">Sign out</button></form>');
  }
  return {register,current,intercept,decorate,cloud};
}
