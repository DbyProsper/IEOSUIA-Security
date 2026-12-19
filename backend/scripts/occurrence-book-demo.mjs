import {startAttendanceDemo} from './attendance-demo.mjs';
const server=await startAttendanceDemo(53369,Date.now,'book');
console.log('Occurrence book at http://127.0.0.1:'+server.address().port+'/#occurrence-book');
