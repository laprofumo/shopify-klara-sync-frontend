# TrueNAS migration — La Profumoteca Sync v2
 
Existing branded React/PWA interface and all sections are retained. The new
installation has both web frontend and backend on TrueNAS, under one HTTPS
origin. The existing Render and Netlify production deployments are untouched.
 
## Requirements
TrueNAS SCALE 24.10+ with Apps/Docker Compose, internet access to GitHub,
Docker Hub and Shopify. Choose a private dataset under the Apps pool; do
not use an SMB share for SQLite. No paid cloud service is needed. Run one
backend instance. Do not expose it directly to the internet.
 
## 1. Capture existing data before switching
The original Render service stores all daily summaries only in RAM. The
old API lists open days, not already "sent" days; therefore a complete
export of all historical states is impossible through that API. Export
recoverable open-day records (and known previously loaded dates) BEFORE
restarting or stopping Render. On a trusted machine with Node 24:
 
    node backend/scripts/export-legacy.mjs /secure/path/legacy.json [known-date ...]
 
The command reads the existing API, never writes to Klara. Treat the file as
confidential. Reading a date not previously loaded can recalculate it. Store
known sent statuses as unverifiable evidence, not confirmed bookings. Actual
Shopify data can be collected again with the required read_all_orders scope;
existing Klara transactions remain untouched.
 
## 2. Dataset and secrets
Create a dedicated dataset and subdirectories data and tls, using TrueNAS
Datasets. Give UID/GID 1000 write access to data (only to this app); ensure
TLS data is private. Copy compose.yaml and .env.example to a protected local
installation directory. Duplicate .env.example as .env, mode 600. Fill in the
actual dataset paths, TrueNAS LAN hostname/IP and BIND_IP (by default only
loopback), port (default 8443; avoid conflicts), actual Shopify domain and
token from the Render dashboard, and a new random CONNECTOR_ACCESS_TOKEN
(e.g. openssl rand -hex 32). Do not copy the KLARA_API_TOKEN; it is not needed.
No secret belongs in GitHub, browser source, build args or chat.
 
## 3. Install
From the directory with compose.yaml and .env, on a TrueNAS SCALE version
supporting Docker Compose:
 
    docker compose config --quiet
    docker compose build
    docker compose up -d
    docker compose ps
 
On the Apps > Discover > Install via YAML page, you can also install the
equivalent Compose YAML after substituting local settings. Use a protected
env_file for credentials or enter them in the private server configuration.
Remote Git build contexts require internet access. The backend is available
only to the frontend container; external traffic reaches Caddy over HTTPS.
 
## 4. HTTPS and first login
By default Caddy uses its own internal CA for the configured APP_HOST.
Download the *public root certificate*, not the key, from
tls/caddy/pki/authorities/local/root.crt (the path is relative to CADDY_DATA_PATH)
and only trust it on authorized client devices. For an existing reverse proxy
with trusted certificate, adapt the container routing and allowed origin to
its actual TLS configuration. Do not disable TLS verification. Open
https://APP_HOST:APP_PORT and log in using CONNECTOR_ACCESS_TOKEN. No credential
is saved in browser persistent storage.
 
## 5. Validate before switching production
- /health returns version 2. Unauthenticated /api/status returns 401.
- Run a known completed day; compare with Shopify, then enter verified Klara
  figures manually or using the CSV template. Review differences.
- Restart containers and verify that data, settings and audit remain.
- Confirm the Live-Modus schedule (02:15 Swiss time) and persistent import
  cursor. No actual bookings during phase 2–5.
- If importing legacy data, stop the new backend while the importer runs.
  Copy legacy.json temporarily into the private data dataset, then:
 
      docker compose stop backend
      docker compose run --rm --no-deps backend node scripts/import-legacy.mjs /data/legacy.json
      docker compose up -d
     
  Remove the temporary copy from the container path after securely retaining
  your original export. Migrated values are labelled for review.
- Once the TrueNAS instance is verified, disable the old simulated connector,
  then update bookmarks/PWA installation on client devices. Do not delete the
  old service until recoverable data and settings have been secured.
 
## 6. Backups
Configure periodic TrueNAS snapshots of the dedicated data and TLS datasets and
replicate backups separately if possible. For a consistent online SQLite backup:
 
    docker compose exec backend node scripts/backup.mjs
 
A restore requires stopping the backend first; restore the SQLite snapshot and
ensure no stale -wal/-shm files are carried over from the replaced DB.
 
## Limitations
Klara export CSV must contain the exact columns of the provided template;
native raw export mapping depends on the user's actual file format. Shopify
uses the existing read-only REST integration (version 2026-10); real API
credentials and scopes must be checked on TrueNAS. No refunds/settlement-date
accounting or Klara posting is enabled. The old interface's simulated send
functions are intentionally disabled to prevent false booking confirmations.
