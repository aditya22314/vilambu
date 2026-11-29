# Vilambu — Agent Log

Each agent appends a section. Read everything above yours before starting.

---

## 1. Builder

**Scope:** foundation, data layer, all business rules (Spec §7), background jobs, tests. UI is placeholder only.

**Status:** `npm run lint` ✅ · `npx tsc --noEmit` ✅ · `npm test` ✅ (69 tests, 7 files) · `npm run build` ✅

### What was built

- **Scaffold:** Next.js 16.4 (App Router, `src/`, TS strict, Turbopack), Tailwind 4, shadcn/ui (new-york, files
  fetched from the shadcn GitHub registry because ui.shadcn.com is blocked): `button input card badge dialog sheet
select checkbox label sonner`. Prettier (+ tailwind plugin), ESLint (next config), Vitest 5.
- **i18n:** next-intl 4 without URL locales. Locale = `NEXT_LOCALE` cookie (default `ml`), set by
  `setLocaleAction`. Messages in `src/messages/{ml,en}.json` (typed via `src/global.d.ts`; `en.json` is the
  type source, keep both files in sync). Server-side translator for push/WhatsApp text:
  `getServerTranslator(locale)` in `src/lib/i18n/translator.ts`.
- **DB:** Prisma 7 schema (`prisma/schema.prisma`) refined from Spec §6, init migration, client singleton
  `src/server/db.ts` (generated client at `src/generated/prisma`, git-ignored, generated on postinstall).
  Seed script `prisma/seed.ts`.
- **Auth:** JWT (HS256, `jose`) in httpOnly cookie `vilambu_session`, 90 days. Pluggable verifiers
  (`DevBypassVerifier`, `FirebaseVerifier` with firebase-admin, checkRevoked). Dev bypass requires
  `AUTH_DEV_BYPASS=true` **and** `NODE_ENV !== "production"` (so impossible in `next build`/`next start`).
- **Services** (`src/server/services`, pure TS, take a `Ctx`): every rule in Spec §7 — see map below.
- **Notifications:** `notify.ts` — `Notice` → rendered per user locale → `NotificationProvider`
  (`ConsoleProvider`, `WebPushProvider`, `MemoryProvider` for tests). Idempotent via `NotificationLog.dedupeKey`;
  404/410 subscriptions deleted. Provider by env (`NOTIFY_PROVIDER`, VAPID keys).
- **Inngest v4:** client, `/api/inngest`, 5 functions (lifecycle, promotion deadline, promote-waitlist,
  daily billing expiry cron, 15-min safety-net sweep). Handlers are separate, testable functions.
- **PWA bits (minimal):** `public/sw.js` (push + notificationclick → `payload.url`), `src/app/manifest.ts`
  (icons not yet added).
- **Placeholder pages** for every flow (login, onboarding, /me, /me/claims/[id], /s/[code], /c, /c/signup,
  /c/events/new, /c/events/[id], /c/events/[id]/edit, /c/settings, /admin, /privacy, /terms).

### Key design decisions (read these)

1. **`cacheComponents` is OFF** (create-next-app 16.4 turns it on). Nearly every page reads the session/locale
   cookie; with Cache Components each would need Suspense boundaries. All routes are dynamic. Revisit later for
   the landing page if desired.
2. **`Ctx` injection** (`src/server/context.ts`): `{ db, now(), notify(notices), emit(events) }`. Production
   ctx = `appCtx()` (`src/server/app-context.ts`). Tests use a mocked clock and capture notices/events.
   Notices and Inngest events are dispatched **after** the DB transaction commits and never throw.
3. **Concurrency:** every capacity-changing write locks the role row: `SELECT id FROM "Role" WHERE id=$1 FOR UPDATE`
   (`lockRole` in `services/shared.ts`) inside `$transaction(fn, { maxWait: 15s, timeout: 20s })`.
   Duplicate claims are also blocked by `@@unique([eventId, userId])`.
4. **Scores are recomputed from claims** (source of truth), not incremented: attended = `CHECKED_IN` on
   `COMPLETED` events, noShow = `NO_SHOW` on `COMPLETED` events, lateDrop = claims with `lateDrop=true`.
   `WorkerProfile` counters are a cache. Score `null` (= "New") until ≥3 counted shifts.
5. **Flagged check-ins** stay `CHECKED_IN` with `checkInFlagged=true`; if never reviewed they count as attended.
   Reject → `NO_SHOW`. Approve → unflagged.
6. **Event editing = OWNER only** (Spec §2 table); roster ops (add/remove/mark/approve/export) = OWNER or
   SUPERVISOR. Constants in `RULES.EVENT_EDITOR_ROLES / ROSTER_ROLES` (`src/server/config.ts`).
7. **Schedule versioning:** `Event.scheduleVersion` increments when `reportAt/endAt/lead/window` change.
   Inngest lifecycle runs carry the version; `cancelOn: event/updated where async.version > event.version` and
   `event/cancelled`. Steps also no-op if stale. If the new reconfirm time is in the future, existing
   `CONFIRMED` claims lose their deadline and get asked again (`reconfirmSentAt` reset).
8. **Promotion** happens synchronously inside the cancel/release/headcount transaction (immediate UX,
   deterministic tests). After `reconfirmAt` promotees get `reconfirmDeadline = min(now+60m, reportAt−60m)` and a
   `claim/promoted` event → `claim-promotion-deadline` function. No promotions once `now > reportAt − 60m`.
   Promotions still run while the event is `CLOSED` (paused for new claims).
9. **Reconfirm deadline** = `max(reconfirmAt + windowHours, firstSendTime + 30 min)` — deterministic across
   retries; the 30-min floor only matters if the job ran late. Validation requires `window < lead`.
10. **Billing gate** uses effective dates (`planState()`), not only the `planStatus` column, so it's correct even
    before the daily cron runs. Cron keeps the column in sync.
11. **Account deletion** anonymises (`phone = "deleted:<sha256>"`, name null, `deletedAt`), cancels future held
    claims without late-drop penalty (+ promotes), deletes push subs, notification logs, memberships and the
    worker profile. Past claims remain for caterers' records (CSV hides the anonymised phone).
    Refuses with `SOLE_OWNER` if the user is the only owner of a caterer.
12. **Supervisor manual add**: creates the user by phone if needed (no worker profile required), `ROLE_FULL`
    unless `overCapacity: true`, re-activates a previously CANCELLED/RELEASED claim, `RECONFIRMED` directly if
    inside the lead window. Supervisor removal = `CANCELLED` without late drop.
13. **CSV**: UTF-8 BOM, CRLF, RFC 4180 quoting, formula-injection guard (cells starting `= + - @` are prefixed
    with `'` — so phones show as `'+91…`; spreadsheets hide the apostrophe).
14. **Times:** stored UTC; `src/lib/time.ts` formats in `Asia/Kolkata`. Forms can send `datetime-local` strings —
    `dateInput` (Zod) parses them as IST.
15. **Phone:** `normalizeIndianPhone()` → `+91XXXXXXXXXX` (accepts spaces, dashes, 0/91 prefixes).

### Server actions (`src/server/actions/*`, all `"use server"`)

All return `Promise<ActionResult<T>>` = `{ ok: true, data: T } | { ok: false, error: ErrorCode, fieldErrors?, meta? }`
(`src/server/actions/result.ts`). Translate errors with `t(\`errors.${error}\`)`. They authenticate the cookie,
validate with Zod, call the service (which checks role + ownership) and call `refresh()` on success.
They can be imported directly in client components or bound in server components
(`claimShiftAction.bind(null, { roleId })`).

**auth.ts**

- `logoutAction(): ActionResult<null>`
- `setLocaleAction(locale: string): ActionResult<{ locale }>` — cookie + `User.locale`

**worker.ts**

- `completeOnboardingAction({ name, area, adultConfirmed: true, consent: true }): ActionResult<null>`
- `updateProfileAction({ name?, area? }): ActionResult<null>`
- `claimShiftAction({ roleId }): ActionResult<{ claimId, status, waitlistPosition }>`
  — errors: `NEEDS_ONBOARDING`, `PRIORITY_WINDOW` (`meta.opensForEveryoneAt`), `ALREADY_CLAIMED` (`meta.claimId`),
  `EVENT_NOT_OPEN`, `EVENT_STARTED`, `EVENT_NOT_STARTED_CLAIMS`
- `cancelClaimAction({ claimId }): ActionResult<{ lateDrop }>`
- `reconfirmAction({ claimId, coming: boolean }): ActionResult<{ status }>` — errors `RECONFIRM_DEADLINE_PASSED`
- `checkInAction({ claimId, lat?, lng?, accuracyM? }): ActionResult<{ status, flagged, distanceM }>`
  — errors `CHECKIN_TOO_EARLY` (`meta.opensAt`), `CHECKIN_CLOSED`
- `deleteAccountAction(): ActionResult<null>` — clears cookie; error `SOLE_OWNER`

**caterer.ts**

- `createCatererAction({ name, area, district? }): ActionResult<{ catererId }>`
- `updateCatererAction({ catererId, name?, area?, district?, upiNote? }): ActionResult<null>` (OWNER)
- `addMemberAction({ catererId, phone, name? }): ActionResult<{ memberId }>` (OWNER; adds SUPERVISOR)
- `removeMemberAction({ catererId, memberId }): ActionResult<null>` (OWNER; `LAST_OWNER`)
- `createEventAction({ catererId, data: EventFormValues }): ActionResult<{ eventId, code }>` (OWNER; `PLAN_EXPIRED`)
- `updateEventAction({ eventId, data: EventFormValues }): ActionResult<{ eventId, version }>` (OWNER;
  `HEADCOUNT_BELOW_CONFIRMED`, `ROLE_HAS_CLAIMS`, `EVENT_LOCKED`). Roles with `id` update, without create, missing delete.
  **Send the full event** (fields omitted fall back to defaults/null).
- `cancelEventAction({ eventId }): ActionResult<{ cancelled }>` (OWNER)
- `setEventClaimsOpenAction({ eventId, open }): ActionResult<null>` (OWNER/SUPERVISOR; OPEN ↔ CLOSED)

`EventFormValues` = `z.input<typeof eventInputSchema>` (`src/lib/validators/event.ts`): `title, venueName,
venueAddress?, mapsUrl? (https), venueLat, venueLng, reportAt, endAt (Date | ISO | "YYYY-MM-DDTHH:mm" IST),
dressCode?, dropNote?, notes?, opensAt?, priorityMinScore? (0–1), priorityWindowMins? (both or neither),
reconfirmLeadHours (2–48, default 12), reconfirmWindowHours (1–24, < lead, default 3),
roles: [{ id?, name, headcount 1–500, payPerHead 0–100000 }] (1–10, unique names)`.
Field error messages are codes: `END_BEFORE_REPORT, TOO_LONG, PRIORITY_BOTH_OR_NONE, WINDOW_GTE_LEAD, DUPLICATE_ROLE`
or Zod defaults.

**roster.ts** (OWNER/SUPERVISOR of the event's caterer)

- `addWorkerAction({ eventId, roleId, phone, name?, overCapacity? }): ActionResult<{ claimId, status }>`
- `removeFromRosterAction({ claimId }): ActionResult<null>`
- `markAttendanceAction({ claimId, attended }): ActionResult<{ status }>` — from reportAt−60m to endAt+48h
- `reviewCheckInAction({ claimId, approve }): ActionResult<{ status }>`

**admin.ts** (phone in `ADMIN_PHONES`)

- `recordPaymentAction({ catererId, amount, reference?, periodStart?, periodEnd, planTier? }): ActionResult<{ paymentId }>`
- `extendTrialAction({ catererId, days }): ActionResult<{ trialEndsAt }>`

### Route handlers

| Route                                               | Purpose                                                                                                                                                         |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/auth/session`                            | body `{ idToken }` (Firebase) or `{ phone, otp: "000000" }` (dev). Sets cookie. → `{ ok, user, needsOnboarding, isCatererMember, isAdmin }`. Same-origin check. |
| `DELETE /api/auth/session`, `POST /api/auth/logout` | Logout (logout POST redirects 303 to `/`).                                                                                                                      |
| `GET /api/push/subscribe`                           | `{ publicKey }` (VAPID)                                                                                                                                         |
| `POST /api/push/subscribe`                          | body = `PushSubscription.toJSON()` → saves for current user                                                                                                     |
| `DELETE /api/push/subscribe`                        | body `{ endpoint }`                                                                                                                                             |
| `GET /api/c/events/:id/export`                      | Attendance CSV (OWNER/SUPERVISOR)                                                                                                                               |
| `GET /api/c/events/:id/roster`                      | Roster JSON for 5 s polling                                                                                                                                     |
| `GET/POST/PUT /api/inngest`                         | Inngest serve                                                                                                                                                   |

### Read models for pages (`src/server/queries/*`, take `prisma` + userId, enforce membership)

- `getShiftPage(db, code, userId|null, now?)` → public event fields, `roles[{ filled, waitlisted, isFull }]`,
  `myClaim`, `viewer`, `eligibility { canClaim, reason: ErrorCode|null, opensForEveryoneAt }`. `null` if not found.
- `getMyShifts(db, userId)` → `{ profile{score,isNew,…}, upcoming[], past[] }`
- `getClaimDetail(db, userId, claimId)` → `{ claim, waitlistPosition, actions{ canReconfirm, canCancel, canCheckIn, checkInOpensAt } }` or `null`
- `getCatererDashboard(db, userId, catererId)` → `{ caterer, role, plan, upcoming[], past[] }` (fill %)
- `getEventRoster(db, userId, eventId, locale)` → `{ event, roles[{ counts{filled,confirmed,reconfirmed,checkedIn,flagged,waitlisted,noShow}, claims[{…, remindUrl}] }], share{ url, ml, en, waMl, waEn }, canCorrect, exportUrl }`
- `getCatererSettings(db, userId, catererId, locale)` → `{ caterer, role, members, billing (OWNER only): { plan, tier, amount, upiUrl, qrSvg, screenshotUrl, payments } }`
- `pickCatererId(memberships, requested?)`, `listCaterersForAdmin(db)`

Session helpers (`src/server/auth/session.ts`): `getSession()`, `getCurrentUser()` (user + worker + memberships +
isAdmin), `requireUser()`, `requireUserOrRedirect(next)`, `requireWorkerOrRedirect(next)`,
`requireCatererMember(catererId, roles?)`, `requireAdmin()`, `setSessionCookie(userId)`, `clearSessionCookie()`.

### Inngest

| Function id                | Trigger                                               | Does                                                                                                                                                                                          |
| -------------------------- | ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `event-schedule-lifecycle` | `event/created`, `event/updated` `{eventId, version}` | sleepUntil reconfirmAt → `runReconfirmRound` → sleepUntil deadline → `releaseExpired` (+promote) → sleepUntil endAt+2h → `completeEvent`. cancelOn newer `event/updated` / `event/cancelled`. |
| `claim-promotion-deadline` | `claim/promoted` `{claimId, eventId, deadline}`       | sleepUntil deadline → release if still CONFIRMED → promote next                                                                                                                               |
| `claim-promote-waitlist`   | `role/spot-freed` `{roleId, eventId}`                 | safety-net promotion (emitted on headcount increase)                                                                                                                                          |
| `billing-daily-expiry`     | cron `TZ=Asia/Kolkata 5 0 * * *`                      | `runDailyExpiry`                                                                                                                                                                              |
| `lifecycle-sweep`          | cron `*/15 * * * *`                                   | catches up missed reconfirm rounds / releases / completions                                                                                                                                   |

`sendAppEvents()` no-ops when `INNGEST_DISABLED=true` or `NODE_ENV=test`, swallows send errors, and sets
deterministic event ids (Inngest dedupes). Local: `npm run inngest:dev` + `INNGEST_DEV=1`, `INNGEST_DISABLED=`.

### File map

```
prisma/schema.prisma, migrations/20261129031550_init, seed.ts
prisma.config.ts                      Prisma 7 config (datasource url from env)
scripts/prisma-wasm.mjs               migrations via @prisma/schema-engine-wasm (create/deploy/reset)
scripts/prisma-generate.mjs           prisma generate wrapper (offline-safe)
scripts/generate-vapid.ts
src/server/db.ts                      Prisma singleton
src/server/config.ts                  env config + RULES constants
src/server/errors.ts                  AppError + ErrorCode list (+ HTTP status mapping)
src/server/context.ts / app-context.ts
src/server/http.ts                    jsonError, same-origin check for route handlers
src/server/auth/{token,session,verifiers,firebase-admin}.ts
src/server/services/
  shared.ts       lockRole, ACTIVE/HOLDING statuses, assertMember, assertEventAccess
  claims.ts       claimShift, assertClaimable, priority window, promoteWaitlist(Tx), cancelClaim,
                  respondReconfirm, runReconfirmRound, releaseExpired, handlePromotionDeadline
  events.ts       createEvent, updateEvent, cancelEvent, setEventClaimsOpen, lifecycleSchedule, roleFillCounts
  checkin.ts      checkIn (haversine/300 m/window/flag), markAttendance, reviewFlaggedCheckIn, completeEvent
  scoring.ts      computeScore, meetsPriority, recomputeWorkerScore
  roster.ts       addWorkerByPhone, removeFromRoster
  billing.ts      planState, assertCanCreateEvent, recordPayment, extendTrial, runDailyExpiry,
                  PaymentProvider + manualUpiProvider, buildUpiLink, priceFor
  caterers.ts     createCaterer, updateCaterer, addMember, removeMember
  users.ts        upsertUserOnLogin, findOrCreateUserByPhone, completeOnboarding, setUserLocale, isAdminPhone
  account.ts      deleteAccount (anonymise)
  export.ts       buildAttendanceCsv, exportEventCsv
  whatsapp.ts     composeShareMessage(s), composeRemindMessage, waShareUrl, waChatUrl, remindUrl, paymentScreenshotUrl
  notify.ts       providers, renderNotice, sendNotice, notifyUser, save/deletePushSubscription
  qr.ts           qrSvg(payload)
  shortcode.ts    6-char codes, alphabet 23456789ABCDEFGHJKMNPQRSTWXYZ
src/server/actions/{result,run,auth,worker,caterer,roster,admin}.ts
src/server/queries/{shift,me,caterer,admin}.ts
src/server/inngest/{client,events,handlers,functions}.ts
src/lib/{time,geo,phone,constants,utils}.ts, src/lib/validators/{common,event,index}.ts, src/lib/i18n/*
src/i18n/request.ts, src/messages/{ml,en}.json, src/global.d.ts
src/components/ui/* (shadcn), src/components/{action-button,locale-switcher}.tsx
src/app/**                            placeholder pages + api routes
public/sw.js, src/app/manifest.ts
tests/*.test.ts, tests/helpers/{db,ctx,fixtures}.ts
```

### Tests (`npm test`, ~17 s)

`claims` (claim/waitlist order/lead-window RECONFIRMED/eligibility/priority window/**50 parallel → 30+20**/double
tap), `cancel-reconfirm` (late drop, promotions, reconfirm round idempotency, yes/no, deadline release, promotion
deadline min(now+60, report−60), cutoff), `checkin-scoring` (haversine, 300 m, flagged, window, approve/reject,
formula, threshold, completion, 48 h corrections), `events-billing` (codes, validation, IST parsing, versioning,
headcount, cancel, trial/expiry/payment/UPI), `ownership` (cross-caterer, supervisor limits, worker isolation),
`lifecycle` (Inngest handlers with fake step + mocked time, stale versions, sweep), `misc` (phone, JWT, verifiers incl.
prod guard, WhatsApp, CSV, notify dedupe + 410 cleanup, account deletion, shift page eligibility).
Tests run against `vilambu_test` (auto-migrated in `tests/global-setup.ts`, truncated before each test).

### Known gaps / for later agents

- **Design agent:** all pages are bare placeholders. Event form lacks Leaflet pin picker, RHF, priority toggle,
  advanced fields (it passes them through on edit). Roster page needs 5 s polling (`/api/c/events/:id/roster`),
  share sheet with copy buttons, add-by-phone form. Landing, privacy, terms copy. App icons
  (`public/icon-192.png`, `icon-512.png`) referenced by manifest + sw. No web fonts (next/font/google can't
  download here) — consider `@fontsource/noto-sans-malayalam` from npm.
- **Integration agent:** Firebase client (invisible reCAPTCHA) on `/login` → `POST /api/auth/session { idToken }`
  (server side done). Service worker registration + "Enable notifications" flow + iOS A2HS hint (sw.js exists,
  payload `{title, body, url, tag}`). Verify Inngest sync against the dev server (couldn't run it here; function
  configs type-check against inngest 4.27). Playwright e2e not written.
- **Security agent:** no rate limiting on `/api/auth/session` or actions (Firebase rate-limits OTP; dev bypass is
  dev-only). Route handlers use an Origin/Referer same-origin check; server actions rely on Next's built-in origin
  check. No CSP/security headers yet. Admin = `ADMIN_PHONES` env list. `qrSvg` output is injected with
  `dangerouslySetInnerHTML` (generated server-side from our own UPI string).
- Seed sets worker history counters directly (demo only); they're replaced by real values on the next score
  recompute for that worker.
- `role/spot-freed` ids include `Date.now()` (not deduped by design).
- Prisma migrations: use `npm run db:migrate:create -- <name>` here (wasm engine). It diffs
  `prisma/migrations/schema.snapshot.prisma` (schema as of the last migration) against `schema.prisma`, writes
  the migration, updates the snapshot and applies it. Commit the snapshot with every migration.
  `prisma migrate dev` won't work in this sandbox (native engine download blocked).
- `next dev` re-adds an agent-rules block to `AGENTS.md`; project notes are appended below it.
