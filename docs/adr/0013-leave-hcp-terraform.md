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
   backup leaks, wherever it lives.
2. **State in a GCS bucket in each environment's own project**, created by
   `infrastructure/bootstrap/bootstrap.sh` (versioning on, public access
   blocked, only the `terraform` service account may write). The bucket name
   is passed in as partial backend config, not written in the code.
3. **Secret values leave Terraform.** Terraform creates the empty secrets and
   the Cloud Run and function references to them; these already read
   `latest`. Values are set with `gcloud secrets versions add`, so Secret
   Manager is the only place they exist: not in a variable set, not in
   state, not in GitHub. A new value takes effect on the next revision or
   instance start.
4. **CI signs in with Workload Identity Federation.** GitHub's OIDC token is
   exchanged for short-lived credentials of the `terraform` service account,
   only for this repository and its `staging` and `production` environments.
   The `GOOGLE_CREDENTIALS` key is deleted.
5. **The workflow reads what Terraform itself needs from Secret Manager:**
   - the Cloudflare API token, exported as `CLOUDFLARE_API_TOKEN`;
   - the deployment settings: a `terraform-tfvars` entry per project, written
     to a file and passed with `-var-file`.

   The repository ships `infrastructure/application/example.tfvars`, which
   documents every variable for others' deployments.
6. **Migration:** staging first, then production. Get the state from HCP
   once it is back, or from HashiCorp/IBM support. Rebuild it with `import`
   blocks only if an infrastructure change can't wait. The migration is
   correct when `plan` shows no changes other than the intended removal of
   the `google_secret_manager_secret_version` resources (a `removed` block
   with `destroy = false`, so the values stay).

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

- Setting up a new environment gets a step after `bootstrap.sh`: fill in the
  secrets and the `terraform-tfvars` entry before the first apply.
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
