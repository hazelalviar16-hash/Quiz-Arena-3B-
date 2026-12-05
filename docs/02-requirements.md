# 02 — Business requirements (provisional until Gate 2 approval)

Source: Orientation p.10 (K1–K9), p.15 (F1–F5 and edge minimum), Build 1 p.12. F1 multimedia; F2 room code/QR; F3 timed scoring; F4 disputes; F5 analytics. E1 edge scoring/timestamping; E2 rate limiting; E3 caching; E4 100-player comparison. W01–W10 are defined in workflow. All floor and common requirements are mandatory. Additional edge mechanisms reflect the team's design. 24 Must, 1 Should.

| ID | Priority | Workflow | Coverage | Requirement | Business rule / acceptance |
|---|---|---|---|---|---|
| BR-01 | Must | W01 | K1 | Authenticate users; protect routes and enforce RLS on every cloud table. | Unauthenticated requests are rejected; users cannot access other users’ private data. |
| BR-02 | Must | W02 | F1 | Host creates, edits and publishes text, image or audio questions with answer keys. | Only the owner edits drafts; published quiz versions are immutable for an active session. |
| BR-03 | Must | W02 | K2 / F1 | Capture or select media, compress where appropriate, upload and play it. | Reject unsupported or oversized files; permit text-only questions. |
| BR-04 | Must | W02 | K6 | Generate draft questions server-side; validate structure and require host approval. | On API failure or invalid output, offer manual creation; never publish automatically. |
| BR-05 | Must | W02 | F3 | Host specifies maximum points and time limit for each question. | Validate bounds; snapshot settings before play. |
| BR-06 | Must | W03–W04 | F2 | Host opens a live room and displays a unique code and scannable session QR. | Both methods resolve the same session, not a node; reject invalid or closed rooms. |
| BR-07 | Must | W04 | K3 | Request location once when joining a new attempt. | If denied or unavailable, fall back to reachable-node latency; do not track continuously. |
| BR-08 | Must | W04 | Edge extension | Select the closest reachable eligible node with capacity and matching quiz version. | Use distance when reliable; latency fallback; retry if no node is reachable. |
| BR-09 | Must | W04–W06 | Edge extension | Atomically bind an attempt to one node and reconnect to that node on interruption. | Never switch on movement or latency changes; permanent failure marks interrupted attempt. |
| BR-10 | Must | W03 | E3 | Dispatch versioned question, media, answer and rule packages to eligible nodes. | Require verified cache readiness before a room accepts joins on that node. |
| BR-11 | Must | W05–W06 | K4 | Host progression and question deadlines are distributed to participating nodes and clients. | Only authorized control commands; do not start unprepared nodes. |
| BR-12 | Must | W06 | E1 | Edge function stamps receipt time and verifies question window. | Do not trust client timestamps; reject late or wrong-question submissions. |
| BR-13 | Must | W06 | F3 / E1 | Edge function calculates correctness and speed using each question’s maximum points. | Incorrect or late answers get zero; same scoring formula/version on all nodes. |
| BR-14 | Must | W04–W06 | E2 | Throttle join and answer requests and allow one accepted answer per attempt/question. | Return 429 for excess traffic; repeat request returns prior receipt, not extra points. |
| BR-15 | Must | W06–W07 | K4 / F3 | Show local ranks and connected overall ranks after each scored round. | Overall scores marked provisional while nodes have unsynced results. |
| BR-16 | Must | W06–W07 | Edge extension | Persist accepted answers and scores locally; synchronize unique result batches to cloud. | Keep pending batches until acknowledged; retry idempotently. |
| BR-17 | Must | W08 | F4 | Player disputes own answer or score with reason and related question. | Accept only within host-defined review window; show status to submitter. |
| BR-18 | Must | W09 | F4 | Host or delegated moderator reviews evidence, accepts or rejects with reason. | Audit decisions; approved corrections update affected scores and rankings consistently. |
| BR-19 | Must | W03/W09 | K5 | Send mobile push and web alerts for real events such as room invitation and challenge resolution. | Respect permission denial; use in-app alert fallback. |
| BR-20 | Must | W07–W09 | F5 / K9 | Provide at least four charts from actual data: difficulty, misses, class heatmap, latency. | Restrict class reports to authorized roles; label missing or partial data. |
| BR-21 | Must | W03/W05/W09 | F4 / K1 | Host delegates session-specific monitoring, progression or review rights. | Moderator has no access outside granted session and permissions. |
| BR-22 | Must | W10 | K7 | Passing CI, 10+ tests and Lighthouse report. | Record real test outcomes and fix failures before release. |
| BR-23 | Must | W10 | K8 | Error tracking, structured logs and uptime checks for services. | Do not log secrets, answer keys or unnecessary location data. |
| BR-24 | Must | W10 | E4 | Measure central versus distributed edge latency with 100 simulated players. | Use comparable workload, report median/p95, errors and limitations honestly. |
| BR-25 | Should | W02/W07 | Engagement | Preserve Solo Mode, practice review, character customization and achievements. | Do not alter graded scores through cosmetics or optional rewards. |
