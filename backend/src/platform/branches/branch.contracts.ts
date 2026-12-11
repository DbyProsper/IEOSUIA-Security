/**
 * SEC-BRANCH-POLICY-SOURCE-001 — source-only implementation.
 * Author: Security lead chat 01a1e917-3e17-79a3-bee4-3cf78d949a5a.
 * These DTOs describe an already resolved, authoritative authorization snapshot.
 * They do not authenticate an identity, query a database, or establish freshness.
 */
export const BRANCH_OPERATIONS = Object.freeze([
  'branches.read',
  'branches.create',
  'branches.update',
] as const);

export type BranchOperation = (typeof BRANCH_OPERATIONS)[number];
export type EntityState = 'ACTIVE' | 'INACTIVE';
export type ActorState = EntityState | 'REVOKED';
export type MembershipState = 'ACTIVE' | 'REVOKED';

export interface ResolvedActor {
  readonly id: string;
  readonly state: ActorState;
  /** Informational only. Role labels never grant an operation or scope. */
  readonly roleLabels?: readonly string[];
}

export interface ResolvedOrganization {
  readonly id: string;
  readonly state: EntityState;
}

export interface ResolvedMembership {
  readonly id: string;
  readonly actorId: string;
  readonly organizationId: string;
  readonly state: MembershipState;
}

export type GrantScope =
  | { readonly kind: 'ORGANIZATION' }
  | { readonly kind: 'BRANCH'; readonly branchId: string };

export interface ResolvedBranchGrant {
  readonly id: string;
  readonly membershipId: string;
  readonly organizationId: string;
  readonly state: 'ACTIVE' | 'REVOKED';
  readonly operations: readonly BranchOperation[];
  readonly scope: GrantScope;
}

export interface ResolvedBranchResource {
  readonly id: string;
  readonly organizationId: string;
  readonly state: EntityState;
}

export interface BranchPolicyRequest {
  readonly operation: BranchOperation;
  readonly actor: ResolvedActor;
  readonly organization: ResolvedOrganization;
  readonly membership: ResolvedMembership;
  readonly grants: readonly ResolvedBranchGrant[];
  /** null means a collection read or create; update requires a resource. */
  readonly resource: ResolvedBranchResource | null;
}

export type AllowedBranchScope =
  | { readonly kind: 'ORGANIZATION'; readonly organizationId: string }
  | {
      readonly kind: 'BRANCHES';
      readonly organizationId: string;
      readonly branchIds: readonly string[];
    };

export type BranchPolicyDecision =
  | { readonly allowed: false; readonly reason: 'INVALID_INPUT' | 'NOT_PERMITTED' }
  | { readonly allowed: true; readonly scope: AllowedBranchScope };

type PlainRecord = Record<string, unknown>;

function isPlainRecord(value: unknown): value is PlainRecord {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return false;
  // DTOs must contain data, not executable accessors.
  return Object.values(Object.getOwnPropertyDescriptors(value)).every(
    (descriptor) => 'value' in descriptor,
  );
}

function hasKeys(
  value: PlainRecord,
  required: readonly string[],
  optional: readonly string[] = [],
): boolean {
  return (
    required.every((key) => Object.prototype.hasOwnProperty.call(value, key)) &&
    Reflect.ownKeys(value).every(
      (key) => typeof key === 'string' && (required.includes(key) || optional.includes(key)),
    )
  );
}

function isDenseDataArray(value: unknown): value is unknown[] {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) return false;
  const descriptors = Object.getOwnPropertyDescriptors(value);
  const keys = Reflect.ownKeys(value);
  if (keys.length !== value.length + 1) return false;
  // A numeric-looking non-index property must never stand in for a missing slot.
  for (let index = 0; index < value.length; index += 1) {
    const descriptor = descriptors[String(index)];
    if (!descriptor || !('value' in descriptor)) return false;
  }
  return keys.every((key) => {
    if (key === 'length') return true;
    if (typeof key !== 'string') return false;
    const index = Number(key);
    return Number.isInteger(index) && index >= 0 && index < value.length && String(index) === key;
  });
}

/** Canonical positive MariaDB BIGINT UNSIGNED ID, represented without rounding. */
export function isBranchIdentifier(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[1-9][0-9]{0,19}$/.test(value) &&
    (value.length < 20 || value <= '18446744073709551615')
  );
}

export function isBranchOperation(value: unknown): value is BranchOperation {
  // Keep the predicate explicit as well as freezing the exported tuple.
  return value === 'branches.read' || value === 'branches.create' || value === 'branches.update';
}

function isEntityState(value: unknown): value is EntityState {
  return value === 'ACTIVE' || value === 'INACTIVE';
}

function isMembershipState(value: unknown): value is MembershipState {
  return value === 'ACTIVE' || value === 'REVOKED';
}

function isActor(value: unknown): value is ResolvedActor {
  return (
    isPlainRecord(value) &&
    hasKeys(value, ['id', 'state'], ['roleLabels']) &&
    isBranchIdentifier(value.id) &&
    (isEntityState(value.state) || value.state === 'REVOKED') &&
    (!Object.prototype.hasOwnProperty.call(value, 'roleLabels') ||
      (isDenseDataArray(value.roleLabels) && value.roleLabels.every((role) => typeof role === 'string')))
  );
}

function isOrganization(value: unknown): value is ResolvedOrganization {
  return (
    isPlainRecord(value) &&
    hasKeys(value, ['id', 'state']) &&
    isBranchIdentifier(value.id) &&
    isEntityState(value.state)
  );
}

function isMembership(value: unknown): value is ResolvedMembership {
  return (
    isPlainRecord(value) &&
    hasKeys(value, ['id', 'actorId', 'organizationId', 'state']) &&
    isBranchIdentifier(value.id) &&
    isBranchIdentifier(value.actorId) &&
    isBranchIdentifier(value.organizationId) &&
    isMembershipState(value.state)
  );
}

function isScope(value: unknown): value is GrantScope {
  if (!isPlainRecord(value)) return false;
  if (value.kind === 'ORGANIZATION') return hasKeys(value, ['kind']);
  return (
    value.kind === 'BRANCH' &&
    hasKeys(value, ['kind', 'branchId']) &&
    isBranchIdentifier(value.branchId)
  );
}

function isGrant(value: unknown): value is ResolvedBranchGrant {
  return (
    isPlainRecord(value) &&
    hasKeys(value, ['id', 'membershipId', 'organizationId', 'state', 'operations', 'scope']) &&
    isBranchIdentifier(value.id) &&
    isBranchIdentifier(value.membershipId) &&
    isBranchIdentifier(value.organizationId) &&
    isMembershipState(value.state) &&
    isDenseDataArray(value.operations) &&
    value.operations.length > 0 &&
    value.operations.length <= BRANCH_OPERATIONS.length &&
    value.operations.every(isBranchOperation) &&
    new Set(value.operations).size === value.operations.length &&
    isScope(value.scope)
  );
}

function isResource(value: unknown): value is ResolvedBranchResource {
  return (
    isPlainRecord(value) &&
    hasKeys(value, ['id', 'organizationId', 'state']) &&
    isBranchIdentifier(value.id) &&
    isBranchIdentifier(value.organizationId) &&
    isEntityState(value.state)
  );
}

/** Fail closed on malformed DTOs. Unknown operations/fields are never grants. */
export function isBranchPolicyRequest(value: unknown): value is BranchPolicyRequest {
  try {
    if (
      !isPlainRecord(value) ||
      !hasKeys(value, ['operation', 'actor', 'organization', 'membership', 'grants', 'resource']) ||
      !isBranchOperation(value.operation) ||
      !isActor(value.actor) ||
      !isOrganization(value.organization) ||
      !isMembership(value.membership) ||
      !isDenseDataArray(value.grants) ||
      !value.grants.every(isGrant) ||
      (value.resource !== null && !isResource(value.resource))
    ) {
      return false;
    }
    // An update always names a branch; creation never accepts an existing branch.
    return !(
      (value.operation === 'branches.update' && value.resource === null) ||
      (value.operation === 'branches.create' && value.resource !== null)
    );
  } catch {
    return false;
  }
}
