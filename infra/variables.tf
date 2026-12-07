variable "zone_name" {
  type    = string
  default = "oxrse.uk"
}

variable "domain" {
  type    = string
  default = "aquarium.oxrse.uk"
}

# As it appears in the OIDC `sub` claim: this repo uses immutable IDs (owner@id/repo@id), not owner/repo
variable "github_repo" {
  type    = string
  default = "mjaquiery@29707911/aquarium@1486762064"
}

variable "deploy_branch" {
  type    = string
  default = "main"
}
