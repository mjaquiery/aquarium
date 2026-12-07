terraform {
  backend "s3" {
    key          = "infra.tfstate"
    region       = "eu-west-2"
    use_lockfile = true
    encrypt      = true
    # bucket supplied at init: -backend-config="bucket=aquarium-tfstate-$ACCOUNT"
  }
}
