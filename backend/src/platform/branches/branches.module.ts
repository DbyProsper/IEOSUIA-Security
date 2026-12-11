import { Module } from '@nestjs/common';
import { BranchPolicyService } from './branch-policy.service.js';

/** Exposes the reviewed evaluator through DI, without a public HTTP surface. */
@Module({
  providers: [BranchPolicyService],
  exports: [BranchPolicyService],
})
export class BranchesModule {}
