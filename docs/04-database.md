# 04 — Database design (proposed, no migrations)

Cloud: Supabase PostgreSQL, Auth and Storage. Edge: separate SQLite persistence on each physical node. Edge packages include private answer keys only on trusted servers. Existing schema must be inspected before migration.

```mermaid
erDiagram
 PROFILES ||--o{ QUIZZES : owns
 QUIZZES ||--o{ QUIZ_VERSIONS : versions
 QUIZ_VERSIONS ||--o{ QUESTIONS : contains
 QUESTIONS ||--o{ ANSWER_OPTIONS : has
 QUESTIONS ||--o{ MEDIA : uses
 QUIZ_VERSIONS ||--o{ GAME_SESSIONS : runs
 GAME_SESSIONS ||--o{ SESSION_NODES : prepares
 EDGE_NODES ||--o{ SESSION_NODES : serves
 GAME_SESSIONS ||--o{ SESSION_PLAYERS : includes
 PROFILES ||--o{ SESSION_PLAYERS : joins
 SESSION_NODES ||--o{ SESSION_PLAYERS : assigned
 GAME_SESSIONS ||--o{ SESSION_MODERATORS : delegates
 PROFILES ||--o{ SESSION_MODERATORS : assists
 GAME_SESSIONS ||--o{ ROUND_EVENTS : controls
 SESSION_PLAYERS ||--o{ PLAYER_ANSWERS : submits
 QUESTIONS ||--o{ PLAYER_ANSWERS : answered
 SESSION_PLAYERS ||--o| GAME_RESULTS : receives
 PLAYER_ANSWERS ||--o{ QUESTION_CHALLENGES : disputes
 EDGE_NODES ||--o{ RESULT_BATCHES : synchronizes
 GAME_SESSIONS ||--o{ RESULT_BATCHES : receives
 PROFILES ||--o{ NOTIFICATIONS : receives
```

| Table | Key fields (illustrative) |
|---|---|
| profiles | id (auth user), display_name, avatar_config |
| quizzes / quiz_versions | id, owner_id; version_id, quiz_id, version_hash, published_at |
| questions / answer_options | id, version_id, type, prompt, position, time_limit_ms, max_points; option_id, question_id, text, correct, position; accepted aliases/order for typed answers |
| media | id, question_id, storage_path, mime_type, size, duration |
| edge_nodes / session_nodes | id, address, location, capacity, heartbeat_at; session_id, node_id, cache_hash, readiness |
| game_sessions | id, version_id, host_id, room_code, state, scoring_version, review_deadline |
| session_players | attempt_id, session_id, user_id, assigned_node_id, assignment_state, joined_at, ended_at |
| session_moderators | session_id, user_id, permissions |
| round_events | id, session_id, question_id, sequence, starts_at, deadline_at, state |
| player_answers | id, attempt_id, question_id, response, edge_received_at, elapsed_ms, correct, points, revision |
| game_results | attempt_id, score, maximum_score, accuracy, status |
| result_batches | batch_id, node_id, session_id, checksum, received_at |
| question_challenges | id, answer_id, reason, state, decision, reviewer_id, reviewed_at |
| notifications | id, user_id, event_id, kind, read_at |

Additional supporting records: device push tokens (owner only), audit events (actor, event, timestamp), performance measurements (run, mode, latency, success). Solo attempts/answers use separate records or a dedicated noncompetitive session type; preserve current implementation until migration is approved.

## Local edge storage
```mermaid
erDiagram
 CACHED_QUIZ ||--o{ CACHED_QUESTION : contains
 CACHED_QUIZ ||--o{ LOCAL_ROOM : used_by
 LOCAL_ROOM ||--o{ LOCAL_ATTEMPT : contains
 LOCAL_ROOM ||--o{ LOCAL_ROUND : progresses
 LOCAL_ATTEMPT ||--o{ LOCAL_ANSWER : submits
 LOCAL_ATTEMPT ||--o| LOCAL_RESULT : earns
 LOCAL_ROOM ||--o{ SYNC_QUEUE : queues
```
Cache version/hash and media references; local room and round deadlines; attempt identity and locked node ID; accepted answers and scoring components; result batch ID, payload, retry count and acknowledgement state. Keep persistent state across restarts; purge only under approved retention rules.

## Data rules
- Unique room code among open rooms; QR resolves session, never secret or node address.
- Unique active attempt per user/session; assignment created atomically and immutable until termination.
- Unique accepted answer per attempt/question; unique batch ID; transactional idempotent upserts.
- Versioned immutable packages; no correct answers exposed to clients during active rounds.
- RLS on every cloud table; private media and service-to-service authentication. Audit approved corrections rather than deleting original records.
- Store time in UTC; verify node clock health; canonical scoring formula and question window per round.
