# Infrastructure

- `bootstrap/`: [`bootstrap.sh`](bootstrap/bootstrap.sh) sets up a new Google Cloud
  project (project, APIs, the `terraform` and `github` service accounts, Docker registry,
  main bucket, and per ADR 0013 the state bucket and its KMS key, Workload
  Identity Federation for CI and the secrets Terraform reads) before the first
  Terraform run. No Terraform creates the project; why:
  [ADR 0009](../docs/adr/0009-bootstrap-gcp-projects-by-script.md). Steps around it:
  [bootstrap/README.md](bootstrap/README.md).
- `application/`: everything else, applied by CI with OpenTofu, one state per
  environment ([ADR 0013](../docs/adr/0013-leave-hcp-terraform.md)). A new Google API is
  enabled here with `google_project_service` and `disable_on_destroy = false`, not in the
  bootstrap script.

Contents:

- [How a deployment runs](#how-a-deployment-runs)
- [Deployment settings](#deployment-settings)
- [Secrets](#secrets)
  - [Setting and rotating a secret](#setting-and-rotating-a-secret)
  - [Rolling out a new revision](#rolling-out-a-new-revision)
  - [Cloud SQL passwords](#cloud-sql-passwords)
  - [Switching an optional feature on](#switching-an-optional-feature-on)
- [The state and its key](#the-state-and-its-key)
- [Assistant](#assistant-provider-and-zero-retention-adr-0005-adr-0008)

A new environment is set up in a fixed order:
[bootstrap/README.md](bootstrap/README.md#first-deployment-of-a-new-environment).

The commands below use these placeholders; set them once per shell:

```bash
P='<project-id>'; R='<region>'
```

# How a deployment runs

A push to `staging` or `production` runs that branch's workflow
(`.github/workflows/build-staging-infrastructure.yml`,
`build-production-infrastructure.yml`); a pull request into the branch from `develop`,
`staging` or `production` runs the same workflow up to the plan. A pull request from any
other branch gets no plan: it runs its own version of the workflow, so the sign-in refuses
it ([bootstrap/README.md](bootstrap/README.md#what-it-sets-up)). Applies run one at a
time; plans don't take the state lock. The deploy job

1. signs in as `terraform@<project-id>` through Workload Identity Federation (no key);
2. reads the `cloudflare-api-token` secret into `CLOUDFLARE_API_TOKEN` and the
   `terraform-tfvars` secret into a var file;
3. runs `tofu init` (state bucket from the GitHub variable `TF_STATE_BUCKET`), `fmt -check`,
   `validate`, then `plan` (pull request) or `apply` (push) in `application/`.

The state is encrypted on the runner with the environment's Cloud KMS key before it is
written to the bucket.

There is no manual trigger. To apply again without a code change (after a new
`terraform-tfvars` version or a new Cloud SQL password), re-run the branch's last push run:

```bash
REPO='<owner>/<repo>'; WF=build-staging-infrastructure.yml; BRANCH=staging; gh run rerun "$(gh run list --repo "$REPO" --workflow "$WF" --branch "$BRANCH" --event push --status completed --limit 1 --json databaseId --jq '.[0].databaseId')" --repo "$REPO"
```

For production use `build-production-infrastructure.yml` and `production`. The re-run uses
that run's commit, which is the branch tip as long as nothing was pushed since. GitHub
refuses to re-run a run older than 30 days; then the next push applies.

# Deployment settings

Every variable of the root is documented in
[`application/example.tfvars`](application/example.tfvars). The settings of a deployment are
not in the repository: they are the latest version of the `terraform-tfvars` secret in the
environment's project. No secret value belongs in them.

To change a setting, download the current version, edit it, and store it as a new version:

```bash
(umask 077; gcloud secrets versions access latest --secret=terraform-tfvars --project "$P" --out-file=deployment.tfvars)
"${EDITOR:-nano}" deployment.tfvars
gcloud secrets versions add terraform-tfvars --project "$P" --data-file=deployment.tfvars && rm deployment.tfvars
```

It takes effect with the next apply: the next push to the branch, or the re-run from
[How a deployment runs](#how-a-deployment-runs). The change is not reviewed in a pull
request; the secret's versions are its history
(`gcloud secrets versions list terraform-tfvars --project "$P"`). Don't keep the file in the
checkout. A trailing newline does no harm in this one secret: it is a settings file, not a
value.

# Secrets

Secret values exist only in Secret Manager (ADR 0013, decision 3). Terraform creates each
secret as an empty container and the references to it; you add the values with `gcloud`.
Every reference reads the `latest` version, and a service resolves it each time an
instance starts. Two things follow:

- Instances that are running keep the value they started with. Every instance that starts
  afterwards gets the new one, also of the current revision: a service that scales to zero
  (edu, Keycloak, the functions) picks it up at its next cold start, at a moment you don't
  choose. A new revision forces it everywhere at once, so a rotation is: add the version,
  then roll out right away.
- A `latest` reference to a secret without a version fails the deployment. A value comes
  first, then whatever references it.

Three kinds of secrets:

**Read by Terraform itself**, created by `bootstrap.sh`. These and `hasura-db-url` below
are the only secrets the `terraform` account can read:

| Secret | Holds |
|---|---|
| `terraform-tfvars` | the [deployment settings](#deployment-settings) |
| `cloudflare-api-token` | a scoped Cloudflare API token, one line: DNS records, zone settings and Worker routes on the zones, Worker scripts on the account |
| `keycloak-db-pw` | the [Cloud SQL password](#cloud-sql-passwords) of the Keycloak user; Keycloak reads it too |
| `hasura-db-pw` | the [Cloud SQL password](#cloud-sql-passwords) of the Hasura user |

**Written by Terraform:** `hasura-db-url`, Hasura's connection string, built from
`hasura-db-pw` and the database's private IP, and read by Hasura. `bootstrap.sh` creates
it empty, because Terraform reads the version back on every plan and needs the access
before it exists. It gets its first
version in the first full apply. Never add a version by hand.

**Service-only**, created by the application root. The `terraform` account can't read them.
"Functions" are the Cloud Functions by their service name; `edu`, `stujo`, Hasura and
Keycloak are the Cloud Run services (their names carry the environment's extension, for
example `edu-staging`).

| Secret | Read by | Notes |
|---|---|---|
| `nextauth-secret` | edu, stujo and the stujo portals | A new value signs everyone out. |
| `keycloak-hasura-client-secret` | edu, stujo and the stujo portals | Must equal the client secret set in Keycloak; change it there first. |
| `keycloak-pw` | Keycloak; `call-node-function`, `identity`, `add-keycloak-role`, `remove-keycloak-role`, `update-from-keycloak` | Keycloak reads it only when it creates its first admin. Change the admin's password in Keycloak, then store the same value here. |
| `hasura-graphql-admin-key` | Hasura, edu, stujo and the stujo portals; `call-node-function`, `identity`, `media`, `call-python-function`, `api-<edu service>`, `remove-keycloak-role`, `update-from-keycloak`, `send-questionaires` | Shared. See the warning below. The `github` service account reads it too (knowledge index workflow); nothing to roll out there. |
| `cloud-function` | Hasura; every function except `api-<edu service>` | Shared: Hasura sends it, the functions check it. |
| `guest-token-secret` | `call-node-function` | **At least 32 characters.** A new value breaks every guest link already sent; decide knowingly. |
| `mcp-proposal-secret` | edu | **At least 32 characters.** Use `scripts/generate-mcp-proposal-secret.sh --project "$P"`. A new value only invalidates proposals not yet applied. |
| `ghost-newsletter-credentials-encryption-key` | edu, `call-node-function`, `identity` | 32 bytes as 64 hex characters (`openssl rand -hex 32`). It encrypts stored credentials of organizations: with a new key they can't be decrypted and have to be entered again. |
| `stripe-secret-key` | edu, `call-node-function` | |
| `stripe-webhook-secret` | edu | |
| `formbricks-api-key` | `call-node-function` | |
| `hasura-mail-pw` | `send-mail` | |
| `mailgun-api-key` | `send-mail`, `call-python-function` | |
| `zoom-api-key`, `zoom-api-secret`, `lms-password` | `call-python-function` | |
| `matrix-admin-access-token` | `call-node-function`, `identity` | |
| `matrix-synapse-admin-token` | `call-node-function`, `identity` | Optional: `matrix_synapse_admin_token_enabled`. |
| `matrix-news-bot-access-token` | `call-node-function` | Optional: `matrix_news_bot_access_token_enabled`. The News bot's token (Event Announcements); never the room bot's or a server admin's. |
| `assistant-llm-api-key` | edu, `call-node-function` (weekly summary) | Optional: `assistant_llm_api_key_enabled`, and only with `assistant_llm_provider = "ionos"`. |
| `github-app-private-key` | edu, `call-node-function` | Optional: `github_reports_enabled`, and only with `github_app_id`, `github_app_installation_id` and `github_issue_repo` set. |
| `github-app-webhook-secret` | edu | Optional, as the private key. |

The table follows the code; when in doubt, search `application/` for the secret's resource
name. All secrets except the five optional ones are referenced always, so each needs a
version before the first full apply, also for a feature you don't use (store a placeholder
such as `unused`).

To see which secrets have no value yet (`hasura-db-url` before the first full apply and
the optional secrets of features that are off may stay on that list):

```bash
for s in $(gcloud secrets list --project "$P" --format='value(name.basename())'); do [ -n "$(gcloud secrets versions list "$s" --project "$P" --filter='state=ENABLED' --limit=1 --format='value(name)')" ] || echo "no value: $s"; done
```

## Setting and rotating a secret

Setting a first value and rotating are the same two steps: add a version, then roll out a
new revision of every consumer.

The commands are for `bash`.

**1. Add the version, without a trailing newline.** A value with a newline at the end
fails in ways that are hard to trace, and only when the next instance starts. This command
asks for the value without showing it or putting it into the shell history or onto a
command line, and refuses one that is shorter than `MIN` (32 for `guest-token-secret` and
`mcp-proposal-secret`, the lengths Terraform used to check; leave 1 for the others):

```bash
S='<secret>'; MIN=1; IFS= read -rsp "Value for $S: " V && echo && { [ "${#V}" -ge "$MIN" ] || { echo "too short: ${#V} < $MIN" >&2; false; }; } && printf '%s' "$V" | gcloud secrets versions add "$S" --project "$P" --data-file=-; unset V
```

For a value in a file (the GitHub App's private key), `$(...)` drops the file's trailing
newline:

```bash
S=github-app-private-key; printf '%s' "$(cat '<file>.pem')" | gcloud secrets versions add "$S" --project "$P" --data-file=-
```

Never use `echo` or `--data-file=<file>` for a value: both store the newline. To check
what is stored without showing it:

```bash
gcloud secrets versions access latest --secret="$S" --project "$P" | tail -c1 | od -An -tx1 | grep -q 0a && echo "trailing newline" || echo "ok"
```

**2. Right away, roll out a new revision of every consumer** from the table above:
[Rolling out a new revision](#rolling-out-a-new-revision). On a first deployment the full
apply does this; skip it.

**3. Afterwards**, once every consumer runs on the new value, disable the old version, so
that the old value is no longer readable in Secret Manager (`N` from
`gcloud secrets versions list "$S" --project "$P"`):

```bash
gcloud secrets versions disable N --secret="$S" --project "$P"
```

> **A rotation of a shared secret ends only when every consumer has rolled out.** From the
> moment the version is added until the last rollout, instances with the old value and
> instances with the new one talk to each other, and those requests fail. For
> `hasura-graphql-admin-key` and `cloud-function` roll out Hasura first, then all the
> others; the loop below takes one service after the other, so plan several minutes of
> failing requests, and do production outside of course times.

If the value also lives in another system (a Stripe or Mailgun key, the Keycloak client
secret, a Matrix token), create the new one there first and revoke the old one there after
the rollout.

A secret change does not show up in a pull request. Secret Manager's versions and its
audit log are the record.

## Rolling out a new revision

Cloud Run starts a new revision when the service's configuration changes. The command
changes one marker variable; it works for the Cloud Run services and for the functions,
which are Cloud Run services underneath:

```bash
for s in <service> <service>; do gcloud run services update "$s" --project "$P" --region "$R" --update-env-vars "SECRETS_ROLLED_AT=$(date -u +%Y%m%dT%H%M%SZ)" || break; done
```

The service names:

```bash
gcloud run services list --project "$P" --region "$R" --format='value(metadata.name)'
```

For a shared secret, roll out Hasura first and then everything; for "everything" replace
the list with
`$(gcloud run services list --project "$P" --region "$R" --format='value(metadata.name)')`.

`gcloud` waits until the new revision serves. If it fails to start (a wrong value), the
command fails and the instances of the previous revision that are still running keep
serving; new instances would fail the same way, so fix the secret and run it again at
once.

The marker variable is drift. For the Cloud Run services (edu, stujo, the portals,
Keycloak, Hasura) the next apply removes it, which shows as an in-place change in that
plan and starts one more revision; that is expected. On a function it stays until the
function is deployed again. Not yet tried on a function's service: if `gcloud` refuses it
there, deploy the function again instead (any change of the functions' code does).

## Cloud SQL passwords

`keycloak-db-pw` and `hasura-db-pw` are the exception: Terraform reads them and sets them
on the database users, so a new password takes effect with an apply. **This needs a short
maintenance window**, from adding the version until the apply has finished:

- Keycloak reads `keycloak-db-pw` itself and scales to zero. An instance that starts after
  the version is added and before the apply has set the password can't log in to the
  database.
- Hasura reads `hasura-db-url`, which changes only in the apply. Its running instance
  loses the database login when the apply sets the password and gets it back with the new
  revision the same apply starts.

Do one database user at a time.

1. Add the version (same command as above, `S=keycloak-db-pw` or `S=hasura-db-pw`). Use a
   password without characters that need escaping in a URL (`openssl rand -hex 24`): the
   Hasura password becomes part of `hasura-db-url`.
2. At once, apply: re-run the deployment ([How a deployment runs](#how-a-deployment-runs))
   and wait for it to finish. The apply sets the password on the database user, for Hasura
   writes a new version of `hasura-db-url`, and starts a new revision of Keycloak and
   Hasura (CI does that on every run).
3. If the apply fails because a revision did not start (it can start before the password
   is set), re-run it. If the service still runs an older revision afterwards, roll it out
   by hand: Keycloak for `keycloak-db-pw`, Hasura for `hasura-db-pw`
   ([Rolling out a new revision](#rolling-out-a-new-revision)).
4. Check that the service answers (sign in; a GraphQL request).

Do step 1 only when you can do step 2 right after, and when nobody merges into the branch
in between: any apply sets the newest password.

The two passwords and `hasura-db-url` stay readable in the state to anyone who can read
the state bucket and use its key.

## Switching an optional feature on

The secrets of the optional features always exist, empty. A boolean setting decides
whether anything references them, so Terraform never looks at a value:

| Feature | Setting | Secrets that need a value first |
|---|---|---|
| Deleting Matrix accounts with a Synapse admin | `matrix_synapse_admin_token_enabled` | `matrix-synapse-admin-token` |
| Posting Event Announcements as the News bot | `matrix_news_bot_access_token_enabled` | `matrix-news-bot-access-token` |
| Assistant on IONOS (and its weekly summary) | `assistant_llm_api_key_enabled` | `assistant-llm-api-key` |
| GitHub sync of Assistant reports | `github_reports_enabled` | `github-app-private-key`, `github-app-webhook-secret` |

**Value first, then the setting.** With the setting on and no version in the secret, the
`latest` reference fails the deployment.

1. Add the value: [Setting and rotating a secret](#setting-and-rotating-a-secret), step 1.
2. Set the setting to `true` in `terraform-tfvars`, with the feature's other settings
   (see `example.tfvars`): [Deployment settings](#deployment-settings).
3. Apply. The apply adds the reference, which starts the new revision; no rollout needed.

The Assistant key is referenced only with `assistant_llm_provider = "ionos"`, and the
GitHub secrets only with `github_app_id`, `github_app_installation_id` and
`github_issue_repo` set; without those the feature stays off although the setting is on.

The News bot has a wizard for all three steps and for the bot's account on the chat
server, also to replace its token. It is in the internal tech docs, with its runbook. It
relies on the names of the secret, the setting, the infrastructure workflows and the
GitHub variable `PROJECT_ID`: change it there too when you rename one of them.

To switch a feature off, set the setting to `false` and apply. The value can stay.

# The state and its key

Each environment's state is one object, `gs://<project-id>-tfstate/application/default.tfstate`,
encrypted on the client with the KMS key
`projects/<project-id>/locations/<region>/keyRings/terraform-state/cryptoKeys/state`.
Both are created by `bootstrap.sh`, which lets only the `terraform` account write the
bucket and use the key, besides the project owners (details in
[bootstrap/README.md](bootstrap/README.md#what-it-sets-up)).

> **Never delete the KMS key or one of its versions while state encrypted with it
> exists.** Don't disable or schedule a key version for destruction
> either, also not an old one after a rotation: the state stays encrypted with the version
> that wrote it. Without the key the state can't be read, and every resource has to be
> brought back with `import`. A key version scheduled for destruction can be restored
> only until the scheduled time (`gcloud kms keys versions restore`).

Backups of the state:

- **Bucket versioning** (on). Every write keeps the previous object, so a bad apply or an
  overwritten state can be undone. It does not help when the key is gone: old versions are
  encrypted with it too.

  ```bash
  gcloud storage ls -a "gs://$P-tfstate/application/default.tfstate"
  gcloud storage cp "gs://$P-tfstate/application/default.tfstate#<generation>" "gs://$P-tfstate/application/default.tfstate"
  ```

- **A copy of the bucket object** somewhere else protects against losing the bucket, not
  against losing the key.
- **A decrypted export** is the only backup that survives losing the key:

  ```bash
  tofu state pull > state.json
  ```

  It is plain text with the Cloud SQL passwords and `hasura-db-url` in it. Keep it only
  encrypted with a key of your own (for example `age` or `gpg`), outside the repository,
  and delete the plain file. Never commit it or paste it anywhere.

Running `tofu` yourself (a state export, an `import`, a `state rm`) works as a project
owner with OpenTofu in the version of `required_version` in `application/01_main.tf`:

```bash
cd infrastructure/application
gcloud auth application-default login && gcloud auth application-default set-quota-project "$P"
export TF_VAR_state_encryption_key="projects/$P/locations/$R/keyRings/terraform-state/cryptoKeys/state"
tofu init -backend-config="bucket=$P-tfstate"
```

`tofu import` and `tofu plan` also need the settings (`-var-file`) and
`CLOUDFLARE_API_TOKEN`; step 4 of the
[first deployment](bootstrap/README.md#first-deployment-of-a-new-environment) shows how to
read both.

Leave applies to CI: it passes the settings and the image hashes, and an apply without
them would roll the services back to empty hashes.

# Assistant: provider and zero retention (ADR 0005, ADR 0008)

`application/11_assistant.tf` grants the edu service access to Vertex AI and can deny
the global endpoint. Two settings are outside Terraform and must be checked once per
project (staging and production), with an account that has `roles/aiplatform.admin`:

- **Caching off.** google provider 6.x has no resource for the cache config, so set it
  with the API. It is a project setting; the regional host only routes the request.

  ```bash
  P=eduhub-staging-new; H=https://europe-west1-aiplatform.googleapis.com/v1/projects/$P/cacheConfig; T=$(gcloud auth print-access-token); curl -sf -X PATCH -H "Authorization: Bearer $T" -H "Content-Type: application/json" -d "{\"name\":\"projects/$P/cacheConfig\",\"disableCache\":true}" "$H" >/dev/null && curl -s -H "Authorization: Bearer $T" "$H"
  ```

  The second call must print `"disableCache": true`. Once the provider is upgraded to a
  version with `google_vertex_ai_cache_config`, move this into Terraform.
- **Request-response logging off.** It is off until a PublisherModelConfig enables it.
  Check that `fetchPublisherModelConfig` answers 404 (not configured) for the model in use:

  ```bash
  P=eduhub-staging-new; M=gemini-3.8-flash; curl -s -o /dev/null -w '%{http_code}\n' -H "Authorization: Bearer $(gcloud auth print-access-token)" "https://aiplatform.eu.rep.googleapis.com/v1beta1/projects/$P/locations/eu/publishers/google/models/$M:fetchPublisherModelConfig"
  ```

To turn the Assistant on, set `assistant_llm_provider` and the model's prices
`assistant_llm_price_input_eur_per_mtok` / `assistant_llm_price_output_eur_per_mtok` (EUR per
million tokens, from the provider's price list). The monthly spending cap
(`assistant_monthly_spend_cap_eur`) is measured with them; without prices the Assistant stays off.

- `ionos` (ADR 0008): Qwen3.8 27B on the IONOS AI Model Hub. Store the token value of an IONOS
  AI Model Hub token in the `assistant-llm-api-key` secret, then set
  `assistant_llm_api_key_enabled = true`
  ([Switching an optional feature on](#switching-an-optional-feature-on)). While the setting is
  off, the Assistant stays off. Prices for `Qwen/Qwen3.8-27B`: 0.40 / 2.70.

  **Renewing the IONOS token.** An AI Model Hub token lives at most 365 days and Terraform can't
  renew it (the IONOS provider has no resource for API tokens). Create it with the full TTL and
  set a reminder two weeks before it expires. To renew: create a new token in the IONOS Token
  Manager, add it as a new version of `assistant-llm-api-key` in staging and production, roll
  out the edu service and `call-node-function`
  ([Setting and rotating a secret](#setting-and-rotating-a-secret)), then delete the old
  token. If it expires anyway, the alert `EduHub Assistant: provider rejects the credentials`
  posts to the Slack channel of `alert_slack_channel_id` (`10_monitoring.tf`).
- `vertex` (ADR 0005): Gemini on Vertex AI in the EU, with the zero-retention settings above.

`assistant_llm_model` is empty by default, which picks the provider's model from the trial.

The weekly summary of bug reports and feature ideas on `/manage/reports` (issue #2234) runs in
callNodeFunction with its own model, so it can use a stronger one than the chat. By default
(`summary_llm_provider` empty) it follows the Assistant: when the Assistant runs on `ionos` with a
key, the summary uses `Qwen/Qwen3.5-397B-A17B`, the strongest model on the IONOS AI Model Hub, with
the same key and with thinking turned off (`reasoning_effort: none`: the model's thinking would
count against the output cap and could outrun the function's 180 s). Otherwise no summary is
written. To show its cost with each summary, set `summary_llm_price_input_eur_per_mtok` /
`summary_llm_price_output_eur_per_mtok` from the IONOS price list.

To choose differently, set `summary_llm_provider`:

- `ionos` with another `summary_llm_model` from the IONOS AI Model Hub.
- `vertex`: Gemini on Vertex AI in `summary_llm_location` (default `eu`), with
  callNodeFunction's service account, which already has `roles/aiplatform.user`. Needs
  `summary_llm_model`. The zero-retention settings above apply to this model too.
- `off`: no summary.

One run sends at most 200 reports and 200 thumbs-down rows, each cut short, and caps the output at
6000 tokens.

To deny the global endpoint, the Terraform service account needs `roles/orgpolicy.policyAdmin`
on the organization. Then set `vertex_global_endpoint_policy` to `dry_run`, check the audit
logs for denied requests, and switch to `enforce`.
