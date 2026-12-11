/**
 * SEC-BRANCH-FOUNDATION-20261125-01. Active-only create/list domain.
 * Author: Security lead 01a1e917-3e17-79a3-bee4-3cf78d949a5a.
 * No HTTP/Auth/SQL/Nest adapter. Ports are trusted server-side contracts.
 * In-memory tests cannot establish database atomicity, locking or authentication.
 */
import { createHash } from 'node:crypto';
import type {
  AllowedBranchScope, BranchPolicyDecision, ResolvedBranchResource,
} from './branch.contracts.js';

export interface BranchPrincipal {
  readonly actorId: string;
  readonly organizationId: string;
  readonly requestId: string;
}
export interface ActiveBranch {
  readonly id: string;
  readonly organizationId: string;
  readonly code: string;
  readonly name: string;
  readonly state: 'ACTIVE';
  readonly version: string;
}
export interface CanonicalBranchDraft {
  readonly code: string;
  readonly name: string;
}
/** Requires separately reviewed field/key rules; no default policy is invented. */
export interface BranchInputValidator {
  canonicalCreate(input: unknown): Promise<CanonicalBranchDraft>;
  idempotencyKey(input: unknown): string;
}
export interface BranchReceiptKey {
  readonly organizationId: string;
  readonly actorId: string;
  readonly operation: 'branches.create';
  readonly digest: string;
}
export interface BranchCreateReceipt {
  readonly key: BranchReceiptKey;
  readonly fingerprint: string;
  readonly branch: ActiveBranch;
}
export interface BranchCreatedEvent {
  readonly operation: 'branches.create';
  readonly organizationId: string;
  readonly actorId: string;
  readonly requestId: string;
  readonly branch: ActiveBranch;
}
/**
 * Bound to one selected organization under its gate.
 * All reads/uniqueness checks are scoped before disclosure.
 * authorize must resolve CURRENT actor/org/membership/grants each time, not cache
 * an earlier decision or accept browser claims. Roles alone never authorize.
 */
export interface BranchTransaction {
  authorize(principal: BranchPrincipal, operation: 'branches.create' | 'branches.read',
    resource: ResolvedBranchResource | null): Promise<BranchPolicyDecision>;
  listActive(scope: AllowedBranchScope): Promise<readonly ActiveBranch[]>;
  findActive(id: string): Promise<ActiveBranch | null>;
  codeExists(code: string): Promise<boolean>;
  findReceipt(key: BranchReceiptKey): Promise<BranchCreateReceipt | null>;
  insertActive(draft: CanonicalBranchDraft): Promise<ActiveBranch>;
  /** Durable adapters add authoritative UTC time and attributable storage IDs. */
  appendAudit(event: BranchCreatedEvent): Promise<void>;
  appendOutbox(event: BranchCreatedEvent): Promise<void>;
  storeReceipt(receipt: BranchCreateReceipt): Promise<void>;
}
/**
 * Real adapter MUST lock organization first (shared read/exclusive command),
 * use current authorization reads and scoped uniqueness, and atomically commit
 * branch+audit+outbox+receipt. Any throw rolls all effects back.
 * All cooperating authorization writers must use the same organization gate.
 * No retry, external wait or cross-organization transaction is specified here.
 */
export interface BranchUnitOfWork {
  withinOrganization<T>(organizationId: string, mode: 'READ' | 'WRITE',
    work: (transaction: BranchTransaction) => Promise<T>): Promise<T>;
}
export type BranchFoundationCode =
  'INVALID_INPUT' | 'NOT_PERMITTED' | 'CODE_CONFLICT' |
  'IDEMPOTENCY_CONFLICT' | 'PORT_CONTRACT';
export class BranchFoundationError extends Error {
  readonly code: BranchFoundationCode;
  constructor(code: BranchFoundationCode) { super(code); this.code = code; }
}
function fail(code: BranchFoundationCode): never { throw new BranchFoundationError(code); }
function id(value: unknown): value is string {
  return typeof value === 'string' && /^[1-9][0-9]{0,19}$/.test(value) &&
    (value.length < 20 || value <= '18446744073709551615');
}
function principal(value: BranchPrincipal): BranchPrincipal {
  if (!value || !id(value.actorId) || !id(value.organizationId) ||
      typeof value.requestId !== 'string' || !value.requestId) fail('INVALID_INPUT');
  // This validates shape only; the admitted identity boundary must establish origin.
  return Object.freeze({ actorId: value.actorId, organizationId: value.organizationId,
    requestId: value.requestId });
}
function branch(value: ActiveBranch, organizationId: string): ActiveBranch {
  if (!value || !id(value.id) || value.organizationId !== organizationId ||
      value.state !== 'ACTIVE' || !id(value.version) ||
      typeof value.code !== 'string' || typeof value.name !== 'string') fail('PORT_CONTRACT');
  return Object.freeze({ id: value.id, organizationId, code: value.code, name: value.name,
    state: 'ACTIVE', version: value.version });
}
function scope(decision: BranchPolicyDecision, organizationId: string,
  create = false): AllowedBranchScope {
  if (!decision || decision.allowed !== true) fail('NOT_PERMITTED');
  const selected = decision.scope;
  if (!selected || selected.organizationId !== organizationId) fail('PORT_CONTRACT');
  if (selected.kind === 'ORGANIZATION') return Object.freeze({
    kind: 'ORGANIZATION', organizationId,
  });
  if (create || selected.kind !== 'BRANCHES' || !Array.isArray(selected.branchIds) ||
      selected.branchIds.length === 0 || !selected.branchIds.every(id)) fail('NOT_PERMITTED');
  return Object.freeze({ kind: 'BRANCHES', organizationId,
    branchIds: Object.freeze([...new Set(selected.branchIds)]) });
}
function visible(value: ActiveBranch, allowed: AllowedBranchScope): boolean {
  return value.organizationId === allowed.organizationId &&
    (allowed.kind === 'ORGANIZATION' || allowed.branchIds.includes(value.id));
}
function hash(value: string): string { return createHash('sha256').update(value).digest('hex'); }
function numericOrder(a: ActiveBranch, b: ActiveBranch): number {
  return a.id.length - b.id.length || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}
function sameBranch(a: ActiveBranch, b: ActiveBranch): boolean {
  return a.id === b.id && a.organizationId === b.organizationId && a.code === b.code &&
    a.name === b.name && a.state === b.state && a.version === b.version;
}
/** Construction does not initialize a server, open storage or grant permissions. */
export function createBranchFoundation(unit: BranchUnitOfWork, validator: BranchInputValidator) {
  return Object.freeze({
    async list(context: BranchPrincipal): Promise<readonly ActiveBranch[]> {
      const p = principal(context);
      return unit.withinOrganization(p.organizationId, 'READ', async tx => {
        const allowed = scope(await tx.authorize(p, 'branches.read', null), p.organizationId);
        const rows = await tx.listActive(allowed);
        if (!Array.isArray(rows)) fail('PORT_CONTRACT');
        const result = rows.map(row => branch(row, p.organizationId));
        if (new Set(result.map(row => row.id)).size !== result.length ||
            result.some(row => !visible(row, allowed))) fail('PORT_CONTRACT');
        return Object.freeze(result.sort(numericOrder));
      });
    },
    async create(context: BranchPrincipal, input: unknown, keyInput: unknown): Promise<ActiveBranch> {
      const p = principal(context);
      return unit.withinOrganization(p.organizationId, 'WRITE', async tx => {
        // Authorize before validation, receipt lookup or scoped existence checks.
        scope(await tx.authorize(p, 'branches.create', null), p.organizationId, true);
        const normalized = await validator.canonicalCreate(input);
        if (!normalized || typeof normalized.code !== 'string' ||
            typeof normalized.name !== 'string') fail('PORT_CONTRACT');
        const draft = Object.freeze({ code: normalized.code, name: normalized.name });
        const rawKey = validator.idempotencyKey(keyInput);
        if (typeof rawKey !== 'string' || rawKey.length === 0) fail('INVALID_INPUT');
        const key: BranchReceiptKey = Object.freeze({ organizationId: p.organizationId,
          actorId: p.actorId, operation: 'branches.create', digest: hash(rawKey) });
        const fingerprint = hash(JSON.stringify(['branches.create', null, draft.code, draft.name]));
        const receipt = await tx.findReceipt(key);
        if (receipt) {
          if (!receipt.key || receipt.key.organizationId !== key.organizationId ||
              receipt.key.actorId !== key.actorId || receipt.key.operation !== key.operation ||
              receipt.key.digest !== key.digest) fail('PORT_CONTRACT');
          const original = branch(receipt.branch, p.organizationId);
          const current = await tx.findActive(original.id);
          if (!current) fail('NOT_PERMITTED');
          const active = branch(current, p.organizationId);
          const allowed = scope(await tx.authorize(p, 'branches.read', {
            id: active.id, organizationId: active.organizationId, state: active.state,
          }), p.organizationId);
          if (!visible(active, allowed)) fail('NOT_PERMITTED');
          // E4 excludes historical output: do not disclose a superseded snapshot.
          if (!sameBranch(original, active)) fail('NOT_PERMITTED');
          if (receipt.fingerprint !== fingerprint) fail('IDEMPOTENCY_CONFLICT');
          if (original.code !== draft.code || original.name !== draft.name) fail('PORT_CONTRACT');
          return original; // no new transition/version/audit/outbox on a lost-response replay
        }
        if (await tx.codeExists(draft.code)) fail('CODE_CONFLICT');
        // Recheck immediately before mutation; the adapter must not reuse old grants.
        scope(await tx.authorize(p, 'branches.create', null), p.organizationId, true);
        const created = branch(await tx.insertActive(draft), p.organizationId);
        if (created.version !== '1' || created.code !== draft.code ||
            created.name !== draft.name) fail('PORT_CONTRACT');
        const event: BranchCreatedEvent = Object.freeze({ operation: 'branches.create',
          organizationId: p.organizationId, actorId: p.actorId, requestId: p.requestId,
          branch: created });
        await tx.appendAudit(event);
        await tx.appendOutbox(event);
        await tx.storeReceipt(Object.freeze({ key, fingerprint, branch: created }));
        return created;
      });
    },
  });
}
