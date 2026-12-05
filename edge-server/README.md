# Quiz Arena — Edge Lab (Build 2 experiment)

Keep your current QuizArena_Phase3 application unchanged. Copy the entire `edge-server` folder beside it, not into `app/`. This standalone experiment uses Node.js 22.13+ (tested on 22.16.0), built-in HTTP and SQLite, no npm install, no Supabase changes. SQLite may print an experimental warning on Node 22.

## Windows quick start

Open PowerShell in `edge-server`:

```powershell
node -v
node start-demo.cjs
```

Open http://localhost:4100. Room code: **123456**. Click Find node & join. Three nodes run at ports 4001–4003 and the coordinator at 4100. The browser probes each eligible node three times and chooses the lowest median response time. The coordinator persists the assignment and signs a node-specific token. The edge node rejects a token for another node. The browser retains the assignment across refreshes and polls the same node every 1.5 seconds. The timer is authoritative at the edge; it keeps running during a disconnect. A player who completes the sample quiz can create a new demo identity with the New demo player button.

Open a separate terminal in the same directory and run `node test.cjs` for automated integration tests (separate test ports and temporary databases). Use Ctrl+C in the first terminal to stop the demo. Persistent local demo databases are in `data/`; stop servers before deleting that directory to reset the entire sample. Do not commit it.

## Test with predictable delays

Instead of start-demo.cjs, use four PowerShell windows in the folder. Run `node server.cjs central` in the first. In the others run `$env:DELAY_MS='10'; node server.cjs edge A`, `$env:DELAY_MS='80'; node server.cjs edge B`, `$env:DELAY_MS='150'; node server.cjs edge C`. Delays are artificial and do not measure physical distance. Join, then restart A with a higher delay or stop/restart it: the assigned player still uses A. If A is unavailable, no migration occurs. To test cloud interruption, stop central after joining, finish both questions in the already-open browser, restart central and refresh the leaderboard. Refreshing the entire webpage while central is stopped is not supported.

## Optional separate-device lab

Only on a trusted, isolated LAN with no sensitive data. Copy identical quiz.json/server.cjs to each edge laptop. Use real LAN IP addresses (example only: central 192.168.1.10, A .11, B .12, C .13). On all devices set `$env:BIND_HOST='0.0.0.0'` and `$env:EDGE_SECRET='your-own-long-random-lab-secret'` (same value everywhere). On the coordinator set `$env:NODES='[{"id":"A","url":"http://192.168.1.11:4001"},{"id":"B","url":"http://192.168.1.12:4002"},{"id":"C","url":"http://192.168.1.13:4003"}]'` then `node server.cjs central`. On each edge laptop set `$env:CENTRAL_URL='http://192.168.1.10:4100'` then run the respective `node server.cjs edge A` (B/C on others). Allow only necessary inbound ports on the Windows private network firewall; do not disable the firewall. Players open http://192.168.1.10:4100. Browser local-network permissions and firewall settings may require configuration. Physical hardware has not been tested. Latency is network proximity, not distance in meters; same router may yield nearly equal latency regardless of physical location.

## Scope and limitations

One preloaded sample room/version, two multiple-choice questions, independent timed attempts, assigned points, persisted answers, local result endpoint and automatic result upload to the central SQLite leaderboard. No shared host-controlled start, real authentication, moderator controls, dynamic quiz dispatch, five-type scoring, Supabase, capacity-aware scheduling, physical-distance measurement, or integration into existing Next.js/Expo screens yet. This uses HTTP polling instead of Socket.IO to avoid dependencies. Demo identity is a random browser-held key, not secure account authentication. Shared secret, permissive CORS and HTTP are lab-only; production needs HTTPS, trusted node authentication, restrictive origins, authenticated server-issued identities, room/attempt-scoped assignments, capacity limits and proper session lifecycle. The completed assignment is retained for this sample room to prevent duplicate attempts; a new demo identity starts another test. Production should release active assignment only when the attempt is finalized, retaining historical assignment for audit. No automatic failover. The sample quiz must match on all nodes; no runtime distribution yet. The coordinator is central only, never receives individual answers. No deployment or feature code should be submitted as Build 1 if your instructor has not approved proceeding to Build 2.
