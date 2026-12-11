/** Development-only HTTP facade: no role/body actor authority, no extra operations. */
import {
  Body, Catch, Controller, Get, Headers, HttpCode, HttpException,
  Inject, Param, Post, Req,
} from '@nestjs/common';
import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
import { BranchFoundationError } from '../platform/branches/branch-foundation.js';
import type { createBranchFoundation } from '../platform/branches/branch-foundation.js';
import { FixtureAuthenticator, FixtureBoundaryError, requestId } from './fixture-auth.js';
import type { FixtureRequest } from './fixture-auth.js';

export const FOUNDATION_DOMAIN = 'SECURITY_DEVELOPMENT_FOUNDATION_DOMAIN';
type Domain = ReturnType<typeof createBranchFoundation>;
interface ResponsePort {
  status(status: number): ResponsePort;
  json(value: unknown): void;
}
@Catch()
export class SafeFoundationExceptionFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost): void {
    let status = 500;
    let code = 'INTERNAL_ERROR';
    if (error instanceof FixtureBoundaryError) {
      code = error.code;
      status = code === 'AUTHENTICATION_REQUIRED' ? 401 : code === 'RESOURCE_NOT_FOUND' ? 404 : 400;
    } else if (error instanceof BranchFoundationError) {
      const mapping: Record<string, readonly [number, string]> = {
        INVALID_INPUT: [400, 'INVALID_REQUEST'], NOT_PERMITTED: [403, 'PERMISSION_DENIED'],
        CODE_CONFLICT: [409, 'BRANCH_CODE_CONFLICT'], IDEMPOTENCY_CONFLICT: [409, 'IDEMPOTENCY_CONFLICT'],
        PORT_CONTRACT: [503, 'SERVICE_UNAVAILABLE'],
      };
      [status, code] = mapping[error.code] ?? [500, 'INTERNAL_ERROR'];
    } else if (error instanceof HttpException) {
      const proposed = error.getStatus();
      status = [400, 401, 403, 404, 405, 413, 415, 429].includes(proposed) ? proposed : 500;
      code = status === 404 ? 'RESOURCE_NOT_FOUND' : status === 500 ? 'INTERNAL_ERROR' : 'INVALID_REQUEST';
    } else {
      // Driver/connection/locking failure: no SQL details, stale authority or silent retry.
      status = 503;
      code = 'SERVICE_UNAVAILABLE';
    }
    const http = host.switchToHttp();
    const request = http.getRequest<object>();
    http.getResponse<ResponsePort>().status(status).json({
      error: { code, message: 'Request could not be completed' },
      meta: { request_id: requestId(request) },
    });
  }
}

@Controller('api/v1/security/organizations/:organizationId/branches')
export class DevelopmentFoundationController {
  constructor(
    @Inject(FOUNDATION_DOMAIN) private readonly domain: Domain,
    @Inject(FixtureAuthenticator) private readonly auth: FixtureAuthenticator,
  ) {}
  @Get()
  async list(@Req() request: FixtureRequest, @Param('organizationId') organizationId: string) {
    const principal = this.auth.principal(request, organizationId);
    // Fresh operation/scope authorization must precede unsupported-query rejection.
    const data = await this.domain.list(principal);
    // No invented cursor/paging policy: this bounded fixture surface accepts no query fields.
    if (request.query && (typeof request.query !== 'object' || Reflect.ownKeys(request.query).length !== 0)) {
      throw new FixtureBoundaryError('INVALID_REQUEST');
    }
    return { data, meta: { request_id: principal.requestId } };
  }
  @Post()
  @HttpCode(201)
  async create(@Req() request: FixtureRequest, @Param('organizationId') organizationId: string,
    @Body() body: unknown, @Headers('idempotency-key') key: unknown) {
    const principal = this.auth.principal(request, organizationId);
    // The domain authorizes before validating/disclosing input or receipt outcomes.
    const data = await this.domain.create(principal, body, key);
    return { data, meta: { request_id: principal.requestId, version: data.version } };
  }
}
