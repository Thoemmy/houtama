# Code review: risks and bugs per stack / feature

Kontama's code is reviewed one area at a time. Each area has its own file
with findings, ranked by severity. An area is ticked once its code has
been read and its findings written down.

Severity:

- **High**: exploitable security issue, data loss, or a bug that breaks a
  main feature.
- **Medium**: security weakness that needs some precondition, or a bug
  that shows up in realistic use.
- **Low**: hardening, edge cases, maintainability.

## Areas

| # | Area | Main files | Findings | Status |
|---|------|------------|----------|--------|
| 1 | Core server, sockets and settings | `kontama-server.ts`, `socket-handler.ts`, `main-socket-handler.ts`, `settings.ts`, `database.ts`, `rate-limiter.ts`, `password-hash.ts`, `util-server.ts`, `env.ts` | [01-core-server.md](01-core-server.md) | ✅ Done |
| 2 | Users, roles, permissions and audit log | `users.ts`, `permissions.ts`, `user-socket-handler.ts`, `audit.ts`, `models/user.ts` | [02-users-permissions-audit.md](02-users-permissions-audit.md) | ✅ Done |
| 3 | Single sign-on (OIDC) | `oidc.ts`, `frontend/src/sso-handoff.ts` | [03-oidc-sso.md](03-oidc-sso.md) | ✅ Done |
| 4 | Multi-host agents | `agent-manager.ts`, `agent-socket-handler.ts`, `agent-proxy-socket-handler.ts`, `manage-agent-socket-handler.ts`, `common/agent-socket.ts` | [04-agents-multi-host.md](04-agents-multi-host.md) | ✅ Done |
| 5 | Stacks, compose editor and stack files | `stack.ts`, `stack-files.ts`, `docker-socket-handler.ts`, `files-socket-handler.ts`, `compose-hints.ts`, `common/compose-yaml.ts` | [05-stacks-editor-files.md](05-stacks-editor-files.md) | ✅ Done |
| 6 | Stack details, resources and logs | `stack-details.ts`, `container-health.ts`, `log.ts` | [06-stack-details-resources.md](06-stack-details-resources.md) | ✅ Done |
| 7 | Terminal and console | `terminal.ts`, `terminal-socket-handler.ts` | [07-terminal-console.md](07-terminal-console.md) | ✅ Done |
| 8 | Git sync | `git-sync.ts`, `git-socket-handler.ts` | [08-git-sync.md](08-git-sync.md) | ✅ Done |
| 9 | App templates | `templates.ts`, `template-socket-handler.ts` | [09-app-templates.md](09-app-templates.md) | ✅ Done |
| 10 | Images and image updates | `images.ts`, `image-updates.ts`, `update-compare.ts`, `image-socket-handler.ts` | [10-images-updates.md](10-images-updates.md) | ✅ Done |
| 11 | Registries | `registries.ts`, `registry-socket-handler.ts` | [11-registries.md](11-registries.md) | ✅ Done |
| 12 | Volumes, volume files and backups | `volumes.ts`, `volume-files.ts`, `volume-backups.ts`, `backup-transfer.ts`, `backup-overview.ts`, `volume-socket-handler.ts` | [12-volumes-backups.md](12-volumes-backups.md) | ✅ Done |
| 13 | Networks | `networks.ts`, `network-socket-handler.ts` | [13-networks.md](13-networks.md) | ✅ Done |
| 14 | Scheduled jobs | `jobs.ts`, `job-socket-handler.ts` | [14-scheduled-jobs.md](14-scheduled-jobs.md) | ✅ Done |
| 15 | Vulnerability scans, SBOM and threat data | `scans.ts`, `sbom.ts`, `threat-intel.ts`, `tool-container.ts`, `scan-socket-handler.ts` | [15-scans-sbom-threat-intel.md](15-scans-sbom-threat-intel.md) | ✅ Done |
| 16 | Image signatures (cosign) | `signatures.ts`, `signature-socket-handler.ts` | [16-signatures.md](16-signatures.md) | ✅ Done |
| 17 | Enforcement | `enforcement.ts`, `enforcement-socket-handler.ts` | [17-enforcement.md](17-enforcement.md) | ✅ Done |
| 18 | Dashboard, activity and host overview | `dashboard-socket-handler.ts`, `activity.ts`, `host-overview.ts`, `check-version.ts`, `mask.ts` | [18-dashboard-activity.md](18-dashboard-activity.md) | ✅ Done |
| 19 | Frontend (Vue app) | `frontend/src/**` | [19-frontend.md](19-frontend.md) | ✅ Done |
| 20 | Build, Docker image, CI and scripts | `docker/`, `.github/workflows/`, `compose.yaml`, `extra/`, `package.json` | [20-build-docker-ci.md](20-build-docker-ci.md) | ✅ Done |

All 20 areas are reviewed.

## Most important findings

Fix these first (details and suggested fixes are in the linked files):

1. ✅ **5.1 Path traversal through stack names, up to `rm -rf`.** Stack names are only validated on
   save. `getStack` (viewers) and `deleteStack`, start/stop and the other actions accept names like
   `..` or `nextcloud/data`, so `deleteStack` can delete folders outside the stacks folder.
   [05](05-stacks-editor-files.md)
2. ✅ **12.1 Interrupted or slow uploads replace files with a truncated copy.** After the 60 s helper
   timeout, or when the browser aborts, `cat` sees EOF and the partial file is moved over the
   original. [12](12-volumes-backups.md)
3. ✅ **8.1 / 17.1 "Sync & deploy" from Git skips enforcement.** Blocked images start without a
   check or a log entry. [08](08-git-sync.md), [17](17-enforcement.md)
4. ✅ **3.1 With OIDC, anyone who can sign in at the provider gets an account.** This includes Google
   and IdPs with self-registration. [03](03-oidc-sso.md)
5. ✅ **1.1 / 19.1 / 19.2 Sessions never end.** JWTs have no expiry, logout has no server handler
   (the socket stays signed in), and the token sits in `localStorage` by default.
   [01](01-core-server.md), [19](19-frontend.md)
6. **5.2 The editor role is effectively root on the host**, and viewers can read secrets (2.3,
   7.1, 12.4). Role descriptions should say so. [05](05-stacks-editor-files.md), [02](02-users-permissions-audit.md)
7. ✅ **16.2 Unanchored signature identity regexes** (`alice@gmail.com` also matches
   `malice@gmail.com`), and **16.1 registry passwords on cosign's command line**. [16](16-signatures.md)
8. ✅ **14.1 Backup retention deletes backups of other jobs**, and **12.3 "remove unused volumes"
   deletes named data volumes of stacks that are down**. [14](14-scheduled-jobs.md), [12](12-volumes-backups.md)
9. ✅ **20.1 / 20.2 Supply chain.** The image is built on Dockge's mutable base image, and the jobs
   that sign releases use actions pinned by tag. [20](20-build-docker-ci.md)

A recurring bug pattern is worth one shared fix: "`docker inspect` of all containers fails if one
container disappears in between" (6.1, 10.2, 12, 13.3). Another is "images are read from the
compose file without `global.env`/override files" (5.4, 10.3, 14.8, 17.3).

## Fix log

Findings fixed after the review, one commit each. The finding itself is marked **Status: ✅ Fixed** in its file.

| Finding | Fix |
|---|---|
| [5.1](05-stacks-editor-files.md) Stack names are not validated outside `save` | Every stack action now goes through `Stack.getStack`, which accepts only a plain folder name (`^[a-z0-9_-]+$`) and answers "Stack not found" otherwise; `delete()` also checks that the folder is directly inside the stacks folder before `rm`. Tested in the e2e suite `review` (getStack/deleteStack/startStack with `..`, `../decoy`, `nextcloud/data`, `""`, …). |
| [12.1](12-volumes-backups.md) An interrupted or slow file upload replaces the file with a truncated copy | The upload route now requires `Content-Length` and passes it to the helper, which compares it with the bytes received and only then moves the file into place; otherwise the part file is removed and the answer is "The upload broke off; nothing was changed". A request that is aborted or fails stops the helper at once (before, it waited for the 60 s timeout). The timeout of an upload starts again whenever bytes arrive, so slow uploads of large files are no longer cut off. Tested in the e2e suite `review`. |
| [8.1](08-git-sync.md) "Sync and deploy" bypasses enforcement | `gitSyncStack` with deploy now calls `enforceStack(…, "git_deploy", { socket, force })` before `deploy()`, like every other deploy path, and takes the same `{ force }` option. A blocked image is logged as `enforce_blocked` and nothing starts; the stack page shows the enforcement dialog for "Sync & deploy" as for a deploy. Tested in the e2e suite `review` (Git stack with an image on the KEV list: blocked, logged, override logged, sync without deploy unchanged). |
| [17.1](17-enforcement.md) "Sync & deploy" from Git skips enforcement entirely | Same fix as [8.1](08-git-sync.md): `gitSyncStack` with deploy now calls `enforceStack(…, "git_deploy", { socket, force })` before `deploy()`, like every other deploy path, and takes the same `{ force }` option. A blocked image is logged as `enforce_blocked` and nothing starts; the stack page shows the enforcement dialog for "Sync & deploy" as for a deploy. Tested in the e2e suite `review` (Git stack with an image on the KEV list: blocked, logged, override logged, sync without deploy unchanged). |
| [17.2](17-enforcement.md) Every editor can "deploy anyway" | Admins only, as the README says. The permission check on the main host (before any handler, so also for remote hosts) treats every action sent with `{ force: true }` as the admin-only "deployAnyway": an editor gets "permission denied", logged in the audit log. Editors still see the enforcement dialog with the reasons, without the "… anyway" button and with the note "Only an admin can go ahead anyway." Tested in the e2e suite `review`. |
| [1.1](01-core-server.md) Session tokens (JWT) never expire | Tokens carry an expiry and a session id (`backend/sessions.ts`). 24 h without “Remember me”, 30 days with it, both set under Settings → Security → Sessions; an open tab renews its token (`renewToken`). Old tokens without expiry are refused (everyone signs in once after the update). Logging out revokes the session id (`session_revoked` table). e2e: `review.js`. |
| [3.4](03-oidc-sso.md) SSO session tokens never expire and survive removal at the provider | SSO sign-ins get the same expiring session token (with the login page's “Remember me”, passed as `/api/oidc/login?remember=`); after it expires the user goes through the provider again. e2e: `oidc.js`, `review.js`. |
| [19.1](19-frontend.md) "Log out" doesn't end the session, and non-admins get a "permission denied" | New public `logout` handler: revokes the session, disconnects the socket and every other tab using the same session (`sessionEnded`), and writes a `logout` audit entry instead of `permission_denied`. The UI reloads to the sign-in page. e2e: `review.js`. |
| [19.2](19-frontend.md) The never-expiring token is kept in `localStorage` by default | Partly: the token in `localStorage` now expires (30 days by default, adjustable down to 7) and is revoked on logout. An HttpOnly cookie was not done. |
| [1.14](01-core-server.md) `changePassword` leaves the current browser with a dead token | `changePassword` returns a fresh token for the same session. It also failed outright before (`user.resetPassword is not a function`: `doubleCheckPassword` returns a plain bean); it now uses `User.resetPassword`. e2e: `review.js`. |
| [3.1](03-oidc-sso.md) Anyone who can sign in at the provider gets an account | New setting “Allowed domains” in the single sign-on card (`oidcAllowedDomains`). With a list, an account is only made when the domain of the e-mail (not if the provider marks it `email_verified: false`) or of the username claim is listed; otherwise the sign-in is refused (“Your account's domain isn't allowed here”) and logged as `sso_login_failed`. An empty list means everyone, and the card then warns that anyone who can sign in at the provider gets an account with the default role. Existing accounts are not affected. e2e: `oidc.js`. |
| [2.2](02-users-permissions-audit.md) `reset-password` resets the first row, not an admin | `npm run reset-password` now asks for the username (it lists the local admins and offers the first one as default), or takes `--username <name>`. It refuses accounts from single sign-on, turns a turned-off account on again, and refuses passwords that are too weak, as the settings page does. Checked by hand against a copy of the test database (default admin, weak password refused, unknown name refused). |
| [16.2](16-signatures.md) Identity regexes are unanchored, so "contains" is enough | Kontama now anchors the pattern itself: cosign gets `^(?:pattern)$` (`wholeIdentity` in `backend/signatures.ts`), so it has to match the whole certificate identity; a rule that allows anything after a prefix ends in `.*`. A migration adds `.*` to saved patterns that started with `^` and had no end, so they keep meaning “starts with”; patterns without `^` now match exactly (fail closed). The dialog's example and hint say so. e2e: `signatures.js` (`github.com/nginx/` and `^https://github.com/nginx/` no longer accept the nginx workflow; `…/.*` does). |
| [14.1](14-scheduled-jobs.md) Backup retention deletes backups made by *other* jobs | Confirmed in the code. Backups now record the job that made them (`job` in the backup's JSON), and a job's retention counts only its own scheduled backups; backups from before the change (no job recorded) count for every job, as before. The backup overview ranks retention per job too. e2e: `jobs.js` (daily keep 1 and weekly keep 3 on the same volume: the daily job no longer removes the weekly backups). |
| [12.3](12-volumes-backups.md) "Remove unused volumes" deletes named data volumes of stacks that are down | Confirmed in the code. “Remove unused” now only takes anonymous volumes and leftovers of compose projects whose folder is gone from the stacks folder (`prunable` in `backend/volumes.ts`). Named volumes of stacks that are down stay, and the dialog says how many are kept; they can still be removed one by one or by choosing them. e2e: `voldetail.js`. |
| [20.2](20-build-docker-ci.md) GitHub Actions are pinned by tag, while the release job can sign images | All actions are pinned to a commit SHA with the version as a comment (same major versions; `setup-node` and the issue workflow's `checkout` moved from v3 to v4). Dependabot proposes new SHAs weekly (`.github/dependabot.yml`). The issue workflow's token is limited to `contents: read` and `issues: write`. README and workflow comments now recommend the identity `^https://github.com/Thoemmy/kontama/\.github/workflows/docker-release\.yml@refs/tags/v.*`, checked against the v1.0.0 certificate. The rule example in the UI still uses the owner (`^https://github.com/<owner>/.*`), because it is meant for any image of that owner. |
| [20.3](20-build-docker-ci.md) CI runs no tests, and installs differently from the release | CI installs with `npm ci` and a new job "UI tests" runs all e2e suites on every pull request and push to `master` (logs and screenshots attached on failure). `run.sh` also fails when the server warns about socket events missing from `permissions.ts`. Not done: separate unit tests; the e2e suites cover the listed functions through the UI and socket calls. |
| [20.1](20-build-docker-ci.md) The runtime image is built on someone else's mutable image | The base stage is built in this repository from `node:22-bookworm-slim` and `golang:1.27-bookworm`, both pinned by digest. It runs `apt-get upgrade`, installs Docker CLI and Compose from Docker's Debian repository, and updates the bundled npm to 11. Builds never take the base stage from the cache, Dependabot proposes new digests weekly, and the release check scans the built image with Trivy. |
| [19.4](19-frontend.md) No Content-Security-Policy as a safety net | The server sends a Content-Security-Policy with every response: scripts only from Kontama itself (no inline scripts, no eval), inline styles allowed (CodeMirror, xterm.js and Font Awesome add them at run time), images from Kontama, `data:` and `https:` (template logos), the socket only to the same origin, `object-src 'none'`, `base-uri`/`form-action 'self'`. Framing is forbidden (`frame-ancestors 'none'` and `X-Frame-Options: DENY`); `KONTAMA_FRAME_ANCESTORS` allows dashboards. Also `X-Content-Type-Options: nosniff` and `Referrer-Policy: same-origin`. Browsers report blocks to `/api/csp-report`, logged once each; the UI test run fails on any. The logo in the sidebar and setup page was an `<object>` and is an `<img>` now. |
