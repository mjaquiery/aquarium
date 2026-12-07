2026-12-07 - 0.4FTE:
- clickable mockup of the aquarium fitness simulator (tank, leaderboards, designer, queue, mock Cognito sign-in); mockup/index.html
- tuned design: 3-5 min top lifetimes, shared 180s starve time with size-scaled meals, drop interval 60s - 5s/empty slot, probabilistic size advantage
- agreed direction: serverless AWS, coarse server ticks with client interpolation, anonymous viewing, sign-up only to create a creature (TF/CI not started)
- built the app as a local dev stack (no TF/CI yet): shared headless sim, lazy-tick Node server with versioned store and mock auth, API-driven web client; 26 tests passing
- terraform: infra/bootstrap (account-namespaced S3 state bucket, native lockfile) and infra/ (DynamoDB, Cognito, Lambda, S3+CloudFront, ACM, Route53, scoped GitHub OIDC deploy role); validated, not applied
- app for deploy: transport-independent handler, DynamoDB store, Cognito auth (JWKS-verified ID tokens), Lambda entry, GitHub Actions deploy workflow; Lambda memory 512; dead-list cap 300 for the DynamoDB item limit; 29 tests passing
