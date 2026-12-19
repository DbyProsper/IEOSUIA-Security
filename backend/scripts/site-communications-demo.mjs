import {mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {startAttendanceDemo} from './attendance-demo.mjs';

const dir=new URL('../../.local/',import.meta.url);
mkdirSync(dir,{recursive:true});
await startAttendanceDemo(53377,Date.now,'site-communications',fileURLToPath(new URL('sec032-drills.jsonl',dir)));
console.log('Local site communications · http://127.0.0.1:53377/#communications');
