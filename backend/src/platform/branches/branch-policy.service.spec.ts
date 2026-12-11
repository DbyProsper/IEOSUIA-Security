/**
 * Focused synthetic test SOURCE ONLY — NOT_RUN.
 * No authentication, SQL, compiler, framework or runtime acceptance is claimed.
 * Author: Security lead chat 01a1e917-3e17-79a3-bee4-3cf78d949a5a.
 */
import 'reflect-metadata';
import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import { Test } from '@nestjs/testing';
import { AppModule } from '../../app.module.js';
import type { BranchPolicyRequest } from './branch.contracts.js';
import { evaluateBranchPolicy } from './branch.policy.js';
import { BranchPolicyService } from './branch-policy.service.js';
import { BranchesModule } from './branches.module.js';

/** Fictional resolved DTO fixture, not a synthetic authentication adapter. */
function request(): BranchPolicyRequest {
  return {
    operation: 'branches.read',
    actor: { id: '10', state: 'ACTIVE' },
    organization: { id: '1', state: 'ACTIVE' },
    membership: {
      id: '20', actorId: '10', organizationId: '1', state: 'ACTIVE',
    },
    grants: [{
      id: '30', membershipId: '20', organizationId: '1', state: 'ACTIVE',
      operations: ['branches.read', 'branches.update'],
      scope: { kind: 'BRANCH', branchId: '40' },
    }],
    resource: null,
  };
}

describe('Nest policy adapter (test source, not executed)', () => {
  it('exports the service from BranchesModule and preserves explicit scope', async (t) => {
    const module = await Test.createTestingModule({ imports: [BranchesModule] }).compile();
    t.after(async () => { await module.close(); });
    const service = module.get(BranchPolicyService);
    const input = request();

    assert.deepEqual(service.evaluate(input), {
      allowed: true,
      scope: { kind: 'BRANCHES', organizationId: '1', branchIds: ['40'] },
    });
    assert.deepEqual(service.evaluate(input), evaluateBranchPolicy(input));
  });

  it('resolves through AppModule and denies a foreign resource', async (t) => {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    t.after(async () => { await module.close(); });
    const service = module.get(BranchPolicyService);
    const input: BranchPolicyRequest = {
      ...request(), resource: { id: '40', organizationId: '2', state: 'ACTIVE' },
    };

    assert.deepEqual(service.evaluate(input), { allowed: false, reason: 'NOT_PERMITTED' });
  });

  it('does not turn a branch-scoped grant into organization-create authority', () => {
    const service = new BranchPolicyService();
    const input: BranchPolicyRequest = {
      ...request(),
      operation: 'branches.create',
      grants: [{
        id: '30', membershipId: '20', organizationId: '1', state: 'ACTIVE',
        operations: ['branches.create'], scope: { kind: 'BRANCH', branchId: '40' },
      }],
    };

    assert.deepEqual(service.evaluate(input), { allowed: false, reason: 'NOT_PERMITTED' });
  });

  it('preserves revocation and malformed-input denial without throwing', () => {
    const service = new BranchPolicyService();
    const input: BranchPolicyRequest = {
      ...request(),
      membership: { id: '20', actorId: '10', organizationId: '1', state: 'REVOKED' },
    };

    assert.deepEqual(service.evaluate(input), { allowed: false, reason: 'NOT_PERMITTED' });
    assert.deepEqual(service.evaluate(null), { allowed: false, reason: 'INVALID_INPUT' });
  });
});
