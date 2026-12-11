// Offline definitions only. No real network, DOM, DB, auth or persistence proof.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { BranchClient, ClientError, FIXTURES, identifier, normalizeDraft } from './branch-client.js';

const row = { id: '18446744073709551615', organizationId: '1', code: 'NORTH_1', name: 'North campus', state: 'ACTIVE', version: '1' };
function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });
}
function list(data: unknown = [row]): Response { return json({ data, meta: { request_id: 'fixture-request' } }); }
function created(data: unknown = row): Response {
  return json({ data, meta: { request_id: 'fixture-request', version: '1' } }, 201);
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}
const rejects = (code: string) => (error: unknown) => error instanceof ClientError && error.code === code;

describe('same-origin branch client: offline fake-fetch evidence only', () => {
  it('preserves unsigned BIGINT identifiers without number coercion', () => {
    assert.equal(identifier(row.id), true);
    for (const id of ['0', '01', '-1', '18446744073709551616', 1, null]) assert.equal(identifier(id), false);
  });
  it('mirrors ASCII-before-case and Unicode canonical field rules', () => {
    assert.deepEqual(normalizeDraft({ code: ' north_1 ', name: '  North campus  ' }), { code: 'NORTH_1', name: 'North campus' });
    assert.equal([...normalizeDraft({ code: 'A', name: '😀'.repeat(160) }).name].length, 160);
    for (const draft of [{ code: 'ß', name: 'ok' }, { code: 'A', name: '\ud800' },
      { code: 'A'.repeat(33), name: 'ok' }, { code: 'A', name: '😀'.repeat(161) },
      { code: 'A', name: ' ' }]) assert.throws(() => normalizeDraft(draft), rejects('INVALID_REQUEST'));
  });
  it('uses only relative exact route, public fixture header and no credentials/redirects', async () => {
    const requests: { url: string; init: RequestInit }[] = [];
    const client = new BranchClient(async (url, init) => { requests.push({ url, init }); return list(); }, () => 'key');
    const rows = await client.list();
    const seen = requests[0];
    assert.ok(seen);
    assert.equal(rows[0].id, row.id);
    assert.equal(seen.url, '/api/v1/security/organizations/1/branches');
    assert.equal(seen.init.credentials, 'omit');
    assert.equal(seen.init.mode, 'same-origin');
    assert.equal(seen.init.redirect, 'error');
    assert.equal(seen.init.cache, 'no-store');
    assert.deepEqual(seen.init.headers, { Accept: 'application/json', 'X-Security-Fixture-Identity': 'fixture-a-owner' });
    assert.equal(Object.isFrozen(rows), true);
  });
  it('keeps the same key after uncertain failure and changes key with canonical intent', async () => {
    const requests: RequestInit[] = [];
    let call = 0; let keys = 0;
    const client = new BranchClient(async (_url, init) => {
      requests.push(init); call++;
      if (call === 1) throw new Error('untrusted internal network detail');
      return created(call === 3 ? { ...row, code: 'OTHER' } : row);
    }, () => 'key-' + ++keys);
    await assert.rejects(client.create({ code: 'north_1', name: 'North campus' }), rejects('SERVICE_UNAVAILABLE'));
    await client.create({ code: ' NORTH_1 ', name: ' North campus ' });
    await client.create({ code: 'OTHER', name: 'North campus' });
    assert.equal((requests[0].headers as Record<string, string>)['Idempotency-Key'], 'key-1');
    assert.equal((requests[1].headers as Record<string, string>)['Idempotency-Key'], 'key-1');
    assert.equal((requests[2].headers as Record<string, string>)['Idempotency-Key'], 'key-2');
    assert.deepEqual(JSON.parse(requests[1].body as string), { code: 'NORTH_1', name: 'North campus' });
  });
  it('never accepts foreign, inactive, duplicate, malformed or oversized lists', async () => {
    for (const rows of [[{ ...row, organizationId: '2' }], [{ ...row, state: 'INACTIVE' }], [row, row],
      [{ ...row, id: 12 }], [{ ...row, code: 'lower' }], [{ ...row, extra: 'claim' }], Array(101).fill(row)]) {
      const client = new BranchClient(async () => list(rows), () => 'key');
      await assert.rejects(client.list(), rejects('INVALID_RESPONSE'));
    }
  });
  it('binds a confirmed create outcome to canonical request and response version', async () => {
    for (const data of [{ ...row, code: 'OTHER' }, { ...row, name: 'Other' }, { ...row, version: '2' },
      { ...row, organizationId: '2' }]) {
      const client = new BranchClient(async () => created(data), () => 'key');
      await assert.rejects(client.create({ code: row.code, name: row.name }), rejects('INVALID_RESPONSE'));
    }
  });
  it('maps only safe known status/code pairs without reflecting raw server text', async () => {
    for (const [status, code] of [[400, 'INVALID_REQUEST'], [405, 'INVALID_REQUEST'], [413, 'INVALID_REQUEST'],
      [415, 'INVALID_REQUEST'], [429, 'INVALID_REQUEST'], [401, 'AUTHENTICATION_REQUIRED'],
      [403, 'PERMISSION_DENIED'], [404, 'RESOURCE_NOT_FOUND'], [409, 'BRANCH_CODE_CONFLICT'],
      [409, 'IDEMPOTENCY_CONFLICT'], [503, 'SERVICE_UNAVAILABLE']] as const) {
      const client = new BranchClient(async () => json({ error: { code, message: '<secret SQL>' } }, status), () => 'key');
      await assert.rejects(client.list(), (error: unknown) => rejects(code)(error) &&
        error instanceof Error && !error.message.includes('secret'));
    }
    const client = new BranchClient(async () => json({ error: { code: 'ROLE_ADMIN', message: 'raw' } }, 403), () => 'key');
    await assert.rejects(client.list(), rejects('SERVICE_UNAVAILABLE'));
  });
  it('refuses HTML, malformed JSON and unexpected success envelopes', async () => {
    for (const response of [new Response('<html>error</html>'), new Response('{', { headers: { 'Content-Type': 'application/json' } }),
      json({ data: [row], meta: { request_id: 'request', role: 'admin' } }),
      json({ data: [row], meta: { request_id: '' } })]) {
      const client = new BranchClient(async () => response, () => 'key');
      await assert.rejects(client.list(), rejects('INVALID_RESPONSE'));
    }
  });
  it('drops responses when context changes and uses the new fixed org/identity route', async () => {
    const pending = deferred<Response>(); let call = 0; let next = '';
    const client = new BranchClient(async (url, init) => {
      call++; if (call === 1) return pending.promise;
      next = url; assert.equal((init.headers as Record<string, string>)['X-Security-Fixture-Identity'], 'fixture-b-owner');
      return list([{ ...row, organizationId: '2' }]);
    }, () => 'key');
    const old = client.list(); client.select('fixture-b-owner'); pending.resolve(list());
    await assert.rejects(old, rejects('STALE_RESPONSE'));
    assert.equal((await client.list())[0].organizationId, '2');
    assert.equal(next, '/api/v1/security/organizations/2/branches');
    assert.throws(() => client.select('platform_admin'), rejects('INVALID_REQUEST'));
    assert.equal(FIXTURES.length, 5);
  });
  it('drops an older refresh even within the same context', async () => {
    const pending = deferred<Response>(); let call = 0;
    const client = new BranchClient(async () => ++call === 1 ? pending.promise : list([]), () => 'key');
    const old = client.list(); assert.deepEqual(await client.list(), []);
    pending.resolve(list()); await assert.rejects(old, rejects('STALE_RESPONSE'));
  });
  it('drops late create results after an identity switch without blocking a new context', async () => {
    const pending = deferred<Response>(); let call = 0; let keys = 0;
    const client = new BranchClient(async () => ++call === 1 ? pending.promise : created({ ...row, organizationId: '2' }),
      () => 'key-' + ++keys);
    const old = client.create({ code: row.code, name: row.name });
    client.select('fixture-b-owner');
    assert.equal((await client.create({ code: row.code, name: row.name })).organizationId, '2');
    pending.resolve(created()); await assert.rejects(old, rejects('STALE_RESPONSE'));
    assert.equal(keys, 2);
  });
  it('does not dispatch simultaneous creates for an unchanged context', async () => {
    const pending = deferred<Response>(); let calls = 0;
    const client = new BranchClient(async () => { calls++; return pending.promise; }, () => 'key');
    const first = client.create({ code: row.code, name: row.name });
    await assert.rejects(client.create({ code: row.code, name: row.name }), rejects('REQUEST_IN_PROGRESS'));
    pending.resolve(created()); await first; assert.equal(calls, 1);
  });
  it('recovers an uncertain intent with the original key after switching away and back', async () => {
    const requests: RequestInit[] = []; let keys = 0; let calls = 0;
    const client = new BranchClient(async (_url, init) => {
      requests.push(init); calls++;
      if (calls === 1) throw new Error('response lost after possible commit');
      const draft = JSON.parse(init.body as string);
      return created({ ...row, ...draft, organizationId: calls === 2 ? '2' : '1' });
    }, () => 'key-' + ++keys);
    await assert.rejects(client.create({ code: row.code, name: row.name }), rejects('SERVICE_UNAVAILABLE'));
    client.select('fixture-b-owner');
    await client.create({ code: row.code, name: row.name });
    client.select('fixture-a-owner');
    await client.create({ code: ' north_1 ', name: ' North campus ' });
    await client.create({ code: 'DIFFERENT', name: row.name });
    const captured = requests.map(value => (value.headers as Record<string, string>)['Idempotency-Key']);
    assert.deepEqual(captured, ['key-1', 'key-2', 'key-1', 'key-3']);
  });
  it('retains recovery when a POST is in flight during a switch away and back', async () => {
    const pending = deferred<Response>(); const requests: RequestInit[] = []; let keys = 0;
    const client = new BranchClient(async (_url, init) => {
      requests.push(init); return requests.length === 1 ? pending.promise : created();
    }, () => 'key-' + ++keys);
    const old = client.create({ code: row.code, name: row.name });
    client.select('fixture-b-owner'); client.select('fixture-a-owner');
    await client.create({ code: row.code, name: row.name });
    pending.resolve(created());
    await assert.rejects(old, rejects('STALE_RESPONSE'));
    assert.equal(keys, 1);
    assert.equal((requests[0].headers as Record<string, string>)['Idempotency-Key'],
      (requests[1].headers as Record<string, string>)['Idempotency-Key']);
  });
  it('does not imply that an invalid create response guarantees no commit', async () => {
    const client = new BranchClient(async () => new Response('unverified'), () => 'key');
    await assert.rejects(client.create({ code: row.code, name: row.name }), (error: unknown) =>
      error instanceof ClientError && error.code === 'INVALID_RESPONSE' &&
      error.message.includes('may already have committed') && error.message.includes('unchanged'));
  });
});
