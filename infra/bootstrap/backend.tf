# Rename to backend.tf after the first apply, then: terraform init -migrate-state -backend-config="bucket=aquarium-tfstate-$ACCOUNT"
terraform {
  backend "s3" {
    key          = "bootstrap.tfstate"
    region       = "eu-west-2"
    use_lockfile = true
    encrypt      = true
  }
}
