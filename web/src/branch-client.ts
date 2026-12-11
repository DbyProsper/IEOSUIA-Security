/**
 * Fixture-only browser client. These labels are public synthetic data, not credentials.
 * Same-origin hosting is an unresolved acceptance gate. No CORS/proxy fallback.
 * Server authorization, field validation and transaction semantics remain authoritative.
 */
export interface Branch {
  readonly id: string;
  readonly organizationId: string;
  readonly code: string;
  readonly name: string;
  readonly state: 'ACTIVE';
  readonly version: string;
}
export interface Draft { readonly code: string; readonly name: string }
export const FIXTURES = Object.freeze([
  Object.freeze({ label: 'fixture-a-owner', organizationId: '1', title: 'Company A · create / read fixture' }),
  Object.freeze({ label: 'fixture-a-reader', organizationId: '1', title: 'Company A · scoped read fixture' }),
  Object.freeze({ label: 'fixture-a-revoked', organizationId: '1', title: 'Company A · revoked fixture' }),
  Object.freeze({ label: 'fixture-b-owner', organizationId: '2', title: 'Company B · create / read fixture' }),
  Object.freeze({ label: 'fixture-no-grants', organizationId: '1', title: 'Company A · no grants fixture' }),
] as const);
export type Fixture = typeof FIXTURES[number];
export type ClientCode = 'INVALID_REQUEST' | 'AUTHENTICATION_REQUIRED' | 'PERMISSION_DENIED' |
  'RESOURCE_NOT_FOUND' | 'BRANCH_CODE_CONFLICT' | 'IDEMPOTENCY_CONFLICT' |
  'SERVICE_UNAVAILABLE' | 'INVALID_RESPONSE' | 'STALE_RESPONSE' | 'REQUEST_IN_PROGRESS';
const messages: Record<ClientCode, string> = {
  INVALID_REQUEST: 'Check the branch code and name.',
  AUTHENTICATION_REQUIRED: 'The development identity was not accepted.',
  PERMISSION_DENIED: 'This identity is not permitted to perform this action.',
  RESOURCE_NOT_FOUND: 'This organization is not available to this identity.',
  BRANCH_CODE_CONFLICT: 'This branch code is already in use in this organization.',
  IDEMPOTENCY_CONFLICT: 'This submission conflicts with an earlier request. Change the intent before submitting again.',
  SERVICE_UNAVAILABLE: 'The service could not confirm this request. Retry the unchanged submission to resolve its outcome.',
  INVALID_RESPONSE: 'The response could not be verified. A create may already have committed. Retry the unchanged submission to resolve its outcome.',
  STALE_RESPONSE: 'The selected context changed.',
  REQUEST_IN_PROGRESS: 'A create request is already in progress.',
};
export class ClientError extends Error {
  constructor(readonly code: ClientCode) { super(messages[code]); }
}
function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function keys(value: Record<string, unknown>, expected: string[]): boolean {
  const actual = Object.keys(value);
  return actual.length === expected.length && expected.every(key => Object.hasOwn(value, key));
}
export function identifier(value: unknown): value is string {
  return typeof value === 'string' && /^[1-9][0-9]{0,19}$/.test(value) &&
    (value.length < 20 || value <= '18446744073709551615');
}
export function normalizeDraft(draft: Draft): Draft {
  if (!draft || typeof draft.code !== 'string' || typeof draft.name !== 'string') {
    throw new ClientError('INVALID_REQUEST');
  }
  // Mirror the reviewed canonical field rules for user feedback; never a permission check.
  const rawCode = draft.code.trim();
  if (!/^[A-Za-z0-9_-]{1,32}$/.test(rawCode)) throw new ClientError('INVALID_REQUEST');
  const code = rawCode.toUpperCase();
  const name = draft.name.trim();
  const points = [...name];
  if (!/^[A-Z0-9_-]{1,32}$/.test(code) || points.length < 1 || points.length > 160 ||
      points.some(c => c.length === 1 && c.charCodeAt(0) >= 0xd800 && c.charCodeAt(0) <= 0xdfff)) {
    throw new ClientError('INVALID_REQUEST');
  }
  return Object.freeze({ code, name });
}
function parseBranch(value: unknown, organizationId: string): Branch {
  if (!record(value) || !keys(value, ['id', 'organizationId', 'code', 'name', 'state', 'version']) ||
      !identifier(value.id) || value.organizationId !== organizationId || value.state !== 'ACTIVE' ||
      !identifier(value.version) || typeof value.code !== 'string' || typeof value.name !== 'string') {
    throw new ClientError('INVALID_RESPONSE');
  }
  let canonical: Draft;
  try { canonical = normalizeDraft({ code: value.code, name: value.name }); }
  catch { throw new ClientError('INVALID_RESPONSE'); }
  if (canonical.code !== value.code || canonical.name !== value.name) throw new ClientError('INVALID_RESPONSE');
  return Object.freeze({ id: value.id, organizationId, code: value.code, name: value.name,
    state: 'ACTIVE', version: value.version });
}
type FetchPort = (input: string, init: RequestInit) => Promise<Response>;
const errorsByStatus: Record<number, string[]> = {
  400: ['INVALID_REQUEST'], 405: ['INVALID_REQUEST'], 413: ['INVALID_REQUEST'],
  415: ['INVALID_REQUEST'], 429: ['INVALID_REQUEST'], 401: ['AUTHENTICATION_REQUIRED'], 403: ['PERMISSION_DENIED'],
  404: ['RESOURCE_NOT_FOUND'], 409: ['BRANCH_CODE_CONFLICT', 'IDEMPOTENCY_CONFLICT'],
  503: ['SERVICE_UNAVAILABLE'],
};
export class BranchClient {
  #revision = 0;
  #listSequence = 0;
  #fixture: Fixture = FIXTURES[0];
  // Keep each canonical intent bound to its key for this page lifetime, across context changes.
  // No token, credential or key is written to browser storage. Reloading loses recovery state.
  #submissions = new Map<string, string>();
  #creating = false;
  constructor(private readonly fetchPort: FetchPort, private readonly newKey: () => string) {}
  select(label: string): void {
    const fixture = FIXTURES.find(value => value.label === label);
    if (!fixture) throw new ClientError('INVALID_REQUEST');
    this.#fixture = fixture;
    this.#revision++;
    this.#listSequence++;
    this.#creating = false;
  }
  get fixture(): Fixture { return this.#fixture; }
  async #request(method: 'GET' | 'POST', draft?: Draft, key?: string): Promise<unknown> {
    const revision = this.#revision;
    const fixture = this.#fixture;
    let response: Response;
    try {
      response = await this.fetchPort('/api/v1/security/organizations/' + fixture.organizationId + '/branches', {
        method, credentials: 'omit', cache: 'no-store', redirect: 'error', mode: 'same-origin',
        headers: { 'Accept': 'application/json', 'X-Security-Fixture-Identity': fixture.label,
          ...(method === 'POST' ? { 'Content-Type': 'application/json', 'Idempotency-Key': key! } : {}) },
        ...(draft ? { body: JSON.stringify(draft) } : {}),
      });
    } catch {
      if (revision !== this.#revision) throw new ClientError('STALE_RESPONSE');
      throw new ClientError('SERVICE_UNAVAILABLE');
    }
    if (revision !== this.#revision) throw new ClientError('STALE_RESPONSE');
    const contentType = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
    if (contentType !== 'application/json') throw new ClientError('INVALID_RESPONSE');
    let body: unknown;
    try { body = await response.json(); } catch {
      if (revision !== this.#revision) throw new ClientError('STALE_RESPONSE');
      throw new ClientError('INVALID_RESPONSE');
    }
    if (revision !== this.#revision) throw new ClientError('STALE_RESPONSE');
    if (!response.ok) {
      if (record(body) && record(body.error) && typeof body.error.code === 'string' &&
          errorsByStatus[response.status]?.includes(body.error.code)) {
        throw new ClientError(body.error.code as ClientCode);
      }
      throw new ClientError('SERVICE_UNAVAILABLE');
    }
    if (response.status !== (method === 'POST' ? 201 : 200) || !record(body) ||
        !keys(body, ['data', 'meta']) || !record(body.meta) ||
        !keys(body.meta, method === 'POST' ? ['request_id', 'version'] : ['request_id']) ||
        typeof body.meta.request_id !== 'string' || !body.meta.request_id) {
      throw new ClientError('INVALID_RESPONSE');
    }
    if (method === 'POST') {
      const branch = parseBranch(body.data, fixture.organizationId);
      if (body.meta.version !== branch.version || !draft ||
          branch.code !== draft.code || branch.name !== draft.name) throw new ClientError('INVALID_RESPONSE');
      return branch;
    }
    if (!Array.isArray(body.data) || body.data.length > 100) throw new ClientError('INVALID_RESPONSE');
    const rows = body.data.map(value => parseBranch(value, fixture.organizationId));
    if (new Set(rows.map(row => row.id)).size !== rows.length) throw new ClientError('INVALID_RESPONSE');
    return Object.freeze(rows);
  }
  async list(): Promise<readonly Branch[]> {
    const sequence = ++this.#listSequence;
    const rows = await this.#request('GET');
    if (sequence !== this.#listSequence) throw new ClientError('STALE_RESPONSE');
    return rows as readonly Branch[];
  }
  async create(input: Draft): Promise<Branch> {
    if (this.#creating) throw new ClientError('REQUEST_IN_PROGRESS');
    const draft = normalizeDraft(input);
    const revision = this.#revision;
    const intent = JSON.stringify([this.#fixture.label, this.#fixture.organizationId, draft.code, draft.name]);
    let key = this.#submissions.get(intent);
    if (key === undefined) {
      key = this.newKey();
      if (typeof key !== 'string' || !key) throw new ClientError('INVALID_REQUEST');
      this.#submissions.set(intent, key);
    }
    this.#creating = true;
    try { return await this.#request('POST', draft, key) as Branch; }
    finally { if (revision === this.#revision) this.#creating = false; }
  }
}
