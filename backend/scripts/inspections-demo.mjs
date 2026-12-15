import { randomUUID } from 'node:crypto';
import { startOperationsPreview } from './operations-preview.mjs';
import { sastDay } from './inspections-preview.mjs';

const temporary = process.argv.includes('--temporary');
let historical = true;
const clock = () => Date.now() - (historical ? 2*86400000 : 0);
const server = await startOperationsPreview(temporary ? 0 : 53328,undefined,Date.now,undefined,{clock});
const origin = 'http://127.0.0.1:' + server.address().port;
const api = origin + '/api/preview/operations';
try {
  const {shiftId} = await (await fetch(api)).json();
  async function post(kind,fields) {
    const res = await fetch(api+'/inspections/1',{method:'POST',headers:{origin,'Content-Type':'application/json',
      'X-Demo-Actor':kind === 'review' ? 'manager-01' : 'supervisor-01','Idempotency-Key':randomUUID()},
      body:JSON.stringify({shiftId,kind,...fields})});
    if (!res.ok) throw new Error('Could not prepare '+kind);
    return (await res.json()).receipt;
  }
  const schedule = checklist => post('schedule',{planned:sastDay(clock()),checklist});
  const {id} = await schedule('office-v1');
  await post('start',{id,version:1});
  const pass = {outcome:'Pass',finding:'',fix:''};
  await post('submit',{id,version:2,checklist:'office-v1',answers:[pass,pass,
    {outcome:'Finding',finding:'The training register is missing the latest briefing.',fix:'File the missing briefing record.'},pass],evidence:true});
  await post('review',{id,version:3,comment:'Check the updated register at the next visit.',due:sastDay(clock()+86400000)});
  historical = false;
  await schedule('post-v2');
  console.log(origin+'/#inspections');
  if (temporary) setTimeout(() => {server.emit('preview-stop');server.close();},600000).unref();
} catch (error) {
  server.close();
  throw error;
}
