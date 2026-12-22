#!/usr/bin/env bash
# Generate the HMAC key that signs the EduHub MCP server's Proposed Changes
# between propose and apply (MCP_PROPOSAL_SECRET, see
# frontend-nx/apps/edu-hub/lib/mcp/proposals.ts and ADR 0006).
#
# Usage:
#   scripts/generate-mcp-proposal-secret.sh                        # print a new key
#   scripts/generate-mcp-proposal-secret.sh --env                  # write it to ./.env
#   scripts/generate-mcp-proposal-secret.sh --project <project-id> # add it to Secret Manager
#   scripts/generate-mcp-proposal-secret.sh --project <project-id> --rotate
#
# --project adds the key as a new version of the `mcp-proposal-secret` secret
# in that Google Cloud project (ADR 0013: secret values exist only in Secret
# Manager). The application root creates the secret; run this once per
# environment, each gets its own key. The key is never printed or put on a
# command line in that mode, and it is stored without a trailing newline.
# Needs gcloud, logged in as a user who may list the secret's versions and add
# one (for example roles/secretmanager.admin). It never reads a value.
#
# The edu service reads the `latest` version when an instance starts: running
# instances keep the old key until a new revision replaces them. The script
# prints the command; see "Setting and rotating a secret" in
# infrastructure/README.md.
#
# An existing value is only replaced with --rotate. Rotating is cheap: it only
# invalidates Proposed Changes not yet applied (they live at most 24 hours).
set -euo pipefail

SECRET_ID="mcp-proposal-secret"
ENV_KEY="MCP_PROPOSAL_SECRET"
# The application reads the key as is; the Terraform variable that used to
# check this length is gone (ADR 0013), so the check lives here.
MIN_LENGTH=32

mode="print"
rotate=false
project=""

usage() { sed -n '2,26p' "$0" | sed 's/^# \{0,1\}//'; exit "${1:-0}"; }

while [[ $# -gt 0 ]]; do
  case "$1" in
    --env)
      [[ "$mode" == "print" ]] || { echo "Use either --env or --project" >&2; exit 1; }
      mode="env"
      ;;
    --project)
      [[ "$mode" == "print" ]] || { echo "Use either --env or --project, and --project once" >&2; exit 1; }
      [[ $# -ge 2 && -n "$2" && "$2" != -* ]] || { echo "--project needs a project id" >&2; exit 1; }
      mode="secret-manager"
      project="$2"
      shift
      ;;
    --rotate) rotate=true ;;
    -h | --help) usage 0 ;;
    *) echo "Unknown argument: $1" >&2; usage 1 >&2 ;;
  esac
  shift
done

# 32 random bytes = 256-bit key for HMAC-SHA256, hex so it is 64 characters
# and safe in .env files and JSON. $(...) strips openssl's newline.
command -v openssl >/dev/null || { echo "openssl is required" >&2; exit 1; }
secret="$(openssl rand -hex 32)"
[[ "$secret" =~ ^[0-9a-f]+$ && ${#secret} -ge $MIN_LENGTH ]] ||
  { echo "Key generation failed: need at least ${MIN_LENGTH} hex characters" >&2; exit 1; }

case "$mode" in
  print)
    printf '%s\n' "$secret"
    ;;

  env)
    env_file="$(git rev-parse --show-toplevel 2>/dev/null || pwd)/.env"
    touch "$env_file"
    if grep -qE "^${ENV_KEY}=.+" "$env_file" && ! $rotate; then
      echo "${ENV_KEY} is already set in ${env_file}; pass --rotate to replace it." >&2
      exit 1
    fi
    tmp="$(mktemp)"
    grep -vE "^${ENV_KEY}=" "$env_file" >"$tmp" || true
    printf '%s=%s\n' "$ENV_KEY" "$secret" >>"$tmp"
    cat "$tmp" >"$env_file" && rm -f "$tmp"
    echo "Wrote ${ENV_KEY} to ${env_file}. Recreate the frontend to pick it up:"
    echo "  docker compose up -d frontend-nx"
    ;;

  secret-manager)
    command -v gcloud >/dev/null || { echo "gcloud is required" >&2; exit 1; }

    # The application root creates the secret; a missing one means a typo in
    # the project id, no access, or an environment not deployed yet.
    if ! gcloud secrets describe "$SECRET_ID" --project "$project" \
      --format='value(name)' >/dev/null; then
      echo "Can't read the secret ${SECRET_ID} in ${project} (see gcloud's message above)." >&2
      echo "infrastructure/application creates it (on a new environment: the targeted apply)." >&2
      exit 1
    fi

    enabled="$(gcloud secrets versions list "$SECRET_ID" --project "$project" \
      --filter='state=ENABLED' --limit=1 --format='value(name.basename())')"
    if [[ -n "$enabled" ]] && ! $rotate; then
      echo "${SECRET_ID} already has a value in ${project}; pass --rotate to replace it." >&2
      exit 1
    fi

    # printf is a shell builtin, so the key goes through the pipe and never
    # through a process's arguments; %s adds no trailing newline.
    printf '%s' "$secret" |
      gcloud secrets versions add "$SECRET_ID" --project "$project" --data-file=- >/dev/null

    if [[ -n "$enabled" ]]; then
      echo "Added a new version of ${SECRET_ID} in ${project} (replaces version ${enabled})."
    else
      echo "Added the first version of ${SECRET_ID} in ${project} (${#secret} characters)."
    fi
    echo "Running instances of the edu service keep the old key. Roll out a new revision now:"
    echo "  gcloud run services update <edu-service> --project ${project} --region <region> \\"
    echo "    --update-env-vars \"SECRETS_ROLLED_AT=\$(date -u +%Y%m%dT%H%M%SZ)\""
    echo "On a first deployment the full apply does that; nothing more to do."
    ;;
esac
