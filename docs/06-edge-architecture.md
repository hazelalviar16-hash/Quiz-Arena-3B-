# 06 — Edge architecture

```mermaid
flowchart TB
 subgraph CLIENT[Client layer]
 H[Host web or mobile] 
 P[Player web or mobile]
 M[Moderator web or mobile]
 end
 subgraph CLOUD[Cloud layer]
 C[Central coordinator: room registry and control]
 DB[(Supabase Auth / PostgreSQL / Storage / Realtime)]
 AI[AI and notification services]
 C <--> DB
 C <--> AI
 end
 subgraph EDGE[Edge layer: three proposed physical nodes]
 A[Node A: functions, cache, rate limit, scores]
 B[Node B: functions, cache, rate limit, scores]
 D[Node C: functions, cache, rate limit, scores]
 A --- SA[(SQLite A)]
 B --- SB[(SQLite B)]
 D --- SD[(SQLite C)]
 end
 H <--> C
 M <--> C
 P <-->|Join discovery and assignment| C
 P <-->|Assigned attempt only| A
 P -. other possible initial assignment .-> B
 P -. other possible initial assignment .-> D
 C <-->|Packages, round events, score batches| A
 C <-->|Packages, round events, score batches| B
 C <-->|Packages, round events, score batches| D
```

## Responsibilities and selection
Cloud builds or generates quizzes, authenticates users, distributes immutable packages, coordinates rounds and aggregates results. Node caches package/media and authoritative scoring rules, checks signed node-bound token, timestamps receipt, enforces rate limit, validates answer, computes score and commits result locally. Client renders only permitted question data and sends answer; it does not compute authoritative score.

At new join: validate QR or code and user; retrieve eligible nodes (healthy, reachable, sufficient capacity and correct cache hash); ask for device location. Rank by geographic distance when available and reliable, use median of three latency probes as tie-break/reachability check. If permission denied or indoor accuracy inadequate, select lowest median latency. If all unavailable, retry or exit. Reserve slot and create assignment atomically; existing assignment always wins. Issue expiring signed token scoped to attempt/session/node. Keep assignment until completion or explicit termination. Do not rerun proximity selection while locked. Reconnect to original node using verified token and durable state; do not silently migrate. If unrecoverable, mark interrupted and notify host.

## Round coordination and offline behavior
Coordinator issues monotonic round events with common UTC start/deadline and quiz version. Require acknowledgement and clock health before start; publish scores at round lock. Nodes must persist accepted submissions before acknowledgement. If WAN goes down, prepared rounds can continue only with preloaded schedule and local connectivity/control; global leaderboard is provisional. For MVP, pause when a new central-only control command is necessary. If LAN fails, retry same node; deadlines still apply. Sync batches when WAN returns; acknowledge only after idempotent transaction succeeds. No duplicate scores. Release active assignment when attempt ends; retain historical node ID for evidence.

## Edge scoring (proposed)
Correct before deadline: `max_points * (0.7 + 0.3 * remaining_ms / limit_ms)` rounded to two decimal places. Incorrect, late or unanswered = 0. Validate all five existing question types (exact selection set, normalized accepted identification aliases, exact sequence). Use edge-received time, not client clock. Store scoring version and components; same policy across nodes. Host sets maximum points per question. The weighting is a design choice, not a course mandate.

## Rate limit and cache
Initial test configuration: join 10 attempts/minute per identity/IP with shared-network safeguards; answer 5 requests/second per authenticated attempt (burst 10); enforce one accepted submission per question independently. Tune from actual tests. Cache indexed by immutable version hash and media checksum; no cross-room private cache leaks; preload before eligibility. Do not invalidate active versions on draft edit. Persist retry queue. Log status and latency without raw location, answer keys or credentials.

## Runtime decision (approval needed)
Orientation p.15 explicitly requires scoring and timestamping in edge functions; p.5 includes Supabase Edge Functions. Physical LAN nodes are a separate architecture decision. Proposed: shared TypeScript scoring/timestamp handler deployed to instructor-approved edge runtime on each local node (evaluate self-hosted Supabase Edge Runtime), with hosted Supabase for cloud services. Confirm acceptable runtime and deployment before Build 2. A Node.js/SQLite starter alone is experimental, not proof of official edge-function compliance. Secure local HTTPS / camera permissions, routing, firewall and clock synchronization need physical-device testing. Three processes on one device are not evidence of physical proximity.
