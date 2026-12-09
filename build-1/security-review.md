# Security Review Notes (Initial)

## Findings
1. postcss <=8.5.22 (via Next.js 15.5.29) - npm audit: high.
   Practical risk: low to medium (build-time, team-authored CSS).
   Suggested fix: override postcss to a patched version or update Next within 15.x.
   Do not run `npm audit fix --force` (jumps to Next 16, breaking).
2. Dev server listens on the network (e.g. http://172.20.10.4:3001).
   Suggested fix: run `next dev -p 3001 -H localhost` on shared Wi-Fi.

## To check next
- .gitignore covers .env files
- Supabase RLS policies
- edge-server authentication and input validation
- npm audit in mobile