# Social integrations: local, preview, and production

This is the deployment and operations guide for the existing Instagram integration and the provider architecture prepared around it. It does not authorize a deployment, migration, live post, credential change, or provider app submission.

## Implemented boundary

COS remains a React/Vite SPA backed by Supabase. The browser uses only the Supabase publishable/anon key and the signed-in user's session. OAuth code exchange, Meta secrets, provider tokens, token refresh, uploads, and publishing remain in Supabase Edge Functions. Provider tokens remain in Supabase Vault and are never returned through browser-readable tables.

The implemented provider is Meta's **Instagram API with Instagram Login**. It uses:

- authorization: `https://www.instagram.com/oauth/authorize`;
- code exchange: `https://api.instagram.com/oauth/access_token`;
- long-lived exchange and API calls: `https://graph.instagram.com`;
- scopes already used by COS: `instagram_business_basic` and `instagram_business_content_publish`.

This is intentionally not replaced by Facebook Login. Meta documents the Instagram Login API as using `graph.instagram.com` and Instagram user access tokens. See [Meta's Instagram platform changelog](https://developers.facebook.com/docs/instagram/platform/instagram-api/changelog/) and [official Instagram API collection](https://www.postman.com/meta/instagram/documentation/6yqw8pt/instagram-api).

## Audit summary (2026-11-26)

- **What already worked:** the Instagram Login authorization/code exchange, long-lived token exchange, profile lookup, Vault-backed token persistence, scoped Content & Social authorization, disconnect path, and worker refresh/publish logic were already present. The repository and remote project used the same migration history and Edge Function sources at the time of inspection.
- **Why hosted use failed:** `publisher-runtime.ts` accepted only one `COS_PUBLISHER_APP_ORIGIN`; CORS and the callback always returned there. A localhost value therefore broke hosted initiation/return, while a hosted value displaced local use. The callback also provided no sanitized result state to the UI.
- **Responsible files:** `_shared/publisher-runtime.ts`, `social-publisher/index.ts`, `social-publisher-callback/index.ts`, `social-publisher-worker/index.ts`, the publisher UI, and the publisher schema/service RPCs.
- **What changed:** multiple exact origins, an atomic origin-bound OAuth state, explicit redirect configuration, provider service boundaries, account metadata, sanitized callback outcomes, reconnection UX, rate limiting, tests, and deployment documentation.
- **What stayed untouched:** Supabase Auth, global RBAC roles/permissions, Content & Social membership separation, existing social account/credential tables, Vault storage, RLS boundaries, current Meta scopes/authentication method, and user provisioning.

The remote project contained no persisted social account, credential, or active OAuth-state rows during the audit, and no publisher request logs in the inspected 24-hour window. This means the historical real local connection could not be reproduced from current remote data and production success still requires the controlled manual verification below.

## Environment variables

### Vercel or another Vite host

Set these browser-safe values in every Vercel environment that should run COS:

| Variable | Development | Preview | Production |
| --- | --- | --- | --- |
| `VITE_SUPABASE_URL` | Intended Supabase project URL | Intended staging project URL | Intended production project URL |
| `VITE_SUPABASE_ANON_KEY` | Matching publishable/legacy anon key | Matching publishable/legacy anon key | Matching publishable/legacy anon key |
| `VITE_COS_ALLOW_DEMO` | Optional `true` only for fixture development | `false` | `false` |

COS has no Node/Vercel API server, so it does not invent an `API_BASE_URL`. `VITE_SUPABASE_URL` is the public API origin, while Supabase injects server-side `SUPABASE_URL` into Edge Functions. Likewise, the application origin is derived from each browser request and checked against the server allowlist rather than trusting a browser `APP_URL` value.

### Supabase Edge Function secrets/configuration

Configure these in **Supabase Dashboard → Edge Functions → Secrets**, separately for each Supabase environment:

| Variable | Secret? | Purpose |
| --- | --- | --- |
| `COS_PUBLISHER_EXPECTED_PROJECT_REF` | No | Prevents enabling the publisher against the wrong project |
| `COS_PUBLISHER_APP_ORIGINS` | No | Comma-separated exact local, preview/staging, and production origins |
| `COS_PUBLISHER_ENABLED` | No | Explicit environment kill switch |
| `COS_PUBLISHER_WORKER_TOKEN` | Yes | Authenticates the scheduled worker; use a strong random value |
| `META_APP_ID` | Treat as server config | Existing Meta app ID |
| `META_APP_SECRET` | Yes | Existing Meta app secret |
| `META_API_VERSION` | No | Exact version selected for the existing Meta app |
| `META_REDIRECT_URI` | No | Exact HTTPS callback registered with Meta |

Supabase provides `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` to the functions. Never copy the service-role key into Vercel, a `VITE_*` variable, source control, logs, or fixtures. See [Supabase Edge Function secrets](https://supabase.com/docs/guides/functions/secrets).

The legacy singular `COS_PUBLISHER_APP_ORIGIN` and `INSTAGRAM_APP_ID` / `INSTAGRAM_APP_SECRET` / `INSTAGRAM_API_VERSION` names remain compatibility fallbacks. New environments should use the names above, then remove legacy values only after the new deployment has passed staging verification.

`META_VERIFY_TOKEN` is not required because this repository does not implement Meta webhooks. Do not configure a webhook URL until a separately reviewed handler validates Meta verification requests and notification signatures.

## Exact origins and redirect URI

### When COS loads on Wi-Fi but Connect Instagram fails

The Vite dev server can serve the app at a LAN address such as `http://192.168.68.110:3001`. Loading the page there does not grant that origin access to the Supabase publisher. The scheme, host, and port must all match the publisher configuration.

- **On the computer running COS**, use `http://localhost:3000/app/sales-marketing` when `http://localhost:3000` is the configured origin. Run `npm.cmd run dev` to start one server on port 3000. If COS is already running there, open that instance. The dev command reports port conflicts and keeps the configured port.
- **On another device**, open an approved HTTPS deployment or serve the LAN site through a trusted HTTPS hostname. After deploying the origin-aware publisher functions and applying their migration, include both the working localhost origin and the exact HTTPS origin in the Supabase Edge Function setting `COS_PUBLISHER_APP_ORIGINS`. Verify the hosted origin with the smoke check below.

The Meta dashboard redirect URI remains the Supabase callback listed below. The app hostname belongs in the publisher allowlist.

Example allowlist:

```dotenv
COS_PUBLISHER_APP_ORIGINS=http://localhost:3000,https://cos-staging.example.com,https://cos.example.com
```

Rules:

- origins are exact and contain no path, query, fragment, credentials, or wildcard;
- HTTP is accepted only for `localhost`, `127.0.0.1`, and `[::1]`;
- preview and production must use HTTPS;
- generated `*.vercel.app` wildcards are not accepted; use a stable branch alias or add each approved preview origin explicitly;
- `http://192.168.68.110:3001` is not a production-safe origin because the COS session would cross cleartext HTTP. Put that host behind an HTTPS domain/reverse proxy before production use.

For the currently connected Supabase project, local and hosted frontend flows use the same stable callback:

```text
https://bppjneljqonuouleptgs.supabase.co/functions/v1/social-publisher-callback
```

Set that exact value as `META_REDIRECT_URI` and register it in **Meta Developer Dashboard → Instagram → API setup with Instagram business login → Redirect URL**. Do not register the Vite page, localhost, a Vercel preview URL, or `/app/sales-marketing` as the Meta callback. If local, staging, and production use separate Supabase projects, register each project's exact HTTPS Edge Function callback and give each project its matching `META_REDIRECT_URI`.

## OAuth and persistence behavior

1. A signed-in, scoped Content & Social manager starts a connection from an allowlisted origin.
2. The Edge Function generates 256 bits of random state and stores only its SHA-256 hash through the existing checked browser RPC.
3. A service-only RPC binds the exact initiating origin to that state.
4. Meta returns to the stable HTTPS callback.
5. The callback atomically consumes the state, exchanges the code server-side, obtains a long-lived token, loads the professional profile, and stores the token in Vault.
6. The browser is returned to the bound origin with only a sanitized `connected`, `cancelled`, or `failed` display value. The UI removes it from the address bar; database/RLS state remains authoritative.
7. Tokens and account metadata persist in Postgres/Vault across browser refreshes, Edge Function cold starts, and frontend deployments.

The database limits each actor to five simultaneous unconsumed OAuth requests. Provider 429 responses are classified as retryable for pre-dispatch work; provider credentials and raw provider errors are never logged or returned to the browser.

The Instagram access token is refreshed when a due publishing job finds it within two days of expiry. An already expired idle connection requires reconnection. Provider error code 190 or HTTP 401 moves failed publishing toward reconnection without exposing provider payloads.

Disconnecting retains non-secret history, marks the account disconnected, removes its Vault token, and prevents new jobs. COS does not claim provider-side revocation for Instagram because no provider revocation call has been added without a confirmed Instagram Login endpoint contract.

## Database migration

Migration `20261126122359_social_integration_origins_metadata.sql` is additive:

- adds the OAuth state's exact `return_origin`;
- adds account `display_name`, `granted_scopes`, and `last_successful_sync_at` metadata;
- adds two service-role-only RPCs that bind and atomically consume origin-aware OAuth state;
- limits outstanding OAuth states per actor without changing roles or memberships;
- leaves roles, memberships, RLS policies, existing account/token tables, and provisioning untouched.

Apply only after review and staging approval. The safe review sequence is:

```powershell
npx.cmd --yes supabase@2.81.3 db push --dry-run
npm.cmd run lint
npm.cmd run test:run
npm.cmd run build
```

After explicit approval, link to the intended staging project, apply the migration, deploy `social-publisher`, `social-publisher-callback`, and `social-publisher-worker`, then run the transactional SQL suite ending in `ROLLBACK`. Do not use `--prune`. Do not deploy `admin-user-provisioning` for this change.

```powershell
npx.cmd --yes supabase@2.81.3 link --project-ref bppjneljqonuouleptgs
npx.cmd --yes supabase@2.81.3 db push --dry-run
# The commands below require explicit approval and a reviewed staging target:
npx.cmd --yes supabase@2.81.3 db push
npx.cmd --yes supabase@2.81.3 functions deploy social-publisher --project-ref bppjneljqonuouleptgs
npx.cmd --yes supabase@2.81.3 functions deploy social-publisher-callback --project-ref bppjneljqonuouleptgs
npx.cmd --yes supabase@2.81.3 functions deploy social-publisher-worker --project-ref bppjneljqonuouleptgs
```

`supabase/config.toml` already records the handler-owned authentication settings for these three functions. Do not deploy with ad-hoc authentication flags, and do not enable the existing Cron operation until the connection-only test has passed.

## Vercel environments

In Vercel Project Settings, scope browser variables to Development, Preview, and Production. Preview must point to staging Supabase unless a separately approved isolation plan says otherwise. Production must not share a development database or demo fixtures. Vercel secrets are unnecessary for Meta because all Meta operations execute in Supabase.

The repository already contains an SPA rewrite in `vercel.json`. Direct navigation and refresh must work for `/login` and `/app/sales-marketing`.

No deployment was performed as part of this implementation. The connected Vercel app must be reauthenticated before its actual project, domains, or environment variables can be inspected.

## Test matrix

Run these in a controlled staging project with the worker/Cron inactive until connection checks pass.

### Local

1. Add `http://localhost:3000` to `COS_PUBLISHER_APP_ORIGINS`.
2. Sign in, select the authorized company/brand, and connect the approved professional test account.
3. Confirm return to localhost, a persisted connected row, profile details, and no tokens in browser/network response bodies.
4. Refresh the page and restart the frontend; confirm the connection persists.
5. Disconnect and confirm the token row is removed and publishing is disabled.

### Preview/production candidate

1. Add the exact HTTPS host to the allowlist and run `npm run check:publisher-origin` against it.
2. Confirm authorization starts from the hosted page and the Meta request still uses the stable callback.
3. Test success, user denial, tampered state, replayed state, expired token, provider 401, provider 429, and provider 5xx behavior.
4. Refresh and reopen COS; confirm the correct brand/account metadata persists.
5. Test disconnect. Test a real post only with separately approved content and an approved test account.

Automated tests and mocked provider requests are not evidence of a live Meta connection or publication. Record the date, environment, account type, result, and non-sensitive provider trace reference for every manual test.

## Future providers

Shared provider contracts now model capabilities rather than pretending every provider behaves the same.

- **TikTok:** `TikTokOAuthService` is configuration-gated and not routed from the UI/database. It uses the official Login Kit v2 authorization URL, server-side token exchange, rotating refresh tokens, revoke endpoint, profile endpoint, and video-list endpoint. `user.info.basic`, `video.list`, and Content Posting access still require the corresponding TikTok products/scopes and approval. See [TikTok Login Kit for Web](https://developers.tiktok.com/doc/login-kit-web), [OAuth token management](https://developers.tiktok.com/doc/oauth-user-access-token-management), and [Display API prerequisites](https://developers.tiktok.com/doc/display-api-get-started).
- **Facebook and WhatsApp Business:** future Meta services must have their own scopes, account identifiers, token lifecycle, webhook verification, and reviewed schema activation. They must not reuse Instagram permissions merely because they share a Meta app.
- **Twilio:** future server configuration will use `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER`, and optional Messaging Service identifiers only after credentials are supplied. Incoming messaging, delivery-status, and voice routes must be public HTTPS endpoints and must validate `X-Twilio-Signature` with Twilio's server SDK. See [Twilio webhook security](https://www.twilio.com/docs/usage/webhooks/webhooks-security) and [Voice webhooks](https://www.twilio.com/docs/usage/webhooks/voice-webhooks).

Do not add TikTok or Twilio secrets to `.env.example` until those providers are activated. Their secrets remain server-only, and each activation requires its own migration, dashboard setup, approval verification, and end-to-end test.

## Known limitations and manual work

- Meta app mode, tester assignment, business verification, and Advanced Access/App Review cannot be changed from this repository.
- No Meta webhook endpoint exists.
- No TikTok, Facebook, WhatsApp, or Twilio UI/database route is active.
- Instagram refresh occurs during job processing; there is no separate idle-token maintenance schedule.
- The Vercel connection currently requires reauthentication, so production domains and environment values were not verified.
- The connected Supabase project had no social-account or credential rows during the audit, so a live account connection, persistence, disconnect, and publication remain manual staging checks.
