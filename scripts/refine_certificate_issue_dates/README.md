# Refine backfilled Certificate issue dates

`refine.py` is a one-off script for an Admin. The migration
`1796936362523_record_certificate_issue_and_withdrawal` gave every existing
Certificate an approximate `IssuedAt`: the Course's project submission
deadline, else the Program's default, else the end of the Course's last
Session, else when the Registration was last changed. The script replaces
that backfilled date with the creation time of the Certificate PDF in Cloud
Storage, where that time is plausible (ADR 0011).

## What it does

For every Registration with an achievement or attendance certificate link it
reads the linked PDF object in the bucket and decides per kind:

| Result | When |
|--------|------|
| `update` | The PDF's creation time is plausible and differs from `IssuedAt` |
| `unchanged` | `IssuedAt` already is the PDF's creation time (counted, not listed) |
| `skip`, `issued after the migration` | `IssuedAt` was set by the trigger, not by the backfill |
| `skip`, `no reference date` | The Course has no deadline and no Sessions, so the migration used the Registration's last change and plausibility can't be checked |
| `skip`, `missing PDF` | The object is missing or its creation time can't be read |
| `skip`, `PDF created after the migration` | The PDF was regenerated since, so its creation time is not the issue date |
| `skip`, `implausible` | The creation time lies outside the window below |

**Plausible** means between the start of the Course's first Session and
`PLAUSIBILITY_LIMIT` (6 months) after the backfilled date (the project
submission deadline that applies, else the last Session's end, recomputed
from the Course as it is now). For a Course without Sessions the lower bound
is 6 months before the backfilled date.
Certificates imported from the previous platform carry the import day as
creation time and fall outside this window; their backfilled date stays.

A backfilled `IssuedAt` is one that is not later than `--migrated-at`, or
that equals the backfilled date (a deadline still in the future when the
migration ran). Only `IssuedAt` is written, and only where the row still holds the
date the decision was made from. `WithdrawnAt` and the links are never
changed, so the certificate trigger and the enrollment mail don't fire. The
write does bump `updated_at`. Registrations of deleted accounts have no
links and are not touched. A second run finds nothing to update.

The report (stdout, tab-separated) lists every update and skip with the
current date, the new date, the object and the PDF's creation time, then a
summary and every PDF creation day (UTC) shared by more than
`--bulk-threshold` (default 50) Certificates, with how many of them are
plausible. Only PDFs that were read count: those of the `issued after the
migration` and `no reference date` skips are not. A day with many Certificates of which many pass the check points
to a bulk event inside the window. Check the limit before writing.

## Running it

Prerequisites: `gcloud` signed in with access to the project's secrets,
Application Default Credentials that can read the bucket
(`gcloud auth application-default login`; read access is enough), and
Python 3.11 or later, and `pip install --user requests google-cloud-storage`.

### 1. Find when the migration ran

Take the start of the first successful deploy run that contained the
migration. That is a little before the migration ran, which is safe: a time
that is too early only keeps more backfilled dates. A time that is too late
would overwrite dates the trigger set, so never guess later.

Run this from the repository root. For staging, use `staging` and
`build-staging-infrastructure.yml`:

```bash
BRANCH=production WORKFLOW=build-production-infrastructure.yml; git fetch -q origin "$BRANCH" && MIGRATION_COMMIT=$(git log --diff-filter=A --format=%H -1 "origin/$BRANCH" -- backend/migrations/default/1796936362523_record_certificate_issue_and_withdrawal/up.sql) && gh run list --repo eduhub-org/eduhub --workflow "$WORKFLOW" --branch "$BRANCH" --status success --limit 100 --json createdAt,headSha --jq '.[] | "\(.createdAt) \(.headSha)"' | while read -r created sha; do git merge-base --is-ancestor "$MIGRATION_COMMIT" "$sha" 2>/dev/null && echo "$created"; done | tail -1
```

If it prints nothing, the migration has not been deployed there yet, or the
run is older than the last 100. In that case, raise `--limit`.

### 2. Dry run

Staging (project and bucket `eduhub-staging-new`):

```bash
PROJECT=eduhub-staging-new MIGRATED_AT=<time from step 1>; HASURA_URL=https://hasura-staging.opencampus.sh/v1/graphql GCS_BUCKET=$PROJECT HASURA_ADMIN_SECRET="$(gcloud secrets versions access latest --secret=hasura-graphql-admin-key --project=$PROJECT --billing-project=$PROJECT)" python3 scripts/refine_certificate_issue_dates/refine.py --migrated-at "$MIGRATED_AT" > certificate-dates-$PROJECT.tsv
```

Production (project and bucket `eduhub-production`):

```bash
PROJECT=eduhub-production MIGRATED_AT=<time from step 1>; HASURA_URL=https://hasura.opencampus.sh/v1/graphql GCS_BUCKET=$PROJECT HASURA_ADMIN_SECRET="$(gcloud secrets versions access latest --secret=hasura-graphql-admin-key --project=$PROJECT --billing-project=$PROJECT)" python3 scripts/refine_certificate_issue_dates/refine.py --migrated-at "$MIGRATED_AT" > certificate-dates-$PROJECT.tsv
```

The report contains Registration ids and object names (user ids). Keep it
out of the repository and delete it when done.

### 3. Write

After reviewing the report, especially the bulk days, run the same command
with `--apply`. Rows that changed between the decision and the write are
listed as `not written` and the script exits with 1. Run it again to pick
them up.

## Tests

```bash
python3 -m pytest scripts/refine_certificate_issue_dates
```
