// Optional SEC-028 demo. Only populate a fresh, private in-memory preview through its own API.
import { randomUUID } from 'node:crypto';
import { startOperationsPreview } from './operations-preview.mjs';

const server = await startOperationsPreview(53322);
const origin = 'http://127.0.0.1:' + server.address().port;
const api = origin + '/api/preview/operations';
try {
  const {shiftId} = await (await fetch(api)).json();
  const now = Date.now();
  const due = days => new Date(now + 7200000 + days * 86400000).toISOString().slice(0,10);
  const write = async (id,path,version,body) => {
    const response = await fetch(api + '/incidents/' + id + '/' + path, {
      method:'POST', headers:{origin,'Content-Type':'application/json','X-Demo-Actor':'manager-01','Idempotency-Key':randomUUID()},
      body:JSON.stringify({shiftId,version,...body}),
    });
    if (!response.ok) throw new Error('Unable to seed ' + id + ' ' + path + ' (' + response.status + ')');
    await response.json();
  };
  const assign = (id,value,caseVersion) => write(id,'investigation',0,{operation:'assign',caseVersion,value});
  await assign('INC-001','supervisor-01',0);
  await write('INC-001','follow-ups',0,{title:'Confirm the service ticket number',owner:'Site supervisor',due:due(0)});
  await write('INC-001','follow-ups/FU-1/close',1,{evidence:'Demo ticket 043 entered in the maintenance log.'});
  await write('INC-001','follow-ups/FU-1/reopen',2,{reason:'Ticket number differs from the shift log. Confirm the reference.'});
  await write('INC-001','follow-ups',3,{title:'Record the inspection time',owner:'Operations desk',due:due(0)});
  await write('INC-001','follow-ups/FU-4/close',4,{evidence:'Inspection time recorded in demo log 018.'});
  await write('INC-002','complete-review',0,{outcome:'Issue addressed'});
  await assign('INC-002','supervisor-02',1);
  await write('INC-002','follow-ups',1,{title:'Check the visitor register correction',owner:'Operations desk',due:due(-1)});
  await write('INC-003','follow-ups',0,{title:'Confirm the replacement date',owner:'Maintenance lead',due:due(2)});
  console.log(origin + '/#investigations/report');
} catch (error) {
  server.close();
  throw error;
}
