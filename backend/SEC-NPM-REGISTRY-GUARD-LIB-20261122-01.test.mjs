/** Standalone synthetic suite. No npm, external network, child spawn or files. */
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { checkServerIdentity } from 'node:tls';
import {
  HARD_LIMITS, NPM_INTEGRATION_STATUS, metadataPath, registryRequestOptions,
  startMetadataGateway, startDenyProxy,
} from './SEC-NPM-REGISTRY-GUARD-LIB-20261122-01.mjs';

async function* chunks(...values) { for (const value of values) yield Buffer.from(value); }
function reply({ statusCode = 200, headers = {}, body = chunks('{}') } = {}) {
  return { statusCode, headers: { 'content-type': 'application/json', ...headers }, body };
}
function local(url, { path = '/example', method = 'GET', headers = {} } = {}) {
  const target = new URL(url);
  assert.equal(target.protocol, 'http:');
  assert.equal(target.hostname, '127.0.0.1');
  return new Promise((resolve, reject) => {
    const request = http.request({
      hostname: target.hostname, port: target.port, path, method, headers, agent: false,
    }, (response) => {
      const body = [];
      response.on('data', (part) => body.push(part));
      response.once('error', reject);
      response.once('end', () => resolve({ status: response.statusCode, body: Buffer.concat(body).toString('utf8') }));
    });
    request.setTimeout(2000, () => request.destroy(new Error('Local test timeout')));
    request.once('error', reject);
    request.end();
  });
}
const code = (result) => JSON.parse(result.body).error.code;

test('fixed package/version grammar refuses non-metadata targets', () => {
  assert.equal(metadataPath('/example'), '/example');
  assert.equal(metadataPath('/@types%2fnode/22.20.5'), '/%40types%2Fnode/22.20.5');
  assert.equal(metadataPath('/example/latest'), '/example/latest');
  for (const path of [
    'https://evil.invalid/example', '//evil.invalid/example', '/example?x=1', '/example#x',
    '/%2e%2e', '/example/-/example-1.0.0.tgz', '/anything.tgz', '/example/../../x',
    '/@scope/example/1.0.0/more', '/example%5cfoo', '/%252e%252e', '/example%00', '/@/example',
  ]) assert.throws(() => metadataPath(path), { code: 'PATH' }, path);
});

test('real requester construction fixes origin, GET and normal TLS verification', () => {
  const options = registryRequestOptions('/@types%2fnode/22.20.5');
  assert.equal(options.protocol, 'https:');
  assert.equal(options.hostname, 'registry.npmjs.org');
  assert.equal(options.servername, 'registry.npmjs.org');
  assert.equal(options.port, 443);
  assert.equal(options.method, 'GET');
  assert.equal(options.path, '/%40types%2Fnode/22.20.5');
  assert.equal(options.rejectUnauthorized, true);
  assert.equal(options.checkServerIdentity, checkServerIdentity);
  assert.equal(options.agent, false);
  assert.equal(Object.isFrozen(options), true);
  for (const key of ['ca', 'cert', 'key', 'proxy', 'auth']) assert.equal(Object.hasOwn(options, key), false);
  assert.deepEqual(options.headers, { accept: 'application/json', 'accept-encoding': 'identity' });
  assert.equal(NPM_INTEGRATION_STATUS, 'BLOCKED_UNPROVEN');
});

test('gateway rejects wrong host/method/body/path without calling upstream', async (t) => {
  let calls = 0;
  const gateway = await startMetadataGateway({ requester: () => { calls += 1; return reply(); } });
  t.after(() => gateway.close());
  for (const [input, status, expected] of [
    [{ headers: { host: 'evil.invalid' } }, 403, 'HOST'],
    [{ method: 'POST' }, 405, 'METHOD'],
    [{ headers: { 'content-length': '1' } }, 400, 'REQUEST_BODY'],
    [{ path: '/example/-/file.tgz' }, 400, 'PATH'],
    [{ path: 'https://registry.npmjs.org/example' }, 400, 'PATH'],
  ]) {
    const result = await local(gateway.url, input);
    assert.equal(result.status, status);
    assert.equal(code(result), expected);
  }
  assert.equal(calls, 0);
  assert.equal(gateway.snapshot().upstreamRequests, 0);
});

test('gateway forwards only fixed metadata options and returns bounded bytes', async (t) => {
  const seen = [];
  const gateway = await startMetadataGateway({ requester: (options, context) => {
    seen.push(options);
    assert.equal(context.signal instanceof AbortSignal, true);
    return reply({ body: chunks('{"name":', '"example"}') });
  } });
  t.after(() => gateway.close());
  const result = await local(gateway.url, { path: '/@types%2fnode/22.20.5', headers: { authorization: 'synthetic-only' } });
  assert.equal(result.status, 200);
  assert.equal(result.body, '{"name":"example"}');
  assert.equal(seen.length, 1);
  assert.equal(seen[0].hostname, 'registry.npmjs.org');
  assert.equal(seen[0].path, '/%40types%2Fnode/22.20.5');
  assert.equal(Object.hasOwn(seen[0].headers, 'authorization'), false);
  assert.equal(gateway.snapshot().acceptedBodyBytes, Buffer.byteLength(result.body));
  assert.equal(gateway.snapshot().completedResponses, 1);
});

test('redirect/status/content/encoding refusals stop further forwarding', async () => {
  for (const [upstream, expected] of [
    [reply({ statusCode: 302, headers: { location: 'https://evil.invalid/' } }), 'REDIRECT'],
    [reply({ statusCode: 404 }), 'UPSTREAM_STATUS'],
    [reply({ headers: { 'content-type': 'text/html' } }), 'CONTENT_TYPE'],
    [reply({ headers: { 'content-encoding': 'gzip' } }), 'CONTENT_ENCODING'],
  ]) {
    let calls = 0;
    const gateway = await startMetadataGateway({ requester: () => { calls += 1; return upstream; } });
    try {
      const result = await local(gateway.url);
      assert.equal(result.status, 502);
      assert.equal(code(result), expected);
      assert.equal(gateway.snapshot().stoppedReason, expected);
      await local(gateway.url);
      assert.equal(calls, 1);
    } finally { await gateway.close(); }
  }
});

test('declared oversize is refused before consuming its body', async (t) => {
  let reads = 0;
  const body = { [Symbol.asyncIterator]() { return { async next() { reads += 1; return { done: true }; } }; } };
  const gateway = await startMetadataGateway({
    limits: { maxResponseBytes: 4 },
    requester: () => reply({ headers: { 'content-length': '5' }, body }),
  });
  t.after(() => gateway.close());
  assert.equal(code(await local(gateway.url)), 'RESPONSE_LIMIT');
  assert.equal(reads, 0);
  assert.equal(gateway.snapshot().acceptedBodyBytes, 0);
});

test('streaming response cap counts observed rejection chunk but never accepts it', async (t) => {
  const gateway = await startMetadataGateway({
    limits: { maxResponseBytes: 5 }, requester: () => reply({ body: chunks('123', '456') }),
  });
  t.after(() => gateway.close());
  assert.equal(code(await local(gateway.url)), 'RESPONSE_LIMIT');
  assert.equal(gateway.snapshot().acceptedBodyBytes, 3);
  assert.equal(gateway.snapshot().observedBodyBytes, 6);
  assert.equal(gateway.snapshot().completedResponses, 0);
});

test('aggregate cap spans responses and rejects excess before acceptance', async (t) => {
  const gateway = await startMetadataGateway({ limits: { maxTotalBytes: 3 }, requester: () => reply() });
  t.after(() => gateway.close());
  assert.equal((await local(gateway.url)).status, 200);
  const second = await local(gateway.url);
  assert.equal(second.status, 429);
  assert.equal(code(second), 'TOTAL_LIMIT');
  assert.equal(gateway.snapshot().acceptedBodyBytes, 2);
  assert.equal(gateway.snapshot().observedBodyBytes, 4);
});

test('request cap stops before making an extra upstream request', async (t) => {
  let calls = 0;
  const gateway = await startMetadataGateway({ limits: { maxRequests: 1 }, requester: () => { calls += 1; return reply(); } });
  t.after(() => gateway.close());
  assert.equal((await local(gateway.url)).status, 200);
  assert.equal(code(await local(gateway.url)), 'REQUEST_LIMIT');
  assert.equal(calls, 1);
  assert.equal(gateway.snapshot().upstreamRequests, 1);
});

test('hard maxima cannot be raised by configuration', async () => {
  for (const name of Object.keys(HARD_LIMITS)) {
    await assert.rejects(startMetadataGateway({ limits: { [name]: HARD_LIMITS[name] + 1 } }), { code: 'LIMIT_CONFIG' });
    await assert.rejects(startMetadataGateway({ limits: { [name]: 0 } }), { code: 'LIMIT_CONFIG' });
  }
  await assert.rejects(startMetadataGateway({ limits: { unknown: 1 } }), { code: 'LIMIT_CONFIG' });
});

test('deadline refuses forwarding when injected monotonic time reaches limit', async (t) => {
  let clock = 0;
  let calls = 0;
  const gateway = await startMetadataGateway({ now: () => clock, limits: { maxDurationMs: 1000 }, requester: () => { calls += 1; return reply(); } });
  t.after(() => gateway.close());
  clock = 1000;
  assert.equal(code(await local(gateway.url)), 'DEADLINE');
  assert.equal(calls, 0);
});

test('real deadline aborts an upstream promise that never settles', async (t) => {
  const gateway = await startMetadataGateway({ limits: { maxDurationMs: 150 }, requester: () => new Promise(() => {}) });
  t.after(() => gateway.close());
  const result = await local(gateway.url);
  assert.equal(result.status, 504);
  assert.equal(code(result), 'DEADLINE');
  assert.equal(gateway.snapshot().completedResponses, 0);
});

test('deadline is checked again while streaming a body', async (t) => {
  let clock = 0;
  const body = { [Symbol.asyncIterator]() { return { async next() { clock = 1000; return { done: false, value: Buffer.from('{}') }; } }; } };
  const gateway = await startMetadataGateway({ now: () => clock, limits: { maxDurationMs: 1000 }, requester: () => reply({ body }) });
  t.after(() => gateway.close());
  assert.equal(code(await local(gateway.url)), 'DEADLINE');
  assert.equal(gateway.snapshot().acceptedBodyBytes, 0);
});

test('mismatched content length and invalid body type fail closed', async () => {
  for (const [response, expected] of [
    [reply({ headers: { 'content-length': '1' }, body: chunks('{}') }), 'CONTENT_LENGTH'],
    [reply({ headers: { 'content-length': 'not-a-number' } }), 'CONTENT_LENGTH'],
    [reply({ body: { async *[Symbol.asyncIterator]() { yield 'not-byte-data'; } } }), 'BODY_TYPE'],
  ]) {
    const gateway = await startMetadataGateway({ requester: () => response });
    try { assert.equal(code(await local(gateway.url)), expected); }
    finally { await gateway.close(); }
  }
});

test('deny proxy refuses ordinary requests and CONNECT without forwarding', async (t) => {
  const proxy = await startDenyProxy();
  t.after(() => proxy.close());
  const ordinary = await local(proxy.url, { path: 'http://registry.npmjs.org/example' });
  assert.equal(ordinary.status, 403);
  assert.equal(code(ordinary), 'PROXY_DENIED');
  const target = new URL(proxy.url);
  const status = await new Promise((resolve, reject) => {
    const request = http.request({ hostname: '127.0.0.1', port: target.port, method: 'CONNECT', path: 'registry.npmjs.org:443', agent: false });
    request.once('connect', (response, socket) => { socket.destroy(); resolve(response.statusCode); });
    request.once('response', (response) => { response.resume(); resolve(response.statusCode); });
    request.once('error', reject);
    request.setTimeout(2000, () => request.destroy(new Error('CONNECT test timeout')));
    request.end();
  });
  assert.equal(status, 403);
  assert.deepEqual(proxy.snapshot(), { ordinaryRequests: 1, connectRequests: 1, upgradeRequests: 0, forwardedRequests: 0 });
});
