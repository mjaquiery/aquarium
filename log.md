2026-12-07 - 0.4FTE:
- clickable mockup of the aquarium fitness simulator (tank, leaderboards, designer, queue, mock Cognito sign-in); mockup/index.html
- tuned design: 3-5 min top lifetimes, shared 180s starve time with size-scaled meals, drop interval 60s - 5s/empty slot, probabilistic size advantage
- agreed direction: serverless AWS, coarse server ticks with client interpolation, anonymous viewing, sign-up only to create a creature (TF/CI not started)
- built the app as a local dev stack (no TF/CI yet): shared headless sim, lazy-tick Node server with versioned store and mock auth, API-driven web client; 26 tests passing
