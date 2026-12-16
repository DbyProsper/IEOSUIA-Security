import {startOperationsPreview} from './operations-preview.mjs';
import {startClientPreview} from './client-portal-preview.mjs';

const operations=await startOperationsPreview(53335);
try {
  await startClientPreview(53336);
  console.log('Operations http://127.0.0.1:53335/#analytics and clients http://127.0.0.1:53336/');
} catch(error) {
  operations.emit('preview-stop');
  operations.close();
  throw error;
}
