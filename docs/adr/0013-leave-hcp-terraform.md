# ADR 0013: Leave HCP Terraform: OpenTofu, GCS state, secrets outside Terraform

## Status
Accepted (2026-12-15); not implemented yet

## Context

The application workspaces (`infrastructure/application`, one per
environment) ran in the `opencampus` HCP Terraform organization. We used it
for two things only: storing state and storing variables. Every runtime
secret came from the `eduhub-application` variable set and the workspace
variables. Terraform copied those values into Secret Manager, so they were
also in the state as plain text. `GOOGLE_CREDENTIALS` was a JSON key of the
`terraform` service account, which has `roles/editor` on the project.

On 2026-12-09 HashiCorp found unauthorized access inside HCP Terraform and
suspended the service (security bulletin HCSEC-2026-64, which also covers a
break-in into HashiCorp's own CI on 2026-12-05). On 2026-12-11 HashiCorp said
a small subset of customers had been affected. It has not said how the
attacker got in or what was read. While the service is down we can't run
`terraform apply`, and the variables and state are out of reach.

Two other plans shape this decision:
- we intend to move from Google Cloud to a German provider (Stackit or
  Hetzner), but not for at least 12 months;
- the repository is open source, and others should be able to deploy it
  without our settings in it.

CI stays on GitHub.

## Decision

1. **OpenTofu instead of Terraform, with client-side state encryption.** The
   code works unchanged. Encrypted state reveals nothing when a bucket or
   backup leaks, wherever it lives. State encryption needs OpenTofu 1.7 or
   later; CI pins one exact version, and `required_version` in `01_main.tf`
   is raised to match. Encryption is required, not optional: a few secrets
   stay in state (decision 3b).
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
     values. Set the value first, then the setting: a `latest` reference
     with no version fails the deployment. The minimum-length rules in
     `00_variables.tf` move into the documented procedure for setting a
     value.
4. **CI signs in with Workload Identity Federation.** GitHub's OIDC token is
   exchanged for short-lived credentials of the `terraform` service account,
   only for this repository and its `staging` and `production` environments.
   The `GOOGLE_CREDENTIALS` key is deleted.
5. **The workflow reads what Terraform itself needs from Secret Manager:**
   - a scoped Cloudflare API token (DNS edit on our zones only), exported
     as `CLOUDFLARE_API_TOKEN`. Today the provider uses the account-wide
     global API key with `email`/`api_key`. Those arguments are removed and
     the global key is rotated, so it doesn't end up in the deployment
     settings;
   - the deployment settings: a `terraform-tfvars` entry per project, written
     to a file and passed with `-var-file`.

   The repository ships `infrastructure/application/example.tfvars`, which
   documents every variable for others' deployments.
6. **Migration:** staging first, then production. Get the state from HCP
   once it is back, or from HashiCorp/IBM support. Rebuild it with `import`
   blocks only if an infrastructure change can't wait. Per environment:
   - before the switch, store the Cloud SQL passwords as their own secrets;
     create the Cloudflare token;
   - drop the `google_secret_manager_secret_version` resources of 3a from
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

   The migration is correct when `plan` creates, replaces or destroys
   nothing. The only expected in-place change is the edu service picking up
   `latest` for `MCP_PROPOSAL_SECRET`.

## Considered options

- **Go back to HCP Terraform when it returns:** nothing to migrate, but a
  breached, US-hosted third party stays on the path to production, for two
  features GCS and Secret Manager provide.
- **Stay on Terraform with a GCS backend:** possible, but no state
  encryption, and we would remain on HashiCorp's licence.
- **Secrets as GitHub environment secrets (`TF_VAR_*`):** quick, but GitHub
  becomes a second, write-only copy that can drift from Secret Manager.
  Anyone who can change a workflow can read them (the HashiCorp CI break-in
  worked exactly that way), and the values stay in state.
- **Deployment settings as tfvars files in the repository:** reviewed in
  PRs, but they would put our deployment into an open source repository
  meant to be generic.
- **Deployment settings as GitHub variables or a private config repository:**
  about 70 mappings in YAML, a text block without history, or a second
  repository with its own access token.
- **Atlantis, Terrakube, OTF or a paid platform:** another service to run
  and secure, or the same trust moved to another vendor.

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
  `MCP_PROPOSAL_SECRET` as well, where Terraform used to do it. The Cloud SQL
  passwords (3b) are the exception: add the version, run the apply (it sets
  the database password and writes a new `hasura_db_url`), then roll out
  Keycloak or Hasura straight away. Running instances lose their database
  login between the apply and the rollout, so this needs a short
  maintenance window.
- The database passwords and `hasura_db_url` remain readable to anyone who
  holds both the state and its encryption key.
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
