/**
 * SYNTHETIC DEVELOPMENT IDENTITY ONLY. Not OIDC, sessions, or production Auth.
 * These public fictitious labels are intentionally not credentials.
 * Real local permissions are resolved again inside the MariaDB transaction.
 */
import { randomUUID } from 'node:crypto';
import { isBranchIdentifier } from '../platform/branches/branch.contracts.js';
import type { BranchPrincipal } from '../platform/branches/branch-foundation.js';

export interface FixtureHttpConfig {
  readonly environment: 'development';
  readonly enabled: true;
  readonly host: '127.0.0.1';
  readonly port: number;
}
export class FixtureBoundaryError extends Error {
  constructor(readonly code: 'AUTHENTICATION_REQUIRED' | 'RESOURCE_NOT_FOUND' | 'INVALID_REQUEST') {
    super(code);
  }
}
export function assertFixtureMode(config: FixtureHttpConfig): void {
  if (!config || config.environment !== 'development' || process.env.NODE_ENV !== 'development' ||
      config.enabled !== true || config.host !== '127.0.0.1' ||
      !Number.isInteger(config.port) || config.port < 1024 || config.port > 65535) {
    throw new Error('DEVELOPMENT_FIXTURE_MODE_REQUIRED');
  }
}
export interface FixtureRequest {
  readonly socket: { readonly remoteAddress?: string };
  readonly headers: Readonly<Record<string, unknown>>;
  readonly query?: unknown;
}
const requestIds = new WeakMap<object, string>();
export function requestId(request: object): string {
  let id = requestIds.get(request);
  if (!id) { id = randomUUID(); requestIds.set(request, id); }
  return id;
}
const IDENTITIES: Readonly<Record<string, { readonly actorId: string; readonly organizationId: string }>> =
  Object.freeze({
    'fixture-a-owner': Object.freeze({ actorId: '11', organizationId: '1' }),
    'fixture-a-reader': Object.freeze({ actorId: '12', organizationId: '1' }),
    'fixture-a-revoked': Object.freeze({ actorId: '13', organizationId: '1' }),
    'fixture-a-race': Object.freeze({ actorId: '14', organizationId: '1' }),
    'fixture-b-owner': Object.freeze({ actorId: '21', organizationId: '2' }),
    'fixture-no-grants': Object.freeze({ actorId: '99', organizationId: '1' }),
  });

export class FixtureAuthenticator {
  readonly #config: FixtureHttpConfig;
  constructor(config: FixtureHttpConfig) {
    assertFixtureMode(config);
    this.#config = Object.freeze({ ...config });
  }
  principal(request: FixtureRequest, organizationId: unknown): BranchPrincipal {
    assertFixtureMode(this.#config);
    if (request.socket.remoteAddress !== '127.0.0.1') throw new FixtureBoundaryError('AUTHENTICATION_REQUIRED');
    const origin = request.headers.origin;
    if (origin !== undefined && origin !== 'http://127.0.0.1:' + this.#config.port) {
      throw new FixtureBoundaryError('AUTHENTICATION_REQUIRED');
    }
    const label = request.headers['x-security-fixture-identity'];
    const identity = typeof label === 'string' && Object.hasOwn(IDENTITIES, label) ? IDENTITIES[label] : undefined;
    if (!identity) throw new FixtureBoundaryError('AUTHENTICATION_REQUIRED');
    if (!isBranchIdentifier(organizationId) || identity.organizationId !== organizationId) {
      throw new FixtureBoundaryError('RESOURCE_NOT_FOUND');
    }
    return Object.freeze({ actorId: identity.actorId, organizationId, requestId: requestId(request) });
  }
}
