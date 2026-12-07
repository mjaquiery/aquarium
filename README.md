# Aquarium Arena

Creature-survival simulator. Players design creatures; a shared tank runs the fights; leaderboards rank who lasts longest.

## Run (local dev stack)

    npm run dev        # http://localhost:8080 ; state in .data/
    npm test

`SIM_SPEED=10 npm run dev` runs tank time 10x faster to see a full cycle. `PORT`, `DATA_DIR` also work. No dependencies.

## Layout

- `shared/sim.mjs`  headless simulation + rules (also imported by the browser for the breakdown maths)
- `server/game.mjs` lazy ticks: the sim catches up to wall-clock only when someone reads or writes
- `server/store.mjs` versioned document store (memory/file). A DynamoDB store with a conditional write on `version` is the deploy swap
- `server/auth.mjs` local stand-in for Cognito (bearer token -> stable `sub`, username after first login)
- `web/` client; polls `/api/state` every 2s and animates between snapshots using each creature's velocity
- `mockup/` the original clickable, fully simulated prototype

## Local-only shortcuts (replace when deploying)

- Auth is mocked: sessions never expire, sign-out only clears the browser token, no rate limiting.
- Catch-up is capped at 15 min of tank time, so a long-idle tank restarts mid-cycle rather than simulating hours.
- The dead list keeps the 1000 longest-lived creatures.
