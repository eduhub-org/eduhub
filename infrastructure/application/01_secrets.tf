###############################################################################
# Secret Manager Resources
###############################################################################
#
# This file defines:
#
# 1. All Google Secret Manager secrets used across the application
#    - Authentication secrets (NextAuth, Keycloak)
#    - Database credentials
#    - API keys (Zoom, Mailgun)
#    - Service communication secrets (Cloud Functions, Hasura)
#
# 2. Secret values (ADR 0013, decision 3)
#    - Terraform creates the secrets as empty containers and never sees the
#      values of the secrets only the services read. They are added with
#      `gcloud secrets versions add`, and every reference reads "latest".
#    - Exception: the Cloud SQL passwords, which Terraform reads below to set
#      them on the database users, and hasura_db_url, which it still writes
#      from the Hasura password and the instance's private IP.
#    - A "latest" reference to a secret without a version fails the
#      deployment: set the value first, then the setting that references it.
#
# 3. IAM bindings for the default compute engine service account
#    - All IAM bindings that grant the default compute service account 
#      (${project_number}-compute@developer.gserviceaccount.com) access to secrets
#      are centralized here
#    - This provides a single place to audit all secret access for this account
#
# NOTE: Service-specific IAM bindings for other service accounts should be kept
# in their respective service files (e.g., 04_keycloak.tf, 05_hasura.tf) for better
# organization and to keep service configurations self-contained.
###############################################################################

# ===== NextAuth Secret =====
resource "google_secret_manager_secret" "nextauth_secret" {
  provider  = google-beta
  secret_id = "nextauth-secret"
  replication {
    auto {}
  }
}

# ===== Keycloak Hasura Client Secret =====
resource "google_secret_manager_secret" "keycloak_hasura_client_secret" {
  provider  = google-beta
  secret_id = "keycloak-hasura-client-secret"
  replication {
    auto {}
  }
}

# ===== Keycloak Admin Password =====
resource "google_secret_manager_secret" "keycloak_pw" {
  provider  = google-beta
  secret_id = "keycloak-pw"
  replication {
    auto {}
  }
}

# ===== Keycloak DB Password =====
resource "google_secret_manager_secret" "keycloak_db_pw" {
  provider  = google-beta
  secret_id = "keycloak-db-pw"
  replication {
    auto {}
  }
}

# bootstrap.sh creates this secret, because its value must exist before the
# first apply. On a new project the import adopts it instead of failing with
# "already exists"; where the secret is in the state already, it does nothing.
import {
  to = google_secret_manager_secret.keycloak_db_pw
  id = "projects/${var.project_id}/secrets/keycloak-db-pw"
}

# ===== Cloud SQL passwords, read to set them on the SQL users (03_databases.tf) =====
# The Hasura password has no secret of its own here: bootstrap.sh creates
# hasura-db-pw, and the services read hasura_db_url instead.
data "google_secret_manager_secret_version" "keycloak_db_pw" {
  provider = google-beta
  secret   = google_secret_manager_secret.keycloak_db_pw.secret_id
}

data "google_secret_manager_secret_version" "hasura_db_pw" {
  provider = google-beta
  secret   = "hasura-db-pw"
}

# ===== Hasura Cloud Function Secret =====
resource "google_secret_manager_secret" "cloud_function" {
  provider  = google-beta
  secret_id = "cloud-function"
  replication {
    auto {}
  }
}

# ===== Hasura GraphQL Admin Key =====
resource "google_secret_manager_secret" "hasura_graphql_admin_key" {
  provider  = google-beta
  secret_id = "hasura-graphql-admin-key"
  replication {
    auto {}
  }
}

# ===== Hasura DB URL =====
resource "google_secret_manager_secret" "hasura_db_url" {
  provider  = google-beta
  secret_id = "hasura-db-url"
  replication {
    auto {}
  }
}

# bootstrap.sh creates this secret too, to give the terraform account read
# access to it: the provider reads the version below back on every plan. See
# the import of keycloak_db_pw above.
import {
  to = google_secret_manager_secret.hasura_db_url
  id = "projects/${var.project_id}/secrets/hasura-db-url"
}

# sslmode=require: libpq defaults to "prefer", which silently falls back to
# plaintext if TLS cannot be negotiated. Cloud SQL accepts TLS on the private IP
# with its own server certificate, so no client certificate is needed.
resource "google_secret_manager_secret_version" "hasura_db_url" {
  provider    = google-beta
  secret      = google_secret_manager_secret.hasura_db_url.name
  secret_data = "postgres://${var.hasura_db_user}:${data.google_secret_manager_secret_version.hasura_db_pw.secret_data}@${google_sql_database_instance.default.private_ip_address}:5432/${google_sql_database.hasura.name}?sslmode=require"
}

# ===== Cloud Function Secrets =====
resource "google_secret_manager_secret" "zoom_api_key" {
  provider  = google-beta
  secret_id = "zoom-api-key"
  replication {
    auto {}
  }
}

resource "google_secret_manager_secret" "zoom_api_secret" {
  provider  = google-beta
  secret_id = "zoom-api-secret"
  replication {
    auto {}
  }
}

resource "google_secret_manager_secret" "lms_password" {
  provider  = google-beta
  secret_id = "lms-password"
  replication {
    auto {}
  }
}

# ===== Hasura Mail Password =====
resource "google_secret_manager_secret" "hasura_mail_pw" {
  provider  = google-beta
  secret_id = "hasura-mail-pw"
  replication {
    auto {}
  }
}

# ===== Mailgun API Key =====
resource "google_secret_manager_secret" "mailgun_api_key" {
  provider  = google-beta
  secret_id = "mailgun-api-key"
  replication {
    auto {}
  }
}

# ===== Formbricks API Key =====
resource "google_secret_manager_secret" "formbricks_api_key" {
  provider  = google-beta
  secret_id = "formbricks-api-key"
  replication {
    auto {}
  }
}

# ===== Ghost Newsletter Credentials Encryption Key =====
resource "google_secret_manager_secret" "ghost_newsletter_credentials_encryption_key" {
  provider  = google-beta
  secret_id = "ghost-newsletter-credentials-encryption-key"
  replication {
    auto {}
  }
}

# ===== Guest Token Secret =====
# Signs guest manage links (/guest/manage). Anyone holding it can manage or
# erase any guest's data; rotating it breaks every link already emailed.
resource "google_secret_manager_secret" "guest_token_secret" {
  provider  = google-beta
  secret_id = "guest-token-secret"
  replication {
    auto {}
  }
}

# ===== MCP Proposal Secret =====
# Signs the Proposed Changes of the EduHub MCP server (pages/api/mcp, ADR 0006)
# between propose and apply. Rotating it only invalidates proposals not yet applied.
resource "google_secret_manager_secret" "mcp_proposal_secret" {
  provider  = google-beta
  secret_id = "mcp-proposal-secret"
  replication {
    auto {}
  }
}

# ===== Stripe Secret Key =====
resource "google_secret_manager_secret" "stripe_secret_key" {
  provider  = google-beta
  secret_id = "stripe-secret-key"
  replication {
    auto {}
  }
}

# ===== Stripe Webhook Secret =====
resource "google_secret_manager_secret" "stripe_webhook_secret" {
  provider  = google-beta
  secret_id = "stripe-webhook-secret"
  replication {
    auto {}
  }
}

# ===== Matrix Admin Access Token =====
resource "google_secret_manager_secret" "matrix_admin_access_token" {
  provider  = google-beta
  secret_id = "matrix-admin-access-token"
  replication {
    auto {}
  }
}

# ===== Matrix Synapse Admin Token (account deletion only) =====
resource "google_secret_manager_secret" "matrix_synapse_admin_token" {
  provider  = google-beta
  secret_id = "matrix-synapse-admin-token"
  replication {
    auto {}
  }
}

# ===== Matrix News bot token (Event Announcements) =====
resource "google_secret_manager_secret" "matrix_news_bot_access_token" {
  provider  = google-beta
  secret_id = "matrix-news-bot-access-token"
  replication {
    auto {}
  }
}

# =========================================================================================
# IAM bindings for default compute engine service account
#
# The Cloud Run services (Keycloak, Hasura, edu, StuJo) run as this account.
# The cloud functions do not any more: each has a dedicated account or the
# shared custom_cloud_function_account (06_cloud-functions.tf), so a secret
# only a function reads (HASURA_MAIL_PW, MAILGUN_API_KEY) is not granted here.
# =========================================================================================
resource "google_secret_manager_secret_iam_member" "nextauth_secret" {
  secret_id  = google_secret_manager_secret.nextauth_secret.id
  role       = "roles/secretmanager.secretAccessor"
  member     = "serviceAccount:${data.google_project.eduhub.number}-compute@developer.gserviceaccount.com"
  depends_on = [google_secret_manager_secret.nextauth_secret]
}

resource "google_secret_manager_secret_iam_member" "keycloak_hasura_client_secret" {
  secret_id  = google_secret_manager_secret.keycloak_hasura_client_secret.id
  role       = "roles/secretmanager.secretAccessor"
  member     = "serviceAccount:${data.google_project.eduhub.number}-compute@developer.gserviceaccount.com"
  depends_on = [google_secret_manager_secret.keycloak_hasura_client_secret]
}

resource "google_secret_manager_secret_iam_member" "hasura_graphql_admin_key" {
  secret_id  = google_secret_manager_secret.hasura_graphql_admin_key.id
  role       = "roles/secretmanager.secretAccessor"
  member     = "serviceAccount:${data.google_project.eduhub.number}-compute@developer.gserviceaccount.com"
  depends_on = [google_secret_manager_secret.hasura_graphql_admin_key]
}

resource "google_secret_manager_secret_iam_member" "hasura_db_url" {
  secret_id  = google_secret_manager_secret.hasura_db_url.id
  role       = "roles/secretmanager.secretAccessor"
  member     = "serviceAccount:${data.google_project.eduhub.number}-compute@developer.gserviceaccount.com"
  depends_on = [google_secret_manager_secret.hasura_db_url]
}

resource "google_secret_manager_secret_iam_member" "keycloak_pw" {
  secret_id  = google_secret_manager_secret.keycloak_pw.id
  role       = "roles/secretmanager.secretAccessor"
  member     = "serviceAccount:${data.google_project.eduhub.number}-compute@developer.gserviceaccount.com"
  depends_on = [google_secret_manager_secret.keycloak_pw]
}

resource "google_secret_manager_secret_iam_member" "keycloak_db_pw" {
  secret_id  = google_secret_manager_secret.keycloak_db_pw.id
  role       = "roles/secretmanager.secretAccessor"
  member     = "serviceAccount:${data.google_project.eduhub.number}-compute@developer.gserviceaccount.com"
  depends_on = [google_secret_manager_secret.keycloak_db_pw]
}

resource "google_secret_manager_secret_iam_member" "cloud_function" {
  secret_id  = google_secret_manager_secret.cloud_function.id
  role       = "roles/secretmanager.secretAccessor"
  member     = "serviceAccount:${data.google_project.eduhub.number}-compute@developer.gserviceaccount.com"
  depends_on = [google_secret_manager_secret.cloud_function]
}

resource "google_secret_manager_secret_iam_member" "formbricks_api_key" {
  secret_id  = google_secret_manager_secret.formbricks_api_key.id
  role       = "roles/secretmanager.secretAccessor"
  member     = "serviceAccount:${data.google_project.eduhub.number}-compute@developer.gserviceaccount.com"
  depends_on = [google_secret_manager_secret.formbricks_api_key]
}

resource "google_secret_manager_secret_iam_member" "ghost_newsletter_credentials_encryption_key" {
  secret_id  = google_secret_manager_secret.ghost_newsletter_credentials_encryption_key.id
  role       = "roles/secretmanager.secretAccessor"
  member     = "serviceAccount:${data.google_project.eduhub.number}-compute@developer.gserviceaccount.com"
  depends_on = [google_secret_manager_secret.ghost_newsletter_credentials_encryption_key]
}

resource "google_secret_manager_secret_iam_member" "stripe_secret_key" {
  secret_id  = google_secret_manager_secret.stripe_secret_key.id
  role       = "roles/secretmanager.secretAccessor"
  member     = "serviceAccount:${google_service_account.custom_cloud_function_account.email}"
  depends_on = [google_secret_manager_secret.stripe_secret_key]
}

resource "google_secret_manager_secret_iam_member" "stripe_webhook_secret" {
  secret_id  = google_secret_manager_secret.stripe_webhook_secret.id
  role       = "roles/secretmanager.secretAccessor"
  member     = "serviceAccount:${google_service_account.custom_cloud_function_account.email}"
  depends_on = [google_secret_manager_secret.stripe_webhook_secret]
}

# The edu Cloud Run service hosts the Stripe webhook handler and sets no
# service_account_name, so it runs as the default compute service account —
# the two bindings above only cover the cloud function. These bindings are
# per-member, so granting the compute account does not revoke that access.
resource "google_secret_manager_secret_iam_member" "stripe_secret_key_eduhub" {
  secret_id  = google_secret_manager_secret.stripe_secret_key.id
  role       = "roles/secretmanager.secretAccessor"
  member     = "serviceAccount:${data.google_project.eduhub.number}-compute@developer.gserviceaccount.com"
  depends_on = [google_secret_manager_secret.stripe_secret_key]
}

resource "google_secret_manager_secret_iam_member" "stripe_webhook_secret_eduhub" {
  secret_id  = google_secret_manager_secret.stripe_webhook_secret.id
  role       = "roles/secretmanager.secretAccessor"
  member     = "serviceAccount:${data.google_project.eduhub.number}-compute@developer.gserviceaccount.com"
  depends_on = [google_secret_manager_secret.stripe_webhook_secret]
}

resource "google_secret_manager_secret_iam_member" "mcp_proposal_secret" {
  secret_id  = google_secret_manager_secret.mcp_proposal_secret.id
  role       = "roles/secretmanager.secretAccessor"
  member     = "serviceAccount:${data.google_project.eduhub.number}-compute@developer.gserviceaccount.com"
  depends_on = [google_secret_manager_secret.mcp_proposal_secret]
}
