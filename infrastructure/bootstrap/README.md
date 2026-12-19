# Bootstrap a Google Cloud project

`bootstrap.sh` sets up a Google Cloud project with everything the application
root (`infrastructure/application`) expects before its first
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
  deletes `temp/` objects after 7 days, `github` as object admin and
  `terraform` as object viewer (the root reads the functions' source zips on
  every plan; `roles/editor` reads no objects).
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
  tokens of the repository given with `--github-repo` (and its owner's
  numeric id) that run in its `staging` or `production` GitHub environment,
  and only for
  - a push to the environment's own branch (`refs/heads/staging` in
    `staging`, `refs/heads/production` in `production`): the apply;
  - a pull request into that branch from `develop`, `staging` or
    `production`: the plan.

  The environments' branch policies don't protect the account on their
  own: they let pull requests in (`refs/pull/*/merge`), and a pull request
  runs its own version of the workflow, so without this condition anyone
  who can push a branch could act as `terraform`. Google checks the
  condition on the token's claims, so a changed workflow can't get around
  it. A pull request from any other branch gets no plan (the workflows skip
  the deploy job for it); after its merge the push applies as usual. Those
  identities get `roles/iam.workloadIdentityUser` on `terraform`, so CI can
  act as it without a key.
- The **secrets Terraform reads itself**, created empty (automatic
  replication): `terraform-tfvars` (the deployment settings, passed with
  `-var-file`), `cloudflare-api-token` (exported as `CLOUDFLARE_API_TOKEN`),
  the Cloud SQL passwords `keycloak-db-pw` and `hasura-db-pw`, and
  `hasura-db-url`, which the root writes itself and reads back on every
  plan. `terraform` gets `roles/secretmanager.secretAccessor` on exactly
  these five and on no other secret: it can't read the secrets only the
  services use.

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
- **New APIs belong in the application root.** A feature that needs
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
environments may deploy as `terraform`. The script looks up the numeric id
of its owner on `api.github.com`; for a private repository pass it with
`--github-owner-id` (`gh api repos/OWNER/NAME --jq .owner.id`). Don't commit
the real billing account, parent, user or repository to this repository.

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

The secrets are created empty; give each of these four a value before the
first apply (`hasura-db-url` gets its value from the first full apply, never
by hand). A value is added without a trailing newline, and without showing it
or putting it on a command line (the commands are for `bash`):

```bash
P='<project-id>'; S='<secret>'; IFS= read -rsp "Value for $S: " V && echo && [ -n "$V" ] && printf '%s' "$V" | gcloud secrets versions add "$S" --project "$P" --data-file=-; unset V
```

- `cloudflare-api-token`: a scoped API token (not the global key) that may
  edit DNS records, zone settings and Worker routes on your zones and Worker
  scripts on the account. One line; the workflow rejects anything else.
- `keycloak-db-pw` and `hasura-db-pw`: the passwords Terraform sets on the
  two database users. For a new environment generate them
  (`openssl rand -hex 24`: no characters that need escaping in a URL).
  `keycloak-db-pw` already exists in projects whose Terraform created it
  earlier; the script leaves it and its versions as they are.
- `terraform-tfvars`: the deployment settings. Copy
  [`example.tfvars`](../application/example.tfvars), fill it in, and store the
  file (a trailing newline does no harm here):

  ```bash
  gcloud secrets versions add terraform-tfvars --project "$P" --data-file='<file>.tfvars'
  ```

  Don't commit your copy. Leave the optional features off
  (`matrix_synapse_admin_token_enabled`, `matrix_news_bot_access_token_enabled`,
  `assistant_llm_api_key_enabled`, `github_reports_enabled`) until their
  secrets have values.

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
Federation).

A `plan` afterwards proves little: it only reads, and an apply needs more
than a plan. Before removing the role, compare what the account did with
`roles/owner` in the last 90 days with what the remaining roles cover. IAM's
recommender records the permissions it used; this prints those that
`roles/editor` and `roles/iam.securityAdmin` don't cover:

```bash
P='<project-id>'; SA="terraform@$P.iam.gserviceaccount.com"; comm -23 <(gcloud recommender insights list --project "$P" --billing-project "$P" --location global --insight-type google.iam.policy.Insight --filter="content.member:serviceAccount:$SA AND content.role:roles/owner" --format='value(content.exercisedPermissions[].permission)' | tr ';' '\n' | sort -u) <(for r in roles/editor roles/iam.securityAdmin; do gcloud iam roles describe "$r" --format='value(includedPermissions)' | tr ';' '\n'; done | sort -u)
```

Each permission it prints must come from a grant on a single resource
instead: `secretmanager.versions.access` from the five secrets above,
`storage.objects.get` from the main bucket. If the recommender has no
insight for the account (too little activity), the next apply after the
removal is the test. Then remove the role:

```bash
gcloud projects remove-iam-policy-binding <project-id> \
  --member serviceAccount:terraform@<project-id>.iam.gserviceaccount.com \
  --role roles/owner --condition=None
```

Then run the script with `--dry-run` again: it should report
`Nothing to create or grant.` and no warnings.

## First deployment of a new environment

The order is fixed (ADR 0013, consequences): a secret needs a value before
anything references it, and the secrets the services read are created by the
application root itself. Run the commands in one `bash` shell from the
repository root, after setting the project id and the region:

```bash
P='<project-id>'; R='<region>'
```

How a
deployment runs and how secrets are maintained afterwards:
[infrastructure/README.md](../README.md).

1. **Run the script** ([Usage](#usage)) and note the
   [values for the workflow](#values-for-the-workflow).
2. **Fill the pre-apply secrets**
   ([above](#filling-the-pre-apply-secrets)): `terraform-tfvars`,
   `cloudflare-api-token`, `keycloak-db-pw`, `hasura-db-pw`.
3. **Set up GitHub.** The workflows deploy the branch `staging` in the GitHub
   environment `staging` and `production` in `production`. In the
   environment, set the variables the workflow reads:

   ```bash
   : "${P:?set P}" "${R:?set R}"; REPO='<owner>/<repo>'; ENV=staging
   gh variable set PROJECT_ID --env "$ENV" --repo "$REPO" --body "$P"
   gh variable set TF_STATE_BUCKET --env "$ENV" --repo "$REPO" --body "$P-tfstate"
   gh variable set TF_STATE_ENCRYPTION_KEY --env "$ENV" --repo "$REPO" --body "projects/$P/locations/$R/keyRings/terraform-state/cryptoKeys/state"
   gh variable set GCP_WORKLOAD_IDENTITY_PROVIDER --env "$ENV" --repo "$REPO" --body "$(gcloud iam workload-identity-pools providers describe github-oidc --workload-identity-pool github-actions --location global --project "$P" --format='value(name)')"
   ```

   Also set the `NEXT_PUBLIC_*` URLs the workflow lists under
   `prepare_environment`. The environment's branch policy must allow the
   branch and pull requests into it (`refs/pull/*/merge`), or the plan of a
   pull request can't run. Only pull requests from `develop`, `staging` or
   `production` can sign in, whatever the policy allows (see
   [What it sets up](#what-it-sets-up)).

   The image builds still use a key of the `github` service account (ADR
   0013 leaves them out). The key-managing user issues it and stores it as
   the repository secret the workflow reads (`GCP_EDUHUB_STAGING_KEY` or
   `GCP_EDUHUB_PRODUCTION_KEY`); `GCP_REGION` is a repository secret too:

   ```bash
   gcloud iam service-accounts keys create github-key.json --iam-account "github@$P.iam.gserviceaccount.com" && gh secret set GCP_EDUHUB_STAGING_KEY --repo "$REPO" < github-key.json; rm -f github-key.json
   ```

4. **Targeted apply: create the empty secrets.** A full apply would fail
   now, because the services reference secrets that don't exist yet. Run
   this once on your machine as a project owner, with OpenTofu in the
   version of `required_version` in `infrastructure/application/01_main.tf`.
   It creates only the `google_secret_manager_secret` resources.
   `keycloak-db-pw` and `hasura-db-url` are two of them and exist already
   (the script created them); `import` blocks in the root adopt them:

   ```bash
   : "${P:?set P}" "${R:?set R}"; cd infrastructure/application
   gcloud auth application-default login && gcloud auth application-default set-quota-project "$P"
   export TF_VAR_state_encryption_key="projects/$P/locations/$R/keyRings/terraform-state/cryptoKeys/state"
   export CLOUDFLARE_API_TOKEN="$(gcloud secrets versions access latest --secret=cloudflare-api-token --project "$P")"
   VARS="$(mktemp)" && gcloud secrets versions access latest --secret=terraform-tfvars --project "$P" --out-file="$VARS"
   tofu init -backend-config="bucket=$P-tfstate"
   tofu apply -var-file="$VARS" $(grep -hoE '^resource "google_secret_manager_secret" "[a-z_]+"' ./*.tf | sed -E 's/.*" "(.*)"/-target=google_secret_manager_secret.\1/'); rm -f "$VARS"
   cd ../..
   ```

   Read the plan before you confirm: it must list only secrets to create,
   and `keycloak-db-pw` and `hasura-db-url` to import, not to create.
5. **Fill their values.** Every secret the services always reference needs
   a version, also for a feature you don't use:
   [Secrets](../README.md#secrets) has the list, the command to find secrets
   without a value, the minimum lengths, and the command that stores a value
   without a trailing newline. `hasura-db-url` and the secrets of the
   optional features stay empty. For `mcp-proposal-secret`:

   ```bash
   scripts/generate-mcp-proposal-secret.sh --project "$P"
   ```

6. **Full apply.** Push to the branch (or open a pull request into it first
   to read the plan). The infrastructure workflow builds the images and
   runs `tofu apply` in `infrastructure/application`. From here on,
   everything is deployed by CI.

Afterwards, switch optional features on
([value first, then the setting](../README.md#switching-an-optional-feature-on)),
and for a project that existed before ADR 0013 take
[`roles/owner` away from `terraform`](#removing-rolesowner-from-terraform).
