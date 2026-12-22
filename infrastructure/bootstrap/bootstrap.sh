#!/usr/bin/env bash
#
# Bootstrap a Google Cloud project for EduHub: everything the application
# Terraform root (infrastructure/application) expects to exist before its
# first run, including its state bucket and key and the keyless sign-in of
# CI. See README.md next to this file, docs/adr/0009 and docs/adr/0013.
#
# Idempotent: every step checks first and only adds what is missing (such as
# the temp/ lifecycle rule on a bucket that has no lifecycle rules, or
# versioning on the state bucket). It never disables an API, removes a
# permission, or replaces or changes an existing setting; where something
# differs it prints a WARNING and leaves it. The one exception is a state
# bucket it creates itself: in the same step it takes back the write access
# Cloud Storage gives project editors on every new bucket. Run it again after
# a failure; with --dry-run it only prints what it would do.
#
# Needs: gcloud (logged in as a user who may create projects under the parent,
# link the billing account and administer IAM in the project, and who owns
# the project, which is what gives access to the state bucket) and jq. Steps
# 1-3 bill their API calls to the caller's own gcloud quota project, which
# needs the Cloud Billing and Service Usage APIs enabled.

set -euo pipefail

usage() {
  cat <<'EOF'
Usage: bootstrap.sh --project-id ID --project-name NAME
                    --billing-account ACCOUNT_ID --parent folders/N|organizations/N
                    --region REGION --key-user EMAIL
                    --github-repo OWNER/NAME [--github-owner-id N]
                    [--dry-run]

  --project-id       Google Cloud project ID (also the main bucket's name)
  --project-name     Display name of the project
  --billing-account  Billing account ID (XXXXXX-XXXXXX-XXXXXX)
  --parent           Folder or organization the project is created in
  --region           Region for the Docker registry, the buckets and the
                     state encryption key
  --key-user         User who may create JSON keys for the github account
  --github-repo      GitHub repository whose staging and production
                     environments may deploy as the terraform account
  --github-owner-id  Numeric id of the repository's owner; looked up on
                     api.github.com when left out (public repositories)
  --dry-run          Print the planned actions; change nothing
EOF
}

PROJECT_ID="" PROJECT_NAME="" BILLING_ACCOUNT="" PARENT="" REGION="" KEY_USER=""
GITHUB_REPO="" GITHUB_OWNER_ID=""
DRY_RUN=false

while (($#)); do
  case "$1" in
    --project-id) PROJECT_ID="${2:-}"; shift 2 ;;
    --project-name) PROJECT_NAME="${2:-}"; shift 2 ;;
    --billing-account) BILLING_ACCOUNT="${2:-}"; shift 2 ;;
    --parent) PARENT="${2:-}"; shift 2 ;;
    --region) REGION="${2:-}"; shift 2 ;;
    --key-user) KEY_USER="${2:-}"; shift 2 ;;
    --github-repo) GITHUB_REPO="${2:-}"; shift 2 ;;
    --github-owner-id) GITHUB_OWNER_ID="${2:-}"; shift 2 ;;
    --dry-run) DRY_RUN=true; shift ;;
    -h | --help) usage; exit 0 ;;
    *) echo "Unknown argument: $1" >&2; usage >&2; exit 2 ;;
  esac
done

for var in PROJECT_ID PROJECT_NAME BILLING_ACCOUNT PARENT REGION KEY_USER \
  GITHUB_REPO; do
  if [[ -z "${!var}" ]]; then
    echo "Missing required parameter for $var" >&2
    usage >&2
    exit 2
  fi
done

for tool in gcloud jq; do
  command -v "$tool" >/dev/null || { echo "$tool is required" >&2; exit 2; }
done

case "$PARENT" in
  folders/[0-9]*) PARENT_FLAG=(--folder "${PARENT#folders/}") ;;
  organizations/[0-9]*) PARENT_FLAG=(--organization "${PARENT#organizations/}") ;;
  *) echo "--parent must be folders/N or organizations/N" >&2; exit 2 ;;
esac

# The repository ends up in a CEL expression, so allow only GitHub's own
# characters for owner and name.
if [[ ! "$GITHUB_REPO" =~ ^[A-Za-z0-9-]+/[A-Za-z0-9._-]+$ ]]; then
  echo "--github-repo must be OWNER/NAME" >&2
  exit 2
fi

# The owner's id goes into the sign-in condition next to the name: a name can
# be given up and taken by someone else, the id can't.
if [[ -z "$GITHUB_OWNER_ID" ]]; then
  command -v curl >/dev/null || {
    echo "curl is required to look up the owner id (or pass --github-owner-id)" >&2
    exit 2
  }
  GITHUB_OWNER_ID="$(curl -fsS "https://api.github.com/repos/${GITHUB_REPO}" |
    jq -r '.owner.id // empty')" || GITHUB_OWNER_ID=""
fi
if [[ ! "$GITHUB_OWNER_ID" =~ ^[0-9]+$ ]]; then
  echo "Can't find the owner id of ${GITHUB_REPO}; pass --github-owner-id" \
    "(gh api repos/${GITHUB_REPO} --jq .owner.id)" >&2
  exit 2
fi

# APIs the application workspace and the functions need. APIs that later
# features need are enabled in infrastructure/application with
# google_project_service and disable_on_destroy = false, not here.
APIS=(
  artifactregistry.googleapis.com  # Docker images
  cloudapis.googleapis.com
  cloudbilling.googleapis.com
  cloudbuild.googleapis.com        # builds of the gen2 Cloud Functions
  cloudfunctions.googleapis.com
  cloudkms.googleapis.com          # state encryption key
  cloudresourcemanager.googleapis.com
  cloudtrace.googleapis.com
  compute.googleapis.com           # VPC network, load balancer
  eventarc.googleapis.com          # gen2 Cloud Functions
  iam.googleapis.com
  iamcredentials.googleapis.com
  logging.googleapis.com
  monitoring.googleapis.com        # alert policies, dashboard
  oslogin.googleapis.com           # enabled together with compute anyway
  pubsub.googleapis.com            # gen2 Cloud Functions
  run.googleapis.com
  secretmanager.googleapis.com
  servicemanagement.googleapis.com
  servicenetworking.googleapis.com # private Cloud SQL connection
  serviceusage.googleapis.com
  sql-component.googleapis.com
  sqladmin.googleapis.com
  storage-api.googleapis.com
  storage-component.googleapis.com
  storage.googleapis.com
  sts.googleapis.com               # Workload Identity Federation
  vpcaccess.googleapis.com         # Serverless VPC Access connector
)

TF_SA="terraform@${PROJECT_ID}.iam.gserviceaccount.com"
GH_SA="github@${PROJECT_ID}.iam.gserviceaccount.com"
REPO="docker-repo"
BUCKET="gs://${PROJECT_ID}"

# Roles the terraform account needs beyond roles/editor, derived from what
# infrastructure/application manages. Editor can't change access bindings;
# the root sets them on the project (google_project_iam_member), secrets
# (google_secret_manager_secret_iam_member), Cloud Run services
# (google_cloud_run_service_iam_*), the main bucket
# (google_storage_bucket_iam_member) and a service account
# (google_service_account_iam_member). roles/iam.securityAdmin covers all of
# them without reading data: unlike roles/secretmanager.admin it grants no
# secretmanager.versions.access, so the account still can't read the
# service-only secrets (ADR 0013, decision 4). It can set the project's
# policy too, so the account could grant itself more; the audit log records
# that.
TF_IAM_ROLE="roles/iam.securityAdmin"

# State of the application root (ADR 0013, decisions 1 and 2).
STATE_BUCKET="gs://${PROJECT_ID}-tfstate"
KEY_RING="terraform-state"
KEY="state"
KEY_NAME="projects/${PROJECT_ID}/locations/${REGION}/keyRings/${KEY_RING}"
KEY_NAME+="/cryptoKeys/${KEY}"

# Keyless sign-in of CI as the terraform account (ADR 0013, decision 4).
POOL="github-actions"
PROVIDER="github-oidc"
GITHUB_ISSUER="https://token.actions.githubusercontent.com"
# Each environment is named after the branch it deploys.
GITHUB_ENVIRONMENTS=(staging production)
# Branches only reviewed code reaches; a pull request from one of them into
# an environment's branch gets a plan.
GITHUB_PLAN_BRANCHES=(develop staging production)
PROVIDER_MAPPING="google.subject=assertion.sub"
PROVIDER_MAPPING+=",attribute.repository=assertion.repository"
PROVIDER_MAPPING+=",attribute.environment=assertion.environment"
cel_list() { local l; l="$(printf "'%s', " "$@")"; echo "[${l%, }]"; }
# A token is accepted from the repository's staging or production
# environment, and only for
# - a push to the environment's own branch (the apply), or
# - a pull request into that branch from one of GITHUB_PLAN_BRANCHES (the
#   plan).
# The environments' branch policies let every pull request in, and a pull
# request runs its own version of the workflow, so the environment alone
# would give any branch's author the terraform account. Google checks this
# condition, not the workflow.
PROVIDER_CONDITION="assertion.repository == '${GITHUB_REPO}'"
PROVIDER_CONDITION+=" && assertion.repository_owner_id == '${GITHUB_OWNER_ID}'"
PROVIDER_CONDITION+=" && assertion.environment in"
PROVIDER_CONDITION+=" $(cel_list "${GITHUB_ENVIRONMENTS[@]}")"
PROVIDER_CONDITION+=" && ((assertion.event_name == 'push'"
PROVIDER_CONDITION+=" && assertion.ref == 'refs/heads/' + assertion.environment)"
PROVIDER_CONDITION+=" || (assertion.event_name == 'pull_request'"
PROVIDER_CONDITION+=" && assertion.base_ref == assertion.environment"
PROVIDER_CONDITION+=" && assertion.head_ref in"
PROVIDER_CONDITION+=" $(cel_list "${GITHUB_PLAN_BRANCHES[@]}")))"

# The only secrets the terraform account may read (ADR 0013, decisions 3b
# and 5). The first four need a value before any apply. hasura-db-url is
# written by the root itself, which reads it back on every plan; it stays
# empty until the first full apply.
PRE_APPLY_SECRETS=(
  terraform-tfvars     # deployment settings, passed with -var-file
  cloudflare-api-token # scoped token, exported as CLOUDFLARE_API_TOKEN
  keycloak-db-pw       # Cloud SQL password of the keycloak user
  hasura-db-pw         # Cloud SQL password of the hasura user
  hasura-db-url        # Hasura's connection string, written by the root
)

# Roles that let a member write objects of a bucket, or use a KMS key.
BUCKET_WRITE_ROLES='["roles/storage.admin", "roles/storage.objectAdmin",
  "roles/storage.objectCreator", "roles/storage.objectUser",
  "roles/storage.legacyBucketOwner", "roles/storage.legacyBucketWriter"]'
KEY_USE_ROLES='["roles/cloudkms.cryptoKeyEncrypterDecrypter",
  "roles/cloudkms.cryptoKeyEncrypter", "roles/cloudkms.cryptoKeyDecrypter"]'

PLANNED=0
WARNINGS=0
PROJECT_EXISTS=true

log() { printf '%s\n' "$*"; }
warn() { printf 'WARNING: %s\n' "$*" >&2; WARNINGS=$((WARNINGS + 1)); }

# act DESCRIPTION -- COMMAND...: print and (unless --dry-run) run a change.
act() {
  local desc="$1"
  shift 2
  PLANNED=$((PLANNED + 1))
  if $DRY_RUN; then
    log "PLAN: $desc"
  else
    log "DO:   $desc"
    retry "$@"
  fi
}

# A freshly created service account takes a few seconds to become visible
# to IAM, so retry changes a few times before giving up.
retry() {
  local attempt
  for attempt in 1 2 3 4 5; do
    if "$@" >/dev/null; then return 0; fi
    ((attempt < 5)) && sleep 5
  done
  echo "Failed: $*" >&2
  return 1
}

ok() { log "OK:   $*"; }

# has_binding ROLE MEMBER GCLOUD_GET_IAM_POLICY_ARGS...
# Returns 0 if MEMBER has ROLE without a condition, 2 if only with a
# condition (which may have expired), 1 if not at all.
has_binding() {
  local role="$1" member="$2" policy
  shift 2
  $PROJECT_EXISTS || return 1
  policy="$(gcloud "$@" --format=json 2>/dev/null)" || return 1
  return "$(jq --arg r "$role" --arg m "$member" '
    [(.bindings // [])[]
      | select(.role == $r and ((.members // []) | index($m)))]
    | if any(.[]; .condition == null) then 0
      elif length > 0 then 2 else 1 end' <<<"$policy")"
}

ensure_binding() {
  local kind="$1" target="$2" role="$3" member="$4"
  local get add
  case "$kind" in
    project)
      get=(projects get-iam-policy "$target")
      add=(projects add-iam-policy-binding "$target" --condition=None)
      ;;
    service-account)
      get=(iam service-accounts get-iam-policy "$target" --project "$PROJECT_ID")
      add=(iam service-accounts add-iam-policy-binding "$target"
        --project "$PROJECT_ID")
      ;;
    repository)
      get=(artifacts repositories get-iam-policy "$target"
        --location "$REGION" --project "$PROJECT_ID")
      add=(artifacts repositories add-iam-policy-binding "$target"
        --location "$REGION" --project "$PROJECT_ID")
      ;;
    bucket)
      get=(storage buckets get-iam-policy "$target")
      add=(storage buckets add-iam-policy-binding "$target")
      ;;
    kms-key)
      get=(kms keys get-iam-policy "$target" --keyring "$KEY_RING"
        --location "$REGION" --project "$PROJECT_ID")
      add=(kms keys add-iam-policy-binding "$target" --keyring "$KEY_RING"
        --location "$REGION" --project "$PROJECT_ID")
      ;;
    secret)
      get=(secrets get-iam-policy "$target" --project "$PROJECT_ID")
      add=(secrets add-iam-policy-binding "$target" --project "$PROJECT_ID")
      ;;
  esac
  local status=0
  has_binding "$role" "$member" "${get[@]}" || status=$?
  case "$status" in
    0) ok "$role for $member on $kind $target" ;;
    2) warn "$member has $role on $kind $target only with a condition;" \
      "leaving it (an expired condition grants nothing)" ;;
    *) act "grant $role to $member on $kind $target" -- \
      gcloud "${add[@]}" --role "$role" --member "$member" ;;
  esac
}

exists() { $PROJECT_EXISTS && "$@" >/dev/null 2>&1; }

# others_with ROLES_JSON ALLOWED_JSON GCLOUD_GET_IAM_POLICY_ARGS...
# Prints, comma-separated, the members other than ALLOWED_JSON that hold one
# of ROLES_JSON, with or without a condition.
others_with() {
  local roles="$1" allowed="$2" policy
  shift 2
  policy="$(gcloud "$@" --format=json 2>/dev/null)" || return 0
  jq -r --argjson roles "$roles" --argjson allowed "$allowed" '
    [(.bindings // [])[] | select(.role as $r | $roles | index($r))
      | (.members // [])[] | select(. as $m | $allowed | index($m) | not)]
    | unique | join(", ")' <<<"$policy"
}

log "Bootstrap of project $PROJECT_ID$($DRY_RUN && echo ' (dry run)')"

# 1. Project under the parent ------------------------------------------------
if gcloud projects describe "$PROJECT_ID" >/dev/null 2>&1; then
  actual_parent="$(gcloud projects describe "$PROJECT_ID" \
    --format='value(parent.type,parent.id)' | tr '\t' ' ')"
  case "$actual_parent" in
    "folder ${PARENT#folders/}" | "organization ${PARENT#organizations/}")
      ok "project $PROJECT_ID under $PARENT" ;;
    *) warn "project $PROJECT_ID is under '$actual_parent', not $PARENT;" \
      "leaving it where it is" ;;
  esac
else
  PROJECT_EXISTS=false
  act "create project $PROJECT_ID ('$PROJECT_NAME') under $PARENT" -- \
    gcloud projects create "$PROJECT_ID" --name "$PROJECT_NAME" \
    "${PARENT_FLAG[@]}"
  $DRY_RUN || PROJECT_EXISTS=true
fi

# 2. Billing -----------------------------------------------------------------
billing=""
if $PROJECT_EXISTS; then
  billing="$(gcloud billing projects describe "$PROJECT_ID" \
    --format='value(billingAccountName)')"
fi
if [[ "$billing" == "billingAccounts/$BILLING_ACCOUNT" ]]; then
  ok "project linked to the billing account"
elif [[ -n "$billing" ]]; then
  warn "project is linked to another billing account; leaving it"
else
  act "link project to billing account" -- \
    gcloud billing projects link "$PROJECT_ID" \
    --billing-account "$BILLING_ACCOUNT"
fi

# 3. APIs ----------------------------------------------------------------------
enabled=""
if $PROJECT_EXISTS; then
  enabled="$(gcloud services list --enabled --project "$PROJECT_ID" \
    --format='value(config.name)')"
fi
missing_apis=()
for api in "${APIS[@]}"; do
  grep -qxF "$api" <<<"$enabled" || missing_apis+=("$api")
done
if ((${#missing_apis[@]})); then
  act "enable APIs: ${missing_apis[*]}" -- \
    gcloud services enable "${missing_apis[@]}" --project "$PROJECT_ID"
else
  ok "all ${#APIS[@]} APIs enabled"
fi

# From here on, bill API calls to the project itself rather than the caller's
# quota project. Only now: a new project has the APIs this needs (iam,
# artifactregistry, storage, ...) only after step 3.
if $PROJECT_EXISTS && { ! $DRY_RUN || ((${#missing_apis[@]} == 0)); }; then
  export CLOUDSDK_BILLING_QUOTA_PROJECT="$PROJECT_ID"
fi

# 4. Service accounts ------------------------------------------------------
ensure_sa() {
  local id="$1" name="$2" email="$1@${PROJECT_ID}.iam.gserviceaccount.com"
  if exists gcloud iam service-accounts describe "$email" \
    --project "$PROJECT_ID"; then
    ok "service account $email"
  else
    act "create service account $email" -- \
      gcloud iam service-accounts create "$id" --display-name "$name" \
      --project "$PROJECT_ID"
  fi
}
ensure_sa terraform "Terraform Service Account"
ensure_sa github "GitHub Service Account"

# 5. Permissions of the terraform account -------------------------------------
ensure_binding project "$PROJECT_ID" roles/editor "serviceAccount:$TF_SA"
ensure_binding service-account "$TF_SA" roles/iam.serviceAccountTokenCreator \
  "serviceAccount:$TF_SA"
ensure_binding service-account "$TF_SA" roles/iam.serviceAccountAdmin \
  "serviceAccount:$TF_SA"
ensure_binding project "$PROJECT_ID" "$TF_IAM_ROLE" "serviceAccount:$TF_SA"

# 6. Key-managing user may create JSON keys for the github account ------------
ensure_binding service-account "$GH_SA" roles/iam.serviceAccountKeyAdmin \
  "user:$KEY_USER"

# 7. Docker registry ---------------------------------------------------------
if exists gcloud artifacts repositories describe "$REPO" \
  --location "$REGION" --project "$PROJECT_ID"; then
  ok "Artifact Registry repository $REPO in $REGION"
else
  act "create Docker repository $REPO in $REGION" -- \
    gcloud artifacts repositories create "$REPO" --repository-format=docker \
    --location "$REGION" --project "$PROJECT_ID"
fi
ensure_binding repository "$REPO" roles/artifactregistry.reader allUsers
ensure_binding repository "$REPO" roles/artifactregistry.writer \
  "serviceAccount:$GH_SA"
ensure_binding repository "$REPO" roles/artifactregistry.repoAdmin \
  "serviceAccount:$TF_SA"

# 8. Main bucket -------------------------------------------------------------
LIFECYCLE='{"rule":[{"action":{"type":"Delete"},'
LIFECYCLE+='"condition":{"age":7,"matchesPrefix":["temp/"]}}]}'
if exists gcloud storage buckets describe "$BUCKET"; then
  ok "bucket $BUCKET"
  rules="$(gcloud storage buckets describe "$BUCKET" \
    --format='json(lifecycle_config)' | jq -c '.lifecycle_config.rule // []')"
  if jq -e 'any(.[]; .action.type == "Delete" and .condition.age == 7
      and ((.condition.matchesPrefix // []) | index("temp/")))' \
    <<<"$rules" >/dev/null; then
    ok "bucket lifecycle rule: delete temp/ after 7 days"
  elif [[ "$rules" != "[]" ]]; then
    warn "bucket has other lifecycle rules and none deletes temp/ after" \
      "7 days; add it by hand (setting it here would replace them)"
  else
    lifecycle_file="$(mktemp)"
    trap 'rm -f "$lifecycle_file"' EXIT
    printf '%s\n' "$LIFECYCLE" >"$lifecycle_file"
    act "add lifecycle rule to $BUCKET: delete temp/ after 7 days" -- \
      gcloud storage buckets update "$BUCKET" \
      --lifecycle-file "$lifecycle_file"
  fi
else
  lifecycle_file="$(mktemp)"
  trap 'rm -f "$lifecycle_file"' EXIT
  printf '%s\n' "$LIFECYCLE" >"$lifecycle_file"
  act "create bucket $BUCKET in $REGION (delete temp/ after 7 days)" -- \
    gcloud storage buckets create "$BUCKET" --project "$PROJECT_ID" \
    --location "$REGION" --lifecycle-file "$lifecycle_file"
fi
ensure_binding bucket "$BUCKET" roles/storage.objectAdmin \
  "serviceAccount:$GH_SA"
# The root reads the functions' source zips (their metadata) on every plan.
# roles/editor doesn't read objects, and the bucket's default bindings give
# project editors no read access either; without roles/owner this is it.
ensure_binding bucket "$BUCKET" roles/storage.objectViewer \
  "serviceAccount:$TF_SA"

# 9. State encryption key ----------------------------------------------------
# Never deleted while state encrypted with it exists: without it the state is
# lost. Project owners can use it as well; nobody else may.
if exists gcloud kms keyrings describe "$KEY_RING" --location "$REGION" \
  --project "$PROJECT_ID"; then
  ok "KMS key ring $KEY_RING in $REGION"
else
  act "create KMS key ring $KEY_RING in $REGION" -- \
    gcloud kms keyrings create "$KEY_RING" --location "$REGION" \
    --project "$PROJECT_ID"
fi
if exists gcloud kms keys describe "$KEY" --keyring "$KEY_RING" \
  --location "$REGION" --project "$PROJECT_ID"; then
  purpose="$(gcloud kms keys describe "$KEY" --keyring "$KEY_RING" \
    --location "$REGION" --project "$PROJECT_ID" --format='value(purpose)')"
  if [[ "$purpose" == "ENCRYPT_DECRYPT" ]]; then
    ok "KMS key $KEY"
  else
    warn "KMS key $KEY has purpose $purpose, not ENCRYPT_DECRYPT; leaving it"
  fi
else
  act "create KMS key $KEY (encrypt/decrypt) in key ring $KEY_RING" -- \
    gcloud kms keys create "$KEY" --keyring "$KEY_RING" \
    --location "$REGION" --purpose encryption --project "$PROJECT_ID"
fi
ensure_binding kms-key "$KEY" roles/cloudkms.cryptoKeyEncrypterDecrypter \
  "serviceAccount:$TF_SA"
key_users="$(others_with "$KEY_USE_ROLES" "[\"serviceAccount:$TF_SA\"]" \
  kms keys get-iam-policy "$KEY" --keyring "$KEY_RING" --location "$REGION" \
  --project "$PROJECT_ID")"
[[ -z "$key_users" ]] || warn "KMS key $KEY may also be used by" \
  "$key_users; leaving it (only terraform should)"

# 10. State bucket -----------------------------------------------------------
# Cloud Storage gives project editors write access to every new bucket. Only
# terraform may write the state, so this takes it back from the bucket it has
# just created, in the same step. Project owners keep theirs: that's how the
# person running this script can still see and manage the bucket.
create_state_bucket() {
  if ! gcloud storage buckets describe "$STATE_BUCKET" >/dev/null 2>&1; then
    gcloud storage buckets create "$STATE_BUCKET" --project "$PROJECT_ID" \
      --location "$REGION" --uniform-bucket-level-access \
      --public-access-prevention || return 1
  fi
  gcloud storage buckets update "$STATE_BUCKET" --versioning || return 1
  if has_binding roles/storage.legacyBucketOwner "projectEditor:$PROJECT_ID" \
    storage buckets get-iam-policy "$STATE_BUCKET"; then
    gcloud storage buckets remove-iam-policy-binding "$STATE_BUCKET" \
      --role roles/storage.legacyBucketOwner \
      --member "projectEditor:$PROJECT_ID" || return 1
  fi
}
if exists gcloud storage buckets describe "$STATE_BUCKET"; then
  ok "state bucket $STATE_BUCKET"
  settings="$(gcloud storage buckets describe "$STATE_BUCKET" --format=json)"
  if [[ "$(jq -r '.versioning_enabled' <<<"$settings")" == "true" ]]; then
    ok "state bucket versioning on"
  else
    act "turn on versioning of $STATE_BUCKET" -- \
      gcloud storage buckets update "$STATE_BUCKET" --versioning
  fi
  if [[ "$(jq -r '.public_access_prevention' <<<"$settings")" == "enforced" ]]
  then
    ok "state bucket public access prevented"
  else
    act "prevent public access to $STATE_BUCKET" -- \
      gcloud storage buckets update "$STATE_BUCKET" --public-access-prevention
  fi
  if [[ "$(jq -r '.uniform_bucket_level_access' <<<"$settings")" != "true" ]]
  then
    warn "state bucket $STATE_BUCKET has object ACLs (no uniform" \
      "bucket-level access); leaving it"
  fi
else
  act "create state bucket $STATE_BUCKET in $REGION (versioning on, public\
 access prevented, project editors may not write)" -- create_state_bucket
fi
ensure_binding bucket "$STATE_BUCKET" roles/storage.objectAdmin \
  "serviceAccount:$TF_SA"
writers="$(others_with "$BUCKET_WRITE_ROLES" \
  "[\"serviceAccount:$TF_SA\", \"projectOwner:$PROJECT_ID\"]" \
  storage buckets get-iam-policy "$STATE_BUCKET")"
[[ -z "$writers" ]] || warn "state bucket $STATE_BUCKET may also be written" \
  "by $writers; leaving it (only terraform should)"

# 11. Workload Identity Federation for GitHub Actions --------------------------
project_number="PROJECT_NUMBER"
if $PROJECT_EXISTS; then
  project_number="$(gcloud projects describe "$PROJECT_ID" \
    --format='value(projectNumber)')"
fi
POOL_NAME="projects/${project_number}/locations/global/workloadIdentityPools"
POOL_NAME+="/${POOL}"
PROVIDER_NAME="${POOL_NAME}/providers/${PROVIDER}"
WIF_MEMBER="principalSet://iam.googleapis.com/${POOL_NAME}"
WIF_MEMBER+="/attribute.repository/${GITHUB_REPO}"

pool_state=""
if $PROJECT_EXISTS; then
  pool_state="$(gcloud iam workload-identity-pools describe "$POOL" \
    --location global --project "$PROJECT_ID" --format='value(state)' \
    2>/dev/null)" || pool_state=""
fi
case "$pool_state" in
  ACTIVE) ok "workload identity pool $POOL" ;;
  "") act "create workload identity pool $POOL" -- \
    gcloud iam workload-identity-pools create "$POOL" --location global \
    --display-name "GitHub Actions" --project "$PROJECT_ID" ;;
  *) warn "workload identity pool $POOL is $pool_state; leaving it" \
    "(undelete it by hand)" ;;
esac

provider=""
if $PROJECT_EXISTS; then
  provider="$(gcloud iam workload-identity-pools providers describe \
    "$PROVIDER" --workload-identity-pool "$POOL" --location global \
    --project "$PROJECT_ID" --format=json 2>/dev/null)" || provider=""
fi
if [[ -z "$provider" ]]; then
  act "create OIDC provider $PROVIDER for $GITHUB_REPO\
 (environments ${GITHUB_ENVIRONMENTS[*]})" -- \
    gcloud iam workload-identity-pools providers create-oidc "$PROVIDER" \
    --workload-identity-pool "$POOL" --location global \
    --issuer-uri "$GITHUB_ISSUER" --attribute-mapping "$PROVIDER_MAPPING" \
    --attribute-condition "$PROVIDER_CONDITION" --display-name "GitHub" \
    --project "$PROJECT_ID"
elif jq -e --arg c "$PROVIDER_CONDITION" --arg i "$GITHUB_ISSUER" '
    .state == "ACTIVE" and .attributeCondition == $c
    and .oidc.issuerUri == $i
    and .attributeMapping["attribute.repository"] == "assertion.repository"
    ' <<<"$provider" >/dev/null; then
  ok "OIDC provider $PROVIDER for $GITHUB_REPO"
else
  warn "OIDC provider $PROVIDER differs from the expected one (state," \
    "issuer, repository mapping or condition: $PROVIDER_CONDITION);" \
    "leaving it"
fi
ensure_binding service-account "$TF_SA" roles/iam.workloadIdentityUser \
  "$WIF_MEMBER"

# 12. Secrets Terraform reads --------------------------------------------------
# Created empty; all but hasura-db-url get their values by hand (README.md).
# The terraform account may read exactly these, no other secret.
for secret in "${PRE_APPLY_SECRETS[@]}"; do
  if exists gcloud secrets describe "$secret" --project "$PROJECT_ID"; then
    ok "secret $secret"
  else
    act "create empty secret $secret" -- \
      gcloud secrets create "$secret" --replication-policy automatic \
      --project "$PROJECT_ID"
  fi
  ensure_binding secret "$secret" roles/secretmanager.secretAccessor \
    "serviceAccount:$TF_SA"
done

# Values the deployment workflow needs ------------------------------------------
log ""
log "For the deployment workflow:"
log "  state bucket:                ${STATE_BUCKET#gs://}"
log "  state encryption key:        $KEY_NAME"
log "  workload identity provider:  $PROVIDER_NAME"
log "  service account:             $TF_SA"

# Summary --------------------------------------------------------------------
log ""
if ((PLANNED == 0)); then
  log "Nothing to create or grant."
elif $DRY_RUN; then
  log "$PLANNED action(s) planned. Run without --dry-run to apply them."
else
  log "$PLANNED action(s) applied."
fi
((WARNINGS == 0)) || log "$WARNINGS warning(s); see above."
