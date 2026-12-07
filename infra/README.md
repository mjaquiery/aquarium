# Infra

- `bootstrap/` state bucket `aquarium-tfstate-<account-id>`. Applied once.
- `./` the stack: DynamoDB, Cognito, Lambda + function URL, S3 + CloudFront, ACM, Route53 (`aquarium.oxrse.uk`), and the GitHub Actions deploy role.

App code is **not** managed here: Lambda code/handler are `ignore_changes`; CI ships code and `web/` using the `aquarium-arena-deploy` role (output `deploy_role_arn`).

## First time

    export AWS_REGION=eu-west-2
    ACCOUNT=$(aws sts get-caller-identity --query Account --output text)

    # 1. state bucket (local state)
    cd infra/bootstrap
    terraform init && terraform apply

    # 2. move bootstrap state into the bucket
    mv backend.tf.disabled backend.tf
    terraform init -migrate-state -backend-config="bucket=aquarium-tfstate-$ACCOUNT"

    # 3. the stack
    cd .. && terraform init -backend-config="bucket=aquarium-tfstate-$ACCOUNT"
    terraform apply

## App deploys (no terraform)

Push to `main` runs `.github/workflows/deploy.yml`: tests, zip `server/ shared/` to the Lambda, sync `web/` and `shared/` to S3, invalidate CloudFront. After the first infra apply, set the repo variables:

    cd infra
    gh variable set DEPLOY_ROLE_ARN --body "$(terraform output -raw deploy_role_arn)"
    gh variable set WEB_BUCKET      --body "$(terraform output -raw web_bucket)"
    gh variable set DISTRIBUTION_ID --body "$(terraform output -raw distribution_id)"
