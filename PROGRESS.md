# HTOWO build progress

Updated: 2026-12-26

## Architecture

Firebase Authentication and Realtime Database now replace the planned Supabase/PostgreSQL backend. Telegram `initData` remains the sign-in proof for Mini App use. Browser users can create accounts or sign in with email/password and Google. Phone verification is implemented but gated off because SMS requires billing. Clients can read permitted RTDB data but cannot write user or leaderboard data. Server transactions enforce refuel rules.

## Current status

- **6 of 9 milestones implemented (67%); Firebase account methods are implemented and provider activation is pending.**
- API and frontend production builds pass after adding email/password and Google browser authentication. Vite uses its runner config loader for this Windows workspace.
- API tests could not start in this environment: Node failed in `uv_os_get_passwd` with `ENOMEM`. The previous baseline had 12 passing unit tests; a Firebase UID validation test was added but could not run. The Firebase transaction integration test still needs Auth and RTDB emulators.
- User confirmed Realtime Database rules were published in Firebase Console.
- Local production preview is running at `http://localhost:5173`; API is running at `http://localhost:3000`. `/health` returns 200 and the API allows the local frontend origin. The local run disables Telegram webhook registration and reminder scheduling.
- Firebase project ID, web app config, and RTDB URL are saved in local `.env`. The local Admin service-account file is now configured by path and ignored by Git. Hosting URLs are still missing, so the hosted backend and Telegram Mini App are not end-to-end connected yet.

## Milestones

1. [x] Repository structure and ignored local `.env`.
2. [x] Firebase Admin/client setup, RTDB security rules, and emulator configuration.
3. [x] Telegram HMAC login to Firebase custom auth; Firebase ID token verification; server-side RTDB refuel, profile, history, and leaderboard API.
4. [x] Telegraf webhook, `/start`, one-time referrals, `/invite`, `/stop`, and timezone-aware reminders moved to RTDB.
5. [x] Telegram sign-in and Firebase user-state listener; browser email/password and Google signup/sign-in; phone verification code implemented behind a free-tier billing gate. History and leaderboard load on demand; points snapshot button included.
6. [x] Server-time cooldown, local-day progress reset, daily tap cap, streak logic, and one points snapshot per 24 hours.
7. [~] Rules/auth/refuel unit tests pass. RTDB concurrent-write integration test is written but needs Firebase emulators.
8. [ ] Firebase, Render, Vercel, and BotFather deployment guide.
9. [ ] Final security/error-handling review and README.

## Still needed to connect Firebase and run the app

Enable Email/Password and Google under Firebase Authentication providers, then add the deployed frontend domain under Authorized domains. Phone SMS remains off unless the project owner links billing and explicitly enables `VITE_FIREBASE_PHONE_AUTH_ENABLED=true`.

The local `.env` now points to the service-account JSON file with `FIREBASE_SERVICE_ACCOUNT_PATH`; Git ignores that exact file. For Render, add the JSON securely as an environment secret or use a managed service identity. Set `WEBAPP_URL`, `PUBLIC_API_URL`, and `VITE_API_URL` for the chosen local/deployed URLs.

## Notes

- RTDB keeps the latest user state in a transaction and writes refuel history to its own path through a small pending-event record, avoiding an ever-growing transaction payload.
- No Firebase Analytics SDK is initialized. The Mini App makes no continuous leaderboard/history listeners; history and ranks load only when opened, and the own-user listener pauses while the app is hidden.
- The emulator test requires Firebase CLI and Java. No Java runtime is installed in this environment.
- The former PostgreSQL schema and pool were removed as part of the requested Firebase switch.

