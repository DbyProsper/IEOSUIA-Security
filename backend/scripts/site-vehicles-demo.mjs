import {mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {startAttendanceDemo} from './attendance-demo.mjs';

const dir=new URL('../../.local/',import.meta.url);
mkdirSync(dir,{recursive:true});
const server=await startAttendanceDemo(53382,Date.now,'site-vehicles',
  fileURLToPath(new URL('sec037-drills.jsonl',dir)));
console.log('http://127.0.0.1:'+server.address().port+'/#vehicles');
