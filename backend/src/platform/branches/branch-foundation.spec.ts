/**
 * SEC-BRANCH-FOUNDATION-20261125-01. Fake-adapter evidence ONLY.
 * No database, real authentication, persistence, SQL lock or Nest acceptance.
 * Author: Security lead 01a1e917-3e17-79a3-bee4-3cf78d949a5a.
 */
import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import {
  BranchFoundationError, createBranchFoundation,
  type ActiveBranch, type BranchPrincipal, type BranchUnitOfWork, type BranchTransaction,
  type BranchInputValidator, type BranchCreateReceipt, type BranchCreatedEvent,
} from './branch-foundation.js';

type State = {
  rows: ActiveBranch[];
  receipts: BranchCreateReceipt[];
  audits: BranchCreatedEvent[];
  outbox: BranchCreatedEvent[];
  next: number;
};
const actor = (organizationId = '1', actorId = '10'): BranchPrincipal =>
  ({ actorId, organizationId, requestId: 'fixture-request' });
const row = (id = '40', organizationId = '1'): ActiveBranch =>
  ({ id, organizationId, code: 'HQ', name: 'Headquarters', state: 'ACTIVE', version: '1' });
/** Deliberately fictional field rules, not a production canonical-input contract. */
const validator: BranchInputValidator = {
  async canonicalCreate(input) {
    if (!input || typeof input !== 'object' || Object.keys(input).sort().join(',') !== 'code,name') {
      throw new BranchFoundationError('INVALID_INPUT');
    }
    const d = input as Record<string, unknown>;
    if (typeof d.code !== 'string' || typeof d.name !== 'string' || !d.code.trim() || !d.name.trim()) {
      throw new BranchFoundationError('INVALID_INPUT');
    }
    return { code: d.code.trim().toUpperCase(), name: d.name.trim() };
  },
  idempotencyKey(input) {
    if (typeof input !== 'string' || !input) throw new BranchFoundationError('INVALID_INPUT');
    return input;
  },
};
class FakeUnit implements BranchUnitOfWork {
  state: State = { rows: [], receipts: [], audits: [], outbox: [], next: 100 };
  revoked = false;
  allowCreate = true;
  allowRead = true;
  branchIds: string[] | null = null;
  revokeBeforeInsert = false;
  failure = '';
  calls: string[] = [];
  queue: Promise<unknown> = Promise.resolve();
  async withinOrganization<T>(org: string, mode: 'READ' | 'WRITE',
    run: (tx: BranchTransaction) => Promise<T>): Promise<T> {
    const task = this.queue.then(async () => {
      const data = structuredClone(this.state);
      const fault = (point: string) => { if (this.failure === point) throw new Error('fake ' + point); };
      const tx: BranchTransaction = {
        authorize: async (p, op, resource) => {
          if(resource)assert.deepEqual(Object.keys(resource).sort(),['id','organizationId','state']);
          this.calls.push(op);
          assert.equal(p.organizationId, org);
          if (this.revoked || (op === 'branches.create' ? !this.allowCreate : !this.allowRead)) {
            return { allowed: false, reason: 'NOT_PERMITTED' };
          }
          return { allowed: true, scope: this.branchIds === null ?
            { kind: 'ORGANIZATION', organizationId: org } :
            { kind: 'BRANCHES', organizationId: org, branchIds: this.branchIds } };
        },
        listActive: async scope => data.rows.filter(r => r.organizationId === org &&
          r.state === 'ACTIVE' && (scope.kind === 'ORGANIZATION' || scope.branchIds.includes(r.id))),
        findActive: async id => data.rows.find(r => r.id === id &&
          r.organizationId === org && r.state === 'ACTIVE') ?? null,
        codeExists: async code => {
          if (this.revokeBeforeInsert) this.revoked = true;
          return data.rows.some(r => r.organizationId === org && r.code === code);
        },
        findReceipt: async key => data.receipts.find(r => r.key.organizationId === key.organizationId &&
          r.key.actorId === key.actorId && r.key.operation === key.operation &&
          r.key.digest === key.digest) ?? null,
        insertActive: async draft => {
          fault('insert');
          assert.equal(mode, 'WRITE');
          const created: ActiveBranch = { ...draft, id: String(data.next++),
            organizationId: org, state: 'ACTIVE', version: '1' };
          data.rows.push(created); return created;
        },
        appendAudit: async event => { fault('audit'); data.audits.push(event); },
        appendOutbox: async event => { fault('outbox'); data.outbox.push(event); },
        storeReceipt: async receipt => { fault('receipt'); data.receipts.push(receipt); },
      };
      const result = await run(tx);
      fault('commit');
      if (mode === 'WRITE') this.state = structuredClone(data);
      return result;
    });
    this.queue = task.then(() => undefined, () => undefined);
    return task;
  }
}
function setup() { const unit = new FakeUnit(); return { unit, service: createBranchFoundation(unit, validator) }; }
async function denied(work: Promise<unknown>, code: string) {
  await assert.rejects(work, error => error instanceof BranchFoundationError && error.code === code);
}
const input = { code: ' north ', name: 'North branch' };

describe('active-only branch domain: fake-adapter evidence, not DB/Auth acceptance', () => {
  it('creates a scoped v1 branch and one audit/outbox/receipt with no raw key storage', async () => {
    const { unit, service } = setup();
    const created = await service.create(actor(), input, 'private-fixture-key');
    assert.deepEqual(created, { id: '100', organizationId: '1', code: 'NORTH',
      name: 'North branch', state: 'ACTIVE', version: '1' });
    assert.equal(unit.state.audits.length, 1); assert.equal(unit.state.outbox.length, 1);
    assert.equal(unit.state.receipts.length, 1); assert.equal(Object.isFrozen(created), true);
    assert.equal(JSON.stringify(unit.state).includes('private-fixture-key'), false);
    assert.deepEqual(unit.calls, ['branches.create', 'branches.create']);
  });
  it('replays a lost-response result without repeated effects or a stale-version conflict', async () => {
    const { unit, service } = setup();
    const first = await service.create(actor(), input, 'retry-key');
    const before = structuredClone(unit.state);
    assert.deepEqual(await service.create(actor(), input, 'retry-key'), first);
    assert.deepEqual(unit.state, before);
    assert.equal(unit.calls.at(-1), 'branches.read');
  });
  it('refuses changed intent under the same actor/org/operation/key', async () => {
    const { unit, service } = setup();
    await service.create(actor(), input, 'same-key');
    const before = structuredClone(unit.state);
    await denied(service.create(actor(), { ...input, name: 'Other intent' }, 'same-key'), 'IDEMPOTENCY_CONFLICT');
    assert.deepEqual(unit.state, before);
  });
  it('rejects corrupt receipts',async()=>{
  const{unit:u,service:s}=setup();await s.create(actor(),input,'k');
  u.state.rows.push(row());
  u.state.receipts[0]={...u.state.receipts[0]!,branch:row()};
  await denied(s.create(actor(),input,'k'),'PORT_CONTRACT');
  });
  it('binds receipts to actor and organization rather than reusing another outcome', async () => {
    const { unit, service } = setup();
    await service.create(actor(), input, 'same-key');
    await denied(service.create(actor('1', '11'), input, 'same-key'), 'CODE_CONFLICT');
    const other = await service.create(actor('2'), input, 'same-key');
    assert.equal(other.organizationId, '2'); assert.equal(unit.state.receipts.length, 2);
  });
  it('refuses old receipt disclosure after revocation or loss of read scope', async () => {
    const { unit, service } = setup();
    await service.create(actor(), input, 'same-key'); const before = structuredClone(unit.state);
    unit.revoked = true;
    await denied(service.create(actor(), input, 'same-key'), 'NOT_PERMITTED');
    unit.revoked = false; unit.allowRead = false;
    await denied(service.create(actor(), input, 'same-key'), 'NOT_PERMITTED');
    assert.deepEqual(unit.state, before);
  });
  it('does not expose a historical snapshot when the stored branch has changed or disappeared', async () => {
    const { unit, service } = setup();
    await service.create(actor(), input, 'same-key');
    unit.state.rows[0] = { ...unit.state.rows[0]!, name: 'Changed externally', version: '2' };
    await denied(service.create(actor(), input, 'same-key'), 'NOT_PERMITTED');
    unit.state.rows = [];
    await denied(service.create(actor(), input, 'same-key'), 'NOT_PERMITTED');
  });
  it('rechecks authority just before insert and rolls back when it is no longer current', async () => {
    const { unit, service } = setup(); unit.revokeBeforeInsert = true;
    const before = structuredClone(unit.state);
    await denied(service.create(actor(), input, 'key'), 'NOT_PERMITTED');
    assert.deepEqual(unit.state, before); assert.equal(unit.calls.length, 2);
  });
  it('denies creation with only branch scope and validates nothing before authorization', async () => {
    const { unit, service } = setup(); unit.branchIds = ['40'];
    await denied(service.create(actor(), { unapproved: true }, null), 'NOT_PERMITTED');
    unit.branchIds = null; unit.allowCreate = false;
    await denied(service.create(actor(), { unapproved: true }, null), 'NOT_PERMITTED');
    assert.equal(unit.state.rows.length, 0);
  });
  it('delegates approved field/key validation and exposes no update/delete/bootstrap methods', async () => {
    const { service } = setup();
    for (const extra of ['organizationId', 'state', 'role', 'version']) {
      await denied(service.create(actor(), { ...input, [extra]: 'injected' }, 'key'), 'INVALID_INPUT');
    }
    await denied(service.create(actor(), input, ''), 'INVALID_INPUT');
    assert.deepEqual(Object.keys(service).sort(), ['create', 'list']);
  });
  it('scopes active lists before returning rows and uses exact numeric ID ordering', async () => {
    const { unit, service } = setup();
    unit.state.rows = [row('100'), row('9'), row('8', '2'), { ...row('40'), state: 'INACTIVE' } as unknown as ActiveBranch];
    assert.deepEqual((await service.list(actor())).map(r => r.id), ['9', '100']);
    unit.branchIds = ['100'];
    assert.deepEqual((await service.list(actor())).map(r => r.id), ['100']);
    unit.revoked = true; await denied(service.list(actor()), 'NOT_PERMITTED');
  });
  it('refuses a broken port returning foreign rows instead of leaking a partial list', async () => {
    const unit: BranchUnitOfWork = {
      async withinOrganization(_org, _mode, run) {
        const bad = { authorize: async () => ({ allowed: true,
          scope: { kind: 'ORGANIZATION', organizationId: '1' } }),
          listActive: async () => [row(), row('41', '2')] } as unknown as BranchTransaction;
        return run(bad);
      },
    };
    await denied(createBranchFoundation(unit, validator).list(actor()), 'PORT_CONTRACT');
  });
  it('serializes fictional same-key requests to one effect; this is not an InnoDB race proof', async () => {
    const { unit, service } = setup();
    const [a, b] = await Promise.all([service.create(actor(), input, 'same-key'),
      service.create(actor(), input, 'same-key')]);
    assert.deepEqual(a, b); assert.equal(unit.state.rows.length, 1);
    assert.equal(unit.state.audits.length, 1); assert.equal(unit.state.receipts.length, 1);
  });
  it('serializes scoped code collisions but allows the same code in another organization', async () => {
    const { unit, service } = setup();
    const outcomes = await Promise.allSettled([service.create(actor(), input, 'first-key'),
      service.create(actor(), { ...input, code: 'NORTH' }, 'second-key')]);
    assert.equal(outcomes.filter(r => r.status === 'fulfilled').length, 1);
    const rejected = outcomes.find(r => r.status === 'rejected');
    assert.equal(rejected?.status === 'rejected' && rejected.reason.code, 'CODE_CONFLICT');
    await service.create(actor('2'), input, 'first-key'); assert.equal(unit.state.rows.length, 2);
  });
  for (const point of ['insert', 'audit', 'outbox', 'receipt', 'commit']) {
    it('rolls back all fake state after injected ' + point + ' failure', async () => {
      const { unit, service } = setup(); unit.failure = point;
      const before = structuredClone(unit.state);
      await assert.rejects(service.create(actor(), input, 'key'), new RegExp('fake ' + point));
      assert.deepEqual(unit.state, before);
    });
  }
});
