import {startAttendanceDemo} from './attendance-demo.mjs';
const server=await startAttendanceDemo(53370,Date.now,'handovers');
console.log('Shift handover at http://127.0.0.1:'+server.address().port+'/#handover');
