# Krikbuzz Live

Follow Mumbai Waves and Delhi Kites through continuously simulated five-over matches. The score is public. Fans can join chat, make points-only predictions and ask questions about the current game. Every team, player and match is fictional.

[Design and walkthrough](ARCHITECTURE.md) · [Verification and submission](REPORT.md) · [Mobile](docs/mobile.png)

![Featured match in the desktop browser](docs/home.png)

## Test logins

- **Guest** - Open Home or Scorecard without signing in. In Ask the Match, try "Who batted first?" and compare the result with the scorecard.
- **Fan** - Choose Log in, then Create account. Use a unique test email such as fan-123456@example.org, a display name and a fresh password of 8 to 72 characters. Registration signs you in immediately. Log out from Profile and sign back in with those same credentials. Try a prediction for the next over and send a friendly chat message. Each reviewer can have an independent account.
- **Admin** - On a private checkout, set ADMIN_EMAIL and ADMIN_PASSWORD using the [environment template](.env.example), run `npm run db:seed` after database setup and sign in with those values. The automated operator test uses operator@example.org and a per-run password in an isolated schema. No public admin password is distributed. Run `npm run test:e2e` to exercise both roles.

## Feature status

| Area | Evidence and limits |
| --- | --- |
| Accounts, live feed, replay, predictions, leaderboard and chat | Implemented. Contract and browser tests cover the demo match, including role denial, locked picks and reconnects. |
| Commentary, Ask, moderation and three-highlight recaps | Local model with constrained outputs. An instant fallback keeps scores live when inference is unavailable. |
| Scaling | Two local gateway processes tested with Redis. Deployment on separate hosts remains unverified. |
| Offline and accessibility | Previously loaded scorecard works offline. Keyboard journey tested. Windows Narrator read the skip link and score in Edge. |
| Voice and wicket notifications | Browser handlers tested. Physical phone delivery and speech recognition remain unverified. |
| Hosting | The laptop-backed preview can expire. Independent availability through January 31 is unverified. |

## AI usage log

| Work | Tool or model | Use and verification |
| --- | --- | --- |
| Development, December 25-27 | OpenAI Codex | Assisted with implementation, fixes, tests, Android packaging and documentation. Checked work with TypeScript, lint, unit and contract tests, browser journeys and load tests. |
| Parallel development | Antigravity | Also used during development. Individual changes were not tracked separately by assistant. |
| Runtime | Local Qwen2.5-0.5B-Instruct via node-llama-cpp | Selects constrained commentary, moderation decisions, match answers and highlights. The server computes the figures and declines unsupported questions. The container check runs without network access. |
| Speech input | Browser or Android speech recognizer | Produces a transcript for review before sending. Device speech services may process audio externally. |

See [verification results](REPORT.md) and [walkthrough](WALKTHROUGH.md) for test scope and examples.

## This Windows checkout

Keep the original application on 3000. This separate project uses **http://127.0.0.1:3100**. Use the exact hostname because the server verifies WebSocket origins. The machine-specific .runtime directory, model, database and .env are deliberately excluded from Git.

```powershell
cd C:\Users\kavya\Krikbuzz-Round2
powershell.exe -NoProfile -File .\start-local.ps1
```

The launcher checks for the local PostgreSQL and Redis listeners and starts missing ones before serving the compiled application. If already healthy it leaves the running process alone. This convenience launcher requires this checkout's private .runtime files. For another computer follow the clean setup below. Never expose the old portable Redis used for local testing to a network.

## Clean setup

Use Node 24 LTS, npm and Docker Compose v2, or supply PostgreSQL and Redis yourself. Run from the repository root. On Windows use npm.cmd and npx.cmd if PowerShell blocks npm.ps1. Use a private database with CREATE permissions for migrations. Tests create isolated schemas, so only use a development database for tests.

```powershell
npm.cmd ci --ignore-scripts
Copy-Item .env.example .env
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
node -e "console.log(require('web-push').generateVAPIDKeys())"
```

Edit the new .env privately before continuing. Generate separate random secrets for JWT_SECRET and POSTGRES_PASSWORD. Replace change-me in DATABASE_URL with the same URL-safe PostgreSQL password. Configure the operator email and a unique 12–72 byte password if using db:seed. Never commit generated values. Use the public and private push keys from the second command and a real mailto contact. Select an unused port and set APP_ORIGIN to the matching origin without a trailing slash.

```powershell
docker compose up -d --wait
npm.cmd run setup-model
npm.cmd run db:migrate
npm.cmd run db:seed
npm.cmd run dev
```

Compose starts PostgreSQL 17 and Redis 7 on loopback. Skip Compose when using existing services. The optional seed creates or rotates an operator and refuses to elevate a fan. Launch itself migrates and creates demo under an advisory lock. Remove the admin password from persistent configuration after seeding. Dev compiles React once and watches the backend. Rerun it after UI edits. For a compiled run use `npm run build` then `npm start`. Use one server command at a time. The default clean setup opens at http://localhost:3000.

### Configuration

|Variable|Use|
|---|---|
|PORT, HOST, APP_ORIGIN, NODE_ENV|Defaults 3000, loopback, http://localhost:3000 and development. Set production, bind 0.0.0.0 and supply the final HTTPS origin on the host.|
|DATABASE_URL, REDIS_URL|Postgres connection and Redis URI. Use private services with TLS as supported. Omitting Redis is only for single-process development and uses a per-process rolling window.|
|JWT_SECRET, JWT_EXPIRES_IN|At least 32 random characters, expiry such as 7d. Rotate to invalidate issued tokens.|
|ADMIN_EMAIL, ADMIN_PASSWORD|Only for the one-off db:seed step.|
|DEMO_MATCH_ID, DEMO_OVERS_PER_INNINGS|demo, 5 by default. The existing match retains its original length.|
|SIMULATOR_ENABLED, SIMULATION_INTERVAL_MS|true and 2500. Valid 200–3000. The scheduler reserves headroom near three seconds.|
|AI_PROVIDER|local by default. compatible is an explicit opt-in. off is for failure testing. test requires NODE_ENV=test.|
|AI_API_KEY, AI_MODEL, AI_BASE_URL|Only for compatible. Supply a chat-completions model, private key and HTTPS API prefix ending before /chat/completions. This mode transmits data to that service.|
|VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT|Required in production. Keep a stable pair. Use a mailto contact.|
|TRUSTED_PROXIES|Optional comma-separated trusted proxy addresses or CIDRs. Configure only verified ingress peers for accurate client IP limits.|

The setup-model command downloads a pinned Qwen2.5 0.5B Instruct GGUF from Hugging Face once and verifies SHA-256. Local inference uses node-llama-cpp CPU binaries without external AI calls. Use `npm run check-ai` to check the real model. Do not enable compatible mode unless explicitly intended. Push uses browser vendor services and optional voice recognition may use the browser provider. Neither is needed for typed questions.

## Contract

The React 19 client uses TypeScript, Vite, Tailwind, React Router, TanStack Query, Lucide, Recharts and native WebSockets. Express and ws serve a single origin. See shared/types.ts for wire types. JSON requests use Content-Type application/json. For protected operations send `Authorization: Bearer <token>`. Public signup always creates a fan. Errors return error and message. Match routes below use `M = /api/matches/demo`.

|Method and path|Body or query|Result|
|---|---|---|
|GET /api/health|—|{"status":"ok"}|
|POST /api/auth/signup|email, password, name|token and user with id, email, name and role|
|POST /api/auth/login|email, password|token and user|
|GET /api/auth/me, POST /api/auth/logout|Bearer|user or ok|
|GET /api/matches|—|matches array including demo state|
|GET M or M/scorecard|—|latest state and teams|
|GET M/balls?since=15|nonnegative integer|balls array in strict ascending order after 15 up to the request snapshot|
|POST M/predictions|Bearer, {"innings":1,"over":3,"bucket":"6-10"}|accepted pick or 409 if duplicate or closed. Take innings and over from state.next.|
|GET M/predictions/me|Bearer|picks with pending null, void -1 or awarded points|
|GET M/leaderboard|—|leaderboard with rank, userId, name, points, correct, total and accuracy|
|GET M/chat|—|last 50 accepted messages in chronological order|
|POST M/chat|Bearer, {"text":"Great shot!"}|chat message, 422 for abuse, 429 for excess, 503 if moderation unavailable|
|POST M/ask|{"question":"Who is the top scorer?"}|answer and as-of seq|
|GET M/summary|—|latest summary or null|
|POST M/simulate|administrator Bearer|one ball, 401 missing or 403 fan|
|GET /api/admin/status|administrator Bearer|service metrics and grouped moderation counts|
|POST /api/push/test|Bearer, endpoint from the signed-in fan's saved subscription|accepted on push provider acknowledgement, 404 for missing subscription, 503 on provider failure|
|GET /api/push/key|—|public key|
|POST /api/push/subscribe, DELETE /api/push/unsubscribe|Bearer, PushSubscription JSON or endpoint for delete|ok|

```js
const feed = new WebSocket(location.origin.replace(/^http/, "ws") + "/ws?matchId=demo&since=15")
feed.onmessage = event => console.log(JSON.parse(event.data))
```

Only ball events advance the cursor. Other types are commentary, chat, leaderboard, innings_summary, match_update, prediction_update, wicket, ready and error. Read ARCHITECTURE.md for replay and data ownership.

## Verification

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run build
npm.cmd test
npm.cmd run test:e2e
npm.cmd run test:load
```

Playwright uses installed Edge on Windows. On Linux install Chromium using `npx playwright install --with-deps chromium`. Browser tests launch port 3217 with isolated tables and controlled AI. The load test needs the regular running server and uses APP_ORIGIN or LOAD_ORIGIN. Run on the server machine for comparable timestamps. To check two instances start a second terminal with `$env:PORT='3101'` then `npm.cmd start` against the same PostgreSQL, Redis, JWT secret and APP_ORIGIN. Connect two ws clients without an Origin header to the two ports or use a proxy serving the configured origin. Compare their sequences. The routes test boots two independent gateways in one process and checks cross-gateway distribution and shared limits.

## Release procedure

No hosting is created by these files. Review charges before using render.yaml, which specifies a paid always-on container. Provision durable managed PostgreSQL and Redis separately. Build the Dockerfile on Linux x64 with model-download access and enough CPU and memory for inference. Supply the private connection URLs, canonical origin and push settings. Render supplies PORT. Use its HTTPS endpoint and preserve WebSocket upgrades. Keep one always-on replica initially. After startup check /api/health, run the seed from a private shell, clear seed variables and test WSS, moderation, replay and push on the final URL. Review proxy settings and the host's idle timeout. Never run the integration tests on production.

Enable encrypted managed backups and point-in-time recovery. Also take a pg_dump custom-format backup before migrations. Restore with pg_restore into an empty staging database first, check the simulator sequence against max(seq), inspect pending jobs and replay several deliveries. Pause writers during cutover. Restore the same VAPID pair, rotate JWT secrets if compromised, point all replicas at the restored database and restart. Redis can repopulate signals and rate limits naturally. A restore to an earlier cursor requires clients to recover a new snapshot.

## Browser features and limitations

Install the app through a supporting browser after one successful load. The offline shell shows the last public score with an update time. Online actions resume after catch-up. Enable or disable wicket alerts in Profile on HTTPS or trusted loopback. Voice input requires speech recognition and microphone permission. Review before sending. Use Profile > Send test notification to check the current subscription. Acceptance by the push service does not guarantee delivery to a device. To test voice, open Ask AI, press Voice, say "How many sixes?", stop and review the text before sending. Browser and OS support varies. Both features require device checks before release. See REPORT.md for the verification boundary.
