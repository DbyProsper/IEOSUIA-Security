// Fresh training shift. Exercise the same routes available to the demo UI.
import { randomUUID } from 'node:crypto';
import { startOperationsPreview } from './operations-preview.mjs';

const temporary = process.argv.includes('--temporary');
const server = await startOperationsPreview(temporary ? 0 : 53327);
const origin = 'http://127.0.0.1:' + server.address().port;
const api = origin + '/api/preview/operations';
try {
  const {shiftId} = await (await fetch(api)).json();
  async function seed(path,fields) {
    const res = await fetch(api + path,{method:'POST',headers:{origin,'Content-Type':'application/json',
      'X-Demo-Actor':'operator-01','Idempotency-Key':randomUUID()},body:JSON.stringify({shiftId,...fields})});
    if (!res.ok) throw new Error('Feed setup failed at ' + path);
    await res.json();
  }
  for (const site of ['1','4','4']) await seed('/events/sample',{site});
  for (const [version,action] of [[1,'claim'],[2,'acknowledge']])
    await seed('/alerts',{id:'ALT-002',version,action,note:'',target:''});
  console.log(origin + '/#stream');
  if (temporary) setTimeout(() => {server.emit('preview-stop');server.close();},600000).unref();
} catch (error) {
  server.close();
  throw error;
}
