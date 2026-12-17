# ADR 0013: Leave HCP Terraform: OpenTofu, GCS state, secrets outside Terraform

## Status
Accepted (2026-12-15); not implemented yet

## Context

The application workspaces (`infrastructure/application`, one per
environment) ran in the `opencampus` HCP Terraform organization. It stored
the state and the variables, and it executed the runs: the workflow only
started them. Every runtime secret came from the `eduhub-application`
variable set and the workspace variables. Terraform copied those values into
Secret Manager, so they were also in the state as plain text. The workspace
variable `GOOGLE_CREDENTIALS` was a JSON key of the `terraform` service
account. `bootstrap.sh` gives that account `roles/editor`, but in our two
projects it also has `roles/owner`, so the key can read every secret value
and change who has access to what. Until 2026-12-17 neither project logged
read access, so for the time before that the audit log shows what the key
changed, not what it read.

On 2026-12-09 HashiCorp found unauthorized access inside HCP Terraform and
suspended the service (security bulletin HCSEC-2026-64, which also covers a
break-in into HashiCorp's own CI on 2026-12-05). On 2026-12-11 HashiCorp said
a small subset of customers had been affected. It has not said how the
attacker got in or what was read. While the service was down we couldn't
run `terraform apply`, and the variables and state were out of reach. The
service returned on 2026-12-15 and deployments work again. That changes the
timing of the migration, not the decision: we have to assume that everything
HCP held was read, which is every secret in the variable set and the state,
and the `terraform` account's key.

Two other plans shape this decision:
- we intend to move from Google Cloud to a German provider (Stackit or
  Hetzner), but not for at least 12 months;
- the repository is open source, and others should be able to deploy it
  without our settings in it.

CI stays on GitHub.

## Decision

1. **OpenTofu instead of Terraform, with client-side state encryption.** The
   resources stay as they are; `.terraform.lock.hcl` is regenerated for
   OpenTofu's registry. Runs now execute on the GitHub runner. Encrypted
   state reveals nothing when a bucket or backup leaks, wherever it lives.
   State encryption needs OpenTofu 1.7 or later; CI pins one exact version,
   and `required_version` in `01_main.tf` is raised to match. Encryption is
   required, not optional: a few secrets stay in state (decision 3b).

   The key is a Cloud KMS key in the environment's own project, created by
   `bootstrap.sh`; only the `terraform` service account may use it. It is
   never deleted while state encrypted with it exists: without the key the
   state is lost and has to be rebuilt with `import`. The key ties the state
   to Google Cloud, so the move to Germany re-encrypts it with a key of the
   new provider.
2. **State in a GCS bucket in each environment's own project**, created by
   `infrastructure/bootstrap/bootstrap.sh` (versioning on, public access
   blocked, only the `terraform` service account may write). The bucket name
   is passed in as partial backend config, not written in the code.
3. **Secret values leave Terraform, except the few it needs itself.**
   - **a. Secrets only the services read** (Hasura admin secret, NextAuth,
     Stripe, Mailgun, Zoom, the MCP and guest-token keys, the Assistant and
     GitHub App keys, and the rest). Terraform creates the empty secrets and
     the Cloud Run and function references to them. Values are set with
     `gcloud secrets versions add`, so Secret Manager is the only place they
     exist: not in a variable set, not in state, not in GitHub. Every
     reference reads `latest`. That includes `MCP_PROPOSAL_SECRET`, which
     today is pinned to the version Terraform created (`07_edu.tf`). A new
     value takes effect on the next revision or instance start. A rotation
     ends when every service and function that reads the secret has rolled
     out a new revision. Shared secrets such as the Hasura admin secret are
     read by Hasura, EduHub, both StuJo services and the Cloud Functions;
     until all of them have rolled out, requests between them fail.
   - **b. Secrets Terraform itself uses.** These are the Cloud SQL user
     passwords (`keycloak_db_pw`, `hasura_db_pw`, set on `google_sql_user`)
     and `hasura_db_url`, which Terraform builds from the password and the
     instance's private IP. Terraform reads the passwords from Secret Manager
     with a data source and keeps writing `hasura_db_url`. They stay in state,
     which is encrypted (decision 1).
   - **c. Whether an optional secret is set** decides what Terraform creates:
     the Matrix Synapse admin token, the Assistant's IONOS key, the GitHub
     reports. That becomes a plain setting (e.g. `github_reports_enabled`)
     in the deployment settings, and Terraform no longer looks at the
     values. Terraform always creates the empty secrets, also for a feature
     that is off; today the Assistant and GitHub App secrets exist only once
     the feature is on. The setting only decides the references. Set the
     value first, then the setting: a `latest` reference with no version
     fails the deployment. The minimum-length rules in `00_variables.tf`
     move into the documented procedure for setting a value.
4. **CI signs in with Workload Identity Federation.** GitHub's OIDC token is
   exchanged for short-lived credentials of the `terraform` service account,
   only for this repository and its `staging` and `production` environments.
   That restriction relies on the branch policies of the two GitHub
   environments, which decide which branches may run in them. The `plan` of
   a pull request runs in the same environment with the same account. The
   `GOOGLE_CREDENTIALS` key is deleted.

   `roles/owner` is removed from the account. In its place it gets what
   the code needs beyond `roles/editor`: managing the access bindings of
   the secrets, services, buckets and service accounts, and changing the
   project's access policy, because the code grants eight roles at project
   level (`06_cloud-functions.tf`, `11_assistant.tf`). `bootstrap.sh` also
   grants what is new: use of the state bucket and the KMS key, and read
   access to exactly the secrets of decisions 3b and 5. The account gets
   no read access to the service-only secrets (3a).

   This doesn't confine the account. Whoever may change the project's
   access policy can grant themselves any role, including read access to
   every secret, and can turn the logging below off. So removing
   `roles/owner` takes away standing access, not the ability to get it
   back; the admin activity log, which can't be turned off, records each
   such change. Confining the account would mean moving the eight
   project-level grants to `bootstrap.sh`, which is not part of this
   decision.

   Both projects log every read and write in Secret Manager (data access
   audit logs, turned on by hand on 2026-12-17). `bootstrap.sh` turns
   this on as well, so a new project starts with it.
5. **The workflow reads what Terraform itself needs from Secret Manager:**
   - a scoped Cloudflare API token, exported as `CLOUDFLARE_API_TOKEN`. It
     covers what the code manages and nothing else: DNS records, zone
     settings and Worker routes on our zones, and Worker scripts on the
     account. Today the provider uses the account-wide
     global API key with `email`/`api_key`. Those arguments are removed and
     the global key is rotated, so it doesn't end up in the deployment
     settings;
   - the deployment settings: a `terraform-tfvars` entry per project, written
     to a file and passed with `-var-file`.

   The repository ships `infrastructure/application/example.tfvars`, which
   documents every variable for others' deployments.
6. **Migration:** staging first, then production. Right away, while HCP is
   reachable, pull each workspace's state and export its plain variables
   (the basis for `terraform-tfvars`), in case the service is suspended
   again. HCP doesn't give sensitive variables back; their values are
   already in Secret Manager. The downloaded state is plain text with every
   secret in it: keep it only as long as the migration needs it. Per
   environment:
   - run a last `plan` on HCP and confirm it shows nothing unexpected (the
     image revisions change on every run), so that the check after the
     migration compares against a known state;
   - before the switch, store the Cloud SQL passwords as their own secrets;
     create the Cloudflare token;
   - move the state into the bucket. The first run needs OpenTofu's
     unencrypted fallback to read the plain-text state; it is removed once
     the state is written encrypted;
   - drop the `google_secret_manager_secret_version` resources of 3a, and
     the one of `keycloak_db_pw` (now read with a data source), from
     state with `tofu state rm`, so the values stay in Secret Manager. This
     is a one-off command and works in any version, unlike a `removed`
     block with `lifecycle { destroy = false }`;
   - remove the references to them: the `depends_on` lists in
     `05_hasura.tf`, `06_cloud-functions.tf`, `07_edu.tf` and `08_stujo.tf`,
     and the pinned `MCP_PROPOSAL_SECRET` key;
   - after the `state rm`, delete the declarations of those version resources
     (mostly in `01_secrets.tf`). In this order: a declaration deleted first
     makes `plan` destroy the version, and one left in place makes it
     create a new one.

   The migration is correct when `plan` replaces or destroys nothing and
   creates only the empty secrets of features that are off (3c). The only
   expected in-place change is the edu service picking up `latest` for
   `MCP_PROPOSAL_SECRET`.

   Rotation of what HCP held is split. HCP runs Terraform with the
   `terraform` account's key, so the key can't simply be deleted: it is
   replaced now (a new key into the workspace, the old one deleted) and
   deleted for good when the environment is migrated. `TF_API_TOKEN` is
   replaced now as well. The other secrets wait for the migration, because
   a new value set before it would go straight back into HCP. That is a
   reason to migrate soon. Once an environment is migrated, every secret
   that was in the variable set or the state gets a new value, the Cloud
   SQL passwords included.
   `guest_token_secret` is the exception to weigh: a new value breaks every
   guest link already sent. After production is migrated, the HCP
   workspaces, the variable sets (`eduhub-application` and
   `eduhub-foundation`) and `TF_API_TOKEN` are deleted.

## Considered options

- **Stay on HCP Terraform now that it is back:** nothing to migrate, but a
  breached, US-hosted third party stays on the path to production and keeps
  holding our secrets and the `terraform` account's key, for what GCS,
  Secret Manager and a GitHub runner provide.
- **Stay on Terraform with a GCS backend:** possible, but the bucket can
  only encrypt at rest with our own key; there is no client-side encryption
  that moves with the state to another provider. We would also remain on
  HashiCorp's licence.
- **Secrets as GitHub environment secrets (`TF_VAR_*`):** quick, but GitHub
  becomes a second, write-only copy that can drift from Secret Manager.
  Anyone who can change a workflow can read them (the HashiCorp CI break-in
  worked exactly that way), and the values stay in state. With decision 4 a
  workflow in the environment still gets the `terraform` account, but that
  account has no read access to the service-only secrets.
- **Deployment settings as tfvars files in the repository:** reviewed in
  PRs, but they would put our deployment into an open source repository
  meant to be generic.
- **Deployment settings as GitHub variables or a private config repository:**
  about 70 mappings in YAML, a text block without history, or a second
  repository with its own access token.
- **Atlantis, Terrakube, OTF or a paid platform:** another service to run
  and secure, or the same trust moved to another vendor.
- **Write-only attributes for the secrets of 3b:** newer OpenTofu and Google
  provider versions may let Terraform set a password without storing it in
  state. Not checked against the pinned provider (`~> 6.14.0`); a possible
  follow-up that would take the last secrets out of state.

## Consequences

- Setting up a new environment follows a fixed order:
  1. `bootstrap.sh` also creates the secrets that must exist before any
     apply: `terraform-tfvars`, the Cloudflare token and the Cloud SQL
     passwords (3b). Fill in their values.
  2. A targeted apply (`-target` on the `google_secret_manager_secret`
     resources) creates the empty secrets of 3a.
  3. Fill in their values, then run the full apply.
- Rotating a service-only secret (3a) means two steps: add the version, then
  roll out a new revision of every consumer. This now applies to
  `MCP_PROPOSAL_SECRET` as well, where Terraform used to do it. The
  documented procedure names the rollout command and adds the value without
  a trailing newline: with `latest`, a wrong value shows only when the next
  instance starts. The Cloud SQL
  passwords (3b) are the exception: add the version, run the apply (it sets
  the database password and writes a new `hasura_db_url`), then roll out
  Keycloak or Hasura straight away. Running instances lose their database
  login between the apply and the rollout, so this needs a short
  maintenance window.
- The database passwords and `hasura_db_url` remain readable to anyone who
  can read the state and use its KMS key.
- The migration also changes what still points at HCP: the two
  infrastructure workflows, `infrastructure/bootstrap/README.md` and
  `scripts/generate-mcp-proposal-secret.sh`.
- A secret change no longer shows up in a PR. Secret Manager's versions and
  audit log are the record.
- Changes to deployment settings aren't reviewed in PRs either; the
  `terraform-tfvars` versions are the history.
- For the move to Germany, the backend becomes S3-compatible object storage
  (Stackit and Hetzner both offer one) and the secrets store changes with
  the provider (Stackit Secrets Manager, or self-run OpenBao on Hetzner).
  The pattern stays the same.
- Not part of this decision:
  - making the hardcoded `opencampus.sh` domains configurable (follow-up);
  - moving the image-build keys `GCP_EDUHUB_*_KEY` to Workload Identity
    Federation;
  - choosing between Stackit and Hetzner.
