import {mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {startAttendanceDemo} from './attendance-demo.mjs';

const dir=new URL('../../.local/',import.meta.url);
mkdirSync(dir,{recursive:true});
await startAttendanceDemo(53374,Date.now,'site-sos',fileURLToPath(new URL('sec029-drills.jsonl',dir)));
console.log('Local SOS training only · http://127.0.0.1:53374/#sos');
