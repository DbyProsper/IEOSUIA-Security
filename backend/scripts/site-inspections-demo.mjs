import {mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {startAttendanceDemo} from './attendance-demo.mjs';

const dir=new URL('../../.local/',import.meta.url);
mkdirSync(dir,{recursive:true});
await startAttendanceDemo(53379,Date.now,'site-inspections',fileURLToPath(new URL('sec034-drills.jsonl',dir)));
console.log('Local site inspections · http://127.0.0.1:53379/#inspections');
