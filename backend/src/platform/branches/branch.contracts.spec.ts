/**
 * Focused test SOURCE ONLY — NOT_RUN under this slice's approval.
 * Uses Node built-in test/assert contracts; no dependencies installed or runner invoked.
 * Author: Security lead chat 01a1e917-3e17-79a3-bee4-3cf78d949a5a.
 */
import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import {
  BRANCH_OPERATIONS,
  isBranchIdentifier,
  isBranchOperation,
  isBranchPolicyRequest,
  type BranchPolicyRequest,
} from './branch.contracts.js';

function fixture(): BranchPolicyRequest {
  return {
    operation: 'branches.read',
    actor: { id: '10', state: 'ACTIVE' },
    organization: { id: '1', state: 'ACTIVE' },
    membership: { id: '20', actorId: '10', organizationId: '1', state: 'ACTIVE' },
    grants: [{
      id: '30', membershipId: '20', organizationId: '1', state: 'ACTIVE',
      operations: ['branches.read'], scope: { kind: 'BRANCH', branchId: '40' },
    }],
    resource: null,
  };
}

describe('canonical branch identifiers (test source, not executed)', () => {
  it('accepts positive unsigned BIGINT decimal boundaries without numeric coercion', () => {
    for (const value of ['1', '40', '9007199254740993', '18446744073709551615']) {
      assert.equal(isBranchIdentifier(value), true);
    }
  });

  it('rejects zero, noncanonical, rounded, signed and overflowing representations', () => {
    for (const value of [0, 1, null, undefined, '', '0', '01', '-1', '+1', ' 1', '1 ',
      '1.0', '1e3', '18446744073709551616', '999999999999999999999']) {
      assert.equal(isBranchIdentifier(value), false);
    }
  });

  it('accepts only the three admitted operation names', () => {
    for (const value of ['branches.read', 'branches.create', 'branches.update']) {
      assert.equal(isBranchOperation(value), true);
    }
    for (const value of ['branches.*', 'branches.delete', 'roles.grant', 'bootstrap', '', null]) {
      assert.equal(isBranchOperation(value), false);
    }
  });

  it('freezes the exported operation list against runtime extension or replacement', () => {
    assert.equal(Object.isFrozen(BRANCH_OPERATIONS), true);
    assert.equal(Reflect.set(BRANCH_OPERATIONS, '3', 'branches.delete'), false);
    assert.equal(Reflect.set(BRANCH_OPERATIONS, '0', 'branches.delete'), false);
    assert.equal(Reflect.set(BRANCH_OPERATIONS, 'length', 4), false);
    assert.throws(() => (BRANCH_OPERATIONS as unknown as string[]).push('branches.delete'), TypeError);
    assert.deepEqual(BRANCH_OPERATIONS, ['branches.read', 'branches.create', 'branches.update']);
    assert.equal(isBranchOperation('branches.delete'), false);
  });
});

describe('resolved DTO boundary (test source, not executed)', () => {
  it('accepts collection/detail reads and empty grants without claiming permission', () => {
    assert.equal(isBranchPolicyRequest(fixture()), true);
    assert.equal(isBranchPolicyRequest({ ...fixture(), grants: [] }), true);
    assert.equal(isBranchPolicyRequest({ ...fixture(), resource: {
      id: '40', organizationId: '1', state: 'ACTIVE',
    } }), true);
  });

  it('requires a target for update and refuses a target for creation', () => {
    assert.equal(isBranchPolicyRequest({ ...fixture(), operation: 'branches.update' }), false);
    assert.equal(isBranchPolicyRequest({ ...fixture(), operation: 'branches.create' }), true);
    assert.equal(isBranchPolicyRequest({ ...fixture(), operation: 'branches.create', resource: {
      id: '40', organizationId: '1', state: 'ACTIVE',
    } }), false);
  });

  it('rejects missing, extra and unsupported operation fields', () => {
    const { resource: _resource, ...missingResource } = fixture();
    for (const value of [null, [], {}, missingResource,
      { ...fixture(), operation: 'branches.delete' },
      { ...fixture(), isOwner: true },
      { ...fixture(), actor: { id: '10', state: 'ACTIVE', isAdmin: true } },
      { ...fixture(), organization: { id: '1', state: 'UNKNOWN' } }]) {
      assert.equal(isBranchPolicyRequest(value), false);
    }
  });

  it('rejects malformed scopes and duplicate/unknown grant operation names', () => {
    const base = fixture();
    const grant = base.grants[0]!;
    for (const replacement of [
      { ...grant, scope: { kind: 'ORGANIZATION', branchId: '40' } },
      { ...grant, scope: { kind: 'BRANCH' } },
      { ...grant, scope: { kind: 'ALL' } },
      { ...grant, operations: ['branches.read', 'branches.read'] },
      { ...grant, operations: ['branches.*'] },
      { ...grant, operations: [] },
    ]) {
      assert.equal(isBranchPolicyRequest({ ...base, grants: [replacement] }), false);
    }
  });

  it('rejects inherited fields, executable accessors and sparse arrays', () => {
    const inherited = Object.create(fixture()) as unknown;
    assert.equal(isBranchPolicyRequest(inherited), false);
    const accessor = { ...fixture() };
    Object.defineProperty(accessor, 'actor', { get: () => { throw new Error('must not call'); } });
    assert.equal(isBranchPolicyRequest(accessor), false);
    assert.equal(isBranchPolicyRequest({ ...fixture(), grants: Array(1) }), false);
    assert.equal(isBranchPolicyRequest({ ...fixture(), grants: [{
      ...fixture().grants[0]!, operations: Array(1),
    }] }), false);
  });

  it('accepts role labels as data only and rejects malformed role lists', () => {
    assert.equal(isBranchPolicyRequest({ ...fixture(), actor: {
      id: '10', state: 'ACTIVE', roleLabels: ['platform_admin'],
    } }), true);
    assert.equal(isBranchPolicyRequest({ ...fixture(), actor: {
      id: '10', state: 'ACTIVE', roleLabels: [1],
    } }), false);
  });

  it('rejects holes masked by a numeric-looking non-index own key in every DTO array', () => {
    const base = fixture();
    const masked = (value: unknown): unknown[] => {
      const array: unknown[] = Array(1);
      Object.defineProperty(array, '4294967295', { value, enumerable: true, configurable: true });
      assert.equal(array.length, 1); // This key is not an Array index.
      return array;
    };
    assert.equal(isBranchPolicyRequest({ ...base, grants: masked(base.grants[0]) }), false);
    assert.equal(isBranchPolicyRequest({ ...base, grants: [{
      ...base.grants[0]!, operations: masked('branches.read'),
    }] }), false);
    assert.equal(isBranchPolicyRequest({ ...base, actor: {
      ...base.actor, roleLabels: masked('platform_admin'),
    } }), false);
    const normal = ['branches.read'];
    Object.defineProperty(normal, '4294967295', { value: 'branches.update', enumerable: true });
    assert.equal(isBranchPolicyRequest({ ...base, grants: [{
      ...base.grants[0]!, operations: normal,
    }] }), false);
    assert.equal(isBranchPolicyRequest(base), true);
  });
});
