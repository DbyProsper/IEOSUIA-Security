import { Injectable } from '@nestjs/common';
import type { BranchPolicyDecision } from './branch.contracts.js';
import { evaluateBranchPolicy } from './branch.policy.js';

/**
 * Delegation only. The caller must supply a fresh, authoritatively resolved
 * snapshot and apply the returned scope before reads, counts or mutations.
 * Accepting unknown preserves the frozen evaluator's input validation;
 * this service does not authenticate input or establish its provenance.
 * Never expose this as an HTTP endpoint accepting caller-supplied grants.
 */
@Injectable()
export class BranchPolicyService {
  evaluate(input: unknown): BranchPolicyDecision {
    return evaluateBranchPolicy(input);
  }
}
