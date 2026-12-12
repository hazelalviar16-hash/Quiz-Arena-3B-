# 04 — Database Design

This document defines the proposed relational database design for Quiz Arena based on `01-workflow.md`, `02-requirements.md`, `03-analysis.md`, `quiz-arena-erd.png`, and Step 7 of the ITCC1106 Build 1 Blueprint. Per Build 1 rules, this is a design blueprint only—production tables are not created until Build 2.

---

## 1. Why a Database Is Applicable

Quiz Arena requires persistent relational storage across multiple interconnected entities—user roles, versioned quizzes, multimedia questions, live rooms, edge node assignments, rounds, answers, scores, synchronization batches, dispute challenges, and Solo Study progress. Because gameplay runs locally on edge nodes during live sessions and synchronizes to the cloud, the proposed architecture splits persistence into two layers:

1. **Cloud Layer (Supabase PostgreSQL):** Stores master accounts, roles, quizzes, question banks, live room registries, node health, synchronized result batches, challenges, and analytics.
2. **Edge Layer (Local SQLite per Edge Node):** Stores cached quiz packages, active local room/round state, locked player attempts, accepted answers, local results, and a persistent outbound synchronization queue.

---

## 2. Entity-Relationship Diagram

- **Compiled ERD:** `quiz-arena-erd.png` (located in `build-1/quiz-arena-erd.png`)

---

## 3. Cloud Schema Entities (Supabase PostgreSQL)

| Entity | Primary Key | Key Foreign Keys | Main Attributes & Purpose |
|---|---|---|---|
| **`profiles`** | `user_id` | — | Stores user identity, display name, role (`administrator`, `host`, `moderator`, `player`), and account status (`BR-01`). |
| **`quizzes`** | `quiz_id` | `owner_id` → `profiles.user_id` | Stores quiz metadata, default mode (`casual` \| `official`), active published `version`, status (`draft` \| `approved` \| `published`), and `practice_allowed` flag (`BR-02`, `BR-20`, `BR-25`). |
| **`questions`** | `question_id` | `quiz_id` → `quizzes.quiz_id` | Stores question prompt, question type, media URL/reference, protected `answer_key`, `max_points`, `time_limit_sec`, `order_index`, and `ai_generated` flag (`BR-02–BR-05`). |
| **`edge_nodes`** | `node_id` | — | Tracks registered edge nodes, LAN endpoint metadata, capacity limits, health/heartbeat status, and last seen timestamp (`BR-08`, `BR-23`). |
| **`sessions`** | `room_id` | `quiz_id` → `quizzes.quiz_id`, `host_id` → `profiles.user_id` | Stores live room records, `quiz_version` snapshot, `join_code`, `qr_token`, `mode`, `session_state` (`lobby` \| `active` \| `paused` \| `completed` \| `finalized` \| `cancelled` \| `interrupted`), and review window timestamps (`BR-06`, `BR-11`). |
| **`session_moderators`** | `(room_id, user_id)` | `room_id` → `sessions.room_id`, `user_id` → `profiles.user_id` | Maps host-delegated moderator permissions (`can_control_rounds`, `can_review_challenges`, `can_view_reports`) scoped strictly to one session (`BR-21`). |
| **`session_nodes`** | `(room_id, node_id)` | `room_id` → `sessions.room_id`, `node_id` → `edge_nodes.node_id` | Tracks participating nodes per room, package cache readiness (`version`, `package_hash`, `is_ready`), and active player count (`BR-08`, `BR-10`). |
| **`session_players`** | `attempt_id` | `room_id` → `sessions.room_id`, `player_id` → `profiles.user_id`, `assigned_node_id` → `edge_nodes.node_id` | Records each player's locked edge node assignment, `assignment_state` (`unassigned` \| `locked` \| `released`), `join_latency_ms`, and final synchronized score (`BR-08`, `BR-09`, `BR-14`, `BR-16`). |
| **`result_batches`** | `batch_id` | `room_id` → `sessions.room_id`, `node_id` → `edge_nodes.node_id` | Stores deduplicated completed result batches synchronized from edge nodes, including record counts, payload digest, and `acknowledged_at` (`BR-16`). |
| **`player_results`** | `result_id` | `attempt_id` → `session_players.attempt_id`, `batch_id` → `result_batches.batch_id` | Stores consolidated per-attempt scores, rankings, submission completeness, and Personal Best eligibility (`BR-15`, `BR-16`, `BR-20`). |
| **`answer_challenges`** | `challenge_id` | `attempt_id` → `session_players.attempt_id`, `question_id` → `questions.question_id`, `reviewer_id` → `profiles.user_id` | Stores player disputes (`reason`, `evidence_ref`), status (`submitted` \| `under_review` \| `accepted` \| `rejected` \| `resolved`), original score, adjusted score, and `decision_reason` (`BR-17`, `BR-18`). |
| **`solo_study_records`** | `study_id` | `player_id` → `profiles.user_id`, `quiz_id` → `quizzes.quiz_id` | Tracks permitted saved quizzes, `study_mode` (`practice` \| `flashcards` \| `active_recall`), completion progress, and non-graded achievements/cosmetics (`BR-25`). |

---

## 4. Edge Node Schema Entities (Local SQLite)

| Entity | Primary Key | Key Foreign Keys | Main Attributes & Purpose |
|---|---|---|---|
| **`cached_quiz`** | `quiz_id` | — | Stores the distributed quiz package snapshot (`version`, `package_hash`, `mode`, `rules_json`, `cached_at`, `is_verified`) (`BR-10`). |
| **`cached_question`** | `question_id` | `quiz_id` → `cached_quiz.quiz_id` | Stores locally cached question prompts, local media paths, server-only `answer_key`, `max_points`, and `time_limit_sec` (`BR-10`). |
| **`local_room`** | `room_id` | `quiz_id` → `cached_quiz.quiz_id` | Tracks the local lobby and session state (`join_code`, `session_state`, `quiz_version`) served over LAN (`BR-06`, `BR-11`). |
| **`local_round`** | `round_id` | `room_id` → `local_room.room_id`, `question_id` → `cached_question.question_id` | Tracks active round state (`lobby` \| `question_live` \| `locked` \| `scored` \| `results`), `start_ts_utc`, `deadline_ts_utc`, and `paused_remaining_ms` (`BR-11`). |
| **`local_attempt`** | `attempt_id` | `room_id` → `local_room.room_id` | Preserves player identity, `locked_node_id`, `attempt_state`, Casual modifier/Survival state, and reconnection recovery checkpoint (`BR-09`, `BR-13`). |
| **`local_answer`** | `answer_id` | `attempt_id` → `local_attempt.attempt_id`, `question_id` → `cached_question.question_id` | Stores accepted submissions (`submitted_payload`, `edge_receipt_ts_utc`, `is_correct`, `points_awarded`, `manual_review_required`) with a unique constraint on `(attempt_id, question_id)` (`BR-12`, `BR-14`). |
| **`local_result`** | `attempt_id` | `attempt_id` → `local_attempt.attempt_id` | Stores locally computed total score, local rank, and completion status for real-time display and batch export (`BR-13`, `BR-15`). |
| **`sync_queue`** | `batch_id` | `room_id` → `local_room.room_id` | Persists outbound result batches across restarts with `payload_json`, `retry_count`, `ack_state` (`pending` \| `acked`), and `last_attempt_ts` (`BR-16`). |

---

## 5. Data Integrity, Security & Privacy Rules

1. **Row-Level Security (RLS) & Key Protection (`BR-01`, `BR-10`):** All cloud tables enforce Supabase RLS so hosts edit only their own drafts, moderators access only delegated sessions, and players read only their own attempts and permitted results. Private `answer_key` fields remain on trusted server/edge storage and are not sent to player clients during active play.
2. **Immutable Session Snapshots (`BR-02`, `BR-05`, `BR-10`):** When a room opens, `sessions.quiz_version` and `cached_quiz.package_hash` lock the quiz questions, points, and timers. Subsequent draft edits create a new version without altering active sessions.
3. **Single-Node Attempt Lock (`BR-08`, `BR-09`):** `session_players.assigned_node_id` and `local_attempt.locked_node_id` enforce a 1-to-1 binding per attempt. Disconnected players reconnect to the same node; permanent node failure transitions the attempt to `interrupted` without automatic reassignment.
4. **One Answer per Question & Trusted Timestamps (`BR-12`, `BR-14`):** `local_answer` enforces a unique `(attempt_id, question_id)` constraint. Answers are accepted only when `edge_receipt_ts_utc <= local_round.deadline_ts_utc` (accounting for pause freezes) and are persisted in SQLite before returning an acknowledgement.
5. **Mode Isolation (`BR-13`, `BR-25`):** Casual modifiers (speed bonuses, multipliers, Mystery Cards, Survival lives) apply only when `mode = 'casual'`. Official mode records fixed points and flags manual items. `solo_study_records` remain isolated from live session scores.
6. **Idempotent Batch Synchronization (`BR-16`):** `sync_queue` retains batches until the central server confirms persistence in `result_batches` (deduplicated by `batch_id`) and returns an explicit acknowledgement (`ack_state = 'acked'`).
7. **Auditability of Challenges (`BR-18`):** Accepting a challenge updates `player_results` via an audited adjustment while preserving the original score and decision reason in `answer_challenges`.
8. **Transient Location Privacy (`BR-07`, `BR-23`):** Device coordinates used for initial proximity node selection are evaluated transiently in memory and are **not persisted** in cloud or edge tables, logs, or error traces.