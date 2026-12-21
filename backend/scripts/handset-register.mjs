import {randomUUID} from 'node:crypto';

// SEC-047 shares the device version with enrollment and the first attendance proof.
// Keep the original receipt on retries. Browser private keys and proof nonces stay out of SQL.
export function bindHandsets(storage,groups,deviceCommands) {
  if(!storage) return;
  for(const org of ['A','B']) {
    const devices=groups.filter(g=>g.org===org);
    const write=storage.open(org,'company',e=>{
      if(e.kind==='seed') {
        if(org==='A') storage.deviceEpoch=e.requestId;
        return;
      }
      const g=devices.find(d=>d.device===e.device);
      const {auditReceipt:receipt,command,payload}=e;
      if(!g || e.previous!==g.version || (receipt && (receipt.org!==org ||
          receipt.device!==g.device || receipt.site!==g.site))) throw Error('Handset history mismatch');
      if(!e.retry) {
        if(receipt && receipt.version!==g.version+1) throw Error('Device version mismatch');
        g.version++;
        g.expires=e.expires;
        g.appKey=e.publicKey;
        if(e.kind==='enroll') {
          g.state=receipt.after;
          g.guardian=receipt.guardian;
          g.challenge=g.state==='ENROLLED'?randomUUID():null;
          if(g.state==='REVOKED') g.revocation=receipt;
          else g.history.push(receipt);
        } else if(e.kind==='sync') {
          if(e.upload.seq!==g.rows.length+1 || e.upload.id!==receipt.target) throw Error('Queue gap');
          g.rows.push({event:e.upload,receipt,review:null});
        } else if(e.kind==='resolve') {
          const row=g.rows.find(r=>r.event.id===receipt.target);
          if(!row || row.review || row.receipt.after!=='CONFLICT') throw Error('Conflict mismatch');
          row.review=receipt;
        } else if(e.kind==='revoke') g.revocation=receipt;
        else if(e.kind!=='bind') throw Error('Unknown handset change');
      }
      if(command) {
        const commands=e.kind==='enroll'?deviceCommands:g.commands;
        if(commands.has(command)) throw Error('Duplicate device command');
        commands.set(command,{payload,receipt});
      }
    },'offline');
    for(const g of devices) g.saveDevice=change=>write({key:randomUUID(),device:g.device,
      previous:g.version,expires:g.expires,publicKey:g.appKey,...change});
  }
}
