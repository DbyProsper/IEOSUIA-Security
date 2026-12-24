import {modules,streamCount} from './mariadb-streams.mjs';
import {readFileSync} from 'node:fs';

function validate(name,host) {
  if(!['check','dell'].includes(name) || !['localhost','127.0.0.1'].includes(host)) throw new Error('Invalid demo database');
}

export async function extendStreams(db,name,host='127.0.0.1') {
  validate(name,host);
  const schema='sec_preview_'+name;
  await db.query('USE '+schema);
  const [lock]=await db.query('SELECT GET_LOCK(DATABASE(),0) acquired');
  if(lock.acquired!==1) throw new Error();
  try {
    // DDL commits implicitly. Keep it outside the stream migration transaction.
    await db.query(`CREATE TABLE IF NOT EXISTS preview_location_samples (
      org CHAR(1) PRIMARY KEY,
      samples LONGTEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
      CHECK (org IN ('A','B') AND JSON_VALID(samples) AND OCTET_LENGTH(samples)<=262144)
    ) ENGINE=InnoDB`);
    await db.query("GRANT SELECT,INSERT,DELETE ON "+schema+".preview_location_samples TO 'sec_"+name+"'@'"+host+"'");
    await db.beginTransaction();
    const existing=await db.query('SELECT org,module_id,scope_id FROM preview_streams FOR UPDATE');
    for(const org of ['A','B']) for(const module of modules) {
      if(!existing.some(r=>r.org===org && r.module_id===module && r.scope_id==='company'))
        await db.query("INSERT INTO preview_streams(org,module_id,scope_id) VALUES (?,?,'company')",[org,module]);
    }
    const [count]=await db.query('SELECT COUNT(*) n FROM preview_streams');
    if(Number(count.n)!==streamCount) throw new Error();
    await db.commit();
    console.log('Verified '+streamCount+' streams in '+schema);
  } catch(error) {
    await db.rollback();
    throw error;
  } finally { await db.query('SELECT RELEASE_LOCK(DATABASE())'); }
}

export async function provisionDatabase(db,name,password,host='127.0.0.1') {
  validate(name,host);
  if(!/^[A-F0-9]{64}$/.test(password)) throw new Error('Missing preview password');
  const schema=readFileSync(new URL('./mariadb-preview.sql',import.meta.url),'utf8');
  const database='sec_preview_'+name, account="'sec_"+name+"'@'"+host+"'";
  await db.query('CREATE DATABASE '+database+' CHARACTER SET utf8mb4 COLLATE utf8mb4_bin');
  await db.query('USE '+database);
  for(const sql of schema.split(';').filter(s=>s.trim())) await db.query(sql);
  await db.query('CREATE USER '+account+' IDENTIFIED BY ?',[password]);
  await extendStreams(db,name,host);
  await db.query('GRANT SELECT,INSERT ON '+database+'.preview_events TO '+account);
  await db.query('GRANT SELECT,UPDATE(version,digest) ON '+database+'.preview_streams TO '+account);
}
