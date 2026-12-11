/**
 * Real disposable MariaDB/API acceptance definitions, NOT_RUN at source handoff.
 * Default skip is intentional and NOT database acceptance.
 * A later explicit grant must provide an owned empty database, fixture credential,
 * NODE_ENV=development and SECURITY_DISPOSABLE_ACCEPTANCE=SOURCE04.
 * No database/server creation, destructive reset, shared config or provider access.
 */
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { request as httpRequest } from 'node:http';
import { createBranchFoundation, BranchFoundationError } from '../branches/branch-foundation.js';
import type { BranchTransaction } from '../branches/branch-foundation.js';
import { CanonicalBranchInputValidator } from '../branches/branch-input.validator.js';
import { isBranchIdentifier } from '../branches/branch.contracts.js';
import { assertDevelopmentDatabase, initializeEmptyDevelopmentSchema,
  seedDevelopmentFixtures, sqlRows } from './branch.schema.js';
import type { DevelopmentDatabaseConfig, SqlConnection } from './branch.schema.js';
import { createDevelopmentStore } from './mariadb.unit-of-work.js';
import type { DevelopmentStore, FailurePhase } from './mariadb.unit-of-work.js';
import { startDevelopmentFoundation } from '../../development/main.js';
import type { OwnedDevelopmentApplication } from '../../development/main.js';
import { assertFixtureMode, FixtureAuthenticator } from '../../development/fixture-auth.js';
import type { FixtureHttpConfig } from '../../development/fixture-auth.js';

const admitted = process.env.SECURITY_DISPOSABLE_ACCEPTANCE === 'SOURCE04';
const p = (actorId = '11', organizationId = '1') =>
  ({ actorId, organizationId, requestId: randomUUID() });
const key = () => randomUUID();
const code = (prefix: string) => prefix + randomUUID().slice(0, 8).toUpperCase();
const denied = (error: unknown) => error instanceof BranchFoundationError && error.code === 'NOT_PERMITTED';
const conflict = (error: unknown) => error instanceof BranchFoundationError && error.code === 'CODE_CONFLICT';

describe('SOURCE04 REAL disposable MariaDB/API (requires separate execution admission)',
  { skip: !admitted, concurrency: false }, () => {
    let config: DevelopmentDatabaseConfig;
    let http: FixtureHttpConfig;
    let store: DevelopmentStore;
    let domain: ReturnType<typeof createBranchFoundation>;
    let app: OwnedDevelopmentApplication | undefined;

    before(async () => {
      if (process.env.NODE_ENV !== 'development') throw new Error('EXPLICIT_DEVELOPMENT_ENV_REQUIRED');
      const port = Number(process.env.SECURITY_FIXTURE_DB_PORT);
      const httpPort = Number(process.env.SECURITY_FIXTURE_HTTP_PORT);
      config = {
        environment: 'development', purpose: 'SECURITY_DISPOSABLE_ONLY', host: '127.0.0.1',
        port, database: process.env.SECURITY_FIXTURE_DB_NAME ?? '',
        user: 'sec_fixture', password: process.env.SECURITY_FIXTURE_DB_PASSWORD ?? '',
      };
      http = { environment: 'development', enabled: true, host: '127.0.0.1', port: httpPort };
      assertDevelopmentDatabase(config); assertFixtureMode(http);
      store = createDevelopmentStore(config);
      const connection = await store.connection();
      try {
        await initializeEmptyDevelopmentSchema(connection, config);
        await seedDevelopmentFixtures(connection, config);
      } finally { connection.release(); }
      domain = createBranchFoundation(store.unit, new CanonicalBranchInputValidator());
    });
    after(async () => {
      try { if (app) await app.close(); } finally { if (store) await store.close(); }
      // Owning harness stops its exact disposable processes; no DROP/reset here.
    });

    async function counts(organizationId = '1'): Promise<readonly number[]> {
      const connection = await store.connection();
      try {
        const result: number[] = [];
        for (const table of ['sec_fnd_branches', 'sec_fnd_audit', 'sec_fnd_outbox', 'sec_fnd_receipts']) {
          const rows = sqlRows(await connection.query(
            'SELECT COUNT(*) AS n FROM ' + table + ' WHERE organization_id=?', [organizationId]));
          const n = Number(rows[0]!.n);
          assert.equal(Number.isSafeInteger(n), true);
          result.push(n);
        }
        return result;
      } finally { connection.release(); }
    }
    async function transaction(work: (connection: SqlConnection) => Promise<void>): Promise<void> {
      const connection = await store.connection();
      try {
        await connection.beginTransaction();
        try { await work(connection); await connection.commit(); }
        catch (error) { await connection.rollback(); throw error; }
      } finally { connection.release(); }
    }
    const increment = (beforeCounts: readonly number[]) => beforeCounts.map(n => n + 1);

    it('uses actual InnoDB tables, binary code collation and rejects schema reuse', async () => {
      const connection = await store.connection();
      try {
        const rows = sqlRows(await connection.query(
          'SELECT ENGINE FROM information_schema.TABLES WHERE TABLE_SCHEMA=?', [config.database]));
        assert.equal(rows.length, 8);
        assert.equal(rows.every(row => row.ENGINE === 'InnoDB'), true);
        const columns = sqlRows(await connection.query(
          `SELECT COLLATION_NAME FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA=? AND TABLE_NAME='sec_fnd_branches' AND COLUMN_NAME='code'`, [config.database]));
        assert.equal(columns[0]!.COLLATION_NAME, 'ascii_bin');
        await assert.rejects(initializeEmptyDevelopmentSchema(connection, config),
          { message: 'OWNED_DATABASE_MUST_BE_EMPTY' });
      } finally { connection.release(); }
    });


    it('rejects selected-database mismatches before schema or seed writes', async () => {
      const beforeCounts = await counts();
      const connection = await store.connection();
      const wrong = { ...config, database: config.database === 'sec_fixture_0000000000000000' ?
        'sec_fixture_1111111111111111' : 'sec_fixture_0000000000000000' };
      try {
        await assert.rejects(initializeEmptyDevelopmentSchema(connection, wrong),
          { message: 'DATABASE_BINDING_MISMATCH' });
        await assert.rejects(seedDevelopmentFixtures(connection, wrong),
          { message: 'DATABASE_BINDING_MISMATCH' });
      } finally { connection.release(); }
      assert.deepEqual(await counts(), beforeCounts);
    });

    it('does not turn read authorization or a superseded create decision into mutation authority', async () => {
      const beforeCounts = await counts();
      const branch = { id: '101', organizationId: '1', code: 'FIXTURE_A1',
        name: 'Fictitious A1', state: 'ACTIVE' as const, version: '1' };
      const receiptKey = { organizationId: '1', actorId: '11',
        operation: 'branches.create' as const, digest: '0'.repeat(64) };
      const event = { operation: 'branches.create' as const, organizationId: '1',
        actorId: '11', requestId: randomUUID(), branch };
      const mutations: ((tx: BranchTransaction) => Promise<unknown>)[] = [
        tx => tx.insertActive({ code: code('NO_WRITE_'), name: 'Must not be inserted' }),
        tx => tx.appendAudit(event),
        tx => tx.appendOutbox(event),
        tx => tx.storeReceipt({ key: receiptKey, fingerprint: '1'.repeat(64), branch }),
      ];
      const portDenied = (error: unknown) =>
        error instanceof BranchFoundationError && error.code === 'PORT_CONTRACT';
      for (const mutate of mutations) {
        await assert.rejects(store.unit.withinOrganization('1', 'WRITE', async tx => {
          assert.equal((await tx.authorize(p(), 'branches.read', null)).allowed, true);
          await mutate(tx);
        }), portDenied);
      }
      await assert.rejects(store.unit.withinOrganization('1', 'WRITE', async tx => {
        assert.equal((await tx.authorize(p(), 'branches.create', null)).allowed, true);
        assert.equal((await tx.authorize(p(), 'branches.read', null)).allowed, true);
        await tx.insertActive({ code: code('OLD_AUTH_'), name: 'Old create decision' });
      }), portDenied);
      await assert.rejects(store.unit.withinOrganization('1', 'WRITE', async tx => {
        assert.equal((await tx.authorize(p(), 'branches.create', null)).allowed, true);
        assert.equal((await tx.authorize(p(), 'branches.read',
          { id: '201', organizationId: '2', state: 'ACTIVE' })).allowed, false);
        await tx.insertActive({ code: code('DENIED_AUTH_'), name: 'Denied replacement decision' });
      }), portDenied);
      assert.deepEqual(await counts(), beforeCounts);
    });


    it('enforces fresh read scope in every low-level read instead of trusting caller scope', async () => {
      const beforeCounts = await counts();
      const reader = p('12');
      const read = async (work: (tx: BranchTransaction) => Promise<unknown>) =>
        store.unit.withinOrganization('1', 'READ', async tx => {
          assert.equal((await tx.authorize(reader, 'branches.read', null)).allowed, true);
          return work(tx);
        });
      await assert.rejects(read(tx => tx.listActive({ kind: 'ORGANIZATION', organizationId: '1' })), denied);
      await assert.rejects(read(tx => tx.listActive(
        { kind: 'BRANCHES', organizationId: '1', branchIds: ['102'] })), denied);
      await assert.rejects(read(tx => tx.listActive(
        { kind: 'ORGANIZATION', organizationId: '2' })), denied);
      assert.deepEqual((await read(tx => tx.listActive(
        { kind: 'BRANCHES', organizationId: '1', branchIds: ['101'] })) as { id: string }[])
        .map(row => row.id), ['101']);
      assert.equal(await read(tx => tx.findActive('102')), null);
      assert.equal(await read(tx => tx.findActive('201')), null);
      assert.equal((await read(tx => tx.findActive('101')) as { id: string }).id, '101');
      assert.deepEqual(await counts(), beforeCounts);
    });

    it('does not disclose active rows or receipt outcomes with a create-only fixture grant', async () => {
      const idempotency = key();
      const branch = await domain.create(p(), { code: code('CREATE_ONLY_'), name: 'Private receipt' }, idempotency);
      const beforeCounts = await counts();
      const receiptKey = { organizationId: '1', actorId: '11', operation: 'branches.create' as const,
        digest: createHash('sha256').update(idempotency).digest('hex') };
      const setRead = async (enabled: boolean) => transaction(async connection => {
        await connection.query('SELECT id FROM sec_fnd_organizations WHERE id=1 FOR UPDATE');
        await connection.query('SELECT id FROM sec_fnd_memberships WHERE organization_id=1 AND id=111 FOR UPDATE');
        await connection.query('SELECT id FROM sec_fnd_grants WHERE organization_id=1 AND id=1001 FOR UPDATE');
        // Owned synthetic fixture only; no product grant-management surface.
        await connection.query('UPDATE sec_fnd_grants SET can_read=?,version=version+1 WHERE organization_id=1 AND id=1001',
          [enabled ? 1 : 0]);
        await connection.query('UPDATE sec_fnd_memberships SET authz_version=authz_version+1 WHERE organization_id=1 AND id=111');
        await connection.query('UPDATE sec_fnd_organizations SET authz_epoch=authz_epoch+1 WHERE id=1');
      });
      await setRead(false);
      try {
        const reads: ((tx: BranchTransaction) => Promise<unknown>)[] = [
          tx => tx.listActive({ kind: 'ORGANIZATION', organizationId: '1' }),
          tx => tx.findActive(branch.id),
          tx => tx.findReceipt(receiptKey),
        ];
        for (const read of reads) {
          await assert.rejects(store.unit.withinOrganization('1', 'WRITE', async tx => {
            assert.equal((await tx.authorize(p(), 'branches.create', null)).allowed, true);
            return read(tx);
          }), denied);
        }
        assert.deepEqual(await counts(), beforeCounts);
      } finally { await setRead(true); }
      assert.deepEqual(await domain.create(p(), { code: branch.code, name: branch.name }, idempotency), branch);
      assert.deepEqual(await counts(), beforeCounts);
    });

    it('commits branch, audit, outbox and bound receipt together and replays one outcome', async () => {
      const beforeCounts = await counts();
      const intent = { code: code('NORMAL_').toLowerCase(), name: '  Fictitious branch 名  ' };
      const idempotency = key();
      const original = await domain.create(p(), intent, idempotency);
      assert.equal(original.code, intent.code.toUpperCase());
      assert.equal(original.name, 'Fictitious branch 名');
      assert.equal(original.version, '1');
      assert.equal(isBranchIdentifier(original.id), true);
      const persisted = await store.connection();
      try {
        const rows = sqlRows(await persisted.query(
          'SELECT CAST(id AS CHAR) AS assigned_id FROM sec_fnd_branches WHERE organization_id=? AND id=?',
          [original.organizationId, original.id]));
        assert.equal(rows.length, 1);
        assert.equal(isBranchIdentifier(rows[0]!.assigned_id), true);
        assert.equal(rows[0]!.assigned_id, original.id);
      } finally { persisted.release(); }
      assert.deepEqual(await counts(), increment(beforeCounts));
      assert.deepEqual(await domain.create(p(), intent, idempotency), original);
      await assert.rejects(domain.create(p(), { ...intent, name: 'changed intent' }, idempotency),
        error => error instanceof BranchFoundationError && error.code === 'IDEMPOTENCY_CONFLICT');
      assert.deepEqual(await counts(), increment(beforeCounts));
    });

    it('serializes simultaneous same-key lost-response retries to one durable transition', async () => {
      const beforeCounts = await counts();
      const intent = { code: code('SAME_'), name: 'Same intent' };
      const idempotency = key();
      const results = await Promise.all(Array.from({ length: 4 },
        () => domain.create(p(), intent, idempotency)));
      assert.equal(new Set(results.map(row => row.id)).size, 1);
      assert.deepEqual(await counts(), increment(beforeCounts));
    });

    it('serializes duplicate normalized codes, while another organization may use that code', async () => {
      const beforeCounts = await counts();
      const intent = { code: code('RACE_'), name: 'Race A' };
      const results = await Promise.allSettled([
        domain.create(p(), intent, key()),
        domain.create(p(), { ...intent, code: intent.code.toLowerCase() }, key()),
      ]);
      assert.equal(results.filter(row => row.status === 'fulfilled').length, 1);
      const rejected = results.find(row => row.status === 'rejected');
      assert.ok(rejected && rejected.status === 'rejected' && conflict(rejected.reason));
      assert.deepEqual(await counts(), increment(beforeCounts));
      const b = await domain.create(p('21', '2'), { ...intent, name: 'Independent B' }, key());
      assert.equal(b.organizationId, '2');
    });

    it('bounds lists, foreign organization and revoked/no-grant identities', async () => {
      const reader = await domain.list(p('12'));
      assert.deepEqual(reader.map(row => row.id), ['101']);
      assert.equal(reader.every(row => row.organizationId === '1'), true);
      const beforeCounts = await counts();
      for (const principal of [p('12'), p('13'), p('99'), p('21', '1')]) {
        await assert.rejects(domain.create(principal, { extra: 'must not authorize' }, key()), denied);
      }
      await assert.rejects(domain.list(p('11', '2')), denied);
      await assert.rejects(domain.list(p('13')), denied);
      assert.deepEqual(await counts(), beforeCounts);
    });

    it('enforces composite foreign keys, scope checks and positive versions in MariaDB', async () => {
      await assert.rejects(transaction(async connection => {
        await connection.query(`INSERT INTO sec_fnd_grants
          (organization_id,id,membership_id,state,scope_kind,branch_id,target_key,can_read,can_create)
          VALUES(1,9001,111,'ACTIVE','BRANCH',201,201,1,0)`);
      }));
      await assert.rejects(transaction(async connection => {
        await connection.query(`INSERT INTO sec_fnd_grants
          (organization_id,id,membership_id,state,scope_kind,branch_id,target_key,can_read,can_create)
          VALUES(1,9002,111,'ACTIVE','ORGANIZATION',NULL,99,1,0)`);
      }));
      await assert.rejects(transaction(async connection => {
        await connection.query("UPDATE sec_fnd_branches SET version=0 WHERE organization_id=1 AND id=101");
      }));
    });

    for (const phase of ['branch', 'audit', 'outbox', 'receipt', 'before-commit'] as const) {
      it('rolls back real InnoDB state after injected ' + phase + ' failure', async () => {
        const beforeCounts = await counts();
        const intent = { code: code('FAIL_'), name: 'Rollback ' + phase };
        const idempotency = key();
        const injected = createDevelopmentStore(config, {
          afterPhase: async actual => { if (actual === phase) throw new Error('INJECTED_' + phase); },
        });
        try {
          const failing = createBranchFoundation(injected.unit, new CanonicalBranchInputValidator());
          await assert.rejects(failing.create(p(), intent, idempotency), { message: 'INJECTED_' + phase });
        } finally { await injected.close(); }
        assert.deepEqual(await counts(), beforeCounts);
        const restored = await domain.create(p(), intent, idempotency);
        assert.equal(restored.code, intent.code);
        assert.deepEqual(await counts(), increment(beforeCounts));
      });
    }

    it('denies a committed replay after current membership revocation', async () => {
      const intent = { code: code('REVOKE_'), name: 'Before revocation' };
      const idempotency = key();
      await domain.create(p('14'), intent, idempotency);
      await transaction(async connection => {
        await connection.query('SELECT id FROM sec_fnd_organizations WHERE id=1 FOR UPDATE');
        await connection.query('SELECT id FROM sec_fnd_memberships WHERE organization_id=1 AND id=114 FOR UPDATE');
        await connection.query('SELECT id FROM sec_fnd_grants WHERE organization_id=1 AND membership_id=114 ORDER BY id FOR UPDATE');
        // Fixture-owned mutation under the documented gate, not a grant administration API.
        await connection.query("UPDATE sec_fnd_memberships SET state='REVOKED',authz_version=authz_version+1 WHERE organization_id=1 AND id=114");
        await connection.query('UPDATE sec_fnd_organizations SET authz_epoch=authz_epoch+1 WHERE id=1');
      });
      const beforeCounts = await counts();
      await assert.rejects(domain.create(p('14'), intent, idempotency), denied);
      await assert.rejects(domain.list(p('14')), denied);
      assert.deepEqual(await counts(), beforeCounts);
    });

    it('does not disclose a superseded inactive receipt or reuse its code', async () => {
      const intent = { code: code('INACTIVE_'), name: 'Historic output excluded' };
      const idempotency = key();
      const branch = await domain.create(p(), intent, idempotency);
      await transaction(async connection => {
        await connection.query('SELECT id FROM sec_fnd_organizations WHERE id=1 FOR UPDATE');
        await connection.query('SELECT id FROM sec_fnd_branches WHERE organization_id=1 AND id=? FOR UPDATE', [branch.id]);
        // Negative integrity fixture only; no product inactivation operation is exported.
        await connection.query("UPDATE sec_fnd_branches SET state='INACTIVE',version=version+1 WHERE organization_id=1 AND id=?", [branch.id]);
      });
      const beforeCounts = await counts();
      await assert.rejects(domain.create(p(), intent, idempotency), denied);
      await assert.rejects(domain.create(p(), intent, key()), conflict);
      assert.deepEqual(await counts(), beforeCounts);
    });

    it('requires development mode/loopback and does not trust role or replacement actor claims', () => {
      assert.throws(() => assertFixtureMode({ ...http, host: '0.0.0.0' as '127.0.0.1' }));
      assert.throws(() => assertDevelopmentDatabase({ ...config, database: 'shared_database' }));
      const auth = new FixtureAuthenticator(http);
      assert.throws(() => auth.principal({ socket: { remoteAddress: '192.0.2.1' }, headers: {} }, '1'));
      assert.throws(() => auth.principal({ socket: { remoteAddress: '127.0.0.1' },
        headers: { 'x-security-fixture-identity': 'company_owner' } }, '1'));
      assert.throws(() => auth.principal({ socket: { remoteAddress: '127.0.0.1' },
        headers: { 'x-security-fixture-identity': 'fixture-a-owner' } }, '2'));
    });

    async function call(method: string, path: string, identity?: string, body?: unknown,
      extras: Record<string, string> = {}): Promise<{ status: number; body: Record<string, unknown> }> {
      return new Promise((resolve, reject) => {
        const wire = body === undefined ? undefined : JSON.stringify(body);
        const headers: Record<string, string> = { ...extras };
        if (identity !== undefined) headers['x-security-fixture-identity'] = identity;
        if (wire !== undefined) { headers['content-type'] = 'application/json'; headers['content-length'] = String(Buffer.byteLength(wire)); }
        const request = httpRequest({ hostname: '127.0.0.1', port: http.port, path, method, headers,
          timeout: 5000 }, response => {
          const parts: Buffer[] = []; let length = 0;
          response.on('data', (part: Buffer) => {
            length += part.length;
            if (length > 131072) { response.destroy(new Error('LOCAL_RESPONSE_LIMIT')); return; }
            parts.push(part);
          });
          response.on('error', reject);
          response.on('end', () => {
            try { resolve({ status: response.statusCode ?? 0,
              body: JSON.parse(Buffer.concat(parts).toString('utf8')) as Record<string, unknown> }); }
            catch (error) { reject(error); }
          });
        });
        request.on('error', reject);
        request.on('timeout', () => request.destroy(new Error('LOCAL_REQUEST_TIMEOUT')));
        request.end(wire);
      });
    }

    it('exercises the actual loopback API with DB-backed scope, safe errors and idempotency', async () => {
      app = await startDevelopmentFoundation({ http, database: config });
      const route = '/api/v1/security/organizations/1/branches';
      const missing = await call('GET', route);
      assert.equal(missing.status, 401);
      const foreign = await call('GET', '/api/v1/security/organizations/2/branches', 'fixture-a-owner');
      const absent = await call('GET', '/api/v1/security/organizations/999/branches', 'fixture-a-owner');
      assert.equal(foreign.status, 404); assert.equal(absent.status, 404);
      assert.deepEqual(foreign.body.error, absent.body.error);
      const noGrantQuery = await call('GET', route + '?unsupported=1', 'fixture-no-grants');
      const authorizedQuery = await call('GET', route + '?unsupported=1', 'fixture-a-owner');
      assert.equal(noGrantQuery.status, 403);
      assert.equal(authorizedQuery.status, 400);
      const beforeCounts = await counts();
      const forbidden = await call('POST', route, 'fixture-no-grants',
        { code: 'X', name: 'Y', actorId: '11' }, { 'idempotency-key': key() });
      assert.equal(forbidden.status, 403);
      const invalid = await call('POST', route, 'fixture-a-owner',
        { code: 'X', name: 'Y', actorId: '11' }, { 'idempotency-key': key() });
      assert.equal(invalid.status, 400);
      const origin = await call('GET', route, 'fixture-a-owner', undefined, { origin: 'https://attacker.invalid' });
      assert.equal(origin.status, 401);
      const badKey = await call('POST', route, 'fixture-a-owner', { code: 'X', name: 'Y' });
      assert.equal(badKey.status, 400);
      assert.deepEqual(await counts(), beforeCounts);
      const idempotency = key();
      const intent = { code: code('API_'), name: 'Fictitious API branch' };
      const first = await call('POST', route, 'fixture-a-owner', intent, { 'idempotency-key': idempotency });
      const replay = await call('POST', route, 'fixture-a-owner', intent, { 'idempotency-key': idempotency });
      assert.equal(first.status, 201); assert.equal(replay.status, 201);
      assert.deepEqual(first.body.data, replay.body.data);
      assert.deepEqual(await counts(), increment(beforeCounts));
      const list = await call('GET', route, 'fixture-a-reader');
      assert.equal(list.status, 200);
      assert.deepEqual((list.body.data as { id: string }[]).map(row => row.id), ['101']);
      const update = await call('PATCH', route + '/101', 'fixture-a-owner', { name: 'Forbidden rename' });
      assert.equal(update.status, 404);
      await app.close(); app = undefined;
    });
  });
