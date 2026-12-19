import {crc32, deflateSync} from 'node:zlib';

// A fixed, fictional gate illustration. This fixture never opens a camera or reads a file.
export function gateSample() {
  const width=640,height=280,stride=1+width*3,image=Buffer.alloc(stride*height);
  function rect(x,y,w,h,color) {
    const rgb=Buffer.from(color,'hex');
    for(let j=y;j<y+h;j++) {
      const start=j*stride+1+x*3;
      image.fill(rgb,start,start+w*3);
    }
  }
  rect(0,0,640,280,'c3d9dc');
  rect(0,100,640,76,'607d73');
  for(let i=0;i<16;i++) rect(i*40,96-i*13%40,38,52,'78968b');
  rect(0,148,640,132,'65747a');
  for(let i=0;i<130;i++) {
    rect(295-i,150+i,12,1,'f3eed2');
    rect(423+i,150+i,12,1,'f3eed2');
  }
  for(const x of [0,496]) {
    rect(x,98,144,7,'354750');
    for(let i=0;i<144;i+=12) rect(x+i,87,4,100,'354750');
    rect(x,180,144,8,'354750');
  }
  rect(64,56,133,148,'e4e3d9');
  rect(56,45,150,17,'344a54');
  rect(72,76,116,56,'264653');
  rect(79,82,47,44,'799ea9');
  rect(134,82,47,44,'90afba');
  rect(64,154,133,10,'387564');
  rect(202,138,29,84,'243e49');
  rect(210,122,13,16,'f6aa44');
  rect(223,146,311,13,'f5f2df');
  for(let i=0;i<6;i++) rect(234+i*50,146,25,13,'d15443');
  rect(510,159,10,53,'263e48');
  const uint=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b;};
  const chunk=(tag,payload)=>{
    const data=Buffer.concat([Buffer.from(tag),payload]);
    return Buffer.concat([uint(payload.length),data,uint(crc32(data))]);
  };
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),
    chunk('IHDR',Buffer.concat([uint(width),uint(height),Buffer.from([8,2,0,0,0])])),
    chunk('IDAT',deflateSync(image)),chunk('IEND',Buffer.alloc(0))]);
}
