import mariadb from 'mariadb';
import {extendStreams,provisionDatabase} from './mariadb-schema.mjs';
import {readFileSync} from 'node:fs';

// Separate from the web process. Never log queries or credentials.
const mode=process.argv[2];
const secrets=JSON.parse(readFileSync(0,'utf8'));
let db;
try {
  if(!['init','stop','migrate'].includes(mode) || !Object.values(secrets).every(s=>/^[A-F0-9]{64}$/.test(s))) throw new Error();
  db=await mariadb.createConnection({host:'127.0.0.1',port:53406,user:'root',
    password:mode==='init'?secrets.temporary:secrets.root});
  if(mode==='migrate') await extendStreams(db,process.argv[3]);
  else if(mode==='stop') {
    for(const name of ['dell','check']) {
      const [row]=await db.query('SELECT IS_FREE_LOCK(?) AS available',['sec_preview_'+name]);
      if(!row.available) throw new Error();
    }
    await db.query('SHUTDOWN');
  } else {
    const accounts=await db.query("SELECT Host FROM mysql.user WHERE User='root' AND Host IN ('127.0.0.1','::1','localhost')");
    for(const {Host} of accounts) await db.query("ALTER USER 'root'@? IDENTIFIED BY ?",[Host,secrets.root]);
    for(const name of ['check','dell']) {
      await provisionDatabase(db,name,secrets[name]);
    }
    console.log('Created separate DELL and check databases on MariaDB '+db.serverVersion());
  }
} catch(error) {
  console.error('Database administration stopped',error.code??'precondition');
  process.exitCode=1;
} finally { await db?.end(); }
