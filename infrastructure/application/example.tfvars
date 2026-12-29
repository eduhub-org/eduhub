# Example deployment settings for infrastructure/application.
#
# Every variable the root declares is listed here, in the order of
# 00_variables.tf. Lines that are commented out show the default and can be
# left out; the others have no default and must be set. Replace every
# placeholder (example.org, <...>, 000...) with your own values.
#
# In CI these settings are not read from this file but from the
# `terraform-tfvars` secret in the environment's Google Cloud project, which
# the workflow writes to a file and passes with -var-file. Store your own
# copy there (no trailing newline needed):
#   gcloud secrets versions add terraform-tfvars --project <project-id> \
#     --data-file=<your>.tfvars
#
# No secret value belongs in this file. Secrets that only the services read
# are set directly in Secret Manager (see infrastructure/README.md).

######
# Set by CI, not in the settings file
###
# The state encryption key is a GitHub environment variable
# (TF_STATE_ENCRYPTION_KEY), passed as TF_VAR_state_encryption_key, because
# OpenTofu needs it already at init, before any var file is read.
# state_encryption_key = "projects/<project-id>/locations/<region>/keyRings/terraform-state/cryptoKeys/state"

# Content hashes of the image and function sources, computed per run so a
# changed source rolls out a new revision.
# keycloak_sha  = ""
# hasura_sha    = ""
# frontend_sha  = ""
# functions_sha = ""

# Not used by any resource at the moment.
# commit_sha = ""

######
# Project
###
# The Google Cloud project bootstrap.sh created, and where resources go.
project_id = "eduhub-example"
region     = "europe-west1"
zone       = "europe-west1-b"

# `production` or `staging`; serverless functions may behave differently.
environment = "staging"

######
# Network and domains
###
# URL mask of the load balancer's serverless endpoint group: <service> is the
# Cloud Run service name, so every service is reachable at its own host.
url_mask = "<service>.example.org"

# Service names; the domains become <root><extension>.<your domain>.
keycloak_service_name_root = "keycloak"
hasura_service_name_root   = "hasura"
eduhub_service_name_root   = "edu"
# Appended to every service name outside production, e.g. "-staging".
# service_name_extension = ""

# Cloudflare zone the DNS records of the services are created in.
cloudflare_zone_id = "00000000000000000000000000000000"

# Who may call the Cloud Functions directly.
# cloud_function_ingress_settings = "ALLOW_INTERNAL_ONLY"

######
# Databases (Cloud SQL)
###
# dbi_tier            = "db-f1-micro"
# dbi_availability    = "ZONAL"
# dbi_create_replica  = false
# dbi_max_connections = 250
# keycloak_db_user    = "admin"
# hasura_db_user      = "admin"
# enable_db_backup    = true

######
# Keycloak and Hasura
###
# Admin user of the Keycloak console and the functions that call its API.
keycloak_user = "admin"

# Hasura user the mail functions act as.
hasura_mail_user = "mail-user"

# hasura_graphql_enable_console = "false"
# hasura_graphql_dev_mode       = "false"
# Memory of the Hasura Cloud Run service, in binary units (Mi/Gi).
# hasura_memory_limit = "2Gi"

######
# Frontend
###
# Help documentation shown in the app.
help_docs_url = "https://docs.example.org"

######
# Matrix (course chat)
###
matrix_homeserver_url     = "https://matrix.example.org"
matrix_server_name        = "example.org"
matrix_element_client_url = "https://element.example.org"
matrix_main_space_id      = "!abcdefghijklmnop:example.org"
matrix_admin_user_id      = "@eduhub-bot:example.org"

# Feature setting: give callNodeFunction the matrix-synapse-admin-token
# secret (deactivates Matrix accounts on account deletion). Set the secret's
# value first, then turn this on.
# matrix_synapse_admin_token_enabled = false

# Feature setting: give callNodeFunction the matrix-news-bot-access-token
# secret (the News bot posts Event Announcements). Set the secret's value
# first, then turn this on.
# matrix_news_bot_access_token_enabled = false

######
# Mail (Mailgun)
###
mailgun_domain = "mail.example.org"
# Further verified sending domains; a mail is sent as its own sender only
# when that sender's domain is listed here or is mailgun_domain.
# mailgun_additional_domains = []

######
# Zoom and LimeSurvey (attendance)
###
zoom_account_id = "<zoom-account-id>"
# zoom_attendance_pre_buffer_min  = 720
# zoom_attendance_post_buffer_min = 0

lms_url                  = "https://survey.example.org"
lms_user                 = "<limesurvey-api-user>"
lms_attendance_survey_id = "123456"

######
# Formbricks and Stripe
###
# formbricks_api_url = "https://app.formbricks.com"

# Publishable key only (pk_test_... or pk_live_...); it is public by design.
stripe_publishable_key = "pk_test_000000000000000000000000"

######
# StuJo job board
###
# stujo_service_name_root = "stujo"
# Full domain of StuJo; empty falls back to <root><extension> under the
# hardcoded domain in 00_variables.tf.
# stujo_domain = ""
# Recipient of the admin notification mails about new job postings.
# stujo_admin_email = ""
# Pins the Stripe tax rate id for job posting checkouts; empty finds or
# creates it.
# stripe_tax_rate_id = ""
# Organization.id shown as seller on job posting invoices; empty uses the
# employer's organization.
# stujo_seller_organization_id = ""

# Public StuJo domain served through Cloudflare (09_stujo_net.tf). Empty
# zone and account keep that file out of the plan.
# stujo_net_zone_id    = ""
# stujo_net_account_id = ""
# stujo_net_canonical  = false
# Public host per portal while stujo_net_canonical is on (the default lists
# the stujo.net hosts).
# stujo_net_canonical_hosts = {
#   "stujo"           = "jobs.example.org"
#   "stujo-cau"       = "cau.jobs.example.org"
#   "stujo-haw-kiel"  = "haw-kiel.jobs.example.org"
#   "stujo-flensburg" = "flensburg.jobs.example.org"
# }

######
# Alerts
###
# Cloud Monitoring Slack channel (projects/<project>/notificationChannels/<id>)
# for error alerts; empty disables them.
# alert_slack_channel_id = ""
# Cost alert; needs roles/billing.costsManager on the billing account.
# enable_budget_alert = true
# At most 5 addresses; empty disables the cost alert.
# alert_budget_emails = ["ops@example.org"]

######
# Expert search embeddings
###
# vertex, or empty to turn the semantic search off.
# embedding_provider = "vertex"
# Vertex AI region; empty uses region.
# embedding_location = ""

######
# Assistant
###
# ionos, vertex, or empty to turn the Assistant off.
# assistant_llm_provider = ""
# Feature setting: give an ionos Assistant the assistant-llm-api-key secret.
# Set the secret's value first, then turn this on.
# assistant_llm_api_key_enabled = false
# Vertex AI location (eu or a europe-* region, never global).
# assistant_llm_location = "eu"
# Empty uses the provider's default model.
# assistant_llm_model = ""
# assistant_monthly_spend_cap_eur = 50
# Contact the Assistant names when it can't help.
# assistant_contact = "help@example.org"
# Prices per million tokens in EUR; without them the Assistant stays off.
# assistant_llm_price_input_eur_per_mtok  = 0.5
# assistant_llm_price_output_eur_per_mtok = 1.5

# Weekly issue report summary: ionos, vertex, off, or empty to follow the
# Assistant.
# summary_llm_provider = ""
# summary_llm_model    = ""
# summary_llm_location = "eu"
# summary_llm_price_input_eur_per_mtok  = 0.5
# summary_llm_price_output_eur_per_mtok = 1.5

######
# GitHub sync of Assistant reports (12_github_reports.tf)
###
# Feature setting: set the github-app-private-key and
# github-app-webhook-secret secrets and the values below first, then turn
# this on.
# github_reports_enabled     = false
# github_app_id              = ""
# github_app_installation_id = ""
# Repository (owner/name) the report issues are created in.
# github_issue_repo = "example-org/eduhub"
# Organization project board for new report issues; null for none.
# github_project_number = null

######
# Organization policy
###
# Deny the global Vertex AI endpoint: empty (not managed), dry_run or
# enforce. Needs roles/orgpolicy.policyAdmin at the organization.
# vertex_global_endpoint_policy = ""
