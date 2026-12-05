# 07 — Test and evidence plan

All cases below are planned; no results are claimed. Use synthetic accounts and quiz data only.

| ID | Requirements | Test / expected result |
|---|---|---|
| T01 | 01/21 | Unauthorized route, RLS and moderator action denied |
| T02 | 02/03 | Text, camera image, compressed upload and audio play; invalid media rejected |
| T03 | 04 | Invalid AI output or outage gives editable manual fallback |
| T04 | 06 | Real QR scan and manual code open same room; closed code rejected |
| T05 | 07/08 | Permission granted selects nearest eligible node; denied uses latency |
| T06 | 08/10 | Nearest node unready/full/unreachable excluded; no node gives retry |
| T07 | 09 | Move toward another node and vary latency; assignment remains unchanged |
| T08 | 09 | Refresh and LAN loss reconnect to original node; wrong-node token rejected |
| T09 | 11/12 | Two devices receive same round deadline; late submissions rejected |
| T10 | 05/13 | Known answers and elapsed times produce expected scores for five question types |
| T11 | 14 | Duplicate submission adds no points; excessive traffic returns 429 |
| T12 | 10/16 | WAN outage after preload; locally persist results; restart node and recover |
| T13 | 16/15 | Replay same batch; no duplicate scores; overall rankings converge |
| T14 | 17/18 | Challenge submitted, reviewed and resolved with auditable correction |
| T15 | 19 | Real event triggers mobile push and web alert; denied permission fallback |
| T16 | 20 | Four charts reconcile with seeded test records, including empty state |
| T17 | 22/23 | CI lint/test/build, Lighthouse report, error tracking/logs/uptime evidence |
| T18 | 24 | Central vs edge 100-player comparison |
| T19 | 25 | Existing Solo Mode and avatar UI remain usable |

## 100-player load test
Use k6 or equivalent with 100 distinct virtual player identities, same version of a 10-question quiz, same answer distribution, timing, payloads, rate-limit policy and test duration. Prepare central baseline (same scoring handler, one central endpoint) and edge case (three nodes, assigned players, same scoring handler). Test both cold and warm caches separately. Run each condition at least three times; record hardware, network, geographic layout, software versions, distribution, clock health and warm-up. Measure end-to-end answer acknowledgement latency p50/p95/p99, throughput, error rate, deadline misses, score correctness, cache hit rate and central traffic/CPU where observable. Compare actual results, not invented values. Separate controlled same-machine simulation from physical-node tests; report hardware differences and whether latency improvement comes from proximity or extra capacity.

| Metric | Central | Edge |
|---|---|---|
| p50 / p95 / p99 latency | Not measured | Not measured |
| Throughput / errors | Not measured | Not measured |
| Score accuracy / deadline misses | Not measured | Not measured |
| Central traffic / load | Not measured | Not measured |

## Track Evidence Card (README template)
- What the edge feature does: [describe actual implementation]
- How measured: [conditions, tool, raw results link]
- What it could not do: [limitations, outages, clock or network constraints]
- Recommendation: [evidence-based conclusion, conditions]

Build 1: design and starter evidence only. Actual feature, security and performance tests belong to later builds. Do not mark a test passed until run.
