// One ready example in a new loopback shift. Leave the other alert available to claim.
import { randomUUID } from 'node:crypto';
import { startOperationsPreview } from './operations-preview.mjs';

const temporary = process.argv.includes('--temporary');
const server = await startOperationsPreview(temporary ? 0 : 53325);
const origin = 'http://127.0.0.1:' + server.address().port;
const api = origin + '/api/preview/operations';
try {
  const {shiftId} = await (await fetch(api)).json();
  for (const [version,action] of [[1,'claim'],[2,'acknowledge']]) {
    const res = await fetch(api + '/alerts',{method:'POST',
      headers:{origin,'Content-Type':'application/json','X-Demo-Actor':'operator-01','Idempotency-Key':randomUUID()},
      body:JSON.stringify({shiftId,id:'ALT-002',action,version,note:'',target:''})});
    if (!res.ok) throw new Error('Demo setup failed at ' + action);
    await res.json();
  }
  console.log(origin + '/#responses');
  if (temporary) setTimeout(() => server.close(),600000).unref();
} catch (error) {
  server.close();
  throw error;
}
