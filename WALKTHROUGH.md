# Krikbuzz Live | 20-minute rehearsal

Use the demo and explain the code in your own words. Keep the browser, repository and [architecture notes](ARCHITECTURE.md) open. The match is simulated. Record your own observations before making a submission declaration.

| Minutes | Demonstration | Code to show |
|---|---|---|
| 0-2 | Open Home. Point out the changing sequence, score and legal ball count. Explain the fan and administrator roles. | client/src/main.tsx, server/src/api.ts |
| 2-5 | Trace one simulated ball through the database, outbox, WebSocket and screen. Explain why a wide adds a run without consuming a legal ball. | server/src/simulator.ts, game.ts, hub.ts |
| 5-8 | Note the last sequence. Disconnect for several deliveries. Reload the cached scorecard offline, reconnect and check for ordered recovery. | client/src/feed.ts, client/public/sw.js, server/src/hub.ts |
| 8-11 | Sign in as a fan. Predict the next over. Explain the lock, duplicate constraint and points. Show the leaderboard. | server/src/simulator.ts, server/migrations/001.sql |
| 11-13 | Show a friendly chat message. Explain how the shared five-per-ten-second limit and moderation work. Use tests for rejection cases. | server/src/api.ts, hub.ts, server/tests/routes.test.ts |
| 13-16 | Ask who batted first, ask for the top scorer and then ask about attendance. Compare answers to the stored sequence. Open a three-highlight summary. | server/src/ai.ts, local.ts, jobs.ts |
| 16-18 | Show the keyboard path from Skip to main content to the scorecard. Show the alert controls and explain foreground versus scheduled Android delivery. | e2e/keyboard.spec.ts, android/WicketJob.java |
| 18-20 | Explain the 50-client test, its limits and what to measure before scaling to 100,000 viewers. | scripts/load.ts, ARCHITECTURE.md |

## Questions to practise without reading

**How can a reconnecting fan avoid missing a delivery?** Each delivery has an increasing sequence. The browser passes the last applied sequence. The gateway reads later deliveries in order, buffers simultaneous updates and skips duplicates. The client rejects gaps and reconnects. Redis signals new work and PostgreSQL keeps the history.

**How do you keep the model from inventing a score?** The server calculates the numbers using the match state. The model chooses among allowed facts and lines. Unsupported questions receive a refusal. Commentary runs separately from delivery. Explain what the instant fallback displays when inference fails.

**What breaks first at 100,000 viewers?** Estimate the outbound bandwidth for a single event and discuss socket memory, repeated chat refreshes and reconnect bursts. Measure event loop lag, database load and queue depth. Explain gateway sharding and backpressure. Fifty sockets cannot establish 100,000-user capacity.

## Hands-on checks

1. On Android, open Profile after login. Enable wicket alerts, allow notifications and send a test. Check the notification shade and tap the notification. Confirm the live match opens.
2. Open Ask the Match. Tap Voice, say Who batted first, review the text and press Send. Compare with the scorecard. A device speech service may process the audio.
3. On Windows, turn on Narrator with Windows + Ctrl + Enter. Use Tab, Shift+Tab and Enter to follow the skip link, navigate the scorecard and send a question. Listen for table names, headers, connection state and the reply. Turn Narrator off with the same shortcut.
4. On the permanent URL, confirm the match advances from another network while the development laptop is off. Repeat the load test against that host. Review both URLs before submitting because the form locks them.
