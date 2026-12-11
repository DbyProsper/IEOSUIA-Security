/**
 * Explicit future disposable-development entrypoint. No top-level invocation.
 * No process.env credential discovery, default database, shared Auth or bootstrap.
 * Starting this listener requires its own separately reviewed execution grant.
 */
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { INestApplication } from '@nestjs/common';
import { createDevelopmentStore } from '../platform/storage/mariadb.unit-of-work.js';
import type { DevelopmentDatabaseConfig } from '../platform/storage/branch.schema.js';
import { assertDevelopmentDatabase } from '../platform/storage/branch.schema.js';
import { assertFixtureMode } from './fixture-auth.js';
import type { FixtureHttpConfig } from './fixture-auth.js';
import { DevelopmentFoundationModule } from './foundation.module.js';
import { SafeFoundationExceptionFilter } from './foundation.controller.js';

export interface DevelopmentApplicationConfig {
  readonly http: FixtureHttpConfig;
  readonly database: DevelopmentDatabaseConfig;
}
export interface OwnedDevelopmentApplication {
  readonly app: INestApplication;
  close(): Promise<void>;
}
/** Does not initialize/reset/seed a database; requires the owned schema to exist. */
export async function startDevelopmentFoundation(config: DevelopmentApplicationConfig):
  Promise<OwnedDevelopmentApplication> {
  assertFixtureMode(config.http);
  assertDevelopmentDatabase(config.database);
  const http = Object.freeze({ ...config.http });
  const store = createDevelopmentStore(Object.freeze({ ...config.database }));
  let app: INestApplication | undefined;
  try {
    app = await NestFactory.create(DevelopmentFoundationModule.configured(store, http),
      { abortOnError: false, logger: false });
    app.useGlobalFilters(new SafeFoundationExceptionFilter());
    // Literal host: a caller can never broaden the binding through config.
    await app.listen(http.port, '127.0.0.1');
    const ownedApp = app;
    return Object.freeze({
      app: ownedApp,
      async close() { try { await ownedApp.close(); } finally { await store.close(); } },
    });
  } catch (error) {
    try { if (app) await app.close(); } finally { await store.close(); }
    throw error;
  }
}
