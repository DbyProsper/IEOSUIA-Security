import {mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {startAttendanceDemo} from './attendance-demo.mjs';

const dir=new URL('../../.local/',import.meta.url);
mkdirSync(dir,{recursive:true});
await startAttendanceDemo(53378,Date.now,'site-stream',fileURLToPath(new URL('sec033-drills.jsonl',dir)));
console.log('Local site activity · http://127.0.0.1:53378/#stream');
