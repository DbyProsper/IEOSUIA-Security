# SEC-001 foundation dependency compatibility note

18 November 2026. Metadata-only planning by Security lead chat 01a1e917-3e17-79a3-bee4-3cf78d949a5a. Incomplete evidence; no dependency selection, acquisition, install, typecheck, test or runtime acceptance. Product runtime HOLD. Separate from unchanged v3 authorization request; this note grants no source-edit authority.

## Exact proposed output tree

Seven proposed new paths, pending supervisor authorization:

| Exact path | Purpose |
|---|---|
| `backend/package.json` | Fresh private ESM minimal manifest; conditionally withheld until metadata and contents are admitted |
| `backend/tsconfig.json` | Strict TypeScript ESM/NodeNext compiler configuration source |
| `backend/src/main.ts` | Export explicit application factory; no top-level bootstrap/listen |
| `backend/src/app.module.ts` | Import BranchesModule |
| `backend/src/platform/branches/branches.module.ts` | Provide/export policy service adapter |
| `backend/src/platform/branches/branch-policy.service.ts` | Delegate to frozen evaluator with already-authoritatively-resolved DTOs; no HTTP grant/identity input surface |
| `backend/src/platform/branches/branch-policy.service.spec.ts` | Focused Nest testing-module/service delegation allow/deny test source, NOT_RUN |

Four reviewed branch-policy/contracts source/test files remain frozen read-only overlay. No lockfile, CLI configuration, generator, database driver, endpoint or deployment file is included.

## Official sources and observed limits

Successfully read https://docs.nestjs.com/faq/versions on 18 November: Nest 12 application runtime requires Node 20.19+ or 22.12+ on the 22.x line; RxJS peer range for core/common is ^7.1.0. Framework packages share the Nest major; this does not verify any exact patch's metadata. CLI generators have distinct higher requirements and are excluded from this source plan. Documentation is major-level guidance, not an exact-version registry receipt.

All eight official npm package version pages below were attempted through the web tool on 18 November and returned HTTP 403. Exact registry endpoints for core/common/platform-express/testing 12.5.1 and typescript 6.0.3 were also unavailable through that tool. No local network client, npm view, resolver or install was used for this metadata lookup. Missing metadata is not inferred from inaccessible pages.

| Package and role | Reference candidate only | Official npm source | Exact publish time / current tag | Exact engine and peer metadata |
|---|---|---|---|---|
| @nestjs/core: application/DI factory | 12.5.1, supervisor-reported verified | https://www.npmjs.com/package/@nestjs/core?activeTab=versions | Supervisor reported latest, published 17 November; exact timestamp and current tag not independently verified | Missing exact patch metadata; only major-level Node/RxJS guidance above verified |
| @nestjs/common: decorators/contracts | 12.5.1, unverified | https://www.npmjs.com/package/@nestjs/common?activeTab=versions | Missing | Missing exact patch engines/peers; major-level RxJS ^7.1.0 only |
| @nestjs/platform-express: chosen adapter | 12.5.1, unverified | https://www.npmjs.com/package/@nestjs/platform-express?activeTab=versions | Missing | Missing exact core/common peer and engine constraints |
| reflect-metadata: decorator metadata | 0.2.2, historical candidate | https://www.npmjs.com/package/reflect-metadata?activeTab=versions | Missing | Missing exact metadata and selected Nest compatibility |
| rxjs: framework peer | 7.8.2, historical candidate | https://www.npmjs.com/package/rxjs?activeTab=versions | Missing | Missing exact package metadata; candidate numerically fits documented ^7.1.0, not proof of full closure |
| @nestjs/testing: focused Nest test module | 12.5.1, unverified dev candidate | https://www.npmjs.com/package/@nestjs/testing?activeTab=versions | Missing | Missing exact core/common peer and engine constraints |
| typescript: compiler/typecheck | 6.0.3, historical dev candidate | https://www.npmjs.com/package/typescript?activeTab=versions | Missing | Missing exact engines and compiler/config compatibility |
| @types/node: Node/test API types | 24.13.3, historical dev candidate | https://www.npmjs.com/package/@types/node?activeTab=versions | Missing | Missing TypeScript minimum/type mappings/transitive constraints and approved runtime profile alignment |

Historical candidate versions are not claims about latest releases. No publish times, tags, integrity strings or absent engine fields are invented. An inaccessible engine field is UNKNOWN, not an assertion of no requirement.

Minimal-tool assumption for review: use Node built-in test/assert APIs after separate compiler admission, avoiding additional runner/transformer dependencies. This is a proposal, not an executed test plan. Confirm the focused spec's import style and emitted ESM/decorator-metadata behavior with the approved compiler and Node profile before claiming a complete test toolchain. If a separate runner is selected, its exact package/engine/peer/type metadata and any additional allowed configuration path require separate review; do not silently add Jest, Vitest, ts-node, tsx, CLI or schematics. No direct Express typings are proposed without a source-level need. Transitive dependencies, optional peers, platform-specific packages and installation hooks remain unresolved until a separately authorized resolution stage.

## Supplemental primary-source metadata, 18 November

This section supersedes the earlier unknown/version-candidate cells only where explicitly stated. Earlier HTTP failures remain actual lead lookup outcomes, not evidence that npm is globally unavailable.

Supervisor independently checked the official npm pages and reported exact versions: core/common/platform-express 12.5.1, reflect-metadata 0.2.2 and rxjs 7.8.2; core 12.5.1 latest. Sources are the corresponding table URLs, plus https://www.npmjs.com/package/reflect-metadata and https://www.npmjs.com/package/rxjs . No exact publish timestamps or engine/peer field values were supplied in that supplemental message. Therefore those values are not inferred from the version confirmation.

Lead separately read upstream exact-tag package manifests through the web tool. These are official source manifests, not a proof that registry tarball bytes match the tag. All four Nest manifests identify version 12.5.1 and gitHead ab3fb3d5ca7d51d078835e44a8db1b354f8b651b:

| Official primary manifest | Observed engines | Observed peers and optionality |
|---|---|---|
| https://raw.githubusercontent.com/nestjs/nest/v12.5.1/packages/core/package.json | node >=20 | common ^12.0.0; reflect-metadata ^0.1.12 or ^0.2.0; rxjs ^7.1.0. microservices/platform-express/websockets ^12.0.0 optional |
| https://raw.githubusercontent.com/nestjs/nest/v12.5.1/packages/common/package.json | No engines field in observed source manifest | reflect-metadata ^0.1.12 or ^0.2.0; rxjs ^7.1.0. class-transformer >=0.4.1 and class-validator >=0.13.2 optional |
| https://raw.githubusercontent.com/nestjs/nest/v12.5.1/packages/platform-express/package.json | No engines field in observed source manifest | common/core ^12.0.0; rxjs ^7.1.0 |
| https://raw.githubusercontent.com/nestjs/nest/v12.5.1/packages/testing/package.json | No engines field in observed source manifest | common/core ^12.0.0 required; microservices/platform-express ^12.0.0 optional |
| https://raw.githubusercontent.com/microsoft/TypeScript/v6.0.3/package.json | node >=14.17 | No peerDependencies field in observed source manifest; version 6.0.3 verified in source; tsc/tsserver bins declared |

Inference limited to these declarations: the five supervisor-confirmed runtime versions fit the observed Nest direct peer ranges. This is no transitive compatibility or runtime proof. Source core's broad >=20 engine is weaker than Nest's documented application minimum; use the stricter documented profile, not the broad engine alone. Source absence of an engines field does not establish registry absence or transitive compatibility. No optional microservices/websockets/class-validator/class-transformer package is required by the proposed source behavior.

Dev metadata retry: exact registry @nestjs/testing/12.5.1 and npm typescript/@types/node version pages remained inaccessible through the web tool. Testing 12.5.1 and TypeScript 6.0.3 source manifests now verify source version/constraints only; registry publication/latest tags/timestamps are still missing. @types/node 24.13.3 exact primary package metadata, TypeScript minimum/type mappings and dependencies remain missing. Exact reflect-metadata/rxjs own engine/peer metadata is also still missing. Nothing is silently promoted to a complete admitted manifest.

## Gates that prevent package.json authoring

Additional supervisor observation received 2026-11-18 15:04:26 UTC; exact supervisor retrieval time was not supplied. Supervisor reported https://www.npmjs.com/package/%40types/node?activeTab=versions lists latest major/version 26.6.6 and Node 22 typings 22.23.5, with relative publication age six days; https://www.npmjs.com/package/typescript?activeTab=versions reports latest 7.0.2 with relative publication age 16 hours. These are attributed page observations, not independently fetched exact-package receipts or exact publication timestamps. No raw response hash is claimed.

@types/node 22.23.5 is an alternative candidate only if a Node 22 profile is explicitly selected and its exact published/source package metadata is bound. It does not replace the earlier Node 24 candidate silently. TypeScript 7.0.2 is not adopted: latest status does not establish Nest/decorator/NodeNext/type-package compatibility, and source review of historical 6.0.3 is not evidence about 7.0.2. Supervisor reconfirmed reflect-metadata 0.2.2 on the package page; own constraints still require an exact package/tag manifest rather than README inference. All relevant manifest/profile gates remain closed pending exact evidence and admission.

Follow-up observation at 2026-11-18 15:02:34 UTC (web-tool retrieval, not publication time): https://raw.githubusercontent.com/ReactiveX/rxjs/7.8.2/package.json returned exact source version 7.8.2, dependency tslib ^2.1.0, and typesVersions >=4.2 mapping. The complete observed manifest has no engines or peerDependencies fields. This closes RxJS source-manifest constraint visibility only; published tarball binding, publication time/current tag and transitive closure remain unverified. Its upstream development tooling is not an application dependency proposal.

Same follow-up: exact registry URLs https://registry.npmjs.org/reflect-metadata/0.2.2 , https://registry.npmjs.org/rxjs/7.8.2 and https://registry.npmjs.org/@types/node/24.13.3 remained inaccessible. reflect-metadata upstream candidate tag URLs https://raw.githubusercontent.com/rbuckton/reflect-metadata/v0.2.2/package.json and https://raw.githubusercontent.com/rbuckton/reflect-metadata/0.2.2/package.json returned 404; neither is accepted as a source reference for constraints. https://www.npmjs.com/package/@types/node/v/24.13.3 returned 403. The official DefinitelyTyped master directory https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/node/v24 was visible but mutable/cached and not bound to published 24.13.3; it is not substituted for exact package metadata. reflect-metadata own engines/peers and @types/node exact metadata remain UNKNOWN. No publish timestamp is inferred from the retrieval timestamp.

1. v3 remains PROPOSED_FUTURE_AUTHORIZATION_NOT_GRANTED. Actual approver/time/capability receipt are absent; exact source base plus frozen overlay, seven paths, bounds and distinct reviewer must be explicitly admitted and recorded/read back.
2. Supervisor has now confirmed five runtime versions, and upstream exact-tag manifests provide the source constraints above, including RxJS source-field absence. Registry/source binding for testing/TypeScript/RxJS, exact reflect-metadata own constraints, @types/node metadata and the approved Node/compiler profile remain incomplete. Supervisor must admit the exact declarations and evidence; the supplemental lookup does not by itself open this gate.
3. Supervisor must admit complete minimal manifest contents and test-tool choice. No incomplete manifest, placeholders, unverified companion declarations or copied historical 12.4 manifest/lock.
4. No lock authoring, resolution, acquisition, install, generator, lifecycle/provider/deploy hook, compiler or test execution is authorized. Source-edit admission cannot be used for metadata fetching. Observe/Mau and CLI dependencies are excluded.

The six remaining proposed files also await source-edit authorization; listing them does not authorize authoring. Current compatibility is UNPROVEN. Retain original failed receipts, qualified-pass design snapshot and original SPEC/DAG acceptance requirements.

## Final missing-facts follow-up

Observed by 2026-11-18 15:09:55 UTC: the full official registry document https://registry.npmjs.org/reflect-metadata was accessible, although the exact-version endpoint remained inaccessible. Its versions["0.2.2"] entry explicitly binds name/version, CommonJS module type, dependencies {}, and gitHead ca9650a46e3dfa32d0b384936eed539bd9109b12. That complete version entry has no engines or peerDependencies fields. Top-level dist-tags.latest is 0.2.2 and time["0.2.2"] is 2024-03-29T01:38:46.117Z. This is exact published registry metadata, not README inference, and supersedes the earlier UNKNOWN statements for reflect-metadata own constraints. No raw HTTP-response hash, tarball acquisition or signature verification is claimed. A separate attempt to inspect the corresponding upstream commit manifest returned web cache miss, so no source-byte equality is asserted.

The same follow-up did not bind @types/node 24.13.3 or alternative 22.23.5: official scoped registry full/exact URLs remained inaccessible; exact npm 22.23.5 page returned cache miss. Search visibility of a version is not an exact package-manifest receipt. Mutable DefinitelyTyped master and Node executable release numbers are not substitutes for a typings publication.

Exact external input needed from an authorized supervisor metadata reader: official npm registry versions entry for the explicitly selected @types/node candidate (24.13.3 for the current Node24 proposal, or 22.23.5 only after explicit Node22 profile choice). Include name/version; engines and peerDependencies with explicit absence if absent; dependencies including undici-types; typeScriptVersion/typesVersions; gitHead or equivalent immutable upstream binding; dist integrity/tarball reference; exact publish time and observed relevant dist-tags; source URL and actual retrieval timestamp. Supply the observed metadata itself or an immutable retained receipt, not a latest-version assertion or README. Do not invent a response hash. Tarball download/install is not requested.

Other remaining inputs: registry publication/source binding for Nest testing and selected TypeScript, complete approved compiler/Node/test profile, and supervisor admission of manifest contents. This note has not adopted TypeScript7, Node22 typings or a historical lockfile. Obtaining metadata is not dependency resolution, typechecking or runtime proof. Product runtime/deployment remain HOLD; package.json authoring remains gated.

## L1 verification disposition recorded separately

Supervisor relayed /root/execution_review QUALIFIED_PASS_DESIGN_ONLY for acceptance verification specification SHA256 8a66177d91bcc866aa5446f8eb6531887314ee2120e0ff4256bccb7ea538ea57 against frozen design SHA256 6ad2b853dc6683c3fb72b72ea24d71d690dd9900b81eebc3f3909f0381685485. SEC-VERIFY-001 and SEC-VERIFY-002 closed, no remaining design defect. Recorded/read back on existing Security work order 9dcfd5c7-42a4-4440-8d9a-9a6d49712128 version 26; all 30 evidence entries preserved. This is no runtime or original-task acceptance.
