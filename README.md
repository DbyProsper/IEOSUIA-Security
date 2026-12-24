# IEOSUIA Security

Canonical identifier: SECURITY_OS. Source package identifier: SECURITY_OS.

The repository includes the Security operations web preview, client portal, Linda, backend scripts, tests and MariaDB setup. Use fictional data only. Sign-in and role selection are simulated. Keep local listeners on loopback and any Codespaces forwarding private.

## One private workspace for both computers

Follow [Private Codespaces setup](docs/CODESPACES.md) to create one workspace under DbyProsper when included usage is available. Reopen that same workspace from both computers to share its MariaDB records. The Windows instructions below are an alternative for separate local previews.

## Open on another Windows PC

Sign in to GitHub as **DbyProsper** when Git prompts you. From PowerShell in a new working directory, use Git for Windows and Node.js 22.20.0 for the quick preview.

```powershell
git clone https://DbyProsper@github.com/DbyProsper/IEOSUIA-Security.git
Set-Location IEOSUIA-Security
node backend/scripts/operations-preview.mjs
```

Open [the operations preview](http://127.0.0.1:53309/) on that PC. This standalone mode runs without the database and loses demo changes on restart. Press Ctrl+C to stop. On later visits, run `git pull --ff-only` from the checkout before starting the preview.

For the full workspace, follow [First install on an empty local checkout](docs/MARIADB_LOCAL_PREVIEW.md#first-install-on-an-empty-local-checkout) once in PowerShell 7. After initialization, run the following from the repository root each time.

```powershell
.\backend\scripts\mariadb-preview.ps1
```

Open [the full workspace](http://127.0.0.1:53400/) and choose **Sign in with IEOSUIA Auth** → **Continue as Operations desk**. Git syncs the source and history. Each PC has its own database, Windows-protected secrets and browser state. Keep `.local` private. Follow [Google Maps and Linda setup](docs/GOOGLE_AND_LINDA.md) to enable optional providers on the new PC.

## Project governance

Start with governance/PROJECT_CONTEXT.json and retrieve current state from the scoped Project Manager connection. governance/PROJECT_PLAN.json preserves the original task definitions and acceptance criteria.

Backend: NestJS / TypeScript / Node.js; MariaDB; React/TypeScript/Vite; Flutter/Dart. Initial architecture is a modular monolith. No PostgreSQL or additional backend language.

Use develop for reviewed integration and task/<external-id>-<short-name> branches for bounded work. The initial Git identity, exact branch and remote status must be verified by the supervisor; this document does not establish a commit or remote. Do not push without authorization.

Directories: backend/, web/, mobile/, contracts/, tests/, docs/, governance/. Framework/dependency installation and disposable runtime setup require the approved L2 capability.

Assignments: prosper@ieosuia.com engineer; jabulani@ieosuia.com reviewer; lufuno@ieosuia.com release owner. Actual authorship and independent review must be recorded separately.

The original L0/L1 planning and coordination record requires configured and approved worker paths/branch, expiry, runtime/resource/cost caps and distinct review for product execution. See governance/WORKER_ADMISSION_PROPOSAL.md and docs/ENGINEERING_KICKOFF.md. The local preview does not establish formal acceptance or production readiness.
