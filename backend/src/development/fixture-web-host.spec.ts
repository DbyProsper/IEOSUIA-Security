/** Offline fake ports only. These definitions start no server and contact no DB/API. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import {
  PreparedFixtureAssets, FixtureWebHostError, assertFixtureWebMode,
  classifyFixtureWebRequest, handleFixtureWebRequest, FIXTURE_WEB_SECURITY_HEADERS,
} from './fixture-web-host.js';
import type { FixtureAssetInput, FixtureWebRequest, FixtureWebResponse } from './fixture-web-host.js';
import type { FixtureHttpConfig } from './fixture-auth.js';

const http: FixtureHttpConfig = Object.freeze({ environment: 'development', enabled: true,
  host: '127.0.0.1', port: 53307 });
function asset(path: string, mime: FixtureAssetInput['mime'], text: string): FixtureAssetInput {
  const bytes = Buffer.from(text);
  return { path, mime, bytes, sha256: createHash('sha256').update(bytes).digest('hex') };
}
function inputs(): [FixtureAssetInput, FixtureAssetInput, FixtureAssetInput] {
  return [
    asset('/index.html', 'text/html', '<!doctype html><title>Fixture</title>'),
    asset('/assets/index-AbCd1234.js', 'text/javascript', '/* fixture script */'),
    asset('/assets/index-EfGh5678.css', 'text/css', 'body{color:#123}'),
  ];
}
function prepared(): PreparedFixtureAssets { return PreparedFixtureAssets.prepare(inputs()); }
function request(url: unknown = '/', method: unknown = 'GET', headers: Record<string, unknown> = {},
  peer = '127.0.0.1'): FixtureWebRequest {
  return { url, method, socket: { remoteAddress: peer },
    headers: { host: '127.0.0.1:53307', ...headers } };
}
function response() {
  const headers: Record<string, string> = {};
  let status = 0; let body: unknown; let count = 0;
  const port: FixtureWebResponse = {
    setHeader(name, value) { headers[name] = value; },
    status(value) { status = value; return port; },
    json(value) { body = value; },
    send(value) { body = Buffer.from(value); },
  };
  return { port, headers, next: () => { count++; },
    get status() { return status; }, get body() { return body; }, get nextCount() { return count; } };
}
function denied(value: ReturnType<typeof classifyFixtureWebRequest>, status: number) {
  assert.equal(value.kind, 'deny');
  if (value.kind === 'deny') assert.equal(value.status, status);
}
function fixture<T>(work: () => T): T {
  const old = process.env.NODE_ENV;
  process.env.NODE_ENV = 'development';
  try { return work(); } finally {
    if (old === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = old;
  }
}

describe('same-origin fixture host: offline fake-request definitions only', () => {
  it('requires actual development mode, explicit enable, literal loopback and fixed port', () => fixture(() => {
    assert.doesNotThrow(() => assertFixtureWebMode(http));
    for (const changed of [{ enabled: false }, { host: '0.0.0.0' }, { port: 53308 },
      { environment: 'production' }]) {
      assert.throws(() => assertFixtureWebMode({ ...http, ...changed } as FixtureHttpConfig));
    }
    process.env.NODE_ENV = 'production';
    assert.throws(() => assertFixtureWebMode(http));
  }));
  it('copies trusted asset memory before storing and returns isolated response buffers', () => {
    const data = inputs(); const files = PreparedFixtureAssets.prepare(data);
    data[0].bytes.fill(0);
    assert.equal(files.read('/index.html')!.bytes.toString(), '<!doctype html><title>Fixture</title>');
    const result = files.read('/index.html')!; result.bytes.fill(0);
    assert.equal(files.read('/index.html')!.bytes.toString(), '<!doctype html><title>Fixture</title>');
    assert.equal(files.read('/missing'), null);
  });
  it('rejects hashes, MIME, duplicates, missing categories and individual byte overruns', () => {
    const cases: FixtureAssetInput[][] = [
      inputs().map((file, index) => index === 0 ? { ...file, sha256: '0'.repeat(64) } : file),
      inputs().map((file, index) => index === 1 ? { ...file, mime: 'text/css' } : file),
      [...inputs(), inputs()[0]],
      inputs().slice(1),
      inputs().map((file, index) => index === 1 ?
        { ...file, bytes: Buffer.alloc(2 * 1024 * 1024 + 1) } : file),
    ];
    for (const data of cases) assert.throws(() => PreparedFixtureAssets.prepare(data), FixtureWebHostError);
  });
  it('rejects aggregate byte and asset-count overruns', () => {
    const big = (path: string, mime: FixtureAssetInput['mime']) => {
      const bytes = Buffer.alloc(2 * 1024 * 1024, 32);
      return { path, mime, bytes, sha256: createHash('sha256').update(bytes).digest('hex') };
    };
    assert.throws(() => PreparedFixtureAssets.prepare([
      ...inputs(), big('/assets/big-AbCd1234.js', 'text/javascript'),
      big('/assets/big-EfGh5678.css', 'text/css'),
    ]), FixtureWebHostError);
    assert.throws(() => PreparedFixtureAssets.prepare(Array(17).fill(inputs()[0])), FixtureWebHostError);
  });
  it('rejects traversal, query, external URL, non-hashed and non-JS/CSS input paths', () => {
    for (const path of ['/../index.html', '/assets/../x-AbCd1234.js', '/assets/x-AbCd1234.js?x',
      'https://example.test/x-AbCd1234.js', '/assets/x.js', '/assets/x-AbCd1234.svg', '/index.html/']) {
      const data = inputs(); data[1] = { ...data[1], path };
      assert.throws(() => PreparedFixtureAssets.prepare(data), FixtureWebHostError);
    }
  });
  it('rejects sparse arrays and executable descriptors without invoking a getter', () => {
    let touched = false;
    const getter = Object.defineProperty({}, 'path', { get() { touched = true; return '/index.html'; } });
    const data = inputs(); data[0] = getter as FixtureAssetInput;
    assert.throws(() => PreparedFixtureAssets.prepare(data));
    assert.throws(() => PreparedFixtureAssets.prepare(new Array(3) as FixtureAssetInput[]));
    assert.equal(touched, false);
  });
  it('rejects shared or subclassed byte buffers rather than retaining mutable exotic inputs', () => {
    if (typeof SharedArrayBuffer !== 'undefined') {
      const data = inputs(); data[0] = { ...data[0], bytes: new Uint8Array(new SharedArrayBuffer(10)) };
      assert.throws(() => PreparedFixtureAssets.prepare(data), FixtureWebHostError);
    }
    class Exotic extends Uint8Array {}
    const data = inputs(); data[0] = { ...data[0], bytes: new Exotic(10) };
    assert.throws(() => PreparedFixtureAssets.prepare(data), FixtureWebHostError);
  });
  it('requires exact Host and IPv4 peer and refuses forwarded/credential headers', () => fixture(() => {
    const files = prepared();
    for (const host of ['localhost:53307', '127.0.0.1', '127.0.0.1:53308', 'evil.test', ['127.0.0.1:53307']]) {
      denied(classifyFixtureWebRequest(request('/', 'GET', { host }), http, files), 401);
    }
    for (const peer of ['::1', '::ffff:127.0.0.1', '192.0.2.1']) {
      denied(classifyFixtureWebRequest(request('/', 'GET', {}, peer), http, files), 401);
    }
    for (const header of ['authorization', 'cookie', 'forwarded', 'x-forwarded-for',
      'x-forwarded-host', 'x-forwarded-proto', 'proxy-authorization']) {
      denied(classifyFixtureWebRequest(request('/', 'GET', { [header]: 'untrusted' }), http, files), 401);
    }
  }));
  it('serves only exact asset GETs and rejects query/HEAD and path variants', () => fixture(() => {
    const files = prepared();
    assert.deepEqual(classifyFixtureWebRequest(request('/'), http, files), { kind: 'asset', path: '/index.html' });
    assert.deepEqual(classifyFixtureWebRequest(request('/index.html'), http, files), { kind: 'asset', path: '/index.html' });
    assert.equal(classifyFixtureWebRequest(request('/assets/index-AbCd1234.js'), http, files).kind, 'asset');
    for (const method of ['HEAD', 'POST', 'PUT', 'OPTIONS']) {
      denied(classifyFixtureWebRequest(request('/', method), http, files), 405);
    }
    denied(classifyFixtureWebRequest(request('/?x=1'), http, files), 400);
    for (const path of ['//index.html', '/%69ndex.html', '/assets/../index.html', '/missing',
      '/index.html#x', '/assets/index-AbCd1234.js/extra']) {
      denied(classifyFixtureWebRequest(request(path), http, files), 404);
    }
  }));
  it('passes only the existing exact fixture API GET/POST and preserves query auth order', () => fixture(() => {
    const files = prepared();
    for (const organization of ['1', '2']) {
      const path = '/api/v1/security/organizations/' + organization + '/branches';
      assert.deepEqual(classifyFixtureWebRequest(request(path), http, files), { kind: 'api' });
      assert.deepEqual(classifyFixtureWebRequest(request(path + '?unsupported=1'), http, files), { kind: 'api' });
      assert.equal(classifyFixtureWebRequest(request(path, 'POST', { origin: 'http://127.0.0.1:53307' }), http, files).kind, 'api');
      for (const method of ['PATCH', 'DELETE', 'PUT', 'HEAD', 'OPTIONS']) {
        denied(classifyFixtureWebRequest(request(path, method), http, files), 405);
      }
    }
    for (const path of ['/api/v1/security/organizations/3/branches', '/api/v1/security/organizations/01/branches',
      '/api/v1/security/organizations/1/branches/1', '/api/v1/security/organizations/1/branches/']) {
      denied(classifyFixtureWebRequest(request(path), http, files), 404);
    }
  }));
  it('requires exact same-origin POST and never rewrites the fixture or Origin header', () => fixture(() => {
    const path = '/api/v1/security/organizations/1/branches'; const files = prepared();
    for (const origin of [undefined, 'null', 'http://localhost:53307', 'http://127.0.0.1:53308',
      'https://127.0.0.1:53307', 'http://evil.test']) {
      denied(classifyFixtureWebRequest(request(path, 'POST', { origin }), http, files), 401);
    }
    denied(classifyFixtureWebRequest(request('/', 'GET', { origin: 'http://evil.test' }), http, files), 401);
    const req = request(path, 'POST', { origin: 'http://127.0.0.1:53307', 'x-security-fixture-identity': 'fixture-a-owner' });
    const before = req.headers;
    assert.equal(classifyFixtureWebRequest(req, http, files).kind, 'api');
    assert.equal(req.headers, before);
    assert.equal(req.headers['x-security-fixture-identity'], 'fixture-a-owner');
  }));
  it('sets fixed MIME/length/security headers without CORS or forwarding assets', () => fixture(() => {
    const files = prepared(); const res = response();
    handleFixtureWebRequest(request('/assets/index-AbCd1234.js'), res.port, res.next, http, files);
    assert.equal(res.status, 200); assert.equal(res.nextCount, 0);
    assert.equal(res.headers['Content-Type'], 'text/javascript; charset=utf-8');
    assert.equal(res.headers['Cache-Control'], 'no-store');
    assert.equal(res.headers['X-Content-Type-Options'], 'nosniff');
    assert.equal(res.headers['Referrer-Policy'], 'no-referrer');
    assert.ok(res.headers['Content-Security-Policy']?.includes("connect-src 'self'"));
    assert.ok(res.headers['Content-Security-Policy']?.includes("frame-ancestors 'none'"));
    assert.equal(res.headers['Access-Control-Allow-Origin'], undefined);
    assert.deepEqual(Object.keys(res.headers).filter(key => key !== 'Content-Length' && key !== 'Content-Type').sort(),
      Object.keys(FIXTURE_WEB_SECURITY_HEADERS).sort());
    assert.equal(Buffer.isBuffer(res.body), true);
    assert.equal(res.headers['Content-Length'], String((res.body as Buffer).length));
  }));
  it('delegates matching API traffic exactly once without granting or returning any result', () => fixture(() => {
    const res = response();
    handleFixtureWebRequest(request('/api/v1/security/organizations/1/branches'), res.port, res.next, http, prepared());
    assert.equal(res.nextCount, 1); assert.equal(res.body, undefined); assert.equal(res.status, 0);
  }));
  it('returns safe errors without reflecting unknown paths or identities and fails closed outside development', () => fixture(() => {
    const res = response();
    handleFixtureWebRequest(request('/missing?private=not-reflected'), res.port, res.next, http, prepared());
    assert.equal(res.status, 404); assert.equal(res.nextCount, 0);
    const body = res.body as { error: { code: string; message: string }; meta: { request_id: string } };
    assert.equal(body.error.code, 'RESOURCE_NOT_FOUND'); assert.ok(body.meta.request_id);
    assert.equal(JSON.stringify(body).includes('not-reflected'), false);
    process.env.NODE_ENV = 'production';
    const stopped = response();
    handleFixtureWebRequest(request('/'), stopped.port, stopped.next, http, prepared());
    assert.equal(stopped.status, 503); assert.equal(stopped.nextCount, 0);
  }));
});
