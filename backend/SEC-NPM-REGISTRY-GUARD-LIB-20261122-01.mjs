/**
 * Standalone synthetic-test candidate. NOT wired into npm or any application.
 * npm-wide routing/enforcement remains BLOCKED_UNPROVEN.
 * Author: Security lead chat 01a1e917-3e17-79a3-bee4-3cf78d949a5a.
 */
import http from 'node:http';
import https from 'node:https';
import { checkServerIdentity } from 'node:tls';

export const NPM_INTEGRATION_STATUS = 'BLOCKED_UNPROVEN';
export const HARD_LIMITS = Object.freeze({
  maxRequests: 150,
  maxResponseBytes: 1024 * 1024,
  maxTotalBytes: 20 * 1024 * 1024,
  maxDurationMs: 5 * 60 * 1000,
});

export class GuardError extends Error {
  constructor(code) {
    super(code);
    this.name = 'GuardError';
    this.code = code;
  }
}

/** Origin-form package/optional-version metadata only; no query or redirect URI. */
export function metadataPath(raw) {
  if (typeof raw !== 'string' || raw.length > 1024 || !raw.startsWith('/') ||
      raw.startsWith('//') || /[?#\\\s]/u.test(raw)) throw new GuardError('PATH');
  let decoded;
  try { decoded = decodeURIComponent(raw); } catch { throw new GuardError('PATH'); }
  if (/[?#\\\s%\x00-\x1f\x7f]/u.test(decoded) || /\.(?:tgz|tar|tar\.gz)$/iu.test(decoded)) {
    throw new GuardError('PATH');
  }
  const parts = decoded.slice(1).split('/');
  const namePart = /^[a-z0-9][a-z0-9._-]*$/u;
  let packageName;
  let version;
  if (parts[0]?.startsWith('@')) {
    if ((parts.length !== 2 && parts.length !== 3) ||
        !namePart.test(parts[0].slice(1)) || !namePart.test(parts[1])) throw new GuardError('PATH');
    packageName = `${parts[0]}/${parts[1]}`;
    version = parts[2];
  } else {
    if ((parts.length !== 1 && parts.length !== 2) || !namePart.test(parts[0])) {
      throw new GuardError('PATH');
    }
    packageName = parts[0];
    version = parts[1];
  }
  if (packageName.length > 214) throw new GuardError('PATH');
  if (version !== undefined && !/^(?:[a-z][a-z0-9-]*|\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?)$/u.test(version)) {
    throw new GuardError('PATH');
  }
  return `/${encodeURIComponent(packageName)}${version === undefined ? '' : `/${encodeURIComponent(version)}`}`;
}

/** No caller host, headers, proxy, environment or custom certificate input. */
export function registryRequestOptions(path) {
  return Object.freeze({
    protocol: 'https:',
    hostname: 'registry.npmjs.org',
    servername: 'registry.npmjs.org',
    port: 443,
    path: metadataPath(path),
    method: 'GET',
    rejectUnauthorized: true,
    checkServerIdentity,
    agent: false,
    headers: Object.freeze({ accept: 'application/json', 'accept-encoding': 'identity' }),
  });
}

// The only real upstream implementation. Never invoked by the synthetic suite.
function registryRequester(options, { signal }) {
  return new Promise((resolve, reject) => {
    // Reconstruct fixed options rather than trust an injected object's host/TLS.
    const request = https.request(registryRequestOptions(options.path), (response) => {
      resolve({ statusCode: response.statusCode, headers: response.headers, body: response });
    });
    const abort = () => request.destroy(signal.reason);
    request.once('error', reject);
    request.once('close', () => signal.removeEventListener('abort', abort));
    if (signal.aborted) {
      request.destroy();
      reject(signal.reason);
      return;
    }
    signal.addEventListener('abort', abort, { once: true });
    request.end();
  });
}

function boundedLimits(input = {}) {
  for (const name of Object.keys(input)) {
    if (!Object.hasOwn(HARD_LIMITS, name)) throw new GuardError('LIMIT_CONFIG');
  }
  const limits = { ...HARD_LIMITS, ...input };
  for (const [name, maximum] of Object.entries(HARD_LIMITS)) {
    if (!Number.isSafeInteger(limits[name]) || limits[name] < 1 || limits[name] > maximum) {
      throw new GuardError('LIMIT_CONFIG');
    }
  }
  return Object.freeze(limits);
}

function abortable(value, signal) {
  if (signal.aborted) return Promise.reject(signal.reason);
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    Promise.resolve(value).then(resolve, reject).finally(() => {
      signal.removeEventListener('abort', abort);
    });
  });
}

function jsonReply(response, status, code) {
  if (response.destroyed || response.headersSent) return;
  response.writeHead(status, { 'content-type': 'application/json', connection: 'close' });
  response.end(JSON.stringify({ error: { code } }));
}

function trackSockets(server) {
  const sockets = new Set();
  server.on('connection', (socket) => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
  });
  return () => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
    for (const socket of sockets) socket.destroy();
  });
}

function listenLoopback(server) {
  return new Promise((resolve, reject) => {
    const failed = (error) => reject(error);
    server.once('error', failed);
    server.listen(0, '127.0.0.1', () => {
      server.removeListener('error', failed);
      resolve(server.address());
    });
  });
}

/**
 * requester/now are trusted injection seams for synthetic tests, not user input.
 * Bodies are fully bounded before any metadata is returned to the local client.
 * acceptedBodyBytes never exceeds its cap; observedBodyBytes additionally counts
 * the upstream chunk that caused rejection (not a claim about TCP wire bytes).
 */
export async function startMetadataGateway({ requester = registryRequester, limits: input, now = () => performance.now() } = {}) {
  const limits = boundedLimits(input);
  if (typeof requester !== 'function' || typeof now !== 'function') throw new GuardError('CONFIG');
  const startedAt = now();
  const controller = new AbortController();
  const counters = {
    upstreamRequests: 0, completedResponses: 0, acceptedBodyBytes: 0,
    observedBodyBytes: 0, rejectedRequests: 0, stoppedReason: null,
  };
  const stop = (code) => {
    if (!controller.signal.aborted) {
      counters.stoppedReason = code;
      controller.abort(new GuardError(code));
    }
    return controller.signal.reason;
  };
  const checkAlive = () => {
    if (controller.signal.aborted) throw controller.signal.reason;
    const elapsed = now() - startedAt;
    if (!Number.isFinite(elapsed) || elapsed < 0) throw stop('CLOCK');
    if (elapsed >= limits.maxDurationMs) throw stop('DEADLINE');
  };
  const timer = setTimeout(() => stop('DEADLINE'), limits.maxDurationMs);
  timer.unref();
  let authority;
  const server = http.createServer({ maxHeaderSize: 8192 }, async (request, response) => {
    let upstream;
    let iterator;
    let complete = false;
    try {
      if (request.socket.remoteAddress !== '127.0.0.1' || request.headers.host !== authority) {
        throw new GuardError('HOST');
      }
      if (request.method !== 'GET') throw new GuardError('METHOD');
      if (request.headers['transfer-encoding'] !== undefined ||
          (request.headers['content-length'] !== undefined && request.headers['content-length'] !== '0')) {
        throw new GuardError('REQUEST_BODY');
      }
      const path = metadataPath(request.url);
      checkAlive();
      if (counters.upstreamRequests >= limits.maxRequests) throw stop('REQUEST_LIMIT');
      if (counters.acceptedBodyBytes >= limits.maxTotalBytes) throw stop('TOTAL_LIMIT');
      counters.upstreamRequests += 1;
      upstream = await abortable(Promise.resolve().then(() => requester(registryRequestOptions(path), {
        signal: controller.signal,
      })), controller.signal);
      checkAlive();
      if (upstream.statusCode >= 300 && upstream.statusCode < 400) throw stop('REDIRECT');
      if (upstream.statusCode !== 200) throw stop('UPSTREAM_STATUS');
      const headers = upstream.headers ?? {};
      if (typeof headers['content-type'] !== 'string' ||
          !/^application\/json(?:\s*;\s*charset=utf-8)?\s*$/iu.test(headers['content-type'])) {
        throw stop('CONTENT_TYPE');
      }
      if (headers['content-encoding'] !== undefined && headers['content-encoding'] !== 'identity') {
        throw stop('CONTENT_ENCODING');
      }
      let declaredLength;
      if (headers['content-length'] !== undefined) {
        if (typeof headers['content-length'] !== 'string' || !/^\d+$/u.test(headers['content-length'])) {
          throw stop('CONTENT_LENGTH');
        }
        declaredencial: {
          declaredLength = Number(headers['content-length']);
        }
        if (!Number.isSafeInteger(declaredLength)) throw stop('CONTENT_LENGTH');
        if (declaredLength > limits.maxResponseBytes) throw stop('RESPONSE_LIMIT');
        if (declaredLength > limits.maxTotalBytes - counters.acceptedBodyBytes) throw stop('TOTAL_LIMIT');
      }
      if (typeof upstream.body?.[Symbol.asyncIterator] !== 'function') throw stop('BODY_TYPE');
      iterator = upstream.body[Symbol.asyncIterator]();
      const chunks = [];
      let responseBytes = 0;
      while (true) {
        checkAlive();
        const next = await abortable(iterator.next(), controller.signal);
        checkAlive();
        if (next.done) break;
        if (!(next.value instanceof Uint8Array)) throw stop('BODY_TYPE');
        const length = next.value.byteLength;
        counters.observedBodyBytes += length;
        if (length > limits.maxResponseBytes - responseBytes) throw stop('RESPONSE_LIMIT');
        if (length > limits.maxTotalBytes - counters.acceptedBodyBytes) throw stop('TOTAL_LIMIT');
        responseBytes += length;
        counters.acceptedBodyBytes += length;
        chunks.push(Buffer.from(next.value));
      }
      if (declaredLength !== undefined && declaredLength !== responseBytes) throw stop('CONTENT_LENGTH');
      checkAlive();
      complete = true;
      counters.completedResponses += 1;
      response.writeHead(200, {
        'content-type': 'application/json', 'content-length': responseBytes, connection: 'close',
      });
      response.end(Buffer.concat(chunks, responseBytes));
    } catch (error) {
      counters.rejectedRequests += 1;
      const failure = error instanceof GuardError ? error : stop('UPSTREAM_ERROR');
      const status = failure.code === 'HOST' ? 403 : failure.code === 'METHOD' ? 405
        : ['PATH', 'REQUEST_BODY'].includes(failure.code) ? 400
        : ['REQUEST_LIMIT', 'TOTAL_LIMIT'].includes(failure.code) ? 429
        : failure.code === 'DEADLINE' ? 504 : 502;
      jsonReply(response, status, failure.code);
    } finally {
      request.resume();
      if (!complete) {
        if (typeof upstream?.body?.destroy === 'function') upstream.body.destroy();
        if (typeof iterator?.return === 'function') Promise.resolve(iterator.return()).catch(() => {});
      }
    }
  });
  server.headersTimeout = 5000;
  server.requestTimeout = 5000;
  server.on('connect', (_request, socket) => socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n'));
  server.on('upgrade', (_request, socket) => socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n'));
  const closeServer = trackSockets(server);
  let address;
  try { address = await listenLoopback(server); } catch (error) {
    clearTimeout(timer);
    stop('LISTEN');
    throw error;
  }
  authority = `127.0.0.1:${address.port}`;
  return Object.freeze({
    url: `http://${authority}`,
    limits,
    snapshot: () => Object.freeze({ ...counters }),
    close: async () => {
      clearTimeout(timer);
      stop('CLOSED');
      await closeServer();
    },
  });
}

/** No requester, routing, tunnel, upstream socket or forwarding branch exists. */
export async function startDenyProxy() {
  const counters = { ordinaryRequests: 0, connectRequests: 0, upgradeRequests: 0, forwardedRequests: 0 };
  const server = http.createServer({ maxHeaderSize: 8192 }, (request, response) => {
    counters.ordinaryRequests += 1;
    request.resume();
    jsonReply(response, 403, 'PROXY_DENIED');
  });
  const deny = (socket) => socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
  server.on('connect', (_request, socket) => { counters.connectRequests += 1; deny(socket); });
  server.on('upgrade', (_request, socket) => { counters.upgradeRequests += 1; deny(socket); });
  server.headersTimeout = 5000;
  server.requestTimeout = 5000;
  const closeServer = trackSockets(server);
  const address = await listenLoopback(server);
  return Object.freeze({
    url: `http://127.0.0.1:${address.port}`,
    snapshot: () => Object.freeze({ ...counters }),
    close: closeServer,
  });
}
