// Optional SEC-021 rehearsal on the published attendance roster.
import {startAttendanceDemo} from './attendance-demo.mjs';
const server=await startAttendanceDemo(53366,Date.now,true);
console.log('Checkpoint verification at http://127.0.0.1:'+server.address().port+'/#scans');
