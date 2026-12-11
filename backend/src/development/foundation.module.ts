/** Explicit development composition. Importing this module starts no infrastructure. */
import { Module } from '@nestjs/common';
import type { DynamicModule } from '@nestjs/common';
import { createBranchFoundation } from '../platform/branches/branch-foundation.js';
import { CanonicalBranchInputValidator } from '../platform/branches/branch-input.validator.js';
import type { DevelopmentStore } from '../platform/storage/mariadb.unit-of-work.js';
import { assertFixtureMode, FixtureAuthenticator } from './fixture-auth.js';
import type { FixtureHttpConfig } from './fixture-auth.js';
import { DevelopmentFoundationController, FOUNDATION_DOMAIN } from './foundation.controller.js';

@Module({})
export class DevelopmentFoundationModule {
  static configured(store: DevelopmentStore, config: FixtureHttpConfig): DynamicModule {
    assertFixtureMode(config);
    return {
      module: DevelopmentFoundationModule,
      controllers: [DevelopmentFoundationController],
      providers: [
        { provide: FixtureAuthenticator, useValue: new FixtureAuthenticator(config) },
        { provide: FOUNDATION_DOMAIN,
          useValue: createBranchFoundation(store.unit, new CanonicalBranchInputValidator()) },
      ],
    };
  }
}
