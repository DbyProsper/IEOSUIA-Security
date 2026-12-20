// SEC-038. In-process mock contract only. No webhook endpoint or real device input.
import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';

export const provider='Atlas simulator';
export const staleMs=5*60*1000;
const iso=ms=>new Date(ms).toISOString();

export function mockTelematics() {
  const secret=randomBytes(32);
  const sign=event=>createHmac('sha256',secret).update(JSON.stringify(event)).digest();

  function receive(trip,packet,now) {
    const {event,signature}=packet;
    if (!timingSafeEqual(sign(event),signature)) return 'Signature rejected';
    if (!trip.consent || trip.revoked || trip.state!=='Started' || event.provider!==provider ||
        event.trip!==trip.id || event.device!==trip.device || event.company!==trip.company ||
        event.branch!==trip.branch) return 'Device rejected';
    if (event.time>now || event.time<trip.started || !Number.isSafeInteger(event.sequence) ||
        !Number.isInteger(event.progress) || event.progress<0 || event.progress>100) return 'Invalid reading';
    const prior=trip.events.find(e=>e.id===event.id);
    if (prior) return prior.sequence===event.sequence && prior.time===event.time &&
      prior.progress===event.progress?'Duplicate ignored':'Conflicting event';
    const latest=trip.latest;
    const older=latest && (event.time<latest.time || event.sequence<=latest.sequence);
    const stored={...event,received:now,sourceAt:iso(event.time),receivedAt:iso(now),older:!!older};
    trip.events.push(stored);
    if (older) return 'Older point ignored';
    trip.latest=stored;
    trip.lastPacket=packet;
    return 'Position imported';
  }

  // The browser can request a fixed exercise. The mock producer owns every event field.
  return (trip,kind,now,sampleId=randomUUID())=>{
    if (kind==='revoke') {
      trip.revoked=true;
      trip.pending=null;
      trip.lastPacket=null;
      trip.latest=null;
      return 'Device revoked';
    }
    let packet;
    if (kind==='duplicate') packet=trip.lastPacket;
    else if (kind==='retry') {
      packet=trip.pending;
      trip.pending=null;
    } else {
      const older=kind==='older';
      const event={provider,company:trip.company,branch:trip.branch,trip:trip.id,device:trip.device,
        id:sampleId,sequence:older?trip.latest.sequence-1:trip.nextSequence++,
        time:older?Math.max(trip.started,trip.latest.time-60000):now,
        progress:older?10:Math.min(95,(trip.latest?.progress??15)+20)};
      packet={event,signature:sign(event)};
      if (kind==='timeout') {
        trip.pending=packet;
        return 'Provider timeout';
      }
      if (kind==='invalid') packet.signature[0]^=1;
    }
    const outcome=receive(trip,packet,now);
    if (outcome==='Position imported') trip.health='Import accepted';
    else if (!['Duplicate ignored','Older point ignored'].includes(outcome)) trip.health=outcome;
    return outcome;
  };
}

export function telemetrySummary(trip,now) {
  const closed=['Completed','Cancelled'].includes(trip.state);
  const mark=trip.revoked || !trip.consent?null:trip.latest;
  const health=trip.revoked?'Device revoked':!trip.consent?'Manual only':closed?'Feed closed':
    trip.pending?'Timed out':trip.health;
  const stale=!!mark && (now<mark.time || now-mark.time>=staleMs);
  const status=trip.revoked?'Device revoked':!trip.consent?'Manual only':closed?'Archived':
    !mark?'No feed':stale?'Stale':health!=='Import accepted'?'Last known':'Recent';
  return {provider,health,status,count:trip.events.length,staleMs,
    latest:mark?{id:mark.id,sourceAt:mark.sourceAt,receivedAt:mark.receivedAt,progress:mark.progress}:null};
}
