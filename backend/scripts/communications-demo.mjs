// Seed a separate local shift using only the preview's same-origin interface.
import { randomUUID } from 'node:crypto';
import { startOperationsPreview } from './operations-preview.mjs';

const temporary = process.argv.includes('--temporary');
const server = await startOperationsPreview(temporary ? 0 : 53326);
const origin = 'http://127.0.0.1:' + server.address().port;
const api = origin + '/api/preview/operations';
try {
  const {shiftId} = await (await fetch(api)).json();
  async function write(actor,body) {
    const res = await fetch(api + '/communications/4',{method:'POST',
      headers:{origin,'Content-Type':'application/json','X-Demo-Actor':actor,'Idempotency-Key':randomUUID()},
      body:JSON.stringify({shiftId,...body})});
    if (!res.ok) throw new Error('Demo fixture rejected ' + res.status);
    return (await res.json()).receipt;
  }
  const operator = 'operator-01', guard = 'guard-01', supervisor = 'supervisor-01';
  async function post(actor,kind,recipients,text,direction = '') {
    return write(actor,{kind,recipients,text,direction,lost:false});
  }
  const deliver = (actor,{id,version},target) => write(actor,{kind:'receipt',id,version,target,outcome:'deliver'});
  const notice = await post(supervisor,'bulletin',[operator,guard],'Training shift · Please check your handover notes before the afternoon briefing.');
  await deliver(supervisor,await deliver(supervisor,notice,operator),guard);
  await post(operator,'radio',[guard],'Radio check complete. Audio clear at both ends.','Incoming');
  const incoming = await post(guard,'chat',[operator],'The handover notes are ready. Can you confirm the briefing room?');
  await deliver(guard,incoming,operator);
  await post(operator,'chat',[guard],'We’ll use the meeting room at reception. Please bring the training register.');
  console.log(origin + '/#communications');
  if (temporary) setTimeout(() => server.close(),600000).unref();
} catch (error) {
  server.close();
  throw error;
}
