/**
 * Explicit development-only same-origin fixture host. Importing starts nothing.
 * No request-time filesystem access, proxy, CORS or identity/permission synthesis.
 */
import 'reflect-metadata';
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { NestFactory } from '@nestjs/core';
import type { INestApplication } from '@nestjs/common';
import { createDevelopmentStore } from '../platform/storage/mariadb.unit-of-work.js';
import { assertDevelopmentDatabase } from '../platform/storage/branch.schema.js';
import { DevelopmentFoundationModule } from './foundation.module.js';
import { SafeFoundationExceptionFilter } from './foundation.controller.js';
import { assertFixtureMode, requestId } from './fixture-auth.js';
import type { FixtureHttpConfig, FixtureRequest } from './fixture-auth.js';
import type { DevelopmentApplicationConfig, OwnedDevelopmentApplication } from './main.js';

export interface FixtureAssetInput {
  readonly path: string;
  readonly mime: 'text/html' | 'text/javascript' | 'text/css';
  readonly bytes: Uint8Array;
  readonly sha256: string;
}
export class FixtureWebHostError extends Error {
  constructor(readonly code: 'ASSET_INPUT' | 'ASSET_PATH' | 'ASSET_MIME' | 'ASSET_SIZE' |
    'ASSET_HASH' | 'ASSET_DUPLICATE' | 'ASSET_REQUIRED' | 'WEB_PORT_REQUIRED') { super(code); }
}
function fail(code: FixtureWebHostError['code']): never { throw new FixtureWebHostError(code); }
const ASSET_PATH = /^\/assets\/[A-Za-z0-9_-]{1,80}-[A-Za-z0-9_-]{8,64}\.(js|css)$/;
const ORIGIN = 'http://127.0.0.1:53307';
const HOST = '127.0.0.1:53307';
const MIMES = Object.freeze({ html: 'text/html', js: 'text/javascript', css: 'text/css' } as const);

/** Trusted caller supplies owned, prehashed build buffers, never a filesystem root. */
export class PreparedFixtureAssets {
  readonly #files = new Map<string, { mime: FixtureAssetInput['mime']; bytes: Buffer }>();
  private constructor() {}
  static prepare(input: readonly FixtureAssetInput[]): PreparedFixtureAssets {
    if (!Array.isArray(input) || input.length < 3 || input.length > 16) fail('ASSET_INPUT');
    const arrayKeys = Reflect.ownKeys(input);
    if (arrayKeys.length !== input.length + 1 || arrayKeys.some(key => typeof key !== 'string' ||
        (key !== 'length' && (!/^(0|[1-9][0-9]*)$/.test(key) || Number(key) >= input.length)))) fail('ASSET_INPUT');
    const prepared = new PreparedFixtureAssets();
    let total = 0; let scripts = 0; let styles = 0;
    for (let index = 0; index < input.length; index++) {
      const slot = Object.getOwnPropertyDescriptor(input, String(index));
      if (!slot || !('value' in slot)) fail('ASSET_INPUT');
      const value: unknown = slot.value;
      if (!value || typeof value !== 'object' || Array.isArray(value) ||
          ![Object.prototype, null].includes(Object.getPrototypeOf(value))) fail('ASSET_INPUT');
      const descriptors = Object.getOwnPropertyDescriptors(value);
      const fields = Reflect.ownKeys(descriptors);
      if (fields.length !== 4 || !['path', 'mime', 'bytes', 'sha256'].every(key => fields.includes(key)) ||
          fields.some(key => {
            if (typeof key !== 'string') return true;
            const descriptor = descriptors[key];
            return !descriptor || !('value' in descriptor);
          })) fail('ASSET_INPUT');
      const entries = fields.map(key => {
        const descriptor = descriptors[key as string];
        if (!descriptor || !('value' in descriptor)) fail('ASSET_INPUT');
        return [key, descriptor.value];
      });
      const asset = Object.fromEntries(entries) as unknown as FixtureAssetInput;
      if (typeof asset.path !== 'string') fail('ASSET_PATH');
      const extension = asset.path === '/index.html' ? 'html' : ASSET_PATH.exec(asset.path)?.[1];
      if (extension !== 'html' && extension !== 'js' && extension !== 'css') fail('ASSET_PATH');
      if (asset.mime !== MIMES[extension]) fail('ASSET_MIME');
      if (prepared.#files.has(asset.path)) fail('ASSET_DUPLICATE');
      if (!(asset.bytes instanceof Uint8Array) ||
          ![Uint8Array.prototype, Buffer.prototype].includes(Object.getPrototypeOf(asset.bytes)) ||
          (typeof SharedArrayBuffer !== 'undefined' && asset.bytes.buffer instanceof SharedArrayBuffer)) fail('ASSET_INPUT');
      if (asset.bytes.byteLength < 1 || asset.bytes.byteLength > 2 * 1024 * 1024) fail('ASSET_SIZE');
      total += asset.bytes.byteLength;
      if (total > 4 * 1024 * 1024) fail('ASSET_SIZE');
      const bytes = Buffer.from(asset.bytes);
      if (typeof asset.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(asset.sha256) ||
          createHash('sha256').update(bytes).digest('hex') !== asset.sha256) fail('ASSET_HASH');
      prepared.#files.set(asset.path, { mime: asset.mime, bytes });
      if (extension === 'js') scripts++;
      if (extension === 'css') styles++;
    }
    if (!prepared.#files.has('/index.html') || scripts < 1 || styles < 1) fail('ASSET_REQUIRED');
    Object.freeze(prepared);
    return prepared;
  }
  has(path: string): boolean { return this.#files.has(path); }
  read(path: string): Readonly<{ mime: FixtureAssetInput['mime']; bytes: Buffer }> | null {
    const file = this.#files.get(path);
    return file ? Object.freeze({ mime: file.mime, bytes: Buffer.from(file.bytes) }) : null;
  }
}
export interface FixtureWebRequest extends FixtureRequest {
  readonly method?: unknown;
  readonly url?: unknown;
}
export interface FixtureWebResponse {
  setHeader(name: string, value: string): unknown;
  status(status: number): FixtureWebResponse;
  json(body: unknown): unknown;
  send(body: Uint8Array): unknown;
}
export type FixtureWebDecision = Readonly<{ kind: 'api' }> |
  Readonly<{ kind: 'asset'; path: string }> |
  Readonly<{ kind: 'deny'; status: 400 | 401 | 404 | 405; code: 'INVALID_REQUEST' | 'AUTHENTICATION_REQUIRED' | 'RESOURCE_NOT_FOUND' }>;
function deny(status: 400 | 401 | 404 | 405,
  code: 'INVALID_REQUEST' | 'AUTHENTICATION_REQUIRED' | 'RESOURCE_NOT_FOUND'): FixtureWebDecision {
  return Object.freeze({ kind: 'deny', status, code });
}
export function assertFixtureWebMode(http: FixtureHttpConfig): void {
  assertFixtureMode(http); // Includes actual NODE_ENV and literal loopback checks.
  if (http.port !== 53307) fail('WEB_PORT_REQUIRED');
}
/** Routing only: forwarded API traffic still requires the unchanged fixture/domain authority. */
export function classifyFixtureWebRequest(request: FixtureWebRequest, http: FixtureHttpConfig,
  assets: PreparedFixtureAssets): FixtureWebDecision {
  assertFixtureWebMode(http);
  if (!request || request.socket?.remoteAddress !== '127.0.0.1' || !request.headers ||
      typeof request.headers !== 'object' || Array.isArray(request.headers) ||
      request.headers.host !== HOST) return deny(401, 'AUTHENTICATION_REQUIRED');
  if (Object.keys(request.headers).some(key =>
      /^(authorization|proxy-authorization|cookie|forwarded|x-forwarded-for|x-forwarded-host|x-forwarded-proto)$/i.test(key))) {
    return deny(401, 'AUTHENTICATION_REQUIRED');
  }
  const origin = request.headers.origin;
  if (origin !== undefined && origin !== ORIGIN) return deny(401, 'AUTHENTICATION_REQUIRED');
  if (typeof request.url !== 'string' || !request.url.startsWith('/')) return deny(404, 'RESOURCE_NOT_FOUND');
  const question = request.url.indexOf('?');
  const path = question < 0 ? request.url : request.url.slice(0, question);
  if (/^\/api\/v1\/security\/organizations\/(1|2)\/branches$/.test(path)) {
    if (request.method !== 'GET' && request.method !== 'POST') return deny(405, 'INVALID_REQUEST');
    if (request.method === 'POST' && origin !== ORIGIN) return deny(401, 'AUTHENTICATION_REQUIRED');
    // Preserve original query so frozen controller performs fresh auth before query validation.
    return Object.freeze({ kind: 'api' });
  }
  const assetPath = path === '/' ? '/index.html' : path;
  if (!assets.has(assetPath)) return deny(404, 'RESOURCE_NOT_FOUND');
  if (request.method !== 'GET') return deny(405, 'INVALID_REQUEST'); // Includes HEAD.
  if (question >= 0) return deny(400, 'INVALID_REQUEST');
  return Object.freeze({ kind: 'asset', path: assetPath });
}
export const FIXTURE_WEB_SECURITY_HEADERS = Object.freeze({
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
});
function errorResponse(response: FixtureWebResponse, request: FixtureWebRequest, status: number, code: string): void {
  response.status(status).json({ error: { code, message: 'Request could not be completed' },
    meta: { request_id: requestId(request) } });
}
export function handleFixtureWebRequest(request: FixtureWebRequest, response: FixtureWebResponse,
  next: () => void, http: FixtureHttpConfig, assets: PreparedFixtureAssets): void {
  for (const [name, value] of Object.entries(FIXTURE_WEB_SECURITY_HEADERS)) response.setHeader(name, value);
  let decision: FixtureWebDecision;
  try { decision = classifyFixtureWebRequest(request, http, assets); }
  catch { errorResponse(response, request, 503, 'SERVICE_UNAVAILABLE'); return; }
  if (decision.kind === 'deny') { errorResponse(response, request, decision.status, decision.code); return; }
  if (decision.kind === 'api') { next(); return; }
  const file = assets.read(decision.path);
  if (!file) { errorResponse(response, request, 404, 'RESOURCE_NOT_FOUND'); return; }
  response.setHeader('Content-Type', file.mime + '; charset=utf-8');
  response.setHeader('Content-Length', String(file.bytes.byteLength));
  response.status(200).send(file.bytes);
}
export interface FixtureWebConfiguration {
  readonly application: DevelopmentApplicationConfig;
  readonly assets: readonly FixtureAssetInput[];
}
/** No bootstrap, credential discovery or top-level invocation. Caller owns DB/asset admission. */
export async function startFixtureWebFoundation(config: FixtureWebConfiguration): Promise<OwnedDevelopmentApplication> {
  if (!config || !config.application) throw new Error('DEVELOPMENT_FIXTURE_MODE_REQUIRED');
  assertFixtureWebMode(config.application.http);
  const assets = PreparedFixtureAssets.prepare(config.assets); // Before any pool/listener.
  assertDevelopmentDatabase(config.application.database);
  const http = Object.freeze({ ...config.application.http });
  const store = createDevelopmentStore(Object.freeze({ ...config.application.database }));
  let app: INestApplication | undefined;
  try {
    app = await NestFactory.create(DevelopmentFoundationModule.configured(store, http),
      { abortOnError: false, logger: false });
    app.use((request: FixtureWebRequest, response: FixtureWebResponse, next: () => void) =>
      handleFixtureWebRequest(request, response, next, http, assets));
    app.useGlobalFilters(new SafeFoundationExceptionFilter());
    await app.listen(53307, '127.0.0.1');
    const owned = app;
    return Object.freeze({
      app: owned,
      async close() { try { await owned.close(); } finally { await store.close(); } },
    });
  } catch (error) {
    try { if (app) await app.close(); } finally { await store.close(); }
    throw error;
  }
}
