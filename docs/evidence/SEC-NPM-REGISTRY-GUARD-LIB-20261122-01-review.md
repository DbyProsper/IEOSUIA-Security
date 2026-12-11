# SEC-NPM-REGISTRY-GUARD-LIB-20261122-01 — Independent Static Review

**Disposition:** ACCEPT_WITH_QUALIFICATIONS_STANDALONE_SYNTHETIC_LIBRARY_ONLY  
**Reviewer:** Supervisor chat 01a1e546-71f7-7681-bf11-c8196bedabff  
**Completed:** 2026-11-22 00:25:51 UTC  
**Review start time:** UNKNOWN; no start timestamp was instrumented.  
**Review method:** Read-only review of both frozen candidate files and the exact synthetic test output. No source edits, package-manager integration, registry request, or additional test run.

## Frozen inputs

| File | Bytes | SHA-256 |
|---|---:|---|
| backend/SEC-NPM-REGISTRY-GUARD-LIB-20261122-01.mjs | 12,645 | 31eff1943dd4c97a267cdb3f049265a84497f68600fffd1c3b002240e8214188 |
| backend/SEC-NPM-REGISTRY-GUARD-LIB-20261122-01.test.mjs | 11,316 | 4a0f8f22efb58040ba9a9e1639e32f50e1886d11b8284fa4d6162ed34c2e1354 |

Both hashes and lengths matched the frozen author handoff.

## Findings

The module keeps a fixed HTTPS origin (registry.npmjs.org), normal certificate/hostname verification, GET-only requests, and fixed Accept headers. It does not read proxy settings or forward caller headers. The path parser accepts package metadata paths and rejects absolute/authority URLs, queries, fragments, traversal, encoded separators after decoding, and tarball-shaped routes. The local gateway binds IPv4 loopback, checks the Host authority and request method/body, and applies request, per-response, aggregate-byte, and elapsed-time ceilings that callers may lower but not raise. It buffers a response only within those ceilings and rejects redirects, non-200 status, non-JSON content type, non-identity content encoding, invalid lengths, and invalid body chunks. The deny proxy has no upstream/request-forwarding branch and refuses ordinary, CONNECT, and upgrade traffic. The tests cover these behaviors with injected fake upstream responses and loopback clients.

One harmless source-quality item: the label declaredencial: appears immediately before the declaredLength assignment. It is valid JavaScript and does not change behavior; no correction was made.

## Test evidence

The lead's original default-sandbox run produced 3 passes and 12 EACCES failures on loopback connections. That result is preserved and is not treated as a source failure or acceptance.

A separate supervisor-run execution of the exact frozen test command then passed all 15 tests (0 failures; Node reported 581.2425 ms). It used exec_command with require_escalated after the managed sandbox denied loopback. The test source was inspected: its upstream is injected fake data and its sockets target 127.0.0.1; the suite does not call the module's real HTTPS requester. This records the observed command and test code; it does not establish a loopback-only platform sandbox or prove live TLS/network behavior.

## Qualifications and boundary

This review covers only the standalone helper and its synthetic suite. It does not establish that npm, npm's dependencies, or any package-manager command uses this helper; it does not constrain other processes or all outbound traffic. The real HTTPS requester was not exercised against the public registry, TLS was not tested with a live handshake, and the helper parses response transport constraints but does not validate registry JSON semantics. The injectable requester is a trusted test seam and must not be exposed as untrusted application input. startDenyProxy is deny-only, but it has no independent request-count or lifetime ceiling; its caller must own and close it.

Accordingly, npm integration remains BLOCKED_UNPROVEN. No resolver, lockfile, cache, install, build, product-test, provider, runtime, production, or deployment acceptance follows from this report. Historical HOLD_SCOPE_WRITE_SET and all prior artifacts remain unchanged.