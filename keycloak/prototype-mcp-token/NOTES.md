# PROTOTYPE: a Keycloak token that only works for MCP

Throwaway, first part of #2386. Don't merge; keep the branch as the source of the answer below.

**Question:** can Keycloak issue a token that only the MCP endpoint accepts, and can our server
exchange it for one Hasura accepts, with the person's own roles?

**Answer: yes.** ADR 0016 can stay as it is. 41 of 41 checks pass on the repo's own Keycloak 26.8.4
and Hasura 2.45.14, with the dev realm, metadata and seeds. They also pass with the deprecated
`token-exchange` preview removed, so only the supported exchange is needed.

## Run it

    docker compose up -d --build db_hasura keycloak hasura
    node keycloak/prototype-mcp-token/run.mjs      # about 10 seconds

`docker-compose.without-v1.yml` has the command for the second variant. The script creates clients
named `prototype-*` in the local realm and deletes them afterwards.

## The setup that works

| | Claude Code client | MCP server client |
|---|---|---|
| Type | public, PKCE S256, authorization code only | confidential, all login flows off |
| Token exchange | - | "Standard token exchange" on |
| Full scope allowed | **off** | off, plus scope mappings to all roles of `hasura` |
| Default scopes | `basic` only (not `roles`, `profile`, `email`) | `basic` only |
| Optional scopes | `offline_access` | none |
| Mappers | audience: the MCP server client | the three `x-hasura-*` mappers of `hasura` |
| Offline session idle | 30 days | - |

- The exchange request names no `audience`. The new token is built from the mappers of the client
  that asks, so the MCP server client needs the `x-hasura-*` mappers, not Claude Code's client.
- Hasura refuses the MCP token because it has no Hasura claims. Hasura's config stays unchanged.
  **Never add `x-hasura-*` mappers to an MCP client, or to a scope it can request:** they alone
  decide this.
- The exchange refuses ordinary EduHub tokens ("not within the token audience"), so it is also the
  check that a token was meant for MCP.

## What step 3 needs to know

1. **Remove `KC_FEATURES=token-exchange`** from both Dockerfiles. It turns on the deprecated V1. With
   it, the exchange works even when the client's switch is off, and Claude Code can exchange its
   token for itself (harmless here: no Hasura claims). Nothing in the repo uses V1. Check that no
   client outside the repo does.
2. **`offline_access` is required** for "logged in until unused for 30 days". Logging out of EduHub
   then does not disconnect Claude Code. An admin's "log out all sessions" does, and so does
   revoking the token. People need to be told, or given, a way to disconnect.
3. **Fixed callback port.** Keycloak refuses `http://localhost:<any port>/callback` unless that port
   is registered; only `127.0.0.1` may vary. The manual has to give `--client-id` and
   `--callback-port`.
4. **Advertise only `offline_access`** (and `openid`) as scopes in the OAuth metadata. Asking for any
   other scope makes the login fail with `invalid_scope`.
5. **The exchanged token expires with the MCP token**, and has no refresh token. Exchange on each
   request (about 10 ms locally); no cache needed.
6. Someone already signed in to EduHub is connected without any prompt. Consider "Consent required"
   on the client. Not tested.

## Not tested

- Staging and production. Their realm was set up by hand and may differ from the import file. The
  import has `hasura` as a public client; the ways round it were tried with that too, and refused.
- Claude Code and Claude web themselves. The script does the same login over HTTP; the endpoint has no
  OAuth metadata yet.
- 30 days passing. Keycloak reports 30 days left, and again 30 days after a refresh.
