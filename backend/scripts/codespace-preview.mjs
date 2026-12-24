import {randomBytes} from 'node:crypto';
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import mariadb from 'mariadb';
import {codespaceOrigins} from './codespace-origin.mjs';
import {provisionDatabase} from './mariadb-schema.mjs';
import {startDatabaseDemo} from './mariadb-demo.mjs';

const state=new URL('../../.local/codespace/',import.meta.url);
const socketPath=fileURLToPath(new URL('db.sock',state));
const file=new URL('keys.json',state);
const secret=()=>randomBytes(32).toString('hex').toUpperCase();

async function provision() {
  const db=await mariadb.createConnection({socketPath,user:'node',allowLocalInfile:false});
  try {
    const [settings]=await db.query('SELECT @@skip_networking AS network_off');
    if(Number(settings.network_off)!==1) throw Error('Expected socket-only MariaDB');
    const [existing]=await db.query("SELECT COUNT(*) n FROM information_schema.schemata WHERE schema_name='sec_preview_dell'");
    if(Number(existing.n)===0 && !existsSync(file)) {
      const keys={password:secret(),vault:secret()};
      writeFileSync(file,JSON.stringify(keys),{mode:0o600,flag:'wx'});
      await provisionDatabase(db,'dell',keys.password,'localhost');
      return keys;
    }
    // Never replace an existing database or silently generate a different vault key.
    if(!existsSync(file) || Number(existing.n)!==1) throw Error('Incomplete database initialization');
    return JSON.parse(readFileSync(file,'utf8'));
  } finally { await db.end(); }
}

try {
  const cloud=codespaceOrigins(process.env);
  const {password,vault}=await provision();
  const server=await startDatabaseDemo('dell',password,53400,vault,{socketPath,cloud});
  console.log('Security workspace ready',cloud.origin(53400));
  for(const signal of ['SIGTERM','SIGINT']) process.once(signal,()=>server.close());
} catch(error) {
  console.error('Codespace startup stopped. Preserve .local/codespace for review.',error.code??'precondition');
  process.exitCode=1;
}
