# How Krikbuzz Live works

```mermaid
flowchart LR
  UI[React browser and service worker] <-->|HTTPS and WSS| Edge[Single origin]
  Edge --> A[Express and ws A]
  Edge --> B[Express and ws B]
  A <--> DB[(PostgreSQL)]
  B <--> DB
  A <--> R[(Redis signals and rolling limits)]
  B <--> R
  A --> S[Due-time simulator]
  B --> S
  S --> DB
  DB <--> J[Leased workers]
  J --> M[Local Qwen CPU]
  J --> P[Opt-in Web Push]
  P --> UI
```

## Data model

The [PostgreSQL migration](server/migrations/001.sql) defines the keys and constraints.

| Records | Relationship and purpose |
| --- | --- |
| users, sessions, subscriptions | A user owns login sessions and can register device subscriptions. |
| teams, players, matches, cycles, innings | The demo repeats matches. Innings identifiers distinguish successive games. |
| simulator, balls, stats | The simulator tracks progress. A delivery is keyed by match and sequence. Innings, over and delivery also identify it uniquely. |
| predictions | The key combines match, innings, over and user, so concurrent requests cannot create a second pick. The leaderboard aggregates settled points. |
| chat, moderation | Chat stores accepted messages. Moderation records decisions separately. |
| jobs, summaries, outbox | Jobs use match, sequence and task kind. Summaries retain innings highlights. The outbox lets gateways recover committed events. |

## Trade-offs

- Stored ball snapshots simplify replay and recovery at the cost of storage and bandwidth.
- Redis speeds notification across gateways. PostgreSQL reconciliation adds queries but allows recovery when a signal is lost.
- Constrained local inference limits answer variety and consumes CPU. Scores remain independent of model latency.
- Cached scorecards can be stale until reconnection. The interface marks the offline state and pauses online actions.

## Boundaries

- client/src/main.tsx uses the URL and React Router for screens. feed.ts owns the socket, public snapshot and REST client. TanStack Query manages chat, recaps, picks, account-specific ranking display and operator status. score.tsx renders state and over charts. accounts.tsx and fans.tsx handle mutations and errors.
- server/src/index.ts handles process lifetime. launch.ts connects the database, gateway, scheduler and workers. api.ts authenticates, validates and delegates. shared/types.ts defines the common discriminated event union.
- users own sessions, subscriptions, predictions, moderation outcomes and accepted chat. teams own players. matches own simulator state, cycles, innings, player stats, deliveries, summaries and the outbox. A ball is addressed by match and seq. Jobs are addressed by match, seq and kind. PostgreSQL stores normalized fields and JSON snapshots to avoid reconstructing the card from every preceding ball.
- The migration ledger is protected by an advisory transaction lock. No public signup path grants admin. A signed expiring JWT references a revocable session. The database supplies the current role. bcrypt hashes use cost 12. The browser keeps the token in session storage, which requires strong XSS defenses. The service worker bypasses API requests. Helmet, origin checks, escaped React text, length limits and parameterized queries reduce exposure.

## Trace one ball

1. Each enabled process checks the shared due time. A transaction locks the simulator row, checks eligibility and reads the current state. An authorized manual request enters the same path and bypasses only the time check.
2. game.ts derives the next state. All runs off the bat count toward the batter. Wides and no-balls are one extra with no bat runs and no legal ball. Supported wickets are bowler dismissals. The strike swaps on odd runs and again after a sixth legal ball. Six legal deliveries complete an over. Ten wickets, the over limit or reaching the target ends the innings.
3. Increment the persisted match sequence once. Innings numbers continue across cycles. Save delivery, cycle, aggregate statistics, next due time, fallback commentary, events and jobs in the same transaction. A rollback consumes no ball sequence.
4. Committed events wake local sockets and Redis subscribers. Redis carries a wake-up signal. Each gateway reads ordered outbox records after its own offset. The match lock serializes allocation and commit order. A 450 ms reconciliation check covers a dropped signal. This is internal recovery. Browsers use WebSockets for delivery.
5. Each worker locks a due job with SKIP LOCKED and a lease. Inference runs outside the transaction. The attempt number guards finalization. Up to three attempts are made for commentary and recaps. A commentary event replaces only the text for that seq. Wicket jobs claim once before sending, trading possible loss on worker failure for duplicate avoidance. Expired endpoints are removed.

## Walkthrough questions

### How does replay avoid gaps and duplicates?

The browser saves a single JSON object containing the public state, its seq and recent deliveries. A cold start reads current state plus recent history. A returning fan supplies the cached seq. The server registers that socket as replaying **before** reading the committed high-water mark. Concurrent events are buffered. It reads (cursor, high] from the balls table in ascending batches. Only last + 1 advances the cursor. It discards old sequence numbers, drains buffered events and emits ready. A gap triggers another durable read. Slow sockets are bounded and can reconnect with backoff and jitter.

For example, the fan cached 15, the database holds 18, and 18 and 19 arrive while replay runs. The client gets 16, 17 and 18 from storage. The buffered 18 is discarded and 19 is forwarded. Commentary and chat cannot move the ball cursor. On ready the client refreshes secondary resources and recent commentary. Browser state replaces cumulative scores instead of adding deltas. The REST replay endpoint streams every missing record to a fixed high-water mark.

### How do predictions stay fair under races?

Prediction submission locks the same simulator row as tick and verifies state.next. A unique match, innings, over and user key resolves double clicks. Even an illegal first delivery moves eligibility forward. Settlement includes extras, awards 10 for exact, 3 for adjacent and 0 otherwise. It updates only pending rows. Started partial overs settle at their actual total. Unstarted overs become void (-1) and are excluded from standings. A view sums persisted results and ranks by descending points, then descending exact hits, then ascending user ID. Accuracy is the rounded exact-hit percentage of settled picks.

### How do you prevent invented statistics?

The authoritative score comes from PostgreSQL. facts() derives numerical claims from that snapshot and a ranked leaderboard row. Common question intents map to verified facts. The model can choose between allowed wordings. For less common wording it selects a statistic key. Invalid output, unsupported context and injection patterns are constrained or refused. No generated SQL runs. Local grammar and a second allow-list check prevent new numerical claims. A wrong intent can still select an irrelevant fact, so test new phrasings before expanding coverage.

Commentary uses the specific ball and a finite set of legal descriptions. The model selects the sentence. Fallback text remains visible until that succeeds. A recap selects a combination of exactly three factual highlights. This restricts prose variety. Chat adds explicit validation and abuse patterns before a constrained sentiment classification. Negative verdicts are blocked. An unavailable model defers publication with 503. Small models can misclassify sarcasm, euphemisms, multilingual content and genuine criticism. The inference queue is bounded and each request has a ten-second deadline.

### What breaks first at 100,000 simultaneous fans?

For an active chat the first likely bottlenecks are gateway fan-out and REST refreshes after each chat event. For mostly passive viewers, socket memory, outbound bytes and replay bursts dominate. Even a 4 KB snapshot to 100,000 clients costs roughly 400 MB per ball before protocol overhead. The 50-client loopback run cannot establish internet performance at this scale.

Scale by match across long-lived WebSocket gateways behind a connection-aware load balancer. Cap queued bytes per peer, send compact deltas between checkpoints, serialize a shared frame once and jitter reconnects. Update client query caches directly from events to avoid a GET per fan. Batch leaderboard changes, paginate rankings, cache public reads and partition durable ball history. Retain only a bounded outbox window after checkpointing consumers and rebuild from durable tables. The current demo retains history and needs disk monitoring.

Move leased workers onto independent compute, reserve moderation capacity, batch model requests and cap per-user and per-IP demand globally. Redis shards handle hot channels and rolling limits. Use a connection pooler and replica lag checks. Keep lock-sensitive replay and predictions on authoritative data. Measure commit-to-client percentiles, queue age, outbox lag, dropped sockets, query time and inference time before raising capacity.

### How do failures behave?

A restart resumes state and overdue jobs. Redis outages after startup leave PostgreSQL reconciliation available. Distributed chat fails closed while the limiter is inaccessible. An unavailable configured Redis can delay startup. Database failure stops authoritative writes. Restore using the README runbook. The local fallback limiter is for one developer process only. Operational safeguards still needed for a public launch include storage retention, alarms, trusted proxy configuration, public load tests and a restore drill.
