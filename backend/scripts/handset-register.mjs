import {validateOfflineChange} from './offline-preview.mjs';
import {randomUUID} from 'node:crypto';

// SEC-047 shares the device version with enrollment and the first attendance proof.
// Keep the original receipt on retries. Browser private keys and proof nonces stay out of SQL.
export async function bindHandsets(storage,groups,deviceCommands,staff) {
  if(!storage) return;
  for(const org of ['A','B']) {
    const devices=groups.filter(g=>g.org===org);
    const owner=staff.find(c=>c.org===org).rows.find(r=>r.person===(org==='A'?'DEMO-011':'DEMO-031'));
    let anchored=false;
    const write=storage.open(org,'company',e=>{
      if(e.kind==='seed') {
        if(org==='A') storage.deviceEpoch=e.requestId;
        return;
      }
      if(e.kind==='owners') {
        if(anchored || e.owner!==owner.id || e.devices.length!==devices.length) throw Error('Handset owner mismatch');
        for(const d of devices) {
          const row=e.devices.find(item=>item.device===d.device);
          if(!row || row.version!==d.version || row.site!==d.site || row.guardian!==d.guardian ||
            (d.version>1 && row.expires!==d.expires) ||
            (d.state==='ACTIVE' && !Number.isSafeInteger(row.expires))) throw Error('Handset baseline mismatch');
          d.expires=row.expires;
        }
        anchored=true;
        return;
      }
      const g=devices.find(d=>d.device===e.device);
      const {auditReceipt:receipt,command,payload}=e;
      if(!g || e.previous!==g.version || (receipt && (receipt.org!==org ||
          receipt.device!==g.device || receipt.site!==g.site))) throw Error('Handset history mismatch');
      const offline=['sync','resolve','revoke'].includes(e.kind);
      const identity=offline?validateOfflineChange(g,e):command;
      if(offline && ((anchored || g.version>1) && e.expires!==g.expires || g.commands.has(identity)))
        throw Error('Offline device mismatch');
      if(!e.retry) {
        if(receipt && receipt.version!==g.version+1) throw Error('Device version mismatch');
        g.version++;
        g.expires=e.expires;
        g.appKey=e.publicKey;
        if(e.kind==='enroll') {
          if(receipt.owner!==owner.id || receipt.expires!==e.expires ||
            (['REQUESTED','ENROLLED','ACTIVE'].includes(receipt.after) &&
              (!Number.isSafeInteger(e.expires) || e.expires<=receipt.at))) throw Error('Invalid enrollment');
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
        if(commands.has(identity)) throw Error('Duplicate device command');
        commands.set(identity,{payload,receipt});
      }
    },'offline');
    // Older offline seeds only identified the browser key epoch. Pin untouched
    // demo expiries once, preserving any dates already recorded by a device event.
    if(!anchored && !await write({kind:'owners',key:randomUUID(),requestId:randomUUID(),actor:'fixture',
      at:Date.now(),owner:owner.id,devices:devices.map(({device,site,version,guardian,expires})=>
        ({device,site,version,guardian,expires}))})) throw Error('Cannot store handset baseline');
    for(const g of devices) g.saveDevice=change=>write({key:randomUUID(),device:g.device,
      previous:g.version,expires:g.expires,publicKey:g.appKey,...change});
  }
}
