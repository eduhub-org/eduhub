# Post-Quantum Cryptography: Inventory and To-dos

Status of EduHub's cryptography against quantum computers and AI-accelerated
cryptanalysis. It follows the BSI recommendation (late 2026):
**inventory → risk assessment → prioritise and start migrating**.

Last reviewed: 2026-12-04.

## Background

- A large quantum computer breaks **public-key crypto** (RSA, elliptic
  curves): TLS key exchange, certificates, JWT signatures.
  **Symmetric crypto and hashes** (AES-256, SHA-256, HMAC) stay safe.
- **Confidentiality is urgent.** Traffic recorded today can be decrypted
  once such a computer exists ("harvest now, decrypt later"). The fix is the
  hybrid key exchange `X25519MLKEM768` in TLS 1.3.
- **Authenticity can wait.** Forging a signature needs the quantum computer to
  exist first, so signatures can be replaced later. That replacement needs
  vendor support and takes time, so it is tracked below.

## Inventory

### Already quantum-safe (symmetric or hash-based)

| What | Where |
|---|---|
| NextAuth session cookie (JWE, AES-256-GCM, key derived from `NEXTAUTH_SECRET`) | `frontend-nx/apps/edu-hub/pages/api/auth/[...nextauth].ts` |
| Organisation and Ghost credentials (AES-256-GCM) | `frontend-nx/apps/edu-hub/helpers/organizationCredentialCrypto.ts`, `functions/callNodeFunction/lib/organizationCredential.js` |
| HMAC-SHA256 tokens and webhook checks | `helpers/impersonation.ts`, `lib/mcp/proposals.ts`, `lib/github/handlers.ts`, `functions/callNodeFunction/lib/guestRegistration.js`, Stripe webhook |
| API keys stored as SHA-256 hashes; shared secrets (Hasura admin secret, cloud-function secret) | `pages/api/widget/validate-api-key.ts`, `functions/apiProxy/participant_data_handler.py`, `functions/shared/security.js` |
| Password hashes (Keycloak, plus bcrypt hashes imported from StuJo), TOTP | Keycloak |
| Encryption at rest in Cloud SQL and Cloud Storage (AES-256) | Google-managed |

The only condition is that every secret above is a random value of at least
32 bytes.

### Vulnerable: confidentiality (harvest now, decrypt later)

| Connection | Controlled by | Post-quantum key exchange? |
|---|---|---|
| Browser ↔ Google load balancer (all public domains) | Google front end | ✅ Verified 2026-12-04 on every prod, staging and StuJo portal domain (TODO 1) |
| Browser ↔ Cloudflare (`stujo.net`) | Cloudflare | ✅ Verified 2026-12-04. The Worker's onward hop to the load balancer was not tested |
| Next.js server → Keycloak, Hasura, external APIs | `node:22-alpine` (Node 22.23.5, OpenSSL 3.5.9) | Client ✅: a default Node client offers `X25519MLKEM768` (tested against a local ML-KEM-only server). Server side ✅: Keycloak and Hasura sit behind the load balancer, which offers it (TODO 1) |
| Node Cloud Functions (`nodejs22`) → Hasura, Mailgun, Stripe, … | Google runtime | Very likely ✅ (same Node 22 line); not verified on the runtime image |
| Python Cloud Functions (`python311`) → Hasura, Zoom, … | Google runtime (Ubuntu 22.04, OpenSSL 3.0.2) | ❌ See TODO 3 |
| Hasura → cloud functions, Keycloak keys | Hasura (Haskell TLS stack) | ❓ Probably not; see TODO 5 |
| Hasura, Keycloak → Cloud SQL (private IP) | `01_secrets.tf`, `04_keycloak.tf` | Classical TLS, now required (see "Done") |

### Vulnerable: authenticity (fix before a quantum computer exists)

| What | Where | Who can change it |
|---|---|---|
| Keycloak access tokens (RS256), checked by Hasura and NextAuth | `keycloak/imports/edu-hub-realm.json`, `infrastructure/application/05_hasura.tf` | Needs ML-DSA in Keycloak, Hasura **and** NextAuth (TODO 4) |
| TLS certificates (Google-managed, RSA-2048) | `infrastructure/application/02_network.tf` | Google and the certificate authorities |
| Cloud Storage signed URLs (RSA, 5-minute expiry) | `functions/callNodeFunction/lib/cloud-storage.js` | Google |
| GitHub App JWT (RS256) | `lib/github/client.ts`, `functions/callNodeFunction/lib/github.js` | GitHub |

## Done

- Load balancer: `MODERN` SSL policy with TLS 1.2 minimum
  (`infrastructure/application/02_network.tf`). Before this, Google's
  `COMPATIBLE` default still accepted TLS 1.0 and 1.1. Merged, but not live
  yet: on 2026-12-04 prod and staging still completed TLS 1.0 and 1.1
  handshakes. Check after the apply (TODO 2).
- Database connections: `sslmode=require` for Hasura (`01_secrets.tf`) and
  Keycloak (`04_keycloak.tf`). Both drivers defaulted to `prefer`, which
  silently falls back to plaintext.

## TODO

### 1. ✅ Verify post-quantum TLS at the load balancer

Done on 2026-12-04 with OpenSSL 3.5.10. Every host below negotiated
`X25519MLKEM768`, both when it was the only group offered and with
OpenSSL's default groups:

- Prod: `edu`, `api-edu`, `keycloak`, `hasura`, `stujo`
- Staging: `edu-staging`, `stujo-staging`, `keycloak-staging`, `hasura-staging`
- StuJo portals: `stujo-cau`, `stujo-haw-kiel`, `stujo-flensburg` and their
  `-staging` versions
- `stujo.net` and `www.stujo.net` (served by Cloudflare)

All names except `stujo.net` are under `.opencampus.sh`. To re-check (local
OpenSSL older than 3.5 has no ML-KEM, so this uses a container):

```bash
docker run --rm alpine:3.22 sh -c 'apk add -q openssl; for h in edu.opencampus.sh api-edu.opencampus.sh keycloak.opencampus.sh hasura.opencampus.sh stujo.opencampus.sh stujo.net; do echo "== $h"; openssl s_client -connect "$h:443" -servername "$h" -groups X25519MLKEM768 </dev/null 2>&1 | grep -iE "negotiated|handshake failure"; done'
```

- Success: `Negotiated TLS1.3 group: X25519MLKEM768`.
- A handshake failure means the host no longer offers the hybrid group.
  EduHub cannot configure the key exchange; check the Cloud Load Balancing
  (or Cloudflare) release notes.
- Without Docker: open the site in Chrome, go to DevTools → Security, and
  look for `X25519MLKEM768` under *Connection*.

### 2. Roll out and check the TLS changes on staging

- After the apply, check that the load balancer rejects TLS 1.1. The command
  should print an `alert` line, not `New, TLSv1.x`:
  ```bash
  docker run --rm alpine:3.22 sh -c 'apk add -q openssl; openssl s_client -connect edu-staging.opencampus.sh:443 -servername edu-staging.opencampus.sh -tls1_1 -cipher "DEFAULT:@SECLEVEL=0" </dev/null 2>&1 | grep -E "^New,|alert"'
  ```
  Repeat for `edu.opencampus.sh` after the production apply.
- After the staging apply, confirm that Keycloak and Hasura start and can
  reach the database.
- Hasura reads `HASURA_GRAPHQL_DATABASE_URL` from Secret Manager (`latest`)
  only when a new revision starts, so **redeploy Hasura** on staging. If you
  don't, the change is not actually tested.
- Optional, later: set `ssl_mode = "ENCRYPTED_ONLY"` in the Cloud SQL
  `ip_configuration` (`03_databases.tf`) so that the server rejects plaintext.
  Only do this after confirming no other client connects without TLS.

### 3. Python Cloud Functions: no post-quantum TLS available

Even Google's newest Python runtime (`python314`, Ubuntu 24.04) links
OpenSSL 3.0.13, which has no ML-KEM, so a runtime upgrade doesn't help.
`functions/Dockerfile` is only used by docker-compose and does not affect
production.

- Re-check when Google ships a runtime on a newer base image (e.g. Ubuntu
  26.04). Check with:
  ```bash
  docker run --rm --entrypoint python3 us-central1-docker.pkg.dev/serverless-runtimes/<base>/runtimes/<runtime> -c "import ssl; print(ssl.OPENSSL_VERSION)"
  ```
- Alternative, only if the risk assessment changes: run the Python units as
  our own container on Cloud Run with an OpenSSL 3.5 base image
  (e.g. `python:3.11-slim-trixie`).

### 4. Post-quantum signatures for login tokens (ML-DSA)

Watch for ML-DSA JWT support in **Keycloak**, **Hasura** (`HASURA_GRAPHQL_JWT_SECRET`)
and **NextAuth/Auth.js**. Hasura already loads keys from Keycloak's JWKS URL,
so the switch is configuration once all three support it. Nothing to do
until then.

### 5. Ask Hasura about post-quantum TLS for outgoing requests

Hasura calls the cloud functions (actions, events) and fetches Keycloak's keys
over public HTTPS. Find out whether its TLS client supports `X25519MLKEM768`,
or when it will.

### 6. Keycloak password policy in production

The realm import file has `passwordPolicy: None`. Check in the production
Keycloak admin console (Realm settings → Authentication → Policies) that a
password policy (minimum length, etc.) is set. This is general hardening,
not a post-quantum item.

### 7. Keep dependencies current

The "post-AI" risk is mostly AI-accelerated vulnerability discovery, not
broken mathematics. Keep Keycloak, Hasura, Next.js and the function
dependencies patched promptly; Dependabot is already enabled.

### 8. Review this document

Re-run the inventory once a year, or when BSI, NIST or Google publish new
guidance. To find new crypto code, use:

```bash
grep -rnE "createHmac|createHash|createCipheriv|createSign|hashlib|hmac|jwt|RS256|getSignedUrl" \
  frontend-nx/apps functions scripts --include=*.ts --include=*.tsx --include=*.js --include=*.py \
  | grep -v node_modules
```
