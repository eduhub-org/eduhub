###############################################################################
# Basic information on the used cloud provider
#####

# OpenTofu settings: version, state backend and state encryption (ADR 0013)
terraform {
  # CI pins one exact OpenTofu version (OPENTOFU_VERSION in the
  # infrastructure workflows); keep this in step with it. State encryption
  # needs OpenTofu 1.7 or later, so an older binary refuses to run.
  required_version = "~> 1.13.12"

  # State lives in a GCS bucket in the environment's own project, created by
  # infrastructure/bootstrap/bootstrap.sh. The bucket is passed at init:
  #   tofu init -backend-config="bucket=<project-id>-tfstate"
  backend "gcs" {
    prefix = "application"
  }

  # The state (and any saved plan) is encrypted on the client with the
  # environment's Cloud KMS key before it is written. Every write uses
  # method.aes_gcm.state. `enforced` makes OpenTofu refuse plain text; for
  # the state it is off only while the migration fallback below exists.
  encryption {
    key_provider "gcp_kms" "state" {
      kms_encryption_key = var.state_encryption_key
      key_length         = 32
    }
    method "aes_gcm" "state" {
      keys = key_provider.gcp_kms.state
    }

    # MIGRATION ONLY, REMOVE AFTERWARDS: lets the first run read the
    # plain-text state moved over from the previous backend; that run writes
    # it back encrypted. Once staging and production have each written their
    # state encrypted (ADR 0013, decision 6), delete this method and the
    # fallback below, and set the state's `enforced` to true. OpenTofu
    # refuses an unencrypted fallback while `enforced` is true.
    method "unencrypted" "migration" {}

    state {
      method   = method.aes_gcm.state
      enforced = false # MIGRATION ONLY: true once the fallback is gone

      # MIGRATION ONLY, REMOVE AFTERWARDS (see the method above).
      fallback {
        method = method.unencrypted.migration
      }
    }
    plan {
      method   = method.aes_gcm.state
      enforced = true
    }
  }

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 6.14.0"
    }
    google-beta = {
      source  = "hashicorp/google-beta"
      version = "~> 6.14.0"
    }
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "~> 3.0"
    }

  }
}

# Define basic Google and Google Beta project settings
provider "google" {
  project = var.project_id
  region  = var.region
  zone    = var.zone
}
provider "google-beta" {
  project = var.project_id
  region  = var.region
  zone    = var.zone
}
# Cloudflare: the provider reads a scoped API token from the environment
# variable CLOUDFLARE_API_TOKEN (in CI from the cloudflare-api-token secret).
provider "cloudflare" {}

#####

# Retrieve data object for the above defined provider project
data "google_project" "eduhub" {
}

# Retrieve the Google IAM policy that allows anyone on the Internet to invoke/run the 
# cloud run module this IAM policy is applied to
data "google_iam_policy" "noauth_invoker" {
  binding {
    role = "roles/run.invoker"
    members = [
      "allUsers",
    ]
  }
}
