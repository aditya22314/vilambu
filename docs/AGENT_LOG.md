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

---

## 2. Design creator

**Scope:** replaced every placeholder screen with production UI (Spec §8), design system, brand and PWA
icons, i18n copy (ml + en). No business logic changed; no new server actions were needed.

**Status:** `npm run lint` ✅ · `npx tsc --noEmit` ✅ · `npm test` ✅ (69) · `npm run build` ✅ ·
dev and prod servers checked with the seed: every route returns 200 (404 for unknown). Headless Chrome
at 360×800 showed no console errors except the blocked OSM tiles, which fall back as designed. Flows
exercised in the browser: logged-out shift page → login → onboarding → back → join waitlist; create an
event (pin read from a pasted Maps URL) → share sheet; edit and save; roster polling.

Design direction, tokens and patterns: **`docs/DESIGN.md`** (read it before restyling anything).

### Structure changes

- Route groups (URLs unchanged): `src/app/(worker)/{login,onboarding,me,s}` share a narrow shell;
  `src/app/(marketing)/{page,privacy,terms}` use a wide shell. `src/app/c/layout.tsx` (wide, with Events /
  Settings tabs) and `src/app/admin/layout.tsx` are new.
- Root layout: self-hosted fonts (`@fontsource-variable/{figtree,noto-sans-malayalam,anek-malayalam}`), Toaster,
  `ClientMessages` (only the base namespaces). Each section layout wraps its children in
  `<ClientMessages namespaces=[…]>`. **If a client component starts using a new namespace, add it to that
  section's layout**, or next-intl will throw a missing-message error in the browser. Server components
  get the full catalog either way.
- `error.tsx` per section (keeps the header; uses the Next 16.3+ `retry` prop), `global-error.tsx`,
  root `not-found.tsx`, `loading.tsx` skeletons for shift, me, claim, dashboard, roster, settings, admin.

### Screens

- `/s/[code]`: shift "ticket" with report → end time, drop-off always shown (with a warning when not
  arranged), roles with pay, fill meter, spots left / waitlist position, one CTA per role. States
  handled: logged out (CTA goes to `/login?next=`), needs onboarding, priority window (banner + disabled
  CTA "Opens for everyone at …"), not yet open, already booked (status banner linking to the claim),
  cancelled / paused / completed / started. `generateMetadata` gives OG title/description for WhatsApp
  previews. Client JS: `ClaimButton` only.
- `/login`: `src/components/auth/phone-login.tsx` (phone → OTP, +91 prefix, resend timer, errors)
  driven by an `OtpProvider` (`src/components/auth/otp-providers.ts`). `devOtpProvider` is in use now;
  **integration agent: implement `firebaseOtpProvider` only** (the instructions are in the file header; the
  `#recaptcha-container` div is already rendered). The page picks `mode` from `config.devAuthBypass`.
- `/onboarding`: name, area as large radio tiles (Malayalam place names), 18+ and consent checkboxes
  (consent links to /privacy).
- `/me`: profile and score card (score badge or "New", attended / missed / late drops), reminder prompt,
  upcoming and past lists with status chips ("Confirm by 9 PM" when a reconfirm is pending), a link to the
  caterer dashboard or the trial, logout, and delete account (confirm dialog).
- `/me/claims/[id]`: status card, reconfirm Yes/No (No has a confirm step), I've arrived (geolocation,
  "locating" state; a denied location still checks in, flagged), check-in opening time, a late-drop
  warning in the cancel dialog when inside `reconfirmLeadHours`, full shift details.
- `/c/signup`, `/c` (plan banner, upcoming cards with fill %, past list, caterer switcher when there
  are several memberships, a floating "New event" button on mobile, a note for supervisors).
- `/c/events/new` and `/edit`: react-hook-form. Date plus report and end times (an end before the start
  means the next day), venue, Maps link (the pin is parsed from `@lat,lng`, `q=`, `!3d…!4d…`), a
  **Leaflet/OSM pin picker** (`c/_components/venue-picker.tsx`, loaded with a dynamic import; if tiles fail
  it shows a notice, and manual lat/lng plus "use my current location" always work), a roles repeater with
  suggestions and totals, staff info, and "More options" (priority-window switch, min score and duration,
  open now or later, reconfirm lead and window). Server `fieldErrors` are mapped back onto the fields.
  Edit has a danger zone that cancels the event; locked events show a notice instead of the form.
  New events redirect to the roster with `?share=1`, which opens the share sheet.
- `/c/events/[id]`: action bar (Share sheet ml/en with copy, wa.me and native share, Edit, Pause/Resume
  via `setEventClaimsOpenAction`, Export CSV, shift page link), status banners, and `RosterView`, which polls
  `/api/c/events/:id/roster` every 5 s (paused while the tab is hidden, refreshed after every action; it
  shows whichever snapshot is newer, server or poll). The stat strip and role groups are described in
  DESIGN.md. Person sheet: call, WhatsApp, remind, approve/reject a flagged check-in (with distance),
  mark arrived / no-show (only inside reportAt−60 m … endAt+48 h), remove (confirm). Add by phone with an
  over-capacity checkbox.
- `/c/settings`: business profile (`updateCatererAction`), team (add supervisor, remove with confirm),
  billing for the owner only (plan card, UPI deep-link button, QR, send screenshot on WhatsApp, payment
  history), logout.
- `/admin`: a table on desktop and cards on mobile. Record payment (tier, months, amount pre-filled from
  the configured prices, UPI ref; `periodEnd` = max(now, paidUntil) + months) and trial +7 days.
- `/` landing, Malayalam first: hero with a phone mock of the shift ticket, problem, 3 steps, reliability
  score, ₹499 founding price, WhatsApp/call contact (`SUPPORT_WHATSAPP`), and a pointer for workers.
  `/privacy` and `/terms`: plain-language drafts reflecting Spec 7.8, **marked "Draft — pending legal review"**.

### i18n

`src/messages/{en,ml}.json` were restructured. New namespaces: `nav, pages, claim, eventForm, roster,
settings, admin, landing, legal`. `push`, `whatsapp` and `errors` are unchanged, so tests and services are
unaffected. `status.CLOSED` now reads "Paused" / "നിർത്തിവച്ചു"; `NEEDS_RECONFIRM` and `FLAGGED` were added
for derived chips (`src/lib/claim-ui.ts`). Area labels are translated in the UI; the stored values are
still the English `AREAS`. The Malayalam is written to sound natural, not translated word for word.
**Owner to review**, especially the landing and legal copy.

### Other additions

- `src/lib/format.ts` (long date, short date, duration, maps link, phone display), `src/lib/claim-ui.ts`.
- `src/lib/push-client.ts`: **placeholder** `enableNotifications()` returns `"not-wired"`. The
  `/me` prompt calls it and shows "Reminders will be switched on soon". **Integration agent: implement
  SW registration + VAPID subscribe there**. The iOS non-standalone hint is already handled in
  `me/_components/notification-prompt.tsx`.
- Manifest: theme `#1d5a33`, background `#fbf8f1`, any and maskable icons, `orientation: portrait`.
- Dependencies: `leaflet`, the three `@fontsource-variable/*` fonts; dev: `@types/leaflet`, `sharp`,
  `puppeteer-core` (headless screenshots against `/usr/bin/google-chrome`).

### Known gaps / for later agents

- **Integration:** Firebase provider, push subscribe (see above), Playwright e2e. OSM tiles were not
  verified here (blocked); check the picker on a real network. Short `maps.app.goo.gl` links can't be
  parsed client-side (the pin stays manual).
- **UX review:** the roster for 60+ people per role is long on mobile; consider a filter or search.
  Admin "Trial +7d" is fixed at 7 days. Caterer profile edit is OWNER only (supervisors see it read-only).
- **Security:** the billing QR still uses `dangerouslySetInnerHTML` (server-generated SVG, as before).
  `ClientMessages` limits the message catalog, not data. Pages pass only display data to client
  components.
- **Perf:** shift page ≈ 46 KB HTML and ≈ 210 KB gzip JS, almost all of it framework (React/Next).
  Removing the Toaster or radix from the shell would only trim a few KB.
- **Dark theme** is not designed.
- `npm run dev` rewrites the agent-rules block in `AGENTS.md`; there is no diff this session.

---

## 3. Design reviewer

**Scope:** an independent critique of every screen in ml and en, at 360 px and at 1280 px for caterer,
admin and landing, in all key states. Then fixes for every P0 and P1 and the cheap P2s. Business logic is
untouched.
Full critique with screenshot references: **`docs/DESIGN_REVIEW.md`**.

**Status:** `npm run lint` ✅ · `npx tsc --noEmit` ✅ · `npm test` ✅ (69) · `npm run build` ✅.
Screenshots: `/home/claude/review/design/{before,after}/` (86 each). Contrast and tap-target audit:
`review/design/audit-{before,after}.txt`. Text contrast failures went from 4 to 0; all four were disabled
states that carried information. Review tooling lives outside the repo in `review/tools/` (`states.ts`
builds the extra states on top of the seed, `shoot.mjs` takes the screenshots, `audit.mjs` runs the
contrast and tap-target checks).

### Fixed

- **P0 shift page:** the "already claimed" banner tone and copy now follow the claim chip. A waitlist claim
  shows the wait tone and "#2 on the waitlist", a pending reconfirm shows the attention tone and "Confirm
  by …", and released, cancelled or no-show claims show their own sentence instead of a green "Your spot".
  `getShiftPage().myClaim` gained `waitlistPosition`, `checkInFlagged` and `createdAt` (read-only).
- **P0 live roster:** after `reportAt`, confirmed or reconfirmed people who haven't checked in are grouped
  as **"Not here yet"** (new `NOT_ARRIVED` chip, inline **Call** button), and the stat strip swaps
  "Reconfirmed" for "Not here yet". This is display grouping only.
- **P1:** a sticky "Pick your role ↓" bar puts the shift page's primary action on the first screen (no
  JS). `/me` has a to-do card on top (reply to the reconfirm / I've arrived), upcoming shifts come before
  the reminders prompt, and the user's name is no longer truncated. The landing hero CTAs no longer
  overlap the phone mock at desktop width. Onboarding no longer uses a disabled-until-valid button
  (2.74:1); errors show on submit. The priority-window "Opens for everyone at …" is a notice at full
  contrast, no longer a disabled button. Roster row actions are 44 px. The mobile dashboard's
  past-events rows are readable, and `/me` titles are clamped to 2 lines instead of truncated.
- **P2:** "started" is no longer shown as a red error. Back, map and footer links are ≥ 44 px. Time
  ranges don't break mid-range. The expired caterer's empty-state copy is fixed. The price is in the
  landing hero note and the contact number is formatted. Dashboard cards show "Happening now". The
  shift-page link is an outline button. FAB padding is fixed. The Malayalam plan price reads
  "₹499 / മാസം".

### New i18n keys (en + ml)

`status.NOT_ARRIVED`, `roster.groupMissing`, `roster.statMissing`, `me.todoReplyTitle`,
`me.todoReply`, `me.todoArriveTitle`, `onboarding.areaRequired`, `onboarding.checksRequired`,
`caterer.liveNow`, `caterer.noEventsExpiredHint`. `landing.ctaNote` now takes `{amount}`, and
`settings.perMonth` (ml) changed word order. **Owner to review** the new Malayalam strings.

### Deferred (see DESIGN_REVIEW.md, P2 items 21–27)

Em dash orphaned at the start of a line in balanced titles. A redundant status card on the reconfirm
claim page. Leaflet zoom controls at 30 px. The Malayalam share-sheet link field truncates. Generic
disabled opacity. Desktop landing CTAs stack instead of sitting side by side.

### Notes for later agents

- `docs/DESIGN.md` gained two rules (don't disable-to-validate; 44 px list icon buttons) and the sticky
  roles header, to-do card and "Not here yet" roster patterns.
- A `next-server` was already listening on :3000 when this session started (not started by this agent);
  the review used `next dev` on :3001.

---

## 4. UX reviewer

**Scope:** walked all seven journeys end to end in headless Chrome at 360×800, in ml and en, with
mocked time, GPS and offline. Fixed every P0 and P1 I found. Business rules (Spec §7) are unchanged.
One service extension is in line with 7.5 (see below). Full findings, tap counts and deferrals:
**`docs/UX_REVIEW.md`**.

**Status:** `npm run lint` ✅ · `npx tsc --noEmit` ✅ · `npm test` ✅ (83 tests, 8 files; +14) · `npm run build` ✅.
Screenshots: `/home/claude/review/ux/{before,after}/`. Journey scripts: `/home/claude/review/ux/tools/`
(`j1…j6.mjs`, `offline.mjs`, `deeplink.mjs`; `scen.ts setup|reconfirm|checkin|big|status` moves
events through time). The baseline was measured on HEAD `eb8fe10` in a temporary worktree.

**Tap counts.** J1 (server, WhatsApp link → confirmed): **9 → 7 taps, 5 → 4 screens**. There is no
second "I'm in" any more and the OTP auto-submits. J3 (caterer, landing → first event on WhatsApp):
**12 → 9 taps, 6 → 5 screens**. Before, the realistic paste (Maps share text or a short link) failed or
left the pin on Kannur town.

### What changed (by area)

- **Network safety:** `src/lib/callAction()` wraps every client server-action call. A dropped connection
  used to replace the page with the error boundary; it is now an `errors.NETWORK` toast. `NETWORK` was
  added to `ERROR_CODES` (client-only). `ClaimButton` treats `ALREADY_CLAIMED` after a retry as
  booked.
- **Resume booking after login:** `src/lib/claim-intent.ts` + `IntentLink` / `ResumeClaim` in
  `s/[code]/claim-button.tsx`. The intent lives in localStorage, comes only from a real tap and lasts 30 min.
  A full role is never auto-waitlisted unless they had tapped "Join waitlist". The OTP auto-submits on
  the 6th digit.
- **Shift page:** the booked banner moved above the ticket. The "Still coming?" time is shown before
  and after booking (read-only `event.reconfirmAt` added to `getShiftPage`).
- **Claim page:** promotion-aware copy (`src/lib/promotion.ts`). A **flagged check-in can be retried with
  GPS**: `checkIn()` updates the distance, clears the flag within 300 m, and keeps the arrival time.
  This works only while unreviewed and only with a fix. `getClaimDetail().actions.canRetryCheckIn`.
  Flag toasts explain why. The reminders prompt was added. There is a claim-specific `not-found.tsx`.
- **Event form:** "Paste from Google Maps" comes first. It parses share text (name/address/URL; `src/lib/maps.ts`)
  and resolves `maps.app.goo.gl` server-side via `resolveMapsLinkAction` → `services/maps.ts`
  (Google-host allowlist, manual redirects, 4 s/hop). The place marker beats the viewport centre.
  An unset pin gets a soft block. Lat/lng are collapsed. Role preset chips (`ROLE_PRESETS`). A new event
  copies from the caterer's last event. `router.replace` after create/signup (no duplicate events
  via Back). Signup goes straight to the first event.
- **Roster:** search plus filter chips above 12 people (`src/lib/roster-search.ts`). Inline reject was removed
  (approve only). Walk-in "They're here now — mark arrived": `addWorkerByPhone({ arrived })` /
  `addWorkerSchema.arrived` refuses before the check-in window. A contact picker was added. The role
  defaults to one with room. Pause has Undo. `?share=1` is stripped after opening. `RosterMeta.endAt` is new.
- **Supervisor:** WhatsApp login invite after adding. Members without a worker profile go to `/c`, not
  worker onboarding (`afterLoginPath`, `/me`). The edit page shows a reason instead of a 404. The plan
  banner is hidden unless expired.
- **Billing/admin:** billing comes first on mobile when not active. Record payment previews "active until".
  The success toast has a **Tell owner** WhatsApp action.
- **Copy:** 18 error messages now say what to do next. Late-drop warnings give the scale ("half as much
  as not turning up"). Reminder copy no longer says "the night before".

### Tests added

`tests/ux.test.ts` (claim intent, Maps parsing + resolver with mocked fetch incl. SSRF refusal, roster
search, promotion detection, `callAction`, walk-in add+arrived) and a check-in retry case in
`tests/checkin-scoring.test.ts`.

### New / changed Malayalam strings (owner please review)

**Added (43):** `common.undo`, `onboarding.submitAndBook`, `shift.{filledWhileAway, bookingRole,
bookedReport, bookedReminder, reconfirmNote}`, `me.todoSpotOpenedTitle`, `claim.{flaggedFarToast,
flaggedDeniedToast, retryTitle, retryBodyFar, retryBodyNoGps, retryButton, cancelEarlyNote,
spotOpenedTitle, spotOpenedBody, notFoundTitle, notFoundBody}`, `caterer.planExpiredSupervisor`,
`eventForm.{mapsUrlLooking, mapsUrlNoPin, pinNotSet, pinNotSetToast, coordsToggle, addPreset,
copiedFrom}`, `roster.{searchPlaceholder, filter, filterAll, filterNeedsYou, filterWaitlist,
pickContact, addArrived, addFullError}`, `settings.{inviteTitle, inviteButton, inviteMessage}`,
`admin.{recordedUntilToast, activeUntilPreview, tellOwner, tellOwnerMessage}`, `errors.NETWORK`.

**Changed (33):** `me.{lateDrops, notificationsBody}`, `claim.{declineBody, cancelBody,
cancelLateWarning, flaggedToast, confirmedBody}`, `eventForm.{mapsUrl, mapsUrlHint, mapsUrlFound,
mapUnavailable, addRole}`, `roster.{addBody, rejectedToast, lateDrop}`, and 18 `errors.*`
(listed in UX_REVIEW.md, "Cross-cutting"). The term "late drop" is now
**'അവസാന നിമിഷം ഒഴിയൽ'** everywhere it appears as a label. Please check that it reads naturally.

### Notes for later agents

- **Integration:** `NotificationPrompt` now also renders on `/me/claims/[id]`. Once `enableNotifications()`
  is wired, both places work. The Maps short-link resolver needs outbound HTTPS to `maps.app.goo.gl`
  and `www.google.com` in production (blocked here; covered by mocked tests).
- **Security:** `resolveMapsLinkAction` is authenticated (caterer members), uses an allowlist and
  `redirect: "manual"`, and reads no bodies. Consider rate-limiting it along with the other actions.
- Business-rule recommendations (reconfirm window ending after midnight for morning events,
  60-minute promotion deadline at night, weighting "said No" below "no reply") are in UX_REVIEW.md.
  I did not change them.
- The `:3000` next-server that was already running is not mine. I used `next dev` on :3001 and
  stopped it at the end.

---

## 5. Responsiveness

**Scope:** every route and key state, at 320–1536 px, 360×640, 800×360 landscape, 200 % zoom,
large system font, iPhone safe areas (portrait and landscape), reduced motion and an open soft
keyboard, in ml and en. Also low-end Android performance. Business logic is unchanged. Full
matrix, issue list and numbers: **`docs/RESPONSIVE_REVIEW.md`**.

**Status:** `npm run lint` ✅ · `npx tsc --noEmit` ✅ · `npm test` ✅ (83) · `npm run build` ✅.
The audit covers 1,696 cases (48 states × 2 locales × 16 modes). **Failing cases went from 226 to
0**:

| Problem                            | Before |                             After |
| ---------------------------------- | -----: | --------------------------------: |
| Cases with horizontal overflow     |     88 |                                 0 |
| Covered targets                    |    151 |                                 0 |
| Hidden sticky bars                 |     54 |                                 0 |
| Overlapping or spilling text       |     48 |                                 0 |
| Dialogs that don't fit             |      6 |                                 0 |
| Fields covered by the keyboard bar |      4 |                                 0 |
| Tap targets under 44 px            |    587 | 59 (the Leaflet drag marker only) |

Tools are in `/home/claude/review/responsive/tools/` (`audit.mjs` + `inspect.js`, `states.mjs`,
`stress.ts` long-text data, `perf.mjs`, `snap.mjs`/`pairs.sh`). Screenshots:
`review/responsive/{before,after}/{shots,pairs}`.

### What changed

- **Grids:** every single-column grid now has `grid-cols-1`, and fr templates use `minmax(0,…)`.
  The implicit `auto` column made the caterer dashboard scroll sideways by +300–576 px on phones
  whenever a title or venue was long. Settings, the alert dialog, signup and landing had the same
  bug.
- **Shell (`site-shell.tsx`, `globals.css`):**
  - New `px-gutter` and `bleed-gutter` utilities (`max(1rem, env(safe-area-inset-*))`) for the
    notch in landscape.
  - The header is sticky only when the viewport is ≥ 30em tall (not on landscape phones or at
    200 % zoom).
  - `scroll-padding-top` clears the header (the old `scroll-mt-*` were removed).
  - Below a 17rem header width (large font) only the logo mark shows. `<Logo>` takes
    `wordmarkClassName`, and the mark now carries the "Vilambu" label.
- **Sticky, not fixed:** the event form's submit bar (`data-sticky-submit` adds
  `scroll-padding-bottom` on mobile) and the dashboard "New event" FAB no longer cover the footer.
  The roster search and filter bar uses `.sticky-below-header` (it was hidden under the header).
  It sticks only on screens ≥ 700 px tall.
- **Text:**
  - `body { overflow-wrap: break-word }`; `anywhere` on `Button` and `Label`.
  - Roster names wrap instead of truncating.
  - `StatusChip` wraps inside the pill (`max-w-full`, `min-h-*`, no `shrink-0`).
  - `ScoreBadge` is `shrink-0`.
  - The `/me` score tiles become rows in a narrow card (container query).
  - The shift-page roles bar wraps.
  - The settings plan card wraps.
  - Dashboard venues get a 2-line clamp; team names wrap.
- **Dialogs:** the alert dialog scrolls inside `100dvh − 1.5rem`, has explicit columns and safe
  insets. The share sheet's tabs and "Copy link" are 44 px, and the link is shown in full.
- **Admin:** the table shows only at ≥ 1280. Tablets get the card grid, and row buttons are 44 px.
- **Leaflet:** zoom controls are 44 px. The map (42 KB JS) initialises only when it is within
  300 px of the screen.
- **Reduced motion:** a global rule removes slides, ping and pulse. Spinners keep turning,
  slowed to 1.5 s.
- **Performance:**
  - `experimental.inlineCss: true`: on CPU 4× + Slow 3G, FCP 5.4 → 2.4 s and LCP 5.9 → 2.9–3.7 s.
    The cost is +45 KB HTML and hydration about 1 s later. The trade-off is in
    RESPONSIVE_REVIEW.md; remove the flag to revert.
  - The language button's "മലയാളം" uses the display face, so English pages skip Noto Sans
    Malayalam: fonts 225 → 137 KB.
  - `/c/events/new` JS: 252 → 211 KB.

### Notes for later agents

- **Layout rules:**
  - Use `px-gutter`/`bleed-gutter` instead of `px-4`/`-mx-4` on full-width chrome.
  - Always give grids a column template.
  - Bottom action bars should be `sticky` inside the page.
  - Custom position classes live in `@layer components`, so `sm:static` and similar still
    override them.
- **Recommendations not done (design decisions):** fonts (222 KB) are now the largest download
  on worker pages and delay hydration on 2G/3G. The options are in RESPONSIVE_REVIEW.md "Not done".
- **Housekeeping:** a `next-server` on :3000 was running when this session started. I stopped it
  by mistake (a `pkill -P` with an empty parent list) and restarted `next start -p 3000` from this
  build at the end. My own servers (:3005 dev, :3006 and :3007 prod, and the baseline worktree
  `/home/claude/vilambu-wt-before`) were stopped and removed.

---

## 7. Bug & security audit

**Scope:** adversarial audit before the first Vercel deploy: authN/session, authZ/IDOR, input
validation and injection, CSRF/CORS, abuse/rate limits, business-logic races and time zones,
security headers/CSP, secrets and privacy, dependencies, production readiness. Full findings
table, proofs and owner checklist: **`docs/SECURITY_AUDIT.md`**.

**Status:** `npm run lint` ✅ · `npx tsc --noEmit` ✅ · `npm test` ✅ (157 tests, 10 files; +74, also
green with `TZ=UTC`) · `npm run build` ✅ · `npm audit --omit=dev`: 0 vulnerabilities.
Findings: 0 Critical, 4 High, 9 Medium, 17 Low, 8 Info. All Critical/High/Medium are fixed in code except
the owner actions (Firebase SMS policy / App Check, env vars) and one product decision (score farming).
Tools: `/home/claude/review/security/tools/` (`mint.mts` session token for a seed user,
`csp-crawl.mjs`, `firebase-csp.mjs`, `flow.mjs`, `cancel.mjs`). The audit build ran from a temporary copy on :3011
against a cloned DB (both removed afterwards). The `:3000` server was not touched.

### What changed

- **Rate limiting** (`src/server/services/rate-limit.ts`, table `RateLimit`): Postgres fixed window,
  one atomic upsert per check, safe across serverless instances. Use `runAuthed(schema, input, fn,
{ rateLimit: RATE_RULES.x })` for new actions; route handlers call `enforceRateLimit(prisma, rule,
subject)`. Rows are purged by the daily billing cron (`purge-rate-limits` step).
- **Sessions:** `User.sessionVersion` is in the JWT (`sv`). `revokeSessionAndClear()` (logout) and
  account deletion bump it, which **logs out all devices**. `setSessionCookie(userId, sessionVersion)`.
- **Firebase:** only `sign_in_provider === "phone"` tokens with `auth_time` ≤ 10 min are accepted.
- **Headers:** `src/proxy.ts` (nonce CSP with `strict-dynamic`) plus `next.config.ts` `headers()` (HSTS,
  nosniff, Referrer-Policy, Permissions-Policy `geolocation=(self)`, XFO DENY, COOP,
  `poweredByHeader:false`, `/sw.js` no-cache). Builders are in `src/lib/security-headers.ts`. **If you add
  a third-party script, iframe or API host, add it there**, or the browser will block it.
- **Validation:** `safeNextPath()` (`src/lib/safe-next.ts`) for every `?next=`; push endpoints only
  on real push services, max 5 per user (`isAllowedPushEndpoint`); `mapsUrl` must be a map link
  (`isTrustedMapsUrl`, new field error `eventForm.MAPS_URL`); IST parser accepts seconds and rejects
  impossible dates, and zone-less strings are never read in the server's zone.
- **Business logic:** `cancelEvent` locks roles (race fixed). Reconfirm, mark-attendance and review
  writes are conditional. Nobody can mark or approve their own attendance. **Score rule change:**
  NO_SHOW on manual adds and auto-releases of manual adds don't count (stops consentless score
  sinking). Owner to confirm.
- **Privacy:** deleted users get a random `deleted:<hex>` phone, check-in GPS is wiped, sessions are revoked.
  `logError()` (`src/server/log.ts`) redacts phones and tokens. Logout unsubscribes this device's push.
- **Prod:** migrations prefer `DATABASE_URL_UNPOOLED`/`DIRECT_URL` (Neon pooler). Inngest dev mode is ignored
  on `VERCEL_ENV=production`. SW `notificationclick` is same-origin only.
- **Deps:** `overrides` for inngest→zod 4, grpc-js, effect, gaxios (see package.json).
- **Tests:** `tests/security.test.ts`, `tests/actions-authz.test.ts`. The latter drives the real server
  actions and route handlers with a mocked `next/headers` cookie jar; reuse it for future
  action-level tests.

### Notes for later agents

- Migration `20261129113150_security_hardening` (sessionVersion + RateLimit) is applied to `vilambu`
  and `vilambu_test`. `tests/helpers/db.ts` truncates `RateLimit` too.
- `npm run build` in the repo rewrites `.next`, which the `:3000` server serves from. Restart it if
  its pages 404 on chunks.
- Owner checklist: "Before launch" in `docs/SECURITY_AUDIT.md`.

---

## 8. Agent development setup

Added a product PRD, three feature specs tied to existing code and tests, a task plan template,
and a development workflow. Updated `AGENTS.md` and the README to link the documents. The original
MVP build spec remains the detailed historical reference. This branch contains documentation changes.

Verified relative links and formatting for the new and revised guides. Typecheck, all 157 tests,
and the production build passed using local database settings and a local session secret. Lint
completed with one existing unused-parameter warning in `src/server/auth/firebase-admin.ts`.
Pilot measure baselines and targets are open product decisions.
