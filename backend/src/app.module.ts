/** Source draft only; no controllers, identity adapters or database providers. */
import { Module } from '@nestjs/common';
import { BranchesModule } from './platform/branches/branches.module.js';

@Module({ imports: [BranchesModule] })
export class AppModule {}
