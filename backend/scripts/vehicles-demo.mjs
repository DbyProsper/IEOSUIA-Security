import { startOperationsPreview } from './operations-preview.mjs';

const temporary=process.argv.includes('--temporary');
const server=await startOperationsPreview(temporary?0:53331);
console.log('http://127.0.0.1:'+server.address().port+'/#vehicles');
if (temporary) setTimeout(()=>{server.emit('preview-stop');server.close();},600000).unref();
