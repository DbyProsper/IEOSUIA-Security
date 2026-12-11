/**
 * SEC-BRANCH-POLICY-SOURCE-001 focused synthetic test SOURCE — NOT_RUN.
 * No claim of authenticated API/SQL enforcement, snapshot freshness or original task acceptance.
 * Author: Security lead chat 01a1e917-3e17-79a3-bee4-3cf78d949a5a.
 */
import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import type { BranchPolicyRequest, ResolvedBranchGrant } from './branch.contracts.js';
import { BRANCH_OPERATIONS } from './branch.contracts.js';
import { evaluateBranchPolicy } from './branch.policy.js';

function grant(patch: Partial<ResolvedBranchGrant> = {}): ResolvedBranchGrant {
  return {
    id: '30', membershipId: '20', organizationId: '1', state: 'ACTIVE',
    operations: ['branches.read', 'branches.update'],
    scope: { kind: 'BRANCH', branchId: '40' }, ...patch,
  };
}

function request(patch: Partial<BranchPolicyRequest> = {}): BranchPolicyRequest {
  return {
    operation: 'branches.read', actor: { id: '10', state: 'ACTIVE' },
    organization: { id: '1', state: 'ACTIVE' },
    membership: { id: '20', actorId: '10', organizationId: '1', state: 'ACTIVE' },
    grants: [grant()], resource: null, ...patch,
  };
}

const denied = { allowed: false, reason: 'NOT_PERMITTED' } as const;

describe('branch collection and resource scope (test source, not executed)', () => {
  it('returns explicit branch scope for collection reads, never an unscoped boolean', () => {
    assert.deepEqual(evaluateBranchPolicy(request()), {
      allowed: true, scope: { kind: 'BRANCHES', organizationId: '1', branchIds: ['40'] },
    });
  });

  it('unions only the grants matching the requested operation with numeric ID ordering', () => {
    const input = request({ grants: [
      grant({ id: '31', scope: { kind: 'BRANCH', branchId: '100' } }),
      grant({ id: '32', scope: { kind: 'BRANCH', branchId: '9' } }),
      grant({ id: '33', operations: ['branches.update'], scope: { kind: 'BRANCH', branchId: '8' } }),
      grant({ id: '34', scope: { kind: 'BRANCH', branchId: '9' } }),
    ] });
    assert.deepEqual(evaluateBranchPolicy(input), {
      allowed: true, scope: { kind: 'BRANCHES', organizationId: '1', branchIds: ['9', '100'] },
    });
  });

  it('allows an assigned detail/update but denies another same-company branch', () => {
    for (const operation of ['branches.read', 'branches.update'] as const) {
      assert.equal(evaluateBranchPolicy(request({ operation, resource: {
        id: '40', organizationId: '1', state: 'ACTIVE',
      } })).allowed, true);
      assert.deepEqual(evaluateBranchPolicy(request({ operation, resource: {
        id: '41', organizationId: '1', state: 'ACTIVE',
      } })), denied);
    }
  });

  it('allows current organization scope without granting another organization', () => {
    const grants = [grant({ scope: { kind: 'ORGANIZATION' } })];
    assert.deepEqual(evaluateBranchPolicy(request({ grants })), {
      allowed: true, scope: { kind: 'ORGANIZATION', organizationId: '1' },
    });
    assert.deepEqual(evaluateBranchPolicy(request({ grants, resource: {
      id: '40', organizationId: '2', state: 'ACTIVE',
    } })), denied);
  });

  it('does not combine another membership or organization grant with this actor scope', () => {
    for (const foreign of [grant({ organizationId: '2' }), grant({ membershipId: '21' })]) {
      assert.deepEqual(evaluateBranchPolicy(request({ grants: [foreign] })), denied);
    }
    assert.deepEqual(evaluateBranchPolicy(request({ grants: [grant(),
      grant({ organizationId: '2', scope: { kind: 'ORGANIZATION' } }),
    ] })), {
      allowed: true, scope: { kind: 'BRANCHES', organizationId: '1', branchIds: ['40'] },
    });
  });

  it('requires a selected-organization membership matching the actual actor', () => {
    const base = request();
    for (const membership of [
      { ...base.membership, actorId: '11' },
      { ...base.membership, organizationId: '2' },
    ]) assert.deepEqual(evaluateBranchPolicy(request({ membership })), denied);
  });
});

describe('organization-only create and default denial (test source, not executed)', () => {
  it('allows create only under an explicit matching organization create grant', () => {
    const orgCreate = grant({ operations: ['branches.create'], scope: { kind: 'ORGANIZATION' } });
    assert.deepEqual(evaluateBranchPolicy(request({ operation: 'branches.create', grants: [orgCreate] })), {
      allowed: true, scope: { kind: 'ORGANIZATION', organizationId: '1' },
    });
    for (const candidate of [
      grant({ operations: ['branches.create'] }),
      grant({ operations: ['branches.read'], scope: { kind: 'ORGANIZATION' } }),
      { ...orgCreate, organizationId: '2' },
      { ...orgCreate, membershipId: '21' },
    ]) assert.deepEqual(evaluateBranchPolicy(request({ operation: 'branches.create', grants: [candidate] })), denied);
  });

  it('role labels including platform_admin and company_owner have no implicit authority', () => {
    for (const role of ['platform_admin', 'company_owner', 'unknown']) {
      assert.deepEqual(evaluateBranchPolicy(request({
        actor: { id: '10', state: 'ACTIVE', roleLabels: [role] }, grants: [],
      })), denied);
    }
  });

  it('denies revoked or inactive actors, memberships, grants, organizations and resources', () => {
    const base = request();
    for (const state of ['INACTIVE', 'REVOKED'] as const) {
      assert.deepEqual(evaluateBranchPolicy(request({ actor: { id: '10', state } })), denied);
    }
    for (const input of [
      request({ organization: { id: '1', state: 'INACTIVE' } }),
      request({ membership: { ...base.membership, state: 'REVOKED' } }),
      request({ grants: [grant({ state: 'REVOKED' })] }),
      request({ resource: { id: '40', organizationId: '1', state: 'INACTIVE' } }),
      request({ grants: [] }),
    ]) assert.deepEqual(evaluateBranchPolicy(input), denied);
  });

  it('ignores a revoked broad grant while retaining only an active narrow grant', () => {
    assert.deepEqual(evaluateBranchPolicy(request({ grants: [grant(),
      grant({ id: '31', state: 'REVOKED', scope: { kind: 'ORGANIZATION' } }),
    ] })), {
      allowed: true, scope: { kind: 'BRANCHES', organizationId: '1', branchIds: ['40'] },
    });
  });

  it('denies ambiguous duplicate grant IDs rather than combining conflicting snapshots', () => {
    assert.deepEqual(evaluateBranchPolicy(request({ grants: [grant(),
      grant({ scope: { kind: 'ORGANIZATION' } }),
    ] })), denied);
  });

  it('rejects unknown operations, malformed input and missing update resources', () => {
    for (const value of [undefined, null, {}, { ...request(), operation: 'branches.delete' },
      request({ operation: 'branches.update' })]) {
      assert.deepEqual(evaluateBranchPolicy(value), { allowed: false, reason: 'INVALID_INPUT' });
    }
  });

  it('cannot authorize a new operation by extending the public operation tuple', () => {
    assert.equal(Reflect.set(BRANCH_OPERATIONS, '3', 'branches.delete'), false);
    assert.deepEqual(evaluateBranchPolicy({
      ...request(), operation: 'branches.delete', grants: [{
        ...grant(), operations: ['branches.delete'], scope: { kind: 'ORGANIZATION' },
      }],
    }), { allowed: false, reason: 'INVALID_INPUT' });
  });

  it('rejects malformed operation arrays with a hole masked by key4294967295', () => {
    const operations: unknown[] = Array(1);
    Object.defineProperty(operations, '4294967295', {
      value: 'branches.read', enumerable: true, configurable: true,
    });
    assert.deepEqual(evaluateBranchPolicy({ ...request(), grants: [{
      ...grant(), operations, scope: { kind: 'ORGANIZATION' },
    }] }), { allowed: false, reason: 'INVALID_INPUT' });
  });

  it('does not mutate frozen caller DTOs or retain a previous authorization decision', () => {
    const input = request();
    Object.freeze(input.actor); Object.freeze(input.organization); Object.freeze(input.membership);
    for (const item of input.grants) {
      Object.freeze(item.operations); Object.freeze(item.scope); Object.freeze(item);
    }
    Object.freeze(input.grants); Object.freeze(input);
    const before = JSON.stringify(input);
    assert.equal(evaluateBranchPolicy(input).allowed, true);
    assert.equal(JSON.stringify(input), before);
    assert.deepEqual(evaluateBranchPolicy(request({ grants: [grant({ state: 'REVOKED' })] })), denied);
  });
});
