## Quick start (Docker)

Run `./setup.sh` (Windows: double-click `setup.bat`). It pulls or builds the image, creates `.env` with a
generated admin password on first run, starts the server and opens http://localhost:8080.

# Deploying Kagaz PDF

## Docker (recommended, works online and offline)

```bash
cp .env.example .env          # set KAGAZ_AUTH_ADMIN_PASSWORD, add AI keys when you have them
./scripts/build-docker.sh     # builds kagaz-pdf-base:local then kagaz-pdf:local (first run is slow)
docker compose up -d          # http://localhost:8080  (login page, then the tools)
```

Data (users, audit log, settings) is in the `kagaz-data` volume at `/configs`. Back it up.

Fixes and new tools ship inside the image. A server started from an older image keeps running the old
code until you pull the new source and rebuild:

```bash
git pull
./scripts/build-docker.sh
docker compose up -d          # recreates the container; the kagaz-data volume is kept
```

Put a TLS reverse proxy (Caddy, nginx, Traefik) in front for internet use; the session cookie and
SSO callback should be served over HTTPS. Set `KAGAZ_AUTH_PUBLIC_URL` to that public address.

## Two sites: users and administrators

One server, two separate sites that share accounts and data:

| Site | Default address | Who | What |
|---|---|---|---|
| User site | `http://localhost:8080` | everyone | Sign in or create an account, then every PDF tool |
| Administrator site | `http://localhost:8081` | administrators only | Live dashboard, users, tools, audit log, and every user feature |

- Nobody uses anything without signing in. With `KAGAZ_AUTH_SIGNUP_ENABLED=true` (the Docker default) anyone can
  create a plain user account on the user site; accounts are never made administrators that way.
- The user site answers 404 for every administrator address. The administrator site refuses non-administrators.
- The administrator site is published to this computer only. To reach it from other devices run
  `./setup-admin.sh --network` (Windows: `setup-admin.ps1 -Network`) and keep it behind a firewall or VPN, or put it on
  its own hostname behind your reverse proxy with access limits.
- Without Docker set `kagaz.admin-port=8081` (or `KAGAZ_ADMIN_PORT`) to get the same split; leave it unset for a single site.

### Sign-in options

1. Username and password (with account creation on the user site).
2. Single sign-on through any OpenID Connect provider (Google, Microsoft, Okta, Keycloak, Auth0 ...); set the
   `KAGAZ_AUTH_OIDC_*` values in `.env`. The button appears on the sign-in page.
3. API keys for scripts.

### Apps, all of which require sign-in

| | User | Administrator |
|---|---|---|
| Website | user site | administrator site |
| Windows / Mac / Linux | `KagazPDF-<version>-<os>` | `KagazPDFAdmin-<version>-<os>` |
| Android | `KagazPDF-android.apk` | `KagazPDFAdmin-android.apk` |
| Setup | `setup.sh` / `setup.bat` | `setup-admin.sh` / `setup-admin.bat` |

The desktop apps can run their own server on the computer or connect to a hosted one (menu Account / Server), so the same
credentials work on every device. Everything also works offline: the server, the desktop apps and the Android apps only
need a network path to the server you chose, which can be this computer or your own LAN.

### Android apps without the address prompt

The phone apps need a server, so on first start they ask for its address. To ship apps that skip that step, set two
repository variables before publishing a release (Settings, Secrets and variables, Actions, Variables):
`KAGAZ_DEFAULT_SERVER` (user site, e.g. `https://pdf.example.com`) and `KAGAZ_ADMIN_DEFAULT_SERVER` (administrator
site). They must be https unless they point at a private network. People can still change the server from the app menu,
and a link such as `kagazpdf://connect?server=https://pdf.example.com` pre-fills the address.

## Without Docker

Needs JDK 25: `./gradlew bootJar -PbuildWithFrontend=true`, then
`SECURITY_ENABLELOGIN=true java -jar app/core/build/libs/<boot jar>`. Install Tesseract
(and Ghostscript, QPDF, LibreOffice for the tools that use them) on the host.

## Modes

| Mode | How |
|---|---|
| Local, single user | Leave login off (`SECURITY_ENABLELOGIN=false`) and bind to localhost. |
| Online / team | Login on, HTTPS proxy in front, optional SSO. |
| Offline | Same image, no internet needed. For the AI assistant set `KAGAZ_OFFLINE=true` and use `ollama` (see the `local-ai` profile in `docker-compose.yml`). |
| Desktop | `desktop/` (Electron) runs the server on a private local port. |

## AI assistant keys

Nothing breaks without a key: `/ai.html` shows "Not ready yet: Add your API key" until you set
`KAGAZ_AI_PROVIDER` and `KAGAZ_AI_API_KEY` (see `.env.example` for every provider and option) and restart.
Test a real key with `scripts/check-ai.sh`.

## Checks

`scripts/verify-build.sh` (frontend + backend), `scripts/smoke-test.sh` (a running server),
`scripts/smoke-sso.sh`, `scripts/smoke-ai.sh`; GitHub Actions runs all of them on every push.
