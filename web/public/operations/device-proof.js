const encode=buffer=>btoa(String.fromCharCode(...new Uint8Array(buffer)));
export const createAppKey=()=>crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);

// The IndexedDB transaction selects a single winner if two tabs open together.
function browserKey(id,candidate) {
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open('ieosuia-demo-device-keys',1);
    const failed=()=>reject(new Error('STORAGE'));
    open.onupgradeneeded=()=>open.result.createObjectStore('keys');
    open.onerror=open.onblocked=failed;
    open.onsuccess=()=>{
      const db=open.result,tx=db.transaction('keys',candidate?'readwrite':'readonly');
      const keys=tx.objectStore('keys'),read=keys.get(id);
      read.onsuccess=()=>{if(!read.result && candidate) keys.add(candidate,id);};
      tx.oncomplete=()=>{db.close();resolve(read.result??candidate);};
      tx.onabort=()=>{db.close();failed();};
    };
  });
}
export async function appProof(shiftId,{org,site,device,id},body,key,pair,at=Date.now(),nonce=crypto.randomUUID()) {
  const epoch=globalThis.document?.querySelector('meta[name="device-epoch"]')?.content??shiftId;
  const slot=JSON.stringify([epoch,org,site,device]);
  pair??=await browserKey(slot)??await browserKey(slot,await createAppKey());
  const data=JSON.stringify([shiftId,org,site,device,id,body?key:null,nonce,at,body]);
  const signature=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},pair.privateKey,new TextEncoder().encode(data));
  return {'x-app-key':encode(await crypto.subtle.exportKey('spki',pair.publicKey)),
    'x-app-nonce':nonce,'x-app-time':String(at),'x-app-signature':encode(signature)};
}
