# 01 — Workflow

## Purpose and actors

Quiz Arena supports Casual and Official live quizzes and Solo Study. It uses edge computing to reduce cloud dependency and process quizzes locally. Hosts create quizzes and manage sessions; players join, answer and view permitted results; moderators assist within delegated permissions; administrators manage accounts and access (detailed permissions TBD).

The client layer handles user interactions. Edge Nodes A–C perform local hosting, answer processing, real-time scoring, leaderboards, storage, batch synchronization and session management. The central server coordinates delivery, access, sessions, results and participation; Supabase supports cloud storage and authentication.

This is the proposed Build-1 design, not verified implementation behavior.

## Workflow diagrams

[View the workflow diagrams in Google Drive](https://drive.google.com/drive/folders/1uKvxwxKUT3bnD6oeg9LRSYhwE8q5Rvp4?usp=sharing)

### Swimlane overview

![Quiz Arena swimlane from room setup through scoring and Solo Study](diagrams/quiz-arena-swimlane-overview.png)

### Swimlane with fallback paths

![Quiz Arena swimlane with join retries, same-node recovery, and offline result sync](diagrams/quiz-arena-swimlane-fallback.png)

### Edge architecture

![Quiz Arena client, edge, and cloud layers](diagrams/quiz-arena-architecture.png)

The swimlanes show one assigned laptop for clarity. A room may span multiple ready nodes sharing the same quiz version, scoring rules and deadlines (BR-08–BR-11). Each attempt is locked to one node. LAN discovery/QR lookup remains TBD.

## Core workflow

Start: W01–W02. End: W09 (final scores and permitted practice). Repeat W05–W06 for each question. W10 is separate verification.

| Workflow ID and Title | Actor | Trigger | Main Process | Decision / Condition | Exception / Fallback | Output / State |
| --- | --- | --- | --- | --- | --- | --- |
| **W01 — Authentication and access management** | Host, Player, Administrator, delegated Moderator | Sign in or request protected access. | Authenticate users; check roles and permissions. Administrator manages accounts/access. Supabase applies RLS; node endpoints enforce authorization. | Valid login and permission? Moderator access limited to delegation; administrator provisioning TBD. | Reject invalid login or unauthorized requests. | Authenticated/authorized or access denied. |
| **W02 — Quiz creation and configuration** | Host | Create or edit quiz. | Select Casual/Official; create or reuse bank questions, or generate AI lesson drafts. Set media, keys, points and timers; review, preview, approve and publish. Supabase stores version/settings. | Validate AI output, media and settings; approve before publishing. Shared time limits; active version/settings fixed. | AI fails → manual creation. Invalid/oversized media → retry or use text. | Draft → approved → published quiz. |
| **W03 — Edge deployment and local quiz hosting** | Host, delegated Moderator | Open live room. | Coordinator sends versioned questions, media, private keys and rules to eligible nodes. Nodes cache in SQLite, verify version/hash and LAN readiness, then open local lobbies. Host shares QR/code and may delegate controls; invitations trigger alerts. **Edge processing starts at caching.** | Ready nodes only; QR/code identifies session. Multiple eligible nodes may serve one room. | No available node → hold/retry. Failed readiness → block start. Notification denied → in-app alert. | Prepared caches, local lobbies and join code. |
| **W04 — Player joining and node assignment** | Player | Scan QR or enter code. | Validate access; rank reachable, ready nodes with matching version and capacity by distance or latency. Request location once (transient); atomically lock attempt to node and admit player. Rate-limit joins. | One active attempt per user/session. Reconnect to original node; no reassignment based on movement/latency. | Location denied/unreliable → latency. Invalid/closed room, denied access or no node → reject/retry or leave. LAN lookup TBD. | Assignment locked; player in lobby. |
| **W05 — Local session management and question delivery** | Host, delegated Moderator, Player | Start, advance, pause or resume. | Coordinator shares round state and deadlines. Edge serves cached questions over LAN and manages timers. Pause freezes timer and holds submissions; resume restores question, remaining time and saved answers. | Authorized control and ready lobby? Repeat while questions remain. | Exclude unprepared nodes before start; reject unauthorized controls; use W06 for disruptions. | Active round; paused/resumed as needed. |
| **W06 — Local answer processing, real-time scoring and recovery** | Player, Host | Submit answer, close round or lose connection. | Edge validates attempt, question and receipt time; saves and acknowledges one answer per question, then scores locally after round closure using shared scoring version. **Casual:** correctness/speed, enabled multipliers, Mystery Cards, Survival lives, optional ranking and Personal Best. Zero lives ends that run only. **Official:** fixed points, manual-item flags and submission tracking. Persist scores in SQLite. | Edge receipt time authoritative; incorrect/late answers score zero. Apply mode-specific rules. Offline play requires LAN and local control. | Invalid/late/wrong-question → reject; duplicate → prior receipt; overload → HTTP 429. Cloud loss → retain data. LAN loss → same-node recovery of saved answers/attempt/timer; deadline still applies. Missed deadline → mark missed/interrupted and notify host. Temporary node/owner loss → pause and recover; permanent → interrupt, no reassignment. Unreceived answers not accepted; no unauthorized joins. | Saved/acknowledged answer; scored round or missed/interrupted attempt. |
| **W07 — Local leaderboard, batch synchronization and results** | Host, Player, delegated Moderator | Round scored, session ends or cloud returns. | Edge calculates local ranks and queues unique completed SQLite result batch. Central server saves to Supabase idempotently, deduplicates and acknowledges; edge marks synced. Aggregate permitted Casual ranks by master quiz/version/rules; record node participation. Host reviews/shares Casual scores; reports show difficulty, missed questions, heatmap and latency. Solo rewards separate from graded scores. | Rankings only if permitted; unsynced overall ranks provisional. Official emphasizes submissions/scores. Live ranking and participation timing TBD. | Offline/failed sync → retain batch and retry until acknowledged. Label partial/missing data. | Completed session; pending → synced batch; permitted rankings, reports and participation. |
| **W08 — Answer challenges** | Player | Dispute own answer/score in review window. | Select question; submit reason and evidence. Record challenge and show status. | Own answer/score and valid review window? | Reject unauthorized or expired challenges. | Challenge submitted. |
| **W09 — Challenge review, score finalization and practice access** | Host, delegated Moderator, Player | Challenge/results ready; practice requested. | Review evidence, accept/reject with reason, audit and preserve originals; update affected scores/ranks and notify. Host reviews manual Official answers, finalizes/stores/shares quiz scores (not institutional grades), exports on request. Host sets quiz-copy permission; server stores it in Supabase. Eligible player opens saved quiz and uses Flashcards (recall/flip/check) or Active Recall (attempt before reveal); review, repeat or finish. Solo rewards/progress separate from live scores. | Authorized review? Challenge accepted? Copy permitted and quiz eligible? Score-sharing/review-window order TBD. | Denied notification → in-app alert; denied practice → closed; unavailable quiz → select another. | Challenge resolved; scores finalized/shared; practice allowed/denied; study progress. |
| **W10 — System verification (non-user workflow)** | Development team (separate from app flow) | Before release/design verification. | Check CI, ≥10 tests, Lighthouse, logs, errors, node readiness, queues and uptime. Test cache/version, WAN/LAN loss, same-node recovery, timing/clock drift, duplicates, wrong-node access and overload. Compare central vs edge with 100 simulated players; report median/p95 latency, errors and limitations. | Comparable conditions and actual results; no secrets, keys or unnecessary location in logs. | Resolve failed checks before release; disclose limitations. | Verification evidence and performance report. |

## States

- Round: Lobby → Question live → Locked → Scored → Results. Scored may return to Question live for the next question.
- Session: draft → ready → lobby → active → completed → finalized; paused, cancelled and interrupted are exception states.
- Assignment: unassigned → locked → released after completion or termination. Temporary disconnection does not release the lock.
- Synchronization: pending → synced after acknowledgement; retry on failure.
- Challenge: submitted → under review → accepted/rejected → resolved.

## Rules

- A room may span multiple eligible nodes using an immutable quiz version, consistent scoring rules and shared deadlines.
- Only a new attempt runs node selection; one active attempt per user/session is locked atomically to one node.
- Edge receipt time is authoritative; at most one accepted answer per attempt/question. Store time in UTC and verify node clock health.
- Preserve local records across restarts; purge only under approved retention rules. Keep unique result batches pending until acknowledged and retry idempotently.
- Prepared local play can continue during cloud loss only while local network and required local control are available.
- Restrict private answer keys and media to authorized access; apply RLS to cloud tables and service-to-service authentication.
- Overall ranks are provisional when records are unsynchronized. Quiz copy permissions are separate from score sharing.
- Keep Casual mechanics, Official fixed scoring and noncompetitive Solo Study distinct.

## Edge component and proposed schema traceability

The following table refers exclusively to the proposed ERD in `quiz-arena-erd.png` and `04-database.md`.

| Edge component | Workflow | Proposed entities / fields |
|---|---|---|
| Local Quiz Hosting | W03 | `cached_quiz.version_hash`, `cached_question.question_payload`, `local_room`, `session_nodes.readiness` |
| Local Answer Processing | W06 | `local_answer.attempt_id`, `question_id`, `received_at` |
| Real-Time Scoring | W06 | `local_answer.points`, `local_result.score`, `game_sessions.scoring_version` |
| Local Leaderboard | W06–W07 | Derived from `local_result.score` and `local_attempt` (no separate local leaderboard table shown) |
| Local Data Storage | W03, W05–W07 | `cached_quiz`, `cached_question`, `local_room`, `local_round`, `local_attempt`, `local_answer`, `local_result`, `sync_queue` |
| Batch Processing and Sync | W07 | `sync_queue.batch_id`, `payload`, `retry_count`, `ack_state`; cloud `result_batches.batch_id`, `checksum`, `received_at` |
| Local Session Management | W04–W06 | `local_room.state`, `local_round.starts_at`, `deadline_at`, `state`; `local_attempt.locked_node_id`; cloud `session_players.assigned_node_id` |

## Business requirement traceability

References below follow the latest corrected `02-requirements.md` (BR-01–BR-30). BR-26–BR-30 priorities and coverage remain TBD.

| Workflow ID and title | Business requirements |
| --- | --- |
| W01 — Authentication and access management | BR-01 |
| W02 — Quiz creation and configuration | BR-02, BR-03, BR-04, BR-05, BR-25, BR-26 |
| W03 — Edge deployment and local quiz hosting | BR-06, BR-10, BR-19, BR-21 |
| W04 — Player joining and node assignment | BR-06, BR-07, BR-08, BR-09, BR-14 |
| W05 — Local session management and question delivery | BR-09, BR-11, BR-14, BR-21 |
| W06 — Local answer processing, real-time scoring and recovery | BR-09, BR-11, BR-12, BR-13, BR-14, BR-15, BR-16, BR-26, BR-27 |
| W07 — Local leaderboard, batch synchronization and results | BR-15, BR-16, BR-20, BR-25, BR-26, BR-28, BR-30 |
| W08 — Answer challenges | BR-17, BR-20 |
| W09 — Challenge review, score finalization and practice access | BR-18, BR-19, BR-20, BR-21, BR-25, BR-27, BR-28, BR-29 |
| W10 — System verification (non-user workflow) | BR-22, BR-23, BR-24 |

## Design alignment notes (pending confirmation)

- BR-13/15 now distinguish quiz modes and conditional rankings; reconcile the backlog. Live overall ranking and participation timing remain TBD.
- Multi-node rooms are supported; the single-node swimlane is illustrative. LAN discovery/QR lookup remains TBD.
- Define administrator provisioning/permissions; no open administrator registration is assumed.
- Confirm challenge/delegated review diagram coverage and score-sharing/review-window order.
- BR-26–BR-30 priorities and coverage remain TBD. Confirm practice permission, saved-quiz and access-policy schema extensions separately.
- Add missing BR-25 and BR-26–BR-30 to the backlog if approved.

## Build-1 references

- Original `01-workflow.md`, latest corrected `02-requirements.md`, `03-analysis.md`, `04-database.md`, `05-ui.md`, `README.md`, `backlog.csv`.
- `diagrams/quiz-arena-architecture.png`, `diagrams/quiz-arena-swimlane-overview.png`, `diagrams/quiz-arena-swimlane-fallback.png`, `quiz-arena-erd.png`.

- `ITCC1106_Build1_Setup_and_Blueprint (1).pdf`, pp. 10–11 (Step 4 and Gate 2). Column headings are derived from its criteria, not a prescribed table template. The blueprint requires a one-lane-per-user diagram; the original swimlane diagrams are included above alongside the textual workflow table.

## Gate 2 status

- Result: Approved / Approved with changes (original placeholder; actual status pending confirmation).
