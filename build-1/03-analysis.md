# 03 — Analysis

## User stories and failure paths
| Requirement | Actor / goal | Expected behavior | Exception |
|---|---|---|---|
| BR-01 | All: secure account | Own account and role-scoped access | Invalid login or forbidden access rejected |
| BR-02/03 | Host: multimedia quiz | Save text/image/audio, preview playback | Invalid upload rejected; retry or text fallback |
| BR-04 | Host: faster creation | AI returns validated editable draft | Manual creation on failure |
| BR-06 | Player: join | QR/code resolves same live room | Invalid/closed room blocked |
| BR-07/08 | Player: nearby node | Select eligible reachable node | Location denial uses latency; no eligible node prompts retry |
| BR-09 | Player: stable attempt | Original node remains locked | Reconnect; permanent failure interrupts attempt |
| BR-10/11 | Host: live synchronized round | Cache ready, distribute round version/deadline | Exclude unready nodes before start |
| BR-12/13/14 | Player: fair scoring | Edge receipt timestamp, one accepted answer, score | Late/duplicate/rate-limited requests handled |
| BR-15/16 | Host/player: results | Persist and publish scores | Pending cloud updates labeled provisional |
| BR-17/18 | Player/moderator: dispute | Submit, review and audit decision | No permission or expired review window blocks action |
| BR-19 | All: event alerts | Real notifications | In-app fallback if denied |
| BR-20 | Host: class insight | Four charts from actual data | Empty-state if no data |
| BR-21 | Moderator: assist | Session-specific permissions | Unauthorized control rejected |
| BR-22/23/24 | Team: reliable product | CI, tests, monitoring, comparison | Record and resolve failures; report limits honestly |

## Access matrix
| Action | Host | Player | Moderator |
|---|---|---|---|
| Create/edit quiz | Own quizzes | No | No by default |
| Open room / assign permissions | Own room | No | No |
| Join / submit answer | As player only | Own attempt | As player only |
| Pause / advance | Own room | No | If delegated |
| View results | Own rooms | Own result, allowed rankings | Assigned room if delegated |
| Submit challenge | Own attempt as player | Own attempt | Own attempt as player |
| Resolve challenge | Own room | No | If delegated |
| View analytics | Own rooms | Personal only | If delegated |

Backend services use narrowly scoped credentials; node registry administration is operational, not a fourth human registration role. RLS applies to every cloud table, and authorization also applies at node endpoints.

## Data inventory
Profiles and preferences; quiz/version/questions/options/media; rooms, round events and moderators; edge registry, readiness and assignments; submissions with trusted timestamps and score components; local results and sync batches; challenges, decisions and audit records; notification events and device tokens; aggregate reports and performance measurements. See ERD for keys and fields. Raw device location is transient; store node choice, not continuous location history.

## Top five risks and early checks
| Risk | Mitigation | Early check |
|---|---|---|
| Network failure | Cached quiz and durable local data, reconnect original node | Cut WAN while LAN stays active; cut LAN separately |
| Timing unfairness | Synchronized clocks, server receipt, common deadlines | Test known boundary times and clock drift |
| Stale cache / inconsistent score | Immutable version hash and scoring version | Modify draft after dispatch; active quiz unchanged |
| Abuse / duplicate results | Auth, rate limit, unique answer and batch keys | Replay and burst test; reject wrong-node token |
| Overload / false performance claims | 100-player central/edge comparison under matched conditions | Measure latency/error rates and document limits |
