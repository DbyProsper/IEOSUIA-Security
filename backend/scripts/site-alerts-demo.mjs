import {mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {startAttendanceDemo} from './attendance-demo.mjs';

const dir=new URL('../../.local/',import.meta.url);
mkdirSync(dir,{recursive:true});
await startAttendanceDemo(53375,Date.now,'site-alerts',fileURLToPath(new URL('sec030-drills.jsonl',dir)));
console.log('Local alert queue · http://127.0.0.1:53375/#alerts');
