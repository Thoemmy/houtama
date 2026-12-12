# 20 — Build, Docker image and CI

**Files reviewed:** `docker/Dockerfile`, `docker/Base.Dockerfile`, `.dockerignore`, `compose.yaml`,
`package.json`, `extra/healthcheck.go`, `extra/close-incorrect-issue.js`, and all workflows in
`.github/workflows/` (`ci.yml`, `docker-release.yml`, `nightly-release.yml`,
`close-incorrect-issue.yml`, `json-yaml-validate.yml`).

Done well: the release and nightly workflows start from `permissions: {}` and grant only what
each job needs. Checkouts use `persist-credentials: false`. The release tag is validated before
use. Images are **signed keylessly with cosign and get SLSA provenance** (`actions/attest`),
which Kontama itself can verify (area 16). `.dockerignore` keeps `.env`, `data/`, `.git` and
`node_modules` out of the image. The compose example warns clearly about the stacks path.

---

## 20.1 The runtime image is built on someone else's mutable image — Medium (supply chain)

**Status: ✅ Fixed.** The base stage is built in this repository from `node:22-bookworm-slim` and `golang:1.27-bookworm`, both pinned by digest. It runs `apt-get upgrade`, installs Docker CLI and Compose from Docker's Debian repository, and updates the bundled npm to 11. Builds never take the base stage from the cache, Dependabot proposes new digests weekly, and the release check scans the built image with Trivy.

```dockerfile
FROM louislam/dockge:base AS build
FROM louislam/dockge:base AS release
```

Both stages use **Dockge's** base image, by a mutable tag, from another maintainer's Docker Hub
account. `docker/Base.Dockerfile` exists in this repo, but Kontama never builds it (the
`build:docker-base` script still pushes to `louislam/dockge:base`, which this project can't do).
So:
- Kontama's signed image (`cosign sign` + provenance) attests a build whose biggest layer
  (Node.js, Debian, Docker CLI, compose plugin, `tsx`) comes from an unsigned, unpinned upstream
  image. A compromise of that account or tag goes straight into every Kontama release, with a
  valid Kontama signature on top.
- Debian security updates, Node.js patch releases, Docker CLI and compose versions only arrive
  when the Dockge maintainer happens to rebuild. Kontama's own Trivy scan of itself will keep
  flagging OS packages that no Kontama release can fix.

**Fix:** build `Base.Dockerfile` in CI (or inline it into the Dockerfile), pin `node:22-bookworm-slim`
by digest, and let Renovate/Dependabot bump it. If an external base is kept, pin it by digest.

## 20.2 GitHub Actions are pinned by tag, while the release job can sign images — Medium (supply chain)

**Status: ✅ Fixed.** All actions are pinned to a commit SHA with the version as a comment (same major versions; `setup-node` and the issue workflow's `checkout` moved from v3 to v4). Dependabot proposes new SHAs weekly (`.github/dependabot.yml`). The issue workflow's token is limited to `contents: read` and `issues: write`. README and workflow comments now recommend the identity `^https://github.com/Thoemmy/kontama/\.github/workflows/docker-release\.yml@refs/tags/v.*`, checked against the v1.0.0 certificate. The rule example in the UI still uses the owner (`^https://github.com/<owner>/.*`), because it is meant for any image of that owner.

The release and nightly jobs hold `packages: write` and `id-token: write`, and use third-party
actions by **mutable tag**: `docker/setup-qemu-action@v3`, `docker/setup-buildx-action@v3`,
`docker/login-action@v3`, `docker/build-push-action@v6`, `sigstore/cosign-installer@v3`,
`actions/attest@v4` (plus `GrantBirki/json-yaml-validate@v2.6.1` elsewhere). A hijacked tag (as
in the 2025 `tj-actions/changed-files` incident) would run in a job that can push to
`ghcr.io/thoemmy/kontama` **and obtain a Sigstore certificate for this repository's workflow
identity**. The resulting image would pass exactly the trust rule the workflow comment
recommends:

> `ghcr.io/thoemmy/*` signed by `^https://github.com/Thoemmy/kontama/`

That rule is broad too: it accepts a signature from **any** workflow file on **any** branch of
the repo.

**Fix:** pin actions by commit SHA (with the version as a comment; Dependabot keeps them
current). Recommend a narrow identity in the docs and the UI example:
`^https://github.com/Thoemmy/kontama/\.github/workflows/docker-release\.yml@refs/tags/v`.

## 20.3 CI runs no tests, and installs differently from the release — Medium (quality)

**Status: ✅ Fixed.** CI installs with `npm ci` and a new job "UI tests" runs all e2e suites on every pull request and push to `master` (logs and screenshots attached on failure). `run.sh` also fails when the server warns about socket events missing from `permissions.ts`. Not done: separate unit tests; the e2e suites cover the listed functions through the UI and socket calls.

`ci.yml` runs lint, `tsc` and the frontend build. Neither the Playwright e2e suite
(`tests/e2e`) nor any unit tests run. The comment says "more things can be added later". For a
codebase whose security rests on hand-written checks (role gate in `permissions.ts`, path
validation, enforcement), regressions such as 5.1 or 17.1 would go unnoticed. CI also uses
`npm install` (which can change the lockfile and resolve different versions), while the release
uses `npm ci`. And `actions/setup-node@v3` still runs on the deprecated Node 16 action runtime.

**Fix:** run `npm ci` and the e2e suite (or at least a smoke subset) in CI. Add unit tests for
`permissions.ts` (every socket event must be listed), stack-name validation, `volumePath`,
`maskSecrets`, `patternMatches`/`ruleFor`, and the enforcement call sites.

## 20.4 The healthcheck reads `KONTAMA_HOST`, the server reads `KONTAMA_HOSTNAME` — Low (bug)

`extra/healthcheck.go` builds its URL from `KONTAMA_HOST` (default `127.0.0.1`), but the server
binds to `KONTAMA_HOSTNAME`. A user who binds Kontama to one interface
(`KONTAMA_HOSTNAME=192.168.1.5`) gets a container that Docker reports as **unhealthy
forever**: the check hits `127.0.0.1:5001`, where nothing listens. That can trigger restarts by
autoheal tools. Also:
- any HTTP status counts as healthy (a 500 or 502 page passes), only connection errors fail,
- `KONTAMA_HOSTNAME=::` would give the invalid URL `http://:::5001`.

**Fix:** read `KONTAMA_HOSTNAME` (and map `0.0.0.0`/`::` to loopback), bracket IPv6 addresses,
and check for a 2xx/3xx status.

## 20.5 The "close incorrect issue" workflow can't work, and uses default permissions — Low

`close-incorrect-issue.yml`:
- runs `node extra/close-incorrect-issue.js`, which imports `@actions/github`, without any
  `npm ci`, so the import fails and the job errors on every new issue. The `node-version: [16]`
  matrix is never used (there's no `setup-node` step),
- has **no `permissions:` block**, so it gets the repository's default token permissions
  (write-all on older repositories) for code taken from the default branch, while the other
  workflows deny everything by default,
- passes `secrets.GITHUB_TOKEN` as a command-line argument (masked in logs, but visible to
  other processes on the runner).

**Fix:** delete it (GitHub issue forms with `blank_issues_enabled: false` do this natively), or
add `permissions: { issues: write }`, an install step, and pass the token via `env:`.

## 20.6 The image runs as root and ships the whole repo, with a TypeScript runtime — Low/Info

- No `USER`: the app runs as root inside the container. With the Docker socket mounted, root
  vs non-root changes little on the host side, but it widens what an RCE in Node can do inside
  the container (write to the `/app` code, install tools).
- `COPY . .` copies everything not in `.dockerignore`: `.github/`, `extra/` (release scripts),
  `knip`/lint configs, docs folders (this `review/` folder too, unless it's excluded).
- Production runs `tsx ./backend/index.ts`, which transpiles TypeScript at every start. That is
  slower to start, `tsx` is a runtime dependency, and esbuild is in the production image.
- `golang:1.21.4` (end of life) builds the healthcheck binary. Image scanners will report the
  old Go standard library in `/app/extra/healthcheck`.

**Fix:** precompile the backend (`tsc`/esbuild) in the build stage, copy only `dist/`,
`frontend-dist/`, `node_modules` and needed assets, and add the docs folders to
`.dockerignore`. Bump Go to a supported version. Consider `USER node`, with group access to the
socket via `group_add`, as an option for users who want it.

## 20.7 Legacy release scripts contradict the release workflow — Low

`package.json` still has `release-final`/`build:docker`, which push `latest`, `1`, `beta`
**and** `nightly` all at once from a developer machine, and `build:docker-base`, which targets
Dockge's repository. Run by mistake, `release-final` moves `latest` to whatever is checked out
locally, unsigned and without provenance. That would undo the careful logic in
`docker-release.yml` ("never moves latest back").

**Fix:** remove these scripts, or make them build locally without `--push`.

## 20.8 Dependency notes — Info

- `bcryptjs ~2.4.3` silently ignores password bytes beyond 72. Long passphrases that differ only
  after 72 bytes produce the same hash. Reject or pre-hash passwords longer than 72 bytes.
- `@louislam/sqlite3` and `@homebridge/node-pty-prebuilt-multiarch` are forks that download
  **prebuilt native binaries** during install. They are part of the supply chain for both CI and
  the image. Keep them pinned exactly (the `~` ranges allow patch updates without review), and
  watch their maintenance status.
- `jwt-decode ~3.1.2` and other frontend libraries are a major version behind, which is fine,
  but worth a scheduled `npm audit` / Dependabot run in CI.
