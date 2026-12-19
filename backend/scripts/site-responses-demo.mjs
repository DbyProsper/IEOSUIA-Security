import {mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {startAttendanceDemo} from './attendance-demo.mjs';

const dir=new URL('../../.local/',import.meta.url);
mkdirSync(dir,{recursive:true});
await startAttendanceDemo(53376,Date.now,'site-responses',fileURLToPath(new URL('sec031-drills.jsonl',dir)));
console.log('Local response training · http://127.0.0.1:53376/#alerts');
