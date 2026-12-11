/**
 * SEC-BRANCH-POLICY-SOURCE-001. No I/O, authentication, clock or database access.
 * Author: Security lead chat 01a1e917-3e17-79a3-bee4-3cf78d949a5a.
 * The caller must resolve fresh authoritative inputs for every operation and apply
 * returned scope before querying rows, counts, pages or disclosing replay results.
 * This evaluator neither proves that snapshot's origin/freshness nor enforces SQL.
 */
import {
  isBranchPolicyRequest,
  type BranchPolicyDecision,
} from './branch.contracts.js';

/** A denial includes no resource/tenant existence or prior-response information. */
export function evaluateBranchPolicy(input: unknown): BranchPolicyDecision {
  if (!isBranchPolicyRequest(input)) {
    return { allowed: false, reason: 'INVALID_INPUT' };
  }

  const { actor, organization, membership, operation, grants, resource } = input;
  const deny = (): BranchPolicyDecision => ({ allowed: false, reason: 'NOT_PERMITTED' });

  if (
    actor.state !== 'ACTIVE' ||
    organization.state !== 'ACTIVE' ||
    membership.state !== 'ACTIVE' ||
    membership.actorId !== actor.id ||
    membership.organizationId !== organization.id ||
    (resource !== null &&
      (resource.organizationId !== organization.id || resource.state !== 'ACTIVE'))
  ) {
    return deny();
  }

  const scopedGrants = grants.filter(
    (grant) =>
      grant.organizationId === organization.id &&
      grant.membershipId === membership.id,
  );
  // Grant IDs are organization-scoped; a foreign organization's same ID is irrelevant.
  // Conflicting representations inside the selected membership are ambiguous.
  if (new Set(scopedGrants.map((grant) => grant.id)).size !== scopedGrants.length) return deny();

  const matching = scopedGrants.filter(
    (grant) => grant.state === 'ACTIVE' && grant.operations.includes(operation),
  );

  if (matching.some((grant) => grant.scope.kind === 'ORGANIZATION')) {
    return {
      allowed: true,
      scope: { kind: 'ORGANIZATION', organizationId: organization.id },
    };
  }

  // Even a branch-level create operation cannot manufacture an organization grant.
  if (operation === 'branches.create') return deny();

  const branchIds = [...new Set(matching.flatMap((grant) =>
    grant.scope.kind === 'BRANCH' ? [grant.scope.branchId] : [],
  ))].sort((left, right) => left.length - right.length || (left < right ? -1 : left > right ? 1 : 0));

  if (branchIds.length === 0 || (resource !== null && !branchIds.includes(resource.id))) {
    return deny();
  }

  return {
    allowed: true,
    scope: { kind: 'BRANCHES', organizationId: organization.id, branchIds },
  };
}
