# 01 — Workflow

## Purpose and actors
Host creates a multimedia quiz, distributes it to nearby edge nodes, opens a QR/code room and reviews results. Players join through the closest eligible node and retain that assignment until their attempt ends. Moderators assist only within granted permissions. The central coordinator and edge services automate processing; they are not separate human user roles.

## Workflow diagrams

[View the workflow diagrams in Google Drive](https://drive.google.com/drive/folders/1uKvxwxKUT3bnD6oeg9LRSYhwE8q5Rvp4?usp=sharing)

The diagrams illustrate the single-node room flow for clarity; in the full proximity-based design, a room may span multiple eligible edge nodes using the same quiz version and deadlines.

### Swimlane overview

![Quiz Arena swimlane from room setup through scoring and Solo Study](diagrams/quiz-arena-swimlane-overview.png)

### Swimlane with fallback paths

![Quiz Arena swimlane with join retries, same-node recovery, and offline result sync](diagrams/quiz-arena-swimlane-fallback.png)

### Edge architecture

![Quiz Arena client, edge, and cloud layers](diagrams/quiz-arena-architecture.png)

## Workflow steps referenced by the business requirements

| Step | Workflow |
|---|---|
| W01 | The host and player sign in. |
| W02 | The host builds or edits a multimedia quiz. |
| W03 | The host publishes the quiz and configures the session. Once the edge package is ready, the host opens the room and shares its QR code or join code. The host may delegate access to a moderator. |
| W04 | The player scans the QR code or enters the room code. For the proximity-based design in the requirements, the app ranks eligible nodes by distance when available and by latency otherwise. It locks the assignment for the attempt. The player can retry or leave if joining fails. |
| W05 | The host starts or advances the round. A moderator can monitor or control the session within delegated permissions. |
| W06 | The player receives the question and submits an answer. The edge node validates the receipt time and scores the answer. After a connection loss, the player reconnects to the same node. If recovery misses the deadline, the app marks the question missed or the attempt interrupted and notifies the host. |
| W07 | The host reviews live and final scores. The player views the available local or overall results. |
| W08 | The player can dispute an answer or score by submitting a reason and evidence. |
| W09 | The host or delegated moderator reviews the challenge and records the decision and reason. The host finalizes the results. |

W10: team verifies CI, tests, monitoring and performance before release (non-user workflow).

## States
Official round lifecycle: **Lobby → Question live → Locked → Scored → Results** (Orientation p.15). For multiple questions, Scored may return to Question live for the next round. Session administrative states: draft → ready → lobby → active → completed → finalized; paused/cancelled/interrupted are exceptions. Sync status is separate: pending → synced, retry on failure. Challenge: submitted → under review → accepted/rejected → resolved. Assignment: unassigned → locked → released after completion or termination. A temporary disconnect does not release the lock.

## Rules
A room may span multiple nodes using the same quiz version and deadlines. Only a new attempt runs selection. Invalid QR, denied location, loss of cloud, loss of LAN, node failure and challenge are explicit exception paths. Cloud outage allows already prepared local play only when local control and network remain available; no promise of new joins without authorization. Global rankings may be provisional until synchronization.

## Gate 2 status
- Result: Approved / Approved with changes
