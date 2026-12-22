import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {createLinda,model,suggest} from './linda-preview.mjs';
import {answer,destinations} from '../../web/public/operations/linda.js';

const question='Where can I see which guards are scheduled next week?';
const key='fictional-server-key';
const fake=(pages,override={})=>Response.json({status:'completed',model,steps:[
  {type:'thought'},{type:'model_output',content:[{type:'text',text:JSON.stringify({pages})}]}
],...override});

function send(handle,text=question,portal=false,headers={}){
  const req=Readable.from([Buffer.from(JSON.stringify({question:text}))]);
  req.method='POST';
  req.headers={origin:'http://127.0.0.1:'+(portal?'53402':'53400'),'content-type':'application/json',...headers};
  return handle(req,(status,body)=>({status,body}),portal);
}

test('Linda sends a stateless question with the server key in a header and returns only menu IDs',async()=>{
  const result=await suggest(question,false,key,async(url,options)=>{
    assert.equal(url,'https://generativelanguage.googleapis.com/v1beta/interactions');
    assert.equal(options.redirect,'error');
    assert.equal(options.headers['x-goog-api-key'],key);
    assert.equal(options.body.includes(key),false);
    const body=JSON.parse(options.body);
    assert.equal(body.model,'gemini-3.5-flash-lite');
    assert.equal(body.store,false);
    assert.equal(body.input,question);
    assert.deepEqual(Object.keys(body).sort(),['generation_config','input','model','response_format','store','system_instruction']);
    return fake(['schedule','schedule']);
  });
  assert.deepEqual(result,{model,pages:['schedule']});
  const local=Object.entries(destinations).map(([id,label])=>({id,label}));
  assert.equal(answer(question,local).choices[0].id,'schedule');
});

test('Linda rejects foreign menu IDs, arbitrary URLs, unexpected models and failed completions',async()=>{
  for(const pages of [['schedule'],['https://example.invalid'],['constructor'],['view','view','view','view'],[null]]){
    assert.equal((await suggest(question,true,key,async()=>fake(pages))).code,'INVALID_NAVIGATION');
  }
  for(const override of [{model:'different'},{status:'failed'}]){
    assert.equal((await suggest(question,false,key,async()=>fake(['maps'],override))).code,'UNCONFIRMED_MODEL');
  }
  assert.deepEqual(await suggest('Which week?',true,key,async()=>fake(['week'])),{model,pages:['week']});
});

test('Linda refuses wrong origins, large and sensitive questions before looking up credentials',async()=>{
  let lookups=0;
  const handle=createLinda(async()=>{lookups++;});
  for(const text of ['','x'.repeat(181),'SOS','panic','my password','person@example.invalid','incident 12345']){
    assert.equal((await send(handle,text)).status,400);
  }
  assert.equal((await send(handle,'x'.repeat(1100))).status,413);
  assert.equal((await send(handle,question,true,{origin:'http://127.0.0.1:53400'})).status,403);
  assert.equal(lookups,0);
  assert.equal((await send(handle)).body.code,'NOT_CONFIGURED');
});

test('Linda reports provider errors without raw messages, credentials or automatic retries',async()=>{
  let calls=0;
  const handle=createLinda(async()=>key,(q,p,k)=>suggest(q,p,k,async()=>{
    calls++;
    return new Response(key,{status:402});
  }));
  assert.deepEqual(await send(handle),{status:502,body:{code:'PAYMENT_REQUIRED'}});
  assert.equal(calls,1);
  const fail=createLinda(async()=>key,async()=>{throw Error(key);});
  assert.deepEqual(await send(fail),{status:503,body:{code:'PROVIDER_UNAVAILABLE'}});
});

test('Linda limits the volume of provider requests across the portal and operations views',async()=>{
  const handle=createLinda(async()=>key,async()=>({model,pages:[]}));
  for(let i=0;i<10;i++)assert.equal((await send(handle,question,!!(i%2))).status,200);
  assert.equal((await send(handle)).status,429);
});
