// Test driver for the explicitly simulated consent screen. No privileged test route.
import assert from 'node:assert/strict';
export async function startLogin(origin) {
  const res=await fetch(origin+'/auth/start?page=inspections',{method:'POST',headers:{origin}});
  const form=(await res.text()).match(/action="(\/auth\/approve\?state=[\w-]+)"/);
  assert.ok(form);
  const cookie=res.headers.get('set-cookie').split(';')[0];
  const approval=await fetch(origin+form[1],{method:'POST',headers:{origin,cookie},redirect:'manual'});
  assert.equal(approval.status,303);
  return {callback:origin+approval.headers.get('location'),cookie};
}
export async function signInPreview(origin) {
  const {callback,cookie}=await startLogin(origin);
  const res=await fetch(callback,{headers:{cookie},redirect:'manual'});
  assert.equal(res.status,303);
  assert.equal(res.headers.get('location'),'/#inspections');
  const header=res.headers.getSetCookie().find(value=>!value.includes('_flow='));
  assert.match(header,/HttpOnly; SameSite=Strict/);
  return header.split(';')[0];
}
