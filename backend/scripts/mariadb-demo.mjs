import {readFileSync} from 'node:fs';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {startAttendanceDemo} from './attendance-demo.mjs';
import {openJournal} from './mariadb-journal.mjs';

export async function startDatabaseDemo(mode,password,port) {
  const store=await openJournal(mode,password);
  const path=fileURLToPath(new URL('../../.local/mariadb-preview/'+mode+'.jsonl',import.meta.url));
  try {
    const server=await startAttendanceDemo(port,Date.now,'site-trips',path,store);
    server.closed=new Promise(resolve=>server.once('close',()=>resolve(store.close())));
    return server;
  } catch(error) {
    await store.close();
    throw error;
  }
}

if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  const mode=process.argv[2];
  try {
    const server=await startDatabaseDemo(mode,readFileSync(0,'utf8').trim(),mode==='check'?53401:53400);
    console.log('Local MariaDB '+mode+' at http://127.0.0.1:'+server.address().port+'/#inspections');
    process.once('SIGINT',()=>server.close());
  } catch(error) {
    console.error('MariaDB preview unavailable. Check server, schema, journal integrity and active writers.',error.code??'state');
    process.exitCode=1;
  }
}
