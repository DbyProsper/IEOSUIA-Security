/** Local validator tests; not database/HTTP/Auth evidence. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CanonicalBranchInputValidator } from './branch-input.validator.js';
import { BranchFoundationError } from './branch-foundation.js';

const validator = new CanonicalBranchInputValidator();
const invalid = (error: unknown) => error instanceof BranchFoundationError && error.code === 'INVALID_INPUT';

describe('pinned L1 canonical create input', () => {
  it('normalizes only approved fields and preserves Unicode display names', async () => {
    assert.deepEqual(await validator.canonicalCreate({ code: ' hq_1-x ', name: '  São João 🛡  ' }),
      { code: 'HQ_1-X', name: 'São João 🛡' });
    assert.equal(Object.isFrozen(await validator.canonicalCreate({ code: 'a', name: 'Name' })), true);
  });
  it('accepts exact length boundaries including supplementary Unicode characters', async () => {
    assert.equal((await validator.canonicalCreate({ code: 'a'.repeat(32), name: '🛡'.repeat(160) })).code.length, 32);
    assert.equal((await validator.canonicalCreate({ code: 'x', name: '名' })).name, '名');
  });
  it('refuses invalid code grammar, Unicode expansions, empty and oversized values', async () => {
    for (const code of ['', ' ', 'a'.repeat(33), 'A B', 'a/b', 'ß', 'K', 'Ａ', 'x\u0000']) {
      await assert.rejects(validator.canonicalCreate({ code, name: 'valid' }), invalid);
    }
  });
  it('refuses empty, oversized and unpaired-surrogate names', async () => {
    for (const name of ['', '  ', 'x'.repeat(161), '\ud800', '\udfff']) {
      await assert.rejects(validator.canonicalCreate({ code: 'HQ', name }), invalid);
    }
  });
  it('refuses extra immutable fields, prototypes, symbols, accessors and wrong types', async () => {
    let invoked = false;
    const accessor = { name: 'N', get code() { invoked = true; return 'HQ'; } };
    const cases: unknown[] = [null, [], 'x', {}, { code: 'A' }, { code: 1, name: 'N' },
      { code: 'A', name: 'N', actorId: '11' }, { code: 'A', name: 'N', state: 'ACTIVE' },
      { code: 'A', name: 'N', [Symbol('extra')]: true }, Object.create({ code: 'A', name: 'N' }), accessor];
    for (const value of cases) await assert.rejects(validator.canonicalCreate(value), invalid);
    assert.equal(invoked, false);
  });
  it('accepts a null-prototype parsed record with exactly code and name', async () => {
    const value = Object.assign(Object.create(null) as Record<string, unknown>, { code: 'a', name: 'N' });
    assert.deepEqual(await validator.canonicalCreate(value), { code: 'A', name: 'N' });
  });
  it('requires an opaque nonempty idempotency string without silently rewriting it', () => {
    assert.equal(validator.idempotencyKey('exact-key'), 'exact-key');
    for (const key of [undefined, null, '', 1, [], {}]) assert.throws(() => validator.idempotencyKey(key), invalid);
  });
});
