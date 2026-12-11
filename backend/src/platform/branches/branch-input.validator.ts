/**
 * SEC-SOURCE04-20261125-01. Canonical rules from pinned L1 design.
 * Source candidate; runtime acceptance is separate.
 */
import { BranchFoundationError } from './branch-foundation.js';
import type { BranchInputValidator, CanonicalBranchDraft } from './branch-foundation.js';

function invalid(): never { throw new BranchFoundationError('INVALID_INPUT'); }
function exactCreate(value: unknown): { code: string; name: string } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid();
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) invalid();
  const descriptors = Object.getOwnPropertyDescriptors(value);
  const keys = Reflect.ownKeys(descriptors);
  if (keys.length !== 2 || !keys.includes('code') || !keys.includes('name')) invalid();
  const code = descriptors.code;
  const name = descriptors.name;
  if (!code || !name || !('value' in code) || !('value' in name) ||
      typeof code.value !== 'string' || typeof name.value !== 'string') invalid();
  return { code: code.value, name: name.value };
}

export class CanonicalBranchInputValidator implements BranchInputValidator {
  async canonicalCreate(input: unknown): Promise<CanonicalBranchDraft> {
    const raw = exactCreate(input);
    // Test ASCII before case conversion: Unicode case expansions are not codes.
    const code = raw.code.trim();
    if (!/^[A-Za-z0-9_-]{1,32}$/.test(code)) invalid();
    const name = raw.name.trim();
    const characters = [...name];
    if (characters.length < 1 || characters.length > 160 ||
        characters.some(c => { const n = c.codePointAt(0)!; return n >= 0xd800 && n <= 0xdfff; })) invalid();
    return Object.freeze({ code: code.toUpperCase(), name });
  }
  idempotencyKey(input: unknown): string {
    // Required opaque key: preserve exact intent; no unapproved normalization/expiry.
    if (typeof input !== 'string' || input.length === 0) invalid();
    return input;
  }
}
