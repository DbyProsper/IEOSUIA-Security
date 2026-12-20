import mariadb from 'mariadb';
import {readFileSync} from 'node:fs';

// Separate from the web process. Never log queries or credentials.
const mode=process.argv[2];
const secrets=JSON.parse(readFileSync(0,'utf8'));
let db;
try {
  if(!['init','stop'].includes(mode) || !Object.values(secrets).every(s=>/^[A-F0-9]{64}$/.test(s))) throw new Error();
  db=await mariadb.createConnection({host:'127.0.0.1',port:53406,user:'root',
    password:mode==='init'?secrets.temporary:secrets.root});
  if(mode==='stop') {
    for(const name of ['dell','check']) {
      const [row]=await db.query('SELECT IS_FREE_LOCK(?) AS available',['sec_preview_'+name]);
      if(!row.available) throw new Error();
    }
    await db.query('SHUTDOWN');
  } else {
    const schema=readFileSync(new URL('./mariadb-preview.sql',import.meta.url),'utf8');
    const accounts=await db.query("SELECT Host FROM mysql.user WHERE User='root' AND Host IN ('127.0.0.1','::1','localhost')");
    for(const {Host} of accounts) await db.query("ALTER USER 'root'@? IDENTIFIED BY ?",[Host,secrets.root]);
    for(const name of ['check','dell']) {
      const database='sec_preview_'+name, account="'sec_"+name+"'@'127.0.0.1'";
      await db.query('CREATE DATABASE '+database+' CHARACTER SET utf8mb4 COLLATE utf8mb4_bin');
      await db.query('USE '+database);
      for(const sql of schema.split(';').filter(s=>s.trim())) await db.query(sql);
      await db.query('CREATE USER '+account+' IDENTIFIED BY ?',[secrets[name]]);
      await db.query('GRANT SELECT,INSERT ON '+database+'.preview_events TO '+account);
      await db.query('GRANT SELECT,UPDATE(version,digest) ON '+database+'.preview_streams TO '+account);
    }
    console.log('Created separate DELL and check databases on MariaDB '+db.serverVersion());
  }
} catch(error) {
  console.error('Database administration stopped',error.code??'precondition');
  process.exitCode=1;
} finally { await db?.end(); }
