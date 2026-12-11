/**
 * SEC-SOURCE-ONLY-20261121-01. Source draft; not imported or executed.
 * Requires separately admitted ESM manifest, dependencies and runtime.
 */
import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';

/**
 * Explicit future application factory. Importing this file does not invoke it.
 * No listener, automatic initialization, provider integration or database wiring.
 * Invocation requires a separate runtime capability; callers own initialization,
 * listener configuration and shutdown under that capability.
 */
export async function createSecurityApplication(): Promise<INestApplication> {
  return NestFactory.create(AppModule, {
    abortOnError: false,
    logger: false,
  });
}
