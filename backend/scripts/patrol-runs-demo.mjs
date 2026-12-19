// SEC-022. A separate synthetic shift with two scheduled patrols and no prior scans.
import {startAttendanceDemo} from './attendance-demo.mjs';
const server=await startAttendanceDemo(53367,Date.now,'runs');
console.log('Patrol execution at http://127.0.0.1:'+server.address().port+'/#runs');
