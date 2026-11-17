# Branch and source-control conventions

Initial repository: C:\IEOSUIA\GitHub\IEOSUIA Security. Initial branch initialized by supervisor: develop. No remote or initial commit is established by this document. Supervisor must record the actual documentation-baseline commit after review.

- Product repositories are independent. No subtree merge or shared mutable source workspace.
- Task branch: task/<external-task-id>-<short-name>; correction branch: fix/<external-task-id>-<short-name>. A run capability must name the exact allowed branch and starting commit.
- develop accepts only independently reviewed changes and applicable passing test/integration evidence. Protect shared branch writes through actual capability/branch controls before L2; this convention alone does not enforce them.
- Keep task external IDs and actual author in commits/evidence; an engineering assignment does not establish authorship.
- Preserve dirty/unrelated work. Do not reset, clean, rewrite history, force-push or delete branches as an initialization shortcut.
- No remote creation or push until actual account/repository name and permissions are verified and authorized.
- Exclude credentials, local runtime data, private evidence and dependency/build outputs. .env.example has placeholders only; real secrets remain outside source.
- At task start/end record branch, base/HEAD commits, working-tree state and changed-file allowlist. Drift requires NEEDS_RECONCILIATION and distinct review; no blind retry.
