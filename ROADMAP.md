# Knowable — roadmap & build status

Living map of what's built and what's next. Last audited **2026-08-04** (4A
App Store readiness pass, following 3C's Partiful commonality pass and 4B's
crush mechanic pass) against `main`. Pair this with `CLAUDE.md` (stack,
architecture, gotchas).

Legend: ✅ built · 🟡 partial · ⬜ not built

## Where things stand

V1 + V1.5 are shipped and merged to `main`: the collage design system, all core
screens, the commonality engine, nudges, the three connect flows (bump / search /
SMS invite + claim), settings & privacy, and unit tests + CI. A **real
multi-user Supabase backend** (normalized schema, `auth.uid()`-scoped RLS,
passwordless phone auth) is built and opt-in via env vars, and connect
**creation** (NFC bump, Search send/accept, SMS-invite claim) is now wired to
that real backend too — see B0 below. The V2 not-interested archive and the
mutual-friends graph also already landed. (V2 "where you met" landed too, but
was later removed in favor of private per-connection notes — migration 0006.)
The app runs on the iOS simulator/device.

A remote **code-level QA pass** (1C) has since walked every flow, fixed the
regressions it found, and re-verified tsc/tests/web bundle — see 1C's notes.
It could not exercise a physical device or a live Supabase project (the
sandbox that ran it has neither), so what's left is: the physical two-real-
account walkthrough against a live backend, shipping a beta (EAS/TestFlight +
push + analytics), real data-pull integrations, and launch prep.

EAS build/submit scaffolding (2A) has since landed — `eas.json` (dev/preview/
production profiles, submit config shape), build/submit npm scripts, and a
step-by-step CLAUDE.md guide. It's config-only: actually running `eas init`/
`eas build`/`eas submit` needs a human with an Expo account and a paid Apple
Developer Program membership, which no sandbox in this project has had so
far — same shape of gap as 1C's physical-device requirement.

Push notifications (2B) have since been fully wired end-to-end in code —
device token registration/sync (`push_tokens` table), an edge function, and
DB triggers/cron for all three push kinds (nudge/connection/commonality) —
see 2B's row. It could not be deployed or exercised against a live project
(no Supabase/Expo account access in any sandbox so far, confirmed again this
pass), and it still needs 2A's EAS project id before real device tokens can
exist at all, so it stays 🟡 alongside 1C and 2A as a "code done, needs a
human against live infra" item.

Analytics + crash reporting (2C) has since landed — PostHog (`src/lib/analytics.ts`)
and Sentry (`src/lib/sentry.ts`), both configured entirely through
`EXPO_PUBLIC_*` env vars and no-ops when unset, same opt-in shape as Supabase.
`initSentry()` runs at app startup and `ErrorBoundary` reports caught render
errors; the four requested product events (connect made, nudge acted on,
data-pull connected, onboarding completed) are tracked at their single source
of truth in `useStore.ts` and `app/onboarding/index.tsx`. Needs a human with
PostHog/Sentry accounts to actually see events flow (same "code done, needs
live credentials" shape as 1C/2A/2B) — nothing in this environment can create
those accounts.

Data-pull OAuth base + first adapters (3A) has since landed too — a reusable
Authorization Code + PKCE OAuth base (`src/data/oauth/`) with Keychain/Keystore-
backed token storage (`src/lib/secureStore.ts`), replacing the simulation in
`src/data/datapull.ts` for two sources while keeping every other source's
simulated fallback and the same `PulledData` shape (engine/UI unchanged).
Letterboxd (`src/data/adapters/letterboxd.ts`, real, needs no keys — reads a
member's public RSS diary feed) landed in an earlier pass; this pass adds
Spotify (`src/data/adapters/spotify.ts`, real Authorization Code + PKCE against
Spotify's Web API). Spotify is code-complete but needs a human to supply
`EXPO_PUBLIC_SPOTIFY_CLIENT_ID` and register the app's redirect URI on a real
Spotify developer account before it can run end to end — same "code done,
needs live credentials" shape as 1C/2A/2B/2C — so 3A stays 🟡.

3B has since started: Strava (`src/data/adapters/strava.ts`) is the first
remaining data-pull adapter built on the 3A OAuth base — real Authorization
Code OAuth against Strava's v3 API, pulling the athlete's recent activity
types (deduped, most-frequent-first) into the same `PulledData.strava` shape
the sim path already produced. Strava's token endpoint has no PKCE-only
option (unlike Spotify) — it requires `client_secret` on every code
exchange/refresh — so `src/data/oauth/authorizationCode.ts` gained an
optional `clientSecret` field on `OAuthProviderConfig`, kept generic so any
future confidential-client provider can reuse it too. Strava needs
`EXPO_PUBLIC_STRAVA_CLIENT_ID` **and**
`EXPO_PUBLIC_STRAVA_CLIENT_SECRET` (a Strava API app + Authorization Callback
Domain — see CLAUDE.md's new Strava gotcha) before it can run end to end —
same "code done, needs live credentials" shape as 3A/1C/2A/2B/2C.

This pass adds Goodreads (`src/data/adapters/goodreads.ts`) — real, and
unlike Strava it needs no keys or human setup at all. Amazon closed the
Goodreads Developer API to new applicants in 2020, so like Letterboxd this
reads a member's **public shelf RSS feeds** instead (`currently-reading` for
"reading", `read` sorted by the member's own rating for "favorites") keyed by
the numeric user id in their profile URL — no auth, no env vars. `app/connect.tsx`'s
username-input card (previously Letterboxd-only) is now a small
`USERNAME_PULL_SOURCES`-keyed pattern shared by both, since they're both
real public-profile pulls with the same shape. So 3B stays 🟡 — Strava and
Goodreads ✅, two sources left (Bandsintown, Polarsteps, LinkedIn) — but is
now unblocked on live credentials for the first time, since Goodreads works
today with zero setup. `npx tsc --noEmit` clean, `npm test -- --ci` 52/52
passing, `EXPO_OFFLINE=1 CI=1 npx expo export --platform web` bundles clean.

This pass adds Polarsteps (`src/data/adapters/polarsteps.ts`) — real, no
keys, after checking all three remaining sources against what each provider
offers today (2026-12). **Bandsintown is not feasible:** its API is
artist-centric only (`/artists/{name}` and `/artists/{name}/events`) with no
endpoint for a fan's tracked artists or RSVPs, keys are issued only to an
artist's own team or to companies that pass a manual Integrations review
("personal and educational projects are not accepted"), and fan profiles are
login-only (no public profile URL or feed to read instead) — so it stays
simulated. **LinkedIn is not feasible** either: Sign In with LinkedIn only
exposes name/email/photo, and title/company need a partner-approved product;
scraping public profiles is against its terms — stays simulated.
**Polarsteps works:** its web app reads public profiles from
`api.polarsteps.com/users/byusername/<username>`, which answers with no cookie
or token for public trips as long as a `Polarsteps-Api-Version` header is sent
(version 73; without it every path 404s) — verified against a real public
profile with credentials omitted. The adapter maps the step localities across
the member's public trips (most recent trip first) plus the countries they
were in onto `PulledData.polarsteps.places`, which the engine's `travel` facet
already intersects with self-reported travel. It joins Letterboxd/Goodreads in
`app/connect.tsx`'s `USERNAME_PULL_SOURCES` and onboarding's `PULL_SOURCES`
(accepts a bare username, `@username` or the profile URL). Caveat: the
endpoint and version header are undocumented — if real usernames start 404ing,
bump `POLARSTEPS_API_VERSION`. First adapter unit tests added
(`src/data/__tests__/polarsteps.test.ts`, mocked `fetch`). So 3B is now ✅ as
far as remote work goes — Strava, Goodreads and Polarsteps real, Bandsintown
and LinkedIn simulated-only by necessity (same shape as Partiful), revisit if
either opens a fan/member-data API. `npx tsc --noEmit` clean, `npm test --
--ci` 69/69 passing, `EXPO_OFFLINE=1 CI=1 npx expo export --platform web`
bundles clean.

This pass lands 3C — Partiful as a commonality source, alongside the mutual-
friends graph that already landed. `PulledData` gains `partiful: { events:
string[] }`, `HandleSource`/`DataPullSource` gain `'partiful'`, and
`src/engine/commonality.ts` gains an `event` facet (weight 90 — on par with a
shared film/book, since having stood in the same room is about as strong a
signal as it gets) that intersects each side's attended-event titles into
"You were both at `<event>`" icebreakers, re-weighted like `film`/`social` for
professional/romantic connection types. Partiful has no self-serve public API
— only an unofficial reverse-engineered client exists — and its own privacy
model keeps a member's attended-event list hidden from other users by default
(only mutually-shared events surface, and only inside the app itself), so
unlike Letterboxd/Goodreads this stays simulated-only (`simulatePull`'s new
`partiful` case in `src/data/datapull.ts`), the same shape as
Bandsintown/Polarsteps/LinkedIn — swap in a real adapter if Partiful ever
opens one. Wired into `app/connect.tsx` (data-pull card, no code changes
needed beyond the new switch case since the list is already source-driven)
and `app/onboarding/index.tsx` (handle picker); demo data gives `currentUser`
and Priya a shared "Indie Sleaze Halloween Bash" so the new icebreaker
surfaces live in the mock data. So 3C is now fully ✅. `npx tsc --noEmit`
clean, `npm test -- --ci` 53/53 passing (new event-facet test added),
`EXPO_OFFLINE=1 CI=1 npx expo export --platform web` bundles clean.

This pass lands 4B's crush mechanic — mutual opt-in, neither side notified
unless both match. `Connection` gains `crush?: boolean` (this user's private
opt-in) and `crushMatched?: boolean` (true only once both sides have opted
in); `useStore.ts`'s new `toggleCrush` flips it, matching against
`mock.ts`'s `mockMutualCrushes` pool when offline so the "It's a match"
moment is demonstrable without a live second account. Against a real backend
it calls `toggle_crush`, a new security-definer RPC
(`supabase/migrations/0005_crush.sql`) that's the only thing able to see both
sides' state — crush state lives in its own `crushes` table with RLS scoped
to `user_id = auth.uid()` only (deliberately narrower than
`connection_members`' select policy, which lets a user read the other side's
row for shares/type/cadence — that would leak a one-sided crush) — and on a
genuine mutual match, stamps `matched_at` on both rows and dispatches a new
`crush_match` push (`supabase/functions/send-push/`, `src/notifications/`)
to both sides; un-crushing ends an existing match for both. Surfaced on the
connection profile (`app/connection/[id].tsx`) as a private toggle that
becomes an "It's a match" card once mutual. Chose the crush mechanic over an
Android build/QA pass because this sandbox has no Android SDK/emulator/`adb`
(confirmed — same "needs a human with hardware" gap as 1C's physical-device
requirement), so Android stays the one remaining ⬜ item in 4B. `npx tsc
--noEmit` clean, `npm test -- --ci` 56/56 passing (3 new crush tests),
`EXPO_OFFLINE=1 CI=1 npx expo export --platform web` bundles clean. The
crush RPC/migration/push wiring is code-complete but unverified against a
live Supabase project with two real accounts — same "code done, needs live
infra" shape as 1C/2A/2B.

4A (App Store readiness) has since landed — `PRIVACY.md` (full privacy
policy, covers default local-only mode plus every opt-in feature: Supabase
account/sync, push, PostHog/Sentry, Spotify/Strava OAuth, Letterboxd/
Goodreads public-RSS pulls), linked in-app from Settings → Privacy
(`src/lib/legal.ts`'s `PRIVACY_POLICY_URL`, satisfies Apple Guideline
5.1.1(i)'s in-app-link requirement, not just the App Store Connect field);
`docs/app-store/data-disclosures.md` (maps actual data collection to
Apple's App Privacy "nutrition label" categories — explicitly clarifies the
app never requests device Contacts permission, the SMS-invite phone number
is manually typed); `docs/app-store/listing-copy.md` (name/subtitle/
description/keywords/category ready to paste into App Store Connect);
`app.json` gains `ios.config.usesNonExemptEncryption: false` (standard
HTTPS/TLS only, skips the per-build export-compliance question). NFC's
`NFCReaderUsageDescription` (via the `react-native-nfc-manager` plugin) was
already present from earlier work; iOS local/push notification permission
needs no Info.plist usage string (fixed system dialog), so nothing else was
missing there. This pass also found and replaced the app icon/splash/
Android-adaptive-icon/favicon assets — they were a generic icon-template
placeholder (visible construction-guide grid/circles, unrelated to the
product) left over from scaffolding, not a designed mark; the new set is a
collage-style "K" wordmark (hard-offset shadow in the brand coral, cream
face, light-blue tape accent, black background matching the existing splash
background) rendered via the design-system's own palette
(`src/theme/colors.ts`), at every size/format the previous placeholders
were (`assets/icon.png` 1024×1024 RGB no-alpha, `splash-icon.png` 1024×1024
RGBA, Android foreground/background/monochrome layers, `favicon.png`
48×48). `docs/app-store/screenshots/` holds five App-Store-ready captures
(1320×2868, the 6.9" display class) of Home, Connections, Connection
profile, Icebreaker, and Your profile, taken from the web build at the
exact iOS pixel dimensions — real app content, not mockups — with a README
noting the same caveat as 1C/2A (no macOS/Xcode in any sandbox so far, so
these should be recaptured from an iOS Simulator/device before final
submission for pixel-perfect device chrome). `npx tsc --noEmit` clean
(after reverting an unrelated `tsconfig.json` auto-rewrite `expo start`
made to its `include`/formatting — the repo's actual tsconfig, comments and
all, is unchanged), `npm test -- --ci` 56/56 passing, `EXPO_OFFLINE=1 CI=1
npx expo export --platform web` bundles clean. Ships with a manual App
Store submission checklist (see the PR) for the remaining human-only steps
(App Store Connect data-entry, final screenshot recapture, TestFlight
review submission).

All three passes (3C, 4B's crush mechanic, 4A) are now done, and 3B is done
too (see its Polarsteps pass above) — see "Recommended order" below.

## Status table

| # | Item | Status | Notes |
|---|------|--------|-------|
| — | V1 core (design system, screens, engine, nudges, connect flows, settings) | ✅ | merged |
| — | V1.5 (simulated data pull, connection types, event nudges, quests, claim) | ✅ | merged |
| — | Unit tests + CI (typecheck · jest · web bundle) | ✅ | `.github/workflows/ci.yml` |
| — | Local nudge notifications (on-device) | ✅ | `src/engine/notifications.ts`, `useNudgeReminders` |
| 1A | Supabase data layer (live) | ✅ | `supabase/migrations/`, `src/data/repository.ts` |
| 1B | Multi-user auth + owner-scoped RLS | ✅ | phone OTP, `auth.uid()` RLS, RPCs |
| B0 | Wire connect **creation** to backend | ✅ | `supabase/migrations/0003_connect_creation.sql` (`get_profile_preview`, `list_incoming_requests`, `preview_pending_connection`, `claim_pending_connection`, `confirm_connection`/`accept_request` gain `method`/`met_context`); `src/data/repository.ts` + `src/store/useStore.ts` (`previewCandidate`/`confirmNfcConnection`, `searchDirectory`, `sendConnectRequest`/`acceptIncoming`/`ignoreIncoming`, `claimInviteByToken`) branch on a signed-in `activeOwnerId`, falling back to the mock pool otherwise; `npx tsc --noEmit` clean, `npm test -- --ci` 52/52 passing, `EXPO_OFFLINE=1 CI=1 npx expo export --platform web` bundles clean. Not yet verified on a live device with two real accounts — see 1C. |
| 1C | On-device QA pass (post-merge, live backend, second real account) | 🟡 | Code-level pass done remotely (no device/live project available in-session) — walked bump/NFC, search, invite/claim, nudges/notifications, settings, not-interested, where-you-met, auth gate, connection profile. Fixed 3 regressions: (1) `app/_layout.tsx` — global `<StatusBar style="light" />` put white status-bar content on the light cream background on every screen except onboarding/auth; now switches on route segment. (2) `app/claim/[id].tsx` — the directory-preview fallback's "Get Knowable & connect"/"Maybe later" buttons had no `onPress` (dead buttons, reachable via a deep link with an arbitrary id even though no in-app route creates one); wired to `sendConnectRequest`/`router.back()`. (3) `src/store/useStore.ts`'s Supabase sync subscriber pushed an `updateConnectionMember` for every connection on any single connection edit; now diffs by object identity and pushes only the changed one(s), matching the module's own "per-action edits push their specific change" doc. Re-verified `npx tsc --noEmit` clean, `npm test -- --ci` 52/52 passing, `EXPO_OFFLINE=1 CI=1 npx expo export --platform web` bundles clean. **Still open:** the actual physical-device walkthrough with a live Supabase project and a second real account (NFC tap, SMS OTP receipt, real cross-device claim) — needs a human with hardware; nothing in this environment can do that part. |
| 2A | EAS Build + TestFlight | 🟡 | `eas.json` added (`development`/`preview`/`production` build profiles, `submit.production.ios` shape); `preview` profile = internal/ad-hoc distribution, `production` = store distribution for TestFlight; `package.json` gets `build:ios:preview`/`build:ios:production`/`build:ios:dev-client`/`submit:ios` scripts; full walkthrough in CLAUDE.md "EAS Build & TestFlight". `npx tsc --noEmit` clean, `npm test -- --ci` 52/52, web bundle clean. **Blocked on a human:** `eas init` (writes `extra.eas.projectId` into `app.json`), the actual `eas build`, and `eas submit` all need an Expo account login + a paid Apple Developer Program membership + an App Store Connect app record — none available in any sandbox so far. |
| 2B | Push notifications | 🟡 | Client: token registration/gate/deep-links unchanged; store now syncs the token to a new `push_tokens` table (`src/data/repository.ts` `savePushTokenRemote`, called from `useStore.ts`'s sync subscriber + `settings.tsx`'s sign-out). Server: `supabase/migrations/0004_push_notifications.sql` adds `push_tokens` + RLS, a `nudges.pushed_at` column, and three dispatch paths — `confirm_connection` fires on new connections, a `profiles` update trigger diffs self-reported facets old vs new and fires on new shared items, a 15-min `pg_cron` job fires due nudges — all via `pg_net` to `supabase/functions/send-push/` (new edge function; looks up the recipient's settings/tokens with the service role key, calls the Expo Push API, gates nudge/commonality on `push_nudges`/`push_updates`). `npx tsc --noEmit` clean, `npm test -- --ci` 52/52, web bundle clean. **Blocked on two human steps, neither available in any sandbox so far:** 2A's `eas init` (no EAS project id yet ⇒ `registerForPushTokenAsync` still fails closed, `push_tokens` stays empty regardless of the rest), and deploying the edge function + setting two Vault secrets (`edge_function_base_url`/`edge_function_service_key`) against a live Supabase project — see CLAUDE.md "Push notifications (server-driven)" for the exact commands. |
| 2C | Analytics + crash reporting | 🟡 | `src/lib/analytics.ts` (PostHog) + `src/lib/sentry.ts` (Sentry), both `EXPO_PUBLIC_*`-gated no-ops when unset; `initSentry()` at startup, `ErrorBoundary` → `captureException`; events tracked: `connect_made` (nfc/search/sms, `useStore.ts`), `nudge_acted_on` (`respondToNudge`), `data_pull_connected` (`connectDataPull`), `onboarding_completed` (`app/onboarding/index.tsx`). `npx tsc --noEmit` clean, `npm test -- --ci` 52/52, web bundle clean. **Blocked on a human:** no PostHog/Sentry account in any sandbox so far to verify events actually arrive — see "Analytics + crash reporting (optional)" in CLAUDE.md for setup. |
| 3A | Data-pull OAuth base + Spotify/Letterboxd | 🟡 | OAuth/token infra `src/data/oauth/` (`authorizationCode.ts` — Authorization Code + PKCE, provider-agnostic; `pkce.ts`; `tokenStore.ts`) + `src/lib/secureStore.ts` (Keychain/Keystore, AsyncStorage fallback on web); `src/data/adapters/letterboxd.ts` (real, public RSS, no keys needed) + `src/data/adapters/spotify.ts` (real OAuth, needs `EXPO_PUBLIC_SPOTIFY_CLIENT_ID`); `runDataPull` (`datapull.ts`) routes to a real adapter when usable, else `simulatePull` — same `PulledData` shape, engine/UI unchanged; `app/connect.tsx` awaits the (now-async end to end) pull and surfaces adapter errors inline. `npx tsc --noEmit` clean, `npm test -- --ci` 52/52 passing, `EXPO_OFFLINE=1 CI=1 npx expo export --platform web` bundles clean. **Blocked on a human:** no live Spotify developer account/Client ID in any sandbox so far to verify the OAuth round-trip end to end (same "code done, needs live credentials" shape as 1C/2A/2B/2C) — see CLAUDE.md's "Spotify OAuth needs a redirect URI" gotcha for the one-time setup. |
| 3B | Remaining data-pull adapters | ✅ | Strava ✅ (`src/data/adapters/strava.ts`, real OAuth, needs `EXPO_PUBLIC_STRAVA_CLIENT_ID`/`_SECRET`); Goodreads ✅ (`src/data/adapters/goodreads.ts`, real public-shelf-RSS, no keys needed); Polarsteps ✅ (`src/data/adapters/polarsteps.ts`, real public-profile JSON, no keys needed); Bandsintown/LinkedIn simulated-only by necessity — Bandsintown has no fan-data API, keys are artist/approved-partner only, fan profiles are login-only; LinkedIn's title/company need a partner-approved product |
| 3C | Partiful + real mutual graph | ✅ | mutual graph ✅ (`src/engine/social.ts`); Partiful ✅ — `event` facet in `src/engine/commonality.ts`, `PulledData.partiful`/`HandleSource`/`DataPullSource`, simulated-only pull (no self-serve Partiful API; privacy-gated attended-event list) same shape as Bandsintown/Polarsteps/LinkedIn |
| 4A | App Store readiness | ✅ | `PRIVACY.md` + in-app link (Settings → Privacy), `docs/app-store/data-disclosures.md` (App Privacy nutrition-label mapping, clarifies no Contacts access), `docs/app-store/listing-copy.md`, `docs/app-store/screenshots/` (5 real captures at 1320×2868, README flags final recapture needs Xcode Simulator), redesigned app icon/splash/Android-adaptive-icon/favicon (previous assets were an unbranded icon-template placeholder), `app.json`'s `ios.config.usesNonExemptEncryption: false`. NFC usage string was already present; notifications need none. `npx tsc --noEmit` clean, `npm test -- --ci` 56/56, web bundle clean. Manual App Store submission checklist in the PR description. |
| 4B | Remaining V2 + Android | 🟡 | not-interested ✅ & where-you-met ✅; crush ✅ (`toggleCrush`, `crushes` table + `toggle_crush` RPC in `supabase/migrations/0005_crush.sql`, `crush_match` push — code-complete, needs a live project + two real accounts to verify the mutual-match round trip); Android ⬜ — no Android SDK/emulator/`adb` in any sandbox so far |

## Workflow (apply to every milestone)

1. **One milestone = one fresh chat**, branched **off `main`**.
2. Start by reading `CLAUDE.md`; finish by verifying `npx tsc --noEmit` +
   `npm test -- --ci` + `EXPO_OFFLINE=1 CI=1 npx expo export --platform web`,
   then commit, push, open a PR to `main`.
3. **Merge each PR before starting the next** — most items touch shared core
   files (`store`, `repository`, `_layout`). Parallel branches caused a painful
   12-branch consolidation once already.
4. **Parallel-safe** (isolated files): analytics/crash (2C), App Store assets
   (4A), and individual data-pull adapters (3B) once the OAuth base (3A) exists.

## Remaining work — ordered, with kickoff prompts

### 1C — Physical two-account device walkthrough  🟡  *(do first)*
```
Branch off main. Read CLAUDE.md + ROADMAP.md's 1C row (a remote code-level pass
already ran and fixed what it could find — see its notes). Goal: on a PHYSICAL
device with the live Supabase backend configured, using a SECOND real account,
verify connect creation end to end (NFC bump — needs real hardware and a dev-
client/prebuilt build, Search send/accept, SMS invite/claim with a real OTP)
plus nudges, notifications, settings, not-interested, where-you-met. Fix
anything a real device/live backend surfaces that static review couldn't catch
(timing, permissions prompts, deep links, push delivery). Verify tsc + tests +
web bundle. PR to main.
```

### 2A — EAS Build + TestFlight  🟡  *(config done — needs a human for the rest)*
```
Scaffolding (eas.json profiles, build/submit scripts, CLAUDE.md walkthrough) is
done — see ROADMAP.md's 2A row. What's left needs a human, not another chat:
run `npx eas-cli login` + `npx eas-cli init` (Expo account), create the
com.knowable.app app record in App Store Connect (Apple Developer Program),
fill in eas.json's submit.production.ios, then `npm run build:ios:production`
+ `npm run submit:ios`. Once done, flip this row to ✅ and unblock 2B's push tokens.
```

### 2B — Push notifications  🟡  *(code done — needs a human for the rest, see row above)*
```
Wiring (push_tokens table + sync, supabase/functions/send-push/, confirm_connection/
profiles-trigger/cron dispatch, settings gate, deep links) is done — see ROADMAP.md's
2B row. What's left needs a human, not another chat: finish 2A (eas init, so devices
get real push tokens), then `npx supabase login && npx supabase functions deploy
send-push`, set the edge_function_base_url/edge_function_service_key Vault secrets,
and run 0004_push_notifications.sql — see CLAUDE.md "Push notifications
(server-driven)" for exact commands. Once done, flip this row to ✅.
```

### 3A — Data-pull OAuth base + Spotify/Letterboxd  🟡  *(code done — needs a human for the rest)*
```
OAuth/token infra (src/data/oauth/), secure token storage (src/lib/secureStore.ts),
and both adapters (Letterboxd real/no-keys, Spotify real OAuth) are done — see
ROADMAP.md's 3A row. What's left needs a human, not another chat: create a
Spotify app at developer.spotify.com/dashboard, add "knowable://spotify-auth-callback"
as a Redirect URI, set EXPO_PUBLIC_SPOTIFY_CLIENT_ID (.env.local), then verify
the OAuth round-trip + top-artists pull on a real device. Once done, flip this
row to ✅.
```

### 3B — Remaining data-pull adapters  ✅  *(Strava + Goodreads + Polarsteps done; Bandsintown/LinkedIn not feasible without partner approval — revisit only if that changes)*
```
Branch off main. Read CLAUDE.md + ROADMAP.md's 3B row. Goal: add ONE real
data-pull adapter — [Bandsintown | Polarsteps | LinkedIn]. Same PulledData
shape, sim fallback. Note: Bandsintown's public developer API is largely
closed to new keys, and LinkedIn's OAuth only exposes basic sign-in profile
data (not job title/company) without a partner-approved product — check each
provider's current API availability first, and check whether a
public-profile/RSS approach (like src/data/adapters/letterboxd.ts and
src/data/adapters/goodreads.ts) fits better than OAuth before assuming a
usable API exists to build against. Verify tsc + tests + web bundle. PR to main.
```

### 4B — Android build/QA pass  🟡  *(crush ✅ — needs a human for Android, no SDK in any sandbox so far)*
```
Branch off main. Read CLAUDE.md + ROADMAP.md's 4B row (crush mechanic is done
— see its notes). Goal: an Android build/QA pass — `npx expo prebuild -p
android`, a debug build on an emulator or device, and a walkthrough of the
core flows (bump/connect, nudges, settings) fixing whatever Android-specific
issues turn up (back-gesture handling, notification channels, adaptive icon).
Needs Android SDK/emulator (or a physical device) + `adb` — confirmed
unavailable in every sandbox this project has run in so far, same shape of
gap as 1C's physical-device requirement; check again in case a future sandbox
has it. Verify tsc + tests + web bundle. PR to main.
```

## Recommended order

**1C** (verify the real backend end to end, two accounts), **2A** (EAS
build/submit), **2B** (push notifications), **2C** (analytics/crash), **3A**
(Spotify OAuth), **3B**'s Strava adapter, and **4B**'s crush mechanic
(mutual-match RPC) are all "code done, needs a human with
hardware/credentials/live-project access" — none available in any sandbox so
far; 2B additionally needs 2A's `eas init` finished first. 3B's Goodreads
adapter is the exception — it's real and needs zero setup, so it's already
verifiable today. **3C** (Partiful commonality source + mutual graph) and
**4A** (App Store prep) are now done too — both were real/done and needed
zero human setup. **3B** is done as far as remote work can take it (Polarsteps added;
Bandsintown/LinkedIn stay simulated — no API a consumer app can get without
partner approval). Finish with **4B**'s Android
build/QA pass, which needs an Android SDK/emulator/device — none available in
any sandbox so far either. Do shared-core items in sequence; fan out the
parallel-safe ones as convenient.
