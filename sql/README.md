# Existing Supabase database
This package is designed to connect to your **existing** Quiz Arena Supabase project. Do not recreate your tables or run destructive SQL. It expects `profiles`, `quizzes`, `questions`, `answer_options`, `game_sessions`, `session_players` and existing RPCs `join_game_room`, `control_game_session`. Existing RLS applies. This package does **not** change role tables or permissions. Before deployment, audit registration trigger and approved host access rules.

## Phase 3

Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in `QuizArena_Phase3/.env.local`. Run `npm.cmd run dev` from `QuizArena_Phase3` and open `http://localhost:3001`. Sign in with an existing Quiz Arena account or use the sign-up form. Projects that require email confirmation should allow the Phase 3 app URL in Auth redirect settings.

Apply [phase3-supabase.sql](phase3-supabase.sql) in the shared project's SQL Editor to enable transactional quiz editing and live rounds with server scoring. The script expects the base tables and room functions above. It uses the project's existing sign-in and quiz approval rules. The lobby can host and join reviewed or published quizzes with the base functions.

Verify with two accounts in separate browser profiles. Create a draft and check that its questions and options appear in the quiz library. Host a reviewed or published quiz, join by code from the second profile, then start the game and answer from both profiles. Check that both see the same question and each gets their own score.
