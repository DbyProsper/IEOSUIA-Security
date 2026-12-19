import {startAttendanceDemo} from './attendance-demo.mjs';
const server=await startAttendanceDemo(53368,Date.now,'escalations');
console.log('Patrol escalations at http://127.0.0.1:'+server.address().port+'/#escalations');
