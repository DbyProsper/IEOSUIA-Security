import {readFileSync} from 'node:fs';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {startAttendanceDemo} from './attendance-demo.mjs';
import {openJournal} from './mariadb-journal.mjs';
import {siteClientExample} from './site-client-demo.mjs';
import {startClientPreview} from './client-portal-preview.mjs';
import {validateAnalyticsSnapshot} from './analytics-preview.mjs';
import {reportSnapshots} from './report-snapshots.mjs';
import {createPreviewAuth} from './security-auth-preview.mjs';

export async function startDatabaseDemo(mode,password,port,vault,{socketPath,cloud}={}) {
  if(typeof vault!=='string' || !/^[0-9A-F]{64}$/.test(vault)) throw new Error('Missing preview vault');
  const store=await openJournal(mode,password,socketPath);
  const path=fileURLToPath(new URL('../../.local/mariadb-preview/'+mode+'.jsonl',import.meta.url));
  let portal;
  try {
    store.vaultKey=Buffer.from(vault,'hex');
    store.auth=createPreviewAuth({testPorts:mode==='check',cloud});
    store.analytics=reportSnapshots(store,'analytics',validateAnalyticsSnapshot);
    portal=await startClientPreview(port?port+2:0,{db:await siteClientExample(),storage:store});
    store.portalPort=portal.address().port;
    store.auth.register(store.portalPort);
    const server=await startAttendanceDemo(port,Date.now,'site-trips',path,store);
    server.portalPort=store.portalPort;
    server.closed=new Promise(resolve=>server.once('close',()=>portal.close(()=>resolve(store.close()))));
    return server;
  } catch(error) {
    portal?.close();
    await store.close();
    throw error;
  }
}

if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  const mode=process.argv[2];
  try {
    const {password,vault}=JSON.parse(readFileSync(0,'utf8'));
    const server=await startDatabaseDemo(mode,password,mode==='check'?53401:53400,vault);
    console.log('Local MariaDB '+mode+' at http://127.0.0.1:'+server.address().port+'/');
    process.once('SIGINT',()=>server.close());
  } catch(error) {
    console.error('MariaDB preview unavailable. Check server, schema, journal integrity and active writers.',error.code??'state');
    process.exitCode=1;
  }
}
