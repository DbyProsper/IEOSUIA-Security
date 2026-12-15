// Small, server-to-browser only WebSocket transport for the loopback drill.
// No compression, client messages or extensions. Accept only masked control frames.
import { createHash } from 'node:crypto';

function frame(opcode,data) {
  const size = data.length;
  if (size > 65535) throw new RangeError('Oversized preview frame');
  const header = size < 126 ? Buffer.from([128|opcode,size]) : Buffer.from([128|opcode,126,size>>8,size&255]);
  return Buffer.concat([header,data]);
}

export function acceptStream(request,socket,head,authority) {
  const h = request.headers, key = h['sec-websocket-key'];
  if (request.method !== 'GET' || h.host !== authority || h.origin !== 'http://' + authority ||
      h.upgrade?.toLowerCase() !== 'websocket' || h['sec-websocket-version'] !== '13' ||
      !/^[a-zA-Z0-9+/]{22}==$/.test(key ?? '') || head.length) {
    socket.destroy();
    return null;
  }
  const accept = createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
  socket.setTimeout(0);
  socket.on('error',() => socket.destroy());
  socket.on('end',() => socket.destroy());
  const close = code => {
    if (!socket.writable) return;
    socket.end(frame(8,Buffer.from([code>>8,code&255])));
    socket.setTimeout(1000,() => socket.destroy());
  };
  let pending = Buffer.alloc(0);
  socket.on('data',bytes => {
    if (bytes.length > 4096) return close(1002);
    pending = Buffer.concat([pending,bytes]);
    while (socket.writable && pending.length >= 2) {
      const [type,len] = pending, size = len & 127;
      if (![136,137,138].includes(type) || !(len & 128) || size > 125 || (type === 136 && size === 1)) return close(1002);
      if (pending.length < 6 + size) return;
      if (type === 136) return close(1000);
      if (type === 137) {
        const pong = Buffer.alloc(size);
        for (let i=0;i<size;i++) pong[i] = pending[6+i] ^ pending[2+i%4];
        if (!socket.write(frame(10,pong))) return socket.destroy();
      }
      pending = pending.subarray(6+size);
    }
  });
  return {close,send(packet) {
    if (!socket.writable || socket.writableLength > 131072) {
      socket.destroy();
      return false;
    }
    socket.write(frame(1,Buffer.from(JSON.stringify(packet))));
    return true;
  }};
}
