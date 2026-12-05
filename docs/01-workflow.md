# 01 — Workflow

## Purpose and actors
Host creates a multimedia quiz, distributes it to nearby edge nodes, opens a QR/code room and reviews results. Players join through the closest eligible node and retain that assignment until their attempt ends. Moderators assist only within granted permissions. The central coordinator and edge services automate processing; they are not separate human user roles.

## Swimlane (one lane per user; automated actions shown in the initiating lane)
```mermaid
flowchart TB
 subgraph H[Host]
 direction TB
 H1[W01 Sign in] --> H2[W02 Build or edit quiz]
 H2 --> H3[W03 Publish version and configure session]
 H3 --> H4{Edge packages ready?}
 H4 -- No --> H5[Retry dispatch or exclude unavailable node]
 H5 --> H4
 H4 -- Yes --> H6[Open room and display QR/code]
 H7[W05 Start or advance round] --> H8[W07 Review live and final scores]
 H9[W09 Review challenge or delegate] --> H10[Finalize results]
 end
 subgraph P[Player]
 direction TB
 P1[W01 Sign in] --> P2[W04 Scan QR or enter code]
 P2 --> P3{Valid open room?}
 P3 -- No --> P2
 P3 -- Yes --> P4{Location permission?}
 P4 -- Granted --> P5[Rank eligible nodes by distance and reachability]
 P4 -- Denied --> P6[Rank reachable nodes by latency]
 P5 --> P7{Eligible node available?}
 P6 --> P7
 P7 -- No --> P8[Show retry or exit]
 P8 --> P2
 P7 -- Yes --> P9[Atomically lock assignment and enter lobby]
 P10[W06 Receive question and submit answer] --> P11{Connected to assigned node?}
 P11 -- No --> P12[Reconnect to same node and restore state]
 P12 --> P13{Recovered before deadline?}
 P13 -- Yes --> P10
 P13 -- No --> P14[Mark missed or interrupted; notify host]
 P11 -- Yes --> P15[Edge validates timestamp and scores]
 P15 --> P16{More rounds?}
 P16 -- Yes --> P10
 P16 -- No --> P17[W07 View local / overall results]
 P14 --> P17
 P17 --> P18{W08 Dispute?}
 P18 -- No --> P19[View result]
 P18 -- Yes --> P20[Submit challenge and evidence]
 end
 subgraph M[Moderator]
 direction TB
 M1[W03 Accept delegated access] --> M2[W05 Monitor session]
 M2 --> M3[W09 Review delegated challenge]
 M3 --> M4[Record reason and decision]
 end
 H6 --> P2
 P9 --> H7
 H7 --> P10
 H6 -. optional .-> M1
 M2 -. authorized control .-> H7
 P15 -. live score events .-> H8
 P17 --> H8
 P20 --> H9
 H9 -. delegate .-> M3
 M4 --> H10
 H10 --> P19
```
W10: team verifies CI, tests, monitoring and performance before release (non-user workflow).

## States
Official round lifecycle: **Lobby → Question live → Locked → Scored → Results** (Orientation p.15). For multiple questions, Scored may return to Question live for the next round. Session administrative states: draft → ready → lobby → active → completed → finalized; paused/cancelled/interrupted are exceptions. Sync status is separate: pending → synced, retry on failure. Challenge: submitted → under review → accepted/rejected → resolved. Assignment: unassigned → locked → released after completion or termination. A temporary disconnect does not release the lock.

## Rules
A room may span multiple nodes using the same quiz version and deadlines. Only a new attempt runs selection. Invalid QR, denied location, loss of cloud, loss of LAN, node failure and challenge are explicit exception paths. Cloud outage allows already prepared local play only when local control and network remain available; no promise of new joins without authorization. Global rankings may be provisional until synchronization.

Gate 2 status: not verified. Book evaluation before proceeding with formal Steps 5–8.
