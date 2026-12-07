output "url" { value = "https://${var.domain}" }
output "deploy_role_arn" { value = aws_iam_role.deploy.arn }
output "lambda_function" { value = aws_lambda_function.api.function_name }
output "web_bucket" { value = aws_s3_bucket.web.id }
output "distribution_id" { value = aws_cloudfront_distribution.site.id }
output "user_pool_id" { value = aws_cognito_user_pool.players.id }
output "user_client_id" { value = aws_cognito_user_pool_client.web.id }
