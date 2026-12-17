# Bootstrap a Google Cloud project

`bootstrap.sh` sets up a Google Cloud project with everything the application
Terraform workspace (`infrastructure/application`) expects before its first
run, including the state, its encryption key and the keyless sign-in of CI.
Why this is a script and not Terraform: [ADR 0009](../../docs/adr/0009-bootstrap-gcp-projects-by-script.md);
what ADR 0013 added: [ADR 0013](../../docs/adr/0013-leave-hcp-terraform.md).

## What it sets up

- The project under the given folder or organization, linked to the billing
  account.
- The APIs EduHub needs (list in the script).
- The `terraform` service account: `roles/editor` and
  `roles/iam.securityAdmin` on the project, and
  `roles/iam.serviceAccountTokenCreator` and `roles/iam.serviceAccountAdmin`
  on itself (see [The terraform account's roles](#the-terraform-accounts-roles)).
- The `github` service account (CI), with `roles/iam.serviceAccountKeyAdmin`
  on it for the key-managing user, so that user can issue its JSON key.
- The `docker-repo` Artifact Registry repository (Docker) in the region:
  `allUsers` reader, `github` writer, `terraform` repo admin.
- The main bucket `gs://<project-id>` in the region, with a lifecycle rule that
  deletes `temp/` objects after 7 days, and `github` as object admin.
- The **state encryption key**: KMS key ring `terraform-state` with the key
  `state` (encrypt/decrypt) in the region. Only `terraform` gets
  `roles/cloudkms.cryptoKeyEncrypterDecrypter` on it; project owners can use
  it through `roles/owner`, which includes using every key in the project.
  **Never delete this key** (or let it be scheduled
  for destruction) while state encrypted with it exists: without it the state
  is lost and has to be rebuilt with `import`.
- The **state bucket** `gs://<project-id>-tfstate` in the region: versioning
  on, public access prevented, uniform bucket-level access, and `terraform`
  as object admin. Cloud Storage gives project editors write access to every
  new bucket; the script takes that back from the state bucket when it
  creates it, so only `terraform` may write it, besides the project owners
  that `roles/owner` and the bucket's default owner binding let in.
- **Workload Identity Federation** for GitHub Actions: the pool
  `github-actions` and its OIDC provider `github-oidc` for
  `https://token.actions.githubusercontent.com`. The provider accepts only
  tokens of the repository given with `--github-repo` that run in its
  `staging` or `production` GitHub environment (attribute condition on the
  `repository` and `environment` claims); which branches may run in those
  environments is decided by their branch policies in GitHub. Those
  identities get `roles/iam.workloadIdentityUser` on `terraform`, so CI can
  act as it without a key.
- The **secrets Terraform reads itself**, created empty (automatic
  replication): `terraform-tfvars` (the deployment settings, passed with
  `-var-file`), `cloudflare-api-token` (exported as `CLOUDFLARE_API_TOKEN`),
  and the Cloud SQL passwords `keycloak-db-pw` and `hasura-db-pw`.
  `terraform` gets `roles/secretmanager.secretAccessor` on exactly these four
  and on no other secret: it can't read the secrets only the services use.

It makes no assumptions about an organization's groups, folders or
organization-level roles; set those up separately.

## Rules

- **Idempotent.** Every step checks first and only creates or grants what is
  missing. After a failure, fix the cause and run it again.
- **Only adds, never turns anything off.** It adds what is missing, including
  the `temp/` rule on a bucket that has no lifecycle rules, and versioning or
  public access prevention on an existing state bucket. It doesn't disable
  APIs, remove permissions, move the project, change its billing account or
  replace existing lifecycle rules. Where something differs (also a needed
  role granted only with a condition, another member who may write the state
  bucket or use the key, or an OIDC provider with another condition), it
  prints a warning and leaves it. The one removal is the project editors'
  write access to a state bucket the script creates itself, in the same step.
  So it never takes `roles/owner` away either: do that
  [by hand](#removing-rolesowner-from-terraform).
- **New APIs belong in the application workspace.** A feature that needs
  another Google API enables it next to the feature in
  `infrastructure/application`, with `disable_on_destroy = false`, as
  `aiplatform`, `billingbudgets` and `orgpolicy` already are. Don't add it to
  the script.

## Usage

Needs `gcloud` and `jq`, logged in (`gcloud auth login`) as a user who may
create projects under the parent, link the billing account and administer IAM
in the project, and who is a project owner (the creator of a new project is):
the state bucket's default owner access is what lets you check and manage it.
Until the project's APIs are enabled (steps 1–3: project,
billing, APIs), gcloud bills its calls to your own quota project
(`gcloud config get billing/quota_project`, else your default project), so
that project needs the Cloud Billing and Service Usage APIs enabled. Later
steps bill to the new project. Look first, then apply:

```bash
infrastructure/bootstrap/bootstrap.sh \
  --project-id eduhub-example \
  --project-name "EduHub Example" \
  --billing-account XXXXXX-XXXXXX-XXXXXX \
  --parent folders/123456789012 \
  --region europe-west1 \
  --key-user admin@example.org \
  --github-repo example-org/eduhub \
  --dry-run
```

Without `--dry-run` it applies the `PLAN:` lines. Each output line is `OK:`
(already there), `PLAN:`/`DO:` (missing, would be or is being created or
granted) or `WARNING:` (differs, left alone). It ends with
`Nothing to create or grant.` when the project is complete.

`--parent` is `folders/N` or `organizations/N`. `--github-repo` is the GitHub
repository (`OWNER/NAME`, as in its URL) whose `staging` and `production`
environments may deploy as `terraform`. Don't commit the real billing
account, parent, user or repository to this repository.

### Values for the workflow

The script ends, also in a dry run, with the values the deployment workflow
needs, for example:

```text
For the deployment workflow:
  state bucket:                eduhub-example-tfstate
  state encryption key:        projects/eduhub-example/locations/europe-west1/keyRings/terraform-state/cryptoKeys/state
  workload identity provider:  projects/123456789012/locations/global/workloadIdentityPools/github-actions/providers/github-oidc
  service account:             terraform@eduhub-example.iam.gserviceaccount.com
```

The bucket goes to OpenTofu's backend config, the key to its state
encryption, the provider and the service account to the sign-in step
(`google-github-actions/auth`). For a new project the dry run prints
`PROJECT_NUMBER` in the provider; the real run prints the number. To read
them later:

```bash
gcloud projects describe <project-id> --format='value(projectNumber)'
gcloud iam workload-identity-pools providers describe github-oidc \
  --workload-identity-pool github-actions --location global \
  --project <project-id> --format='value(name)'
```

### Filling the pre-apply secrets

The four secrets are created empty; give each a value before the first
apply. Add values without a trailing newline:

```bash
printf '%s' "$VALUE" | gcloud secrets versions add <secret> \
  --project <project-id> --data-file=-
gcloud secrets versions add terraform-tfvars --project <project-id> \
  --data-file=<file>.tfvars
```

`keycloak-db-pw` already exists in projects whose Terraform created it
earlier; the script leaves it and its versions as they are.

### The terraform account's roles

`roles/editor` can't change access bindings, and the application root sets
them on the project (`google_project_iam_member`), on secrets
(`google_secret_manager_secret_iam_member`), on Cloud Run services
(`google_cloud_run_service_iam_*`), on the main bucket
(`google_storage_bucket_iam_member`) and on a service account
(`google_service_account_iam_member`). `roles/iam.securityAdmin` covers all
of these in one role. It reads no data: unlike `roles/secretmanager.admin`
it has no `secretmanager.versions.access`, so `terraform` still can't read a
service-only secret. It does set the project's own policy, which
`google_project_iam_member` needs anyway, so the account could grant itself
that access or any other role; the audit log records such a change (ADR
0013). If the
root starts managing the bindings of another kind of resource, check that
the role covers it.

### Removing `roles/owner` from terraform

Existing projects gave `terraform` `roles/owner` as well. The script never
removes a role, so take it away by hand once the environment deploys with
the roles above (after its first green deployment through Workload Identity
Federation):

```bash
gcloud projects remove-iam-policy-binding <project-id> \
  --member serviceAccount:terraform@<project-id>.iam.gserviceaccount.com \
  --role roles/owner --condition=None
```

Then run the script with `--dry-run` again: it should report
`Nothing to create or grant.` and no warnings.

## The steps around the script

Until the workflows move to OpenTofu (ADR 0013), deployments still run on
HCP Terraform as below. The script already sets up what ADR 0013 needs; the
steps for HCP are replaced when the workflows are.

1. **Run the script** (above).
2. **HCP Terraform workspace.** In the `opencampus` organization (or your
   own; it's set in `infrastructure/application/01_main.tf`), create a
   CLI-driven workspace for the environment. Give it:
   - the variable set with the shared variables of
     `infrastructure/application/00_variables.tf` (at opencampus.sh:
     `eduhub-application`);
   - the workspace variables for this environment (`project_id`, `region`,
     `zone`, the service names and URLs);
   - `GOOGLE_CREDENTIALS` as a sensitive environment variable: a JSON key of
     the `terraform` service account with its newlines removed.

   ```bash
   gcloud iam service-accounts keys create terraform-key.json \
     --iam-account terraform@<project-id>.iam.gserviceaccount.com
   ```

   Delete the local key file once it's stored.
3. **CI key.** The key-managing user issues a JSON key of the `github`
   service account:

   ```bash
   gcloud iam service-accounts keys create github-key.json \
     --iam-account github@<project-id>.iam.gserviceaccount.com
   ```

4. **GitHub.** In the repository's GitHub environment for the branch
   (`staging`, `production`), set the variables `PROJECT_ID`, `TF_WORKSPACE`,
   `TF_WORKSPACE_ID` and the `NEXT_PUBLIC_*` URLs, and store the `github` key
   as the secret the workflow reads (`GCP_EDUHUB_STAGING_KEY` or
   `GCP_EDUHUB_PRODUCTION_KEY`). `TF_API_TOKEN` and `GCP_REGION` are shared
   repository secrets. Delete the local key file afterwards.
5. **First deployment.** Push to the branch; the infrastructure workflow
   builds the images and runs `terraform apply` in `infrastructure/application`.
