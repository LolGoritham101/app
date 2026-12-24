# HTOWO build progress

Updated: 2026-12-24

## Architecture

Firebase Authentication and Realtime Database now replace the planned Supabase/PostgreSQL backend. Telegram `initData` remains the sign-in proof; the API verifies it and mints a Firebase custom token. Clients can read permitted RTDB data but cannot write user or leaderboard data. Server transactions enforce refuel rules.

## Current status

- **6 of 9 milestones implemented (67%); runtime setup is incomplete.**
- API TypeScript build passes. Frontend production build passes.
- **11 unit tests pass.** One Firebase transaction integration test is skipped until the Auth and RTDB emulators run.
- A Firebase project is not configured, so the app is not connected or end-to-end testable yet.

## Milestones

1. [x] Repository structure and ignored local `.env`.
2. [x] Firebase Admin/client setup, RTDB security rules, and emulator configuration.
3. [x] Telegram HMAC login to Firebase custom auth; Firebase ID token verification; server-side RTDB refuel, profile, history, and leaderboard API.
4. [x] Telegraf webhook, `/start`, one-time referrals, `/invite`, `/stop`, and timezone-aware reminders moved to RTDB.
5. [x] React Mini App Firebase sign-in and realtime user, history, and leaderboard listeners.
6. [x] Server-time cooldown, local-day progress reset, daily tap cap, and streak logic.
7. [~] Rules/auth/refuel unit tests pass. RTDB concurrent-write integration test is written but needs Firebase emulators.
8. [ ] Firebase, Render, Vercel, and BotFather deployment guide.
9. [ ] Final security/error-handling review and README.

## Needed to connect a Firebase project

Fill the blank Firebase entries in the ignored root `.env`: `FIREBASE_PROJECT_ID`, `FIREBASE_DATABASE_URL`, `FIREBASE_SERVICE_ACCOUNT_JSON`, and the five `VITE_FIREBASE_*` values. Keep the service-account JSON private and out of chat. Also set `WEBAPP_URL`, `PUBLIC_API_URL`, and `VITE_API_URL` for the chosen local/deployed URLs.

## Notes

- RTDB keeps the latest user state in a transaction and writes refuel history to its own path through a small pending-event record, avoiding an ever-growing transaction payload.
- The emulator test requires Firebase CLI and Java. No Java runtime is installed in this environment.
- The former PostgreSQL schema and pool were removed as part of the requested Firebase switch.
