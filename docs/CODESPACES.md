# Private Security preview on GitHub Codespaces

Use one Codespace owned by **DbyProsper** for both computers. The application and MariaDB run inside that workspace. Use fictional records only. GitHub controls access to the private ports. The IEOSUIA sign-in and role selector remain simulations.

## First launch

1. Sign in as **DbyProsper**. Check [billing and usage](https://github.com/settings/billing) and keep the Codespaces spending limit at **$0** with usage blocked at the limit. If GitHub blocks creation, wait for included usage or contact [GitHub Support](https://support.github.com/). Do not enable paid usage.
2. Check [your Codespaces](https://github.com/codespaces) for an existing **IEOSUIA-Security** workspace. Resume it if present. Otherwise [create one](https://codespaces.new/DbyProsper/IEOSUIA-Security) from **main**, using the repository configuration and the smallest two-core machine.
3. Wait for setup. In the editor's **Ports** panel, confirm **53400** (Security workspace) and **53402** (Client portal) are both **Private**. Keep them private. Open **53400** in a browser tab and bookmark it.
4. Select **Sign in with IEOSUIA Auth** and **Continue as Operations desk**. The client portal uses a separate browser origin and requires its own demo sign-in.

## Second computer and later visits

Sign in to GitHub using the same account, open [your Codespaces](https://github.com/codespaces) and resume the **same named workspace** if stopped. Use its bookmarked **53400** URL. No local server, database, or Git checkout is required. Creating a second Codespace would start a separate database.

To verify sharing, change the fictional report heading in **Company settings** as **Company owner · A**. Refresh the same company's settings on the other computer and compare the heading and history. Stop and resume the Codespace, sign in again and verify the same entry. Restore the original heading afterwards. Session cookies, device enrollment keys and unsent offline events stay with each browser.

## Storage and recovery

The first start provisions a fresh MariaDB database and random preview credentials under the ignored `.local/codespace/` directory. MariaDB uses a Unix socket and has no TCP port. The database and vault key must stay together. Never commit or share that directory. The preview uses the built-in Linda guides and simulated maps. No Windows database, Google keys or private Project Manager connections are imported.

Stop the workspace from [GitHub Codespaces](https://github.com/codespaces) when finished to conserve compute. Stopped storage still counts towards [included usage](https://docs.github.com/en/billing/concepts/product-billing/github-codespaces). Stops retain the workspace, but [deletion or automatic retention expiry](https://docs.github.com/en/codespaces/about-codespaces/understanding-the-codespace-lifecycle) removes its database and vault key. GitHub source control does not back up this data.

If the preview does not start, check the creation log and the private files `.local/codespace/install.log`, `db.log` and `web.log`. Run `bash .devcontainer/start.sh` inside the Codespace terminal to start an inactive preview. Preserve the directory on any initialization error. Never reset the keys to repair a missing database. See [private port forwarding](https://docs.github.com/en/codespaces/developing-in-a-codespace/forwarding-ports-in-your-codespace) for access troubleshooting.

## Verification on DELL, 24 December 2026

Codex implemented and tested the preview on Windows. All 553 script tests passed. The first MariaDB run expected a wrong-key rejection from an expired SEC-047 handset. It returned expired status with no rows. The integration test now checks that expired devices cannot upload and still checks wrong keys on active handsets. All 50 checks passed on the existing test database. The first isolated test copy lacked the feature flag source. After including the backend source, all 50 passed on a newly provisioned MariaDB 11.4.14 instance, including a second signed-in session reading the saved settings and receipt.

The launcher passed Bash syntax checks and the dependency lock passed an offline npm dry run. A local HTTP test simulated GitHub origins with two operations sessions and a portal session. Sign-in, shared settings, the portal link, separate logout and foreign-origin rejection passed. GitHub blocked Codespace creation under the included-usage limit. Linux startup, live forwarding, stop/resume and two-computer use remain unverified. Independent review and Project Manager acceptance remain pending.
