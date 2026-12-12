<div align="center" width="100%">
    <img src="./frontend/public/icon.svg" width="128" alt="" />
</div>

# Kontama

A self-hosted manager for Docker `compose.yaml` stacks: easy to use, reactive and file based.

Kontama started as a fork of [Dockge](https://github.com/louislam/dockge) by Louis Lam and has grown its own look and features since.

## ⭐ Features

**Stacks**
- 🧑‍💼 **Stacks:** create, edit, start, stop, restart, update and delete `compose.yaml` stacks. A dashboard shows every host and stack at a glance, with container health: unhealthy containers, containers that keep restarting and containers close to their memory limit.
- ⌨️ **Editor:** YAML with an inspector beside it, a diff before you save, hints on common compose mistakes (floating `latest` tags, no restart policy, no memory limit, ports open on all addresses, …), and output from deploys in a drawer.
- 📜 **Logs:** filter, choose services and see each in its own colour.
- 📈 **Resources:** uptime and restarts per container. CPU and memory charts for the last hour, 24 hours or 7 days.
- 🔀 **Git sync:** load stacks from a Git repository and see when they drift from it. Auto-deploy new commits if you want.
- 🧩 **App templates:** start a stack from a Portainer or Arcane template catalog.

**Images, storage and networks**
- 🖼️ **Images:** see what each image is used by, its layers and packages, and whether a newer version exists, including newer version tags. Before an update, see what it fixes and how much it downloads. Pin a floating tag like `latest` to its version.
- 🔑 **Registries:** log in to private registries per host.
- 💾 **Volumes:** browse and edit the files in a volume. Back volumes up, restore them, and download or upload backups. A backup overview lists the backups of every host and can test-restore them.
- 🌐 **Networks:** list, create, remove and prune networks.
- ⏰ **Scheduled jobs:** volume backups that keep the last N, cleanup of unused images (with pinned images that always stay), and updates with a backup first.

**Security**
- 🛡️ **Vulnerability scans** with [Trivy](https://trivy.dev), run as a separate container: on demand, after a pull or on a schedule. A security page lists every CVE across hosts, ranked with the CISA KEV list and EPSS scores.
- 📦 **SBOM:** the packages in every image, searchable across hosts, and downloadable as CycloneDX or SPDX.
- ✍️ **Signatures:** check images with [cosign](https://github.com/sigstore/cosign) against your trust rules (keyless or with a public key), including SLSA build provenance.
- 🚦 **Enforcement:** if you want, block a deploy or pull per host when a trust rule fails or an image has critical CVEs that are known to be exploited. An admin can deploy anyway, and it is logged.
- 👥 **Users and roles:** admin, editor and viewer. Single sign-on with OpenID Connect (Entra ID, Keycloak, Authentik, Google, …).
- 📋 **Logs area:** an activity log, an audit log of who did what, and the server log, with filters and CSV export.

**Everywhere**
- 🕷️ **Several hosts:** manage stacks on several Docker hosts from one interface.
- ⌘ **Command palette** and a layout made for phones. In English and German.
- 📙 **File based:** your compose files stay on your drive as usual. `docker compose` works on them as before.

## 🔧 How to Install

Requirements:
- [Docker](https://docs.docker.com/engine/install/) 20+ / Podman
- (Podman only) podman-docker (Debian: `apt install podman-docker`)
- A Linux distribution that runs Docker or Podman (Debian/Raspbian Bullseye or newer)
- Arch: armv7, arm64, amd64 (a.k.a x86_64)

Default stacks directory: `/opt/stacks`. Default port: 5001.

```bash
# Create the directories for your stacks and for Kontama itself
mkdir -p /opt/stacks /opt/kontama
cd /opt/kontama

# Download the compose.yaml
curl https://raw.githubusercontent.com/Thoemmy/kontama/master/compose.yaml --output compose.yaml

# Start the server
docker compose up -d
```

Kontama is now running on http://localhost:5001

### compose.yaml

To keep your stacks in another directory, change `KONTAMA_STACKS_DIR` and the stacks volume.

```yaml
services:
  kontama:
    image: ghcr.io/thoemmy/kontama:1
    restart: unless-stopped
    ports:
      # Host Port:Container Port
      - 5001:5001
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock
      - ./data:/app/data

      # Private registries: log in under Settings → Registries; the logins are kept in ./data/docker.
      # To use the logins of the host instead, share its auth file with Kontama:
      # - /root/.docker/:/root/.docker

      # Stacks Directory
      # Your stacks directory in the host (The paths inside container must be the same as the host)
      # ⚠️ If you did it wrong, your data could end up be written into a wrong path.
      # ✔️ CORRECT EXAMPLE: - /my-stacks:/my-stacks (Both paths match)
      # ❌ WRONG EXAMPLE: - /docker:/my-stacks (Both paths do not match)
      - /opt/stacks:/opt/stacks
    environment:
      # Tell Kontama where your stacks directory is
      - KONTAMA_STACKS_DIR=/opt/stacks
      # Both PUID and PGID must be set for it to do anything
      # - PUID=1000 # Set the stack file/dir ownership to this user
      # - PGID=1000 # Set the stack file/dir ownership to this group
```

### Settings

| Variable | Default | |
|---|---|---|
| `KONTAMA_STACKS_DIR` | `/opt/stacks` | Where your stacks live |
| `KONTAMA_PORT` | `5001` | Port to listen on |
| `KONTAMA_HOSTNAME` | all | Address to listen on |
| `KONTAMA_DATA_DIR` | `./data/` | Database, backups and settings |
| `KONTAMA_ENABLE_CONSOLE` | `false` | Allow the console in the web UI |
| `KONTAMA_SSL_KEY`, `KONTAMA_SSL_CERT`, `KONTAMA_SSL_KEY_PASSPHRASE` | | Serve HTTPS |
| `NODE_EXTRA_CA_CERTS` | | PEM file with extra root certificates to trust, also given to Trivy and cosign |
| `KONTAMA_FRAME_ANCESTORS` | none | Pages that may show Kontama in a frame, see below |

### Showing Kontama in a dashboard

Kontama sends a Content-Security-Policy that forbids showing it in a frame of another page, so no other site can lay Kontama under its own buttons (clickjacking). To embed it in a dashboard such as Homarr, Organizr or Home Assistant, list the dashboard's address, separated by spaces:

```yaml
    environment:
      - KONTAMA_FRAME_ANCESTORS=https://dash.example.com
```

Origins (`https://dash.example.com`, `http://192.168.1.10:7575`), host patterns (`*.example.com`) and `'self'` are accepted. An invalid value is logged, and framing stays forbidden. If your reverse proxy adds a Content-Security-Policy of its own, the browser applies both, so the stricter one wins.

### Behind a proxy that inspects HTTPS

Company networks often re-sign HTTPS traffic with their own root certificate. Kontama then can't check signatures or load threat data (`SELF_SIGNED_CERT_IN_CHAIN`), and Trivy can't download its database (`x509: certificate signed by unknown authority`). Give Kontama the company's root certificate:

```yaml
services:
  kontama:
    environment:
      - NODE_EXTRA_CA_CERTS=/certs/company-root.pem
    volumes:
      - ./certs/company-root.pem:/certs/company-root.pem:ro
```

Kontama trusts it for its own requests and copies it, together with the usual certificates, into the Trivy and cosign containers it starts. Settings → Vulnerability scans shows whether it was loaded. If Trivy can't reach `mirror.gcr.io` at all, set a mirror or a proxy cache in your registry for its databases there.

### Single sign-on

Settings → Security → Single sign-on (OIDC) connects Kontama to an OpenID Connect provider such as Keycloak, Authentik, Entra ID or Google. At the provider, create a confidential (or public, PKCE-only) client for the authorization code flow and register the redirect URI the card shows: the address you open Kontama at, followed by `/api/oidc/callback`. Enter the issuer, client ID and secret in the card, and test the connection. For Entra ID the issuer is `https://login.microsoftonline.com/<tenant ID>/v2.0`; the address of the "OpenID Connect metadata document" works as well.

A person who signs in for the first time gets an account with the role you choose in the card; an admin can change it under Settings → Users. Accounts are linked by the provider's subject, not by name; if the name is taken by a local account, `-sso` is added. Passwords and a second factor are managed at the provider. Local accounts keep signing in with their password: the first admin, and the accounts remote hosts use to connect.

With a public provider such as Google, anyone with an account there could sign in. Under "Allowed domains", list your domains (e.g. `example.com`): a first sign-in then gets an account only if the e-mail address or username is at one of them. Accounts that already exist are not affected.

### Users and roles

The account made at setup is an admin. Under Settings → Users an admin adds more accounts and gives each a role:

| Role | Can |
|---|---|
| Viewer | See everything; change nothing, no console |
| Editor | Also start, stop, edit and deploy stacks, and manage images, networks, volumes and backups |
| Admin | Everything, including users, hosts and settings |

Remote hosts connect with a local account; give that account the role it needs there.

A sign-in lasts 24 hours, or 30 days with "Remember me"; an open tab renews it while it is used. Settings → Security → Sessions changes both. Logging out ends the session on the server too.

### Network access

Besides your registries, Kontama reaches these addresses. A firewall or a proxy that inspects HTTPS must let them through:

| For | Address |
|---|---|
| Kontama's own update check (can be turned off in Settings) | `api.github.com` |
| Trivy and its databases | `mirror.gcr.io` (or your mirror, see Settings → Vulnerability scans) |
| Signature checks with cosign | `tuf-repo-cdn.sigstore.dev`, and `rekor.sigstore.dev` for keyless signatures |
| Threat data for the security page | `www.cisa.gov` (KEV), `api.first.org` (EPSS) |
| App templates | `raw.githubusercontent.com`, or the catalog address you choose |
| Single sign-on | your identity provider |

Scans, signature checks and threat data are off until you turn them on.

### Verify the Kontama image

Every release image is signed with cosign (keyless, from GitHub Actions) and carries SLSA build provenance:

```bash
cosign verify ghcr.io/thoemmy/kontama:1 \
  --certificate-identity-regexp '^https://github.com/Thoemmy/kontama/\.github/workflows/docker-release\.yml@refs/tags/v.*' \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com
```

This identity only accepts images signed by the release workflow for a version tag, not by any other workflow or branch. `nightly` images are signed by `.github/workflows/nightly-release.yml@refs/heads/master` instead.

In Kontama, a trust rule for `ghcr.io/thoemmy/*` with the same identity and issuer shows it as verified. Kontama's identity patterns must match the whole identity, so keep the `.*` at the end.

## Coming from Dockge

Kontama started as a fork of Dockge:

1. Stop the old container.
2. In the `data` folder, rename the database to `kontama.db`: `dockge.db`, and its `-wal` and `-shm` files if there are any.
3. In your `compose.yaml`, change the image to `ghcr.io/thoemmy/kontama:1` and rename the environment variables from `DOCKGE_*` to `KONTAMA_*`.
4. Start it again. Settings, backups and stacks stay where they are.

Links saved under `x-dockge` in your compose files keep showing.

## How to Update

```bash
cd /opt/kontama
docker compose pull && docker compose up -d
```

Image tags on `ghcr.io/thoemmy/kontama`:

| Tag | |
|---|---|
| `1` | The latest 1.x release (recommended) |
| `latest` | The latest release |
| `1.0.0` | Exactly this version |
| `beta` | The newest pre-release |
| `nightly` | Built from every change to `master`; for testing |

Kontama shows in the web UI when a new release is out.

## 🗣️ Community and Contribution

- Bug reports: https://github.com/Thoemmy/kontama/issues
- Questions and ideas: https://github.com/Thoemmy/kontama/discussions
- Translations: Kontama is in English and German; for another language, see the [translation guide](./frontend/src/lang/README.md)
- Pull requests: please read the [guide](./CONTRIBUTING.md) first

## FAQ

#### Can I manage existing stacks?

Yes. Move your compose file into the stacks directory:

1. Stop your stack
2. Move your compose file into `/opt/stacks/<stackName>/compose.yaml`
3. In Kontama, choose "Scan Stacks Folder" in the menu
4. Your stack now shows in the list

#### I forgot my password

Run the reset tool inside the container. It lists the local admins and asks which account to reset:

```bash
docker compose exec kontama npm run reset-password
```

Add `-- --username <name>` to name the account directly. The tool turns a turned-off account on again; accounts from single sign-on have no password here.

#### Can I install both Kontama and Portainer?

Yes, you can.

## Credits

Kontama is based on [Dockge](https://github.com/louislam/dockge) by Louis Lam, released under the [MIT License](./LICENSE). It is built on [Compose V2](https://docs.docker.com/compose/migrate/).
