# Quiz Arena — Arcade Deluxe / Edge Computing

Clean consolidation of the six user-provided archives (not a reconstructed substitute). The current web application is the uploaded Phase 3 source, with the earlier Phase 2 multimedia/AI patch applied and a scoped cream/gold lobby revision. No legacy theme or generic HTML design prototype is used as the main app.

## Team roster

[View team members and course roles](docs/team/team-members.md).

## Folders
- `web/` — main Arcade Deluxe Next.js app; all runtime pixel assets and character layers in `public/assets/`. Existing login, sidebar, Solo/Multiplayer, quiz editor, question types, points/timers and moderator preview retained. Audio and local AI draft UI added.
- `mobile/` — original Expo app with Supabase integration, retained for mobile development; **not yet converted to Arcade Deluxe or integrated with edge**.
- `edge-server/` — prior three-node and coordinator demonstration (independent processes with SQLite); run separately. Not yet connected to web or mobile. Uses a sample quiz and latency selection, not physical distance.
- `supabase/` — original SQL notes and selected legacy web integration code for future reference. `reference/` is not a second runnable web app. No cloud schema changes made.
- `design/` — Deluxe design tokens, glyphs, mobile theme and original manifest. Shared artwork lives only in `web/public/assets/`.
- `docs/` — official requirement mapping, workflows, proposed database and architecture, backlog, test plan. Generic HTML design prototype removed; Figma links/approvals still needed.

## Run web (Windows PowerShell)
Extract the ZIP fully, then open PowerShell in its `web` folder:
```powershell
npm.cmd ci
npm.cmd run dev
```
Open http://localhost:3001. The local prototype does not require Supabase. Browser storage is origin-specific: use the same port and hostname to access existing local profiles/drafts, and back them up before any changes.

AI is optional, local development only. Copy `.env.example` to `.env.local` in `web`, enable `QA_ENABLE_LOCAL_AI=true`, and set your private API key. Restart. Manual editing remains available. Never commit keys. Audio is stored in browser IndexedDB, not yet uploaded to the cloud or dispatched to nodes.

## Run edge demo
In `edge-server/` using Node.js 22.13 or newer:
```powershell
node start-demo.cjs
```
Open http://localhost:4100; demo room 123456. Run `node test.cjs` in a separate terminal for automated smoke tests. See its README for limitations and safe LAN configuration. This is not the production edge implementation; do not expose it publicly.

## Run original mobile app
In `mobile/`, copy `.env.example` to `.env` and configure your own existing Supabase public URL and anonymous key. Then `npm.cmd ci` and `npx.cmd expo start`. Never include service role keys. No private environment files are included.

## Verification and remaining work
- Source comparison confirms the uploaded latest Quiz Details/font and compact points CSS revisions were already present; retained them rather than reapplying stale patches.
- Phase 2 installer compatibility check passed and patch applied. New lobby styling preserves existing behavior; no fake live QR or connection indicator added.
- Edge smoke tests passed for locked assignment, wrong-node rejection, duplicate prevention, restart recovery and queued sync.
- JS/JSX/TS/CSS syntax checked. Full Next.js build, visual browser test, Expo launch and live AI requests are not verified in this package.
- Still required: physical proximity/location fallback, actual QR scanning, edge functions/timestamp and timed scoring across real quiz sessions, rate limiting, caching/media dispatch, realtime, challenges, notifications, four analytics charts, CI/Lighthouse and 100-player comparison. See docs. Existing Node demo is a foundation, not evidence of all edge minimums.

Original archives remain untouched. Excluded generated dependencies/caches, local secrets, duplicate asset copies, unused older standalone web UI styling and generic blueprint prototype. Keep your original project as a backup until you verify this package.
