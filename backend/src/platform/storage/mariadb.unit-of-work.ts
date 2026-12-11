/**
 * Disposable MariaDB adapter for the reviewed create/list ports.
 * No initialization/listener/environment discovery at import time.
 * Cooperating auth writers MUST acquire the same organization-first gate.
 * Direct SQL bypass writers invalidate the serialized-revocation guarantee.
 */
import { createPool } from 'mariadb';
import { evaluateBranchPolicy } from '../branches/branch.policy.js';
import { isBranchIdentifier } from '../branches/branch.contracts.js';
import type {
  AllowedBranchScope, BranchPolicyDecision, ResolvedBranchGrant, ResolvedBranchResource,
} from '../branches/branch.contracts.js';
import { BranchFoundationError } from '../branches/branch-foundation.js';
import type {
  ActiveBranch, BranchCreatedEvent, BranchCreateReceipt, BranchPrincipal, BranchReceiptKey,
  BranchTransaction, BranchUnitOfWork, CanonicalBranchDraft,
} from '../branches/branch-foundation.js';
import {
  assertDevelopmentDatabase, decimal, sqlRows,
} from './branch.schema.js';
import type { DevelopmentDatabaseConfig, SqlConnection, SqlPool } from './branch.schema.js';

export type FailurePhase = 'branch' | 'audit' | 'outbox' | 'receipt' | 'before-commit';
export interface DevelopmentHooks {
  /** Trusted isolated-test instrumentation only; never derived from requests. */
  readonly afterPhase?: (phase: FailurePhase) => Promise<void>;
}
function deny(): BranchPolicyDecision { return { allowed: false, reason: 'NOT_PERMITTED' }; }
function contract(): never { throw new BranchFoundationError('PORT_CONTRACT'); }
function active(row: Record<string, unknown>, organizationId: string): ActiveBranch {
  if (decimal(row.organization_id) !== organizationId || row.state !== 'ACTIVE' ||
      typeof row.code !== 'string' || typeof row.name !== 'string') contract();
  return Object.freeze({ id: decimal(row.id), organizationId, code: row.code, name: row.name,
    state: 'ACTIVE', version: decimal(row.version) });
}
function text(row: Record<string, unknown>, field: string): string {
  if (typeof row[field] !== 'string') contract();
  return row[field] as string;
}
function duplicate(error: unknown): boolean {
  return !!error && typeof error === 'object' && 'errno' in error && error.errno === 1062;
}
function createUnit(pool: SqlPool, hooks: DevelopmentHooks): BranchUnitOfWork {
  return {
    async withinOrganization<T>(organizationId: string, mode: 'READ' | 'WRITE',
      work: (transaction: BranchTransaction) => Promise<T>): Promise<T> {
      if (!isBranchIdentifier(organizationId) || (mode !== 'READ' && mode !== 'WRITE')) {
        throw new BranchFoundationError('INVALID_INPUT');
      }
      const connection = await pool.getConnection();
      const lock = mode === 'WRITE' ? ' FOR UPDATE' : ' LOCK IN SHARE MODE';
      let transactionOpen = false;
      let broken = false;
      let createAuthorized = false;
      const current = async (sql: string, params: readonly unknown[]) =>
        sqlRows(await connection.query(sql + lock, params));
      const writing = () => {
        if (mode !== 'WRITE' || !createAuthorized) contract();
      };
      const assertKey = (key: BranchReceiptKey) => {
        if (key.organizationId !== organizationId || !isBranchIdentifier(key.actorId) ||
            key.operation !== 'branches.create' || !/^[a-f0-9]{64}$/.test(key.digest)) contract();
      };
      const notify = async (phase: FailurePhase) => { if (hooks.afterPhase) await hooks.afterPhase(phase); };
      try {
        await connection.query('SET SESSION innodb_lock_wait_timeout=5');
        await connection.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
        await connection.beginTransaction();
        transactionOpen = true;
        const organizations = await current('SELECT id,state FROM sec_fnd_organizations WHERE id=?', [organizationId]);
        if (organizations.length !== 1 || organizations[0]!.state !== 'ACTIVE') {
          throw new BranchFoundationError('NOT_PERMITTED');
        }
        let authorizedActor: string | null = null;
        let authorizedPrincipal: BranchPrincipal | null = null;
        const freshRead = async (): Promise<AllowedBranchScope> => {
          const identity = authorizedPrincipal;
          if (!identity) contract();
          const decision = await tx.authorize(identity, 'branches.read', null);
          if (!decision.allowed) throw new BranchFoundationError('NOT_PERMITTED');
          return decision.scope;
        };
        const visibleId = (scope: AllowedBranchScope, id: string): boolean =>
          scope.organizationId === organizationId &&
          (scope.kind === 'ORGANIZATION' || scope.branchIds.includes(id));
        const tx: BranchTransaction = {
          async authorize(principal: BranchPrincipal, operation: 'branches.create' | 'branches.read',
            resource: ResolvedBranchResource | null): Promise<BranchPolicyDecision> {
            // Every authorization attempt invalidates prior mutation authority.
            createAuthorized = false;
            if (principal.organizationId !== organizationId || !isBranchIdentifier(principal.actorId) ||
                (operation !== 'branches.create' && operation !== 'branches.read') ||
                (resource !== null && resource.organizationId !== organizationId)) return deny();
            if (authorizedActor !== null && authorizedActor !== principal.actorId) contract();
            // Explicit locking reads on every call, not an old application snapshot.
            const orgs = await current('SELECT id,state FROM sec_fnd_organizations WHERE id=?', [organizationId]);
            const members = await current(
              `SELECT m.id,m.actor_id,m.state,a.state AS actor_state FROM sec_fnd_memberships m
               JOIN sec_fnd_actors a ON a.id=m.actor_id WHERE m.organization_id=? AND m.actor_id=? ORDER BY m.id`,
              [organizationId, principal.actorId]);
            if (orgs.length !== 1 || members.length !== 1) return deny();
            const member = members[0]!;
            const grantRows = await current(
              `SELECT id,membership_id,state,scope_kind,branch_id,can_read,can_create
               FROM sec_fnd_grants WHERE organization_id=? AND membership_id=? ORDER BY id`,
              [organizationId, decimal(member.id)]);
            const grants: ResolvedBranchGrant[] = grantRows.map(row => {
              const operations: ('branches.read' | 'branches.create')[] = [];
              if (row.can_read === 1) operations.push('branches.read');
              if (row.can_create === 1) operations.push('branches.create');
              if ((row.state !== 'ACTIVE' && row.state !== 'REVOKED') ||
                  (row.scope_kind !== 'ORGANIZATION' && row.scope_kind !== 'BRANCH')) contract();
              return { id: decimal(row.id), organizationId, membershipId: decimal(row.membership_id),
                state: row.state, operations,
                scope: row.scope_kind === 'ORGANIZATION' ? { kind: 'ORGANIZATION' } :
                  { kind: 'BRANCH', branchId: decimal(row.branch_id) } };
            });
            const decision = evaluateBranchPolicy({
              operation,
              actor: { id: principal.actorId, state: member.actor_state },
              organization: { id: organizationId, state: orgs[0]!.state },
              membership: { id: decimal(member.id), actorId: decimal(member.actor_id),
                organizationId, state: member.state },
              grants, resource,
            });
            if (decision.allowed) {
              authorizedActor = principal.actorId;
              authorizedPrincipal = Object.freeze({ actorId: principal.actorId,
                organizationId: principal.organizationId, requestId: principal.requestId });
              createAuthorized = operation === 'branches.create' &&
                decision.scope.kind === 'ORGANIZATION' &&
                decision.scope.organizationId === organizationId;
            }
            return decision;
          },
          async listActive(scope: AllowedBranchScope): Promise<readonly ActiveBranch[]> {
            const allowed = await freshRead();
            if (scope.organizationId !== organizationId ||
                (scope.kind !== 'ORGANIZATION' && scope.kind !== 'BRANCHES') ||
                (scope.kind === 'ORGANIZATION' && allowed.kind !== 'ORGANIZATION')) {
              throw new BranchFoundationError('NOT_PERMITTED');
            }
            let sql = `SELECT organization_id,id,code,name,state,version FROM sec_fnd_branches
              WHERE organization_id=? AND state='ACTIVE'`;
            const params: unknown[] = [organizationId];
            if (scope.kind === 'BRANCHES') {
              if (!Array.isArray(scope.branchIds) || scope.branchIds.length === 0 ||
                  !scope.branchIds.every(isBranchIdentifier)) contract();
              if (!scope.branchIds.every(id => visibleId(allowed, id))) {
                throw new BranchFoundationError('NOT_PERMITTED');
              }
              sql += ' AND id IN (' + scope.branchIds.map(() => '?').join(',') + ')';
              params.push(...scope.branchIds);
            }
            const rows = await current(sql + ' ORDER BY id LIMIT 101', params);
            // This bounded development endpoint has no unreviewed cursor/paging contract.
            if (rows.length > 100) throw new Error('DEVELOPMENT_LIST_LIMIT');
            return rows.map(row => active(row, organizationId));
          },
          async findActive(id: string): Promise<ActiveBranch | null> {
            const allowed = await freshRead();
            if (!isBranchIdentifier(id)) contract();
            if (!visibleId(allowed, id)) return null;
            const rows = await current(`SELECT organization_id,id,code,name,state,version
              FROM sec_fnd_branches WHERE organization_id=? AND id=? AND state='ACTIVE'`, [organizationId, id]);
            return rows.length === 0 ? null : rows.length === 1 ? active(rows[0]!, organizationId) : contract();
          },
          async codeExists(code: string): Promise<boolean> {
            writing();
            if (authorizedActor === null) contract();
            const rows = await current('SELECT id FROM sec_fnd_branches WHERE organization_id=? AND code=? ORDER BY id',
              [organizationId, code]);
            return rows.length !== 0;
          },
          async findReceipt(key: BranchReceiptKey): Promise<BranchCreateReceipt | null> {
            writing(); assertKey(key);
            if (authorizedActor !== key.actorId) contract();
            const values = [organizationId, key.actorId, key.operation, key.digest];
            const query = `SELECT fingerprint,branch_id,outcome_json FROM sec_fnd_receipts
              WHERE organization_id=? AND actor_id=? AND operation=? AND key_digest=?`;
            // Preliminary discovery is not a receipt lock. Gate already excludes cooperating writers.
            const discovered = sqlRows(await connection.query(
              `SELECT branch_id FROM sec_fnd_receipts
               WHERE organization_id=? AND actor_id=? AND operation=? AND key_digest=?`, values));
            if (discovered.length === 0) return null;
            if (discovered.length !== 1) contract();
            const resourceId = decimal(discovered[0]!.branch_id);
            const allowed = await freshRead();
            if (!visibleId(allowed, resourceId)) throw new BranchFoundationError('NOT_PERMITTED');
            // Fresh read authority, then branch-before-receipt locks. Never disclose inactive history.
            const visible = await current("SELECT id FROM sec_fnd_branches WHERE organization_id=? AND id=? AND state='ACTIVE'",
              [organizationId, resourceId]);
            if (visible.length !== 1) throw new BranchFoundationError('NOT_PERMITTED');
            const rows = await current(query, values);
            if (rows.length !== 1) contract();
            const row = rows[0]!;
            const original = JSON.parse(text(row, 'outcome_json')) as ActiveBranch;
            if (!original || original.id !== decimal(row.branch_id) ||
                original.organizationId !== organizationId) contract();
            return { key: { ...key }, fingerprint: text(row, 'fingerprint'), branch: original };
          },
          async insertActive(draft: CanonicalBranchDraft): Promise<ActiveBranch> {
            writing(); if (authorizedActor === null) contract();
            try {
              const result = await connection.query(`INSERT INTO sec_fnd_branches
                (organization_id,code,name,state,version,created_at,updated_at)
                VALUES(?,?,?,'ACTIVE',1,UTC_TIMESTAMP(6),UTC_TIMESTAMP(6))`,
                [organizationId, draft.code, draft.name]);
              if (!result || typeof result !== 'object' || !('insertId' in result)) contract();
              const branch: ActiveBranch = { id: decimal(result.insertId), organizationId,
                code: draft.code, name: draft.name, state: 'ACTIVE', version: '1' };
              await notify('branch');
              return branch;
            } catch (error) {
              if (duplicate(error)) throw new BranchFoundationError('CODE_CONFLICT');
              throw error;
            }
          },
          async appendAudit(event: BranchCreatedEvent): Promise<void> {
            writing();
            if (event.organizationId !== organizationId || event.actorId !== authorizedActor ||
                event.branch.organizationId !== organizationId || event.operation !== 'branches.create') contract();
            await connection.query(`INSERT INTO sec_fnd_audit
              (organization_id,actor_id,operation,branch_id,request_id,payload,occurred_at)
              VALUES(?,?,?,?,?,?,UTC_TIMESTAMP(6))`,
              [organizationId, event.actorId, event.operation, event.branch.id, event.requestId,
                JSON.stringify({ after: event.branch })]);
            await notify('audit');
          },
          async appendOutbox(event: BranchCreatedEvent): Promise<void> {
            writing();
            if (event.organizationId !== organizationId || event.actorId !== authorizedActor ||
                event.branch.organizationId !== organizationId) contract();
            await connection.query(`INSERT INTO sec_fnd_outbox
              (organization_id,branch_id,version,event_type,payload,created_at)
              VALUES(?,?,?,'branches.created',?,UTC_TIMESTAMP(6))`,
              [organizationId, event.branch.id, event.branch.version, JSON.stringify(event)]);
            await notify('outbox');
          },
          async storeReceipt(receipt: BranchCreateReceipt): Promise<void> {
            writing(); assertKey(receipt.key);
            if (receipt.key.actorId !== authorizedActor || receipt.branch.organizationId !== organizationId ||
                !/^[a-f0-9]{64}$/.test(receipt.fingerprint)) contract();
            await connection.query(`INSERT INTO sec_fnd_receipts
              (organization_id,actor_id,operation,key_digest,fingerprint,branch_id,outcome_json,created_at)
              VALUES(?,?,?,?,?,?,?,UTC_TIMESTAMP(6))`,
              [organizationId, receipt.key.actorId, receipt.key.operation, receipt.key.digest,
                receipt.fingerprint, receipt.branch.id, JSON.stringify(receipt.branch)]);
            await notify('receipt');
          },
        };
        const result = await work(tx);
        if (mode === 'WRITE') await notify('before-commit');
        await connection.commit();
        transactionOpen = false;
        return result;
      } catch (error) {
        if (transactionOpen) {
          try { await connection.rollback(); } catch { broken = true; }
        }
        // Commit transport failure is uncertain; do not retry or claim durable rollback.
        throw error;
      } finally {
        if (broken) connection.destroy(); else connection.release();
      }
    },
  };
}

export interface DevelopmentStore {
  readonly unit: BranchUnitOfWork;
  connection(): Promise<SqlConnection>;
  close(): Promise<void>;
}
/** Explicit invocation only, with no shared credentials, env or host fallback. */
export function createDevelopmentStore(config: DevelopmentDatabaseConfig,
  hooks: DevelopmentHooks = {}): DevelopmentStore {
  assertDevelopmentDatabase(config);
  const pool = createPool({
    host: config.host, port: config.port, database: config.database,
    user: config.user, password: config.password,
    connectionLimit: 4, acquireTimeout: 5000, connectTimeout: 5000, socketTimeout: 5000,
    bigIntAsNumber: false, insertIdAsNumber: false,
    dateStrings: true, timezone: '+00:00', multipleStatements: false,
  }) as unknown as SqlPool;
  return Object.freeze({
    unit: createUnit(pool, hooks),
    connection: () => pool.getConnection(),
    close: () => pool.end(),
  });
}
