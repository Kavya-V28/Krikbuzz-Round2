# India AI Open Round 2 · implementation report

Local verification on Windows, 25-26 December 2026. This records development checks. The [first GitHub Actions run](https://github.com/Kavya-V28/Krikbuzz-Round2/actions/runs/51819225590) passed. Public deployment and personal verification by the entrant remain outstanding.

## Release checks on 26 December

- [x] Public repository, README and architecture guide verified. See the [20-minute rehearsal](WALKTHROUGH.md).
- [x] Public preview tested with 50 clients. For sequences 1725 through 1732 the 380 live measurements had a 30 ms median, 47 ms p95 and 158 ms maximum. Ten clients reconnected and recovered 20 deliveries. No gaps, duplicates or socket errors were observed in this short test.
- [x] Redis fan-out exercised on two local server processes with 25 clients per process. Maximum latency was 41 ms. This does not measure two hosted machines.
- [x] An earlier public sample of 100 consecutive deliveries had AI commentary on every delivery. The maximum interval was 2.617 seconds. Ask returned the correct batting order, top scorer and score and declined an unknown attendance figure.
- [x] Browser release tests cover keyboard navigation, theme change, accessible scorecard labels, Ask, offline reload, recovery and missed wicket counting. Automated axe-core 4.10.3 WCAG 2.0 and 2.1 A/AA checks found no violations on nine public views at 375 and 1440 pixels in both themes after a contrast correction. The views were home, live, scorecard, predictions, leaderboard, chat, Ask, login and signup.
- [x] Android 1.4 signed and download checksum matched. The Android app requests periodic background checks every 15 minutes. Delivery can be delayed by the device.
- [ ] Physical phone notification, voice recognition and a manual screen-reader session remain unconfirmed. Automated checks cannot certify these.
- [ ] Independent hosting, retesting on that URL and entrant submission remain open. Do not submit a laptop-dependent URL.

## Project map

|Path|Contents|
|---|---|
|client/src and client/public|React UI, live feed, account and fan features, service worker, manifest and icons|
|shared/types.ts|Typed score, API and socket payloads|
|server/src|Express API, configuration, authentication, database, scoring, scheduling, sockets, AI and jobs|
|server/migrations/001.sql|PostgreSQL constraints, indexes and ranking view|
|scripts|Model setup, database tools, controlled test setup and WebSocket load test|
|server/tests and e2e|Vitest, Supertest and Playwright|
|docs|14 browser screenshots from isolated test data|
|Dockerfile, docker-compose.yml, render.yaml, .github/workflows|Container, local infrastructure, proposed hosting and CI|
|README.md and ARCHITECTURE.md|Installation, environment, exact contract, release runbook, diagrams and walkthrough answers|

## Requirement review

|Area|Implementation and evidence|
|---|---|
|M1 authentication|Fan signup, login, profile, logout, JWT expiration, bcrypt, revoked sessions, role checks and seeded admin. Illegal elevation, duplicate email, invalid credentials, expiration, unauthorized simulation and operator simulation exercised.|
|M2 live feed|Persisted demo, two fictional teams, five overs per innings, invalid delivery handling, scorecards and continuous cycles. Scoring tests exercise legal count, extras, wickets, strike and result. Restart retained progress.|
|M3 sockets|Native ws, ordered durable replay, heartbeats, cursor deduplication, reconciliation, retry and four connection states. Both 50-client tests passed locally.|
|M4 predictions|Upcoming over only, serialized validation, unique key, exact and adjacent scoring, partial settlement, voided future overs and ranked results. Concurrent attempts exercised.|
|M5 chat|Authenticated writes, persistent history, WebSocket notification, AI screening before publishing and atomic shared Redis limit. Tests cover 400, 422 and 429 outcomes.|
|M6 AI|Local model selects bounded factual commentary, classifies chat, interprets questions and selects grounded answers. Fallback, moderation failure and unsupported questions tested. Numerical text comes from server calculations.|
|M7 product|Home, live match, scorecard chart, predictions, rankings, fan chat, questions, account, role-specific dashboard, light and dark themes. Desktop and 375 px mobile reviewed. No formal accessibility certification.|
|G1|Two gateway instances on separate listeners in one test process share PostgreSQL and Redis. Durable outbox replay also covers signal loss. Independent production hosts remain untested.|
|G2|Exactly three grounded highlights. Observed a persisted model-selected innings 6 recap through the running API.|
|Bonus|Offline shell and cached score verified in Edge. Voice review and authenticated Web Push implemented. Edge received injected push events and deduplicated repeated wicket alerts. A speech test double verified review, stop, send and denial. Real microphone transcription, push provider delivery and OS installation remain device checks.|

The exact path, method, body, authentication and response inventory is in [README](README.md#contract). Required paths are implemented. Ask includes seq alongside answer as requested for freshness. Only demo exists. API compatibility is based on local checks and code inspection. No official evaluator ran.

## Recorded checks

- npm ci --ignore-scripts completed in a clean dependency directory. npm audit reported zero vulnerabilities. tar 8.2.1 is pinned to address advisories. npm ls tar flags the mismatch with cmake-js's declared 7.x range. Runtime uses installed CPU binaries. Building llama.cpp from source was not tested.
- ESLint, TypeScript and production build passed. Vite warned about the roughly 699 kB minified JavaScript chunk. Splitting the chart is a future improvement.
- Vitest and Supertest passed 23 of 23 across two suites. Playwright passed 6 of 6 in Edge, including signup, login, live delivery, prediction, rankings, chat, question, offline reload, catch-up, mobile width, role denial and authorized simulation. These use controlled AI in isolated schemas.
- The separate check-ai run used Qwen on CPU. It produced a six commentary, accepted a friendly message, rejected an insult, returned the verified 6/0 score and selected three recap highlights. The live database check observed 211 AI commentary rows and one instant fallback at that moment.
- The container job builds the release image and runs network-isolated AI checks on main pushes. Check its result in GitHub Actions. Render deployment remains pending. GitHub Actions also runs the tests on Linux. The local integration environment used PostgreSQL 18 and legacy Redis on loopback. Use supported hosted services for release.

### WebSocket results

|Run|Clients|Sequence range after cursor|Live samples|Median|p95|Maximum|Replayed|Gaps / duplicates / errors|
|---|---:|---|---:|---:|---:|---:|---:|---:|
|Initial|50|18–25|380|45 ms|130 ms|132 ms|20|0 / 0 / 0|
|After restart|50|197–204|380|21 ms|42 ms|43 ms|20|0 / 0 / 0|
|Notification release|50|896-904|380|23 ms|49 ms|49 ms|20|0 / 0 / 0|

Ten clients disconnected for two deliveries each. All 50 received identical ordered sequences after reconnect. Latency measures local receipt minus the ball timestamp before commit, with negative clock jitter floored at zero. Replay is counted separately. These short same-machine runs do not establish public internet latency or sustained capacity.

## Screenshots

[Home](docs/home.png) · [Live](docs/live.png) · [Scorecard](docs/scorecard.png) · [Predictions](docs/predictions.png) · [Leaderboard](docs/leaderboard.png) · [Chat](docs/chat.png) · [Ask](docs/ask.png) · [Login](docs/login.png) · [Signup](docs/signup.png) · [Profile](docs/profile.png) · [Admin](docs/admin.png) · [Mobile](docs/mobile.png) · [Light](docs/light.png) · [Offline](docs/offline.png)

## Three-line submission text

Krikbuzz Live brings simulated cricket to fans with live scores, AI commentary, match questions, chat and over predictions.  
React and TypeScript connect to Express, WebSockets, PostgreSQL, Redis and a local Qwen model for grounded updates and replay.  
Next I would broaden moderation coverage and test fan-out and recovery under sustained public traffic.

## Before submitting

- [ ] Verify the supplied competition window of 21 December at 12 AM through 27 December at 11:59 PM IST and solo eligibility against the organizer's rules.
- [x] Created the public [Krikbuzz-Round2 repository](https://github.com/Kavya-V28/Krikbuzz-Round2).
- [ ] Check publication details against the organizer's rules. Inspect all commits for secrets and confirm both documentation files, screenshots, license obligations and lockfile.
- [ ] Within the approved hosting budget, deploy an always-on service with PostgreSQL and Redis. Set the HTTPS origin and VAPID keys. Confirm no external AI provider is enabled.
- [ ] Personally run the README checks, test the public API, WSS replay and every mandatory flow on desktop and mobile. Verify push and speech with permission. Keep the service available through 31 January.
- [ ] Rehearse the 20-minute walkthrough using ARCHITECTURE.md. Trace a ball, a reconnect, a prediction race and a grounded answer in code. Explain what fails at 100,000 fans. The supplied brief weights the project and discussion equally.
- [ ] Verify the public repository and live links in a signed-out browser. Review the three lines and the 600-character limit. Only the entrant should submit after checking both links because they lock.
