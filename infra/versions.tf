terraform {
  required_version = ">= 1.10"
  required_providers {
    aws     = { source = "hashicorp/aws", version = "~> 6.0" }
    archive = { source = "hashicorp/archive", version = "~> 2.0" }
  }
}

locals {
  tags = {
    "project-name" = "oxrse"
    project        = "aquarium-arena"
    managed-by     = "terraform"
    component      = "app"
  }
}

provider "aws" {
  region = "eu-west-2"
  default_tags { tags = local.tags }
}

# CloudFront certificates must live in us-east-1
provider "aws" {
  alias  = "us_east_1"
  region = "us-east-1"
  default_tags { tags = local.tags }
}
