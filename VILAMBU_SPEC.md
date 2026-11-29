# Vilambu — Build Spec for Claude Code (v1 / MVP)

> Put this file at the repo root. Read it fully before writing code.
> Work **one session at a time** (Section 12). After each session: run lint, typecheck and tests, summarise what changed, and **stop for my review**.

---

## 1. What we're building (plain language)

Kerala caterers need 20–60 part-time servers (mostly students) for every wedding/event. Today they phone people one by one; some who say yes don't turn up, and the caterer finds out at the venue.

**Vilambu** = one link per event that a caterer pastes into their existing WhatsApp staff groups.

- Servers tap the link on their phone → tap **I'm in** → spot confirmed (or waitlisted when full).
- ~12 hours before the event they get a push: **"Still coming?"** No reply by the deadline → spot released → next waitlisted person is promoted automatically.
- At the venue they tap **I've arrived** (geofenced). Supervisor sees who's missing.
- Every server builds a **reliability score** that follows them across caterers. Caterers can give high-score servers early access.

Who pays: the caterer (monthly). Servers: free, no app install (PWA opened from a WhatsApp link).

## 2. Users & roles

| Role               | Who                               | Can do                                                           |
| ------------------ | --------------------------------- | ---------------------------------------------------------------- |
| Worker             | Server / counter / cleaning staff | Claim, cancel, reconfirm, check in, see own score                |
| Caterer OWNER      | Catering business owner           | Everything for their caterer: events, roster, members, billing   |
| Caterer SUPERVISOR | Captain added by owner            | View/manage rosters, check-ins, no-shows. No billing, no members |
| Admin              | Me (phones in `ADMIN_PHONES`)     | List caterers, record payments, extend trials                    |

One `User` (one phone number) can be a worker **and** a member of a caterer.

## 3. Scope

**In v1**

- Phone OTP login, worker onboarding (name, area, 18+ confirmation, consent)
- Caterer signup, members (owner + supervisors)
- Create/edit/cancel events with multiple roles (headcount + pay per role)
- Public shift page `/s/[code]`, claim with waitlist, cancel
- WhatsApp share message composer (Malayalam + English) with copy + `wa.me` share
- Live roster with fill counts
- Night-before reconfirmation, auto-release, waitlist promotion (Inngest)
- Web Push + WhatsApp click-to-send fallback reminders
- Geofenced check-in, no-show marking, reliability score, priority window
- Attendance CSV export
- Trial + manual UPI billing (UPI deep link + QR), admin page to record payments
- Malayalam/English UI toggle
- Privacy page, terms page, delete-my-account

**NOT in v1 (do not build)**

- Native app / Play Store, React Native
- WhatsApp Business API
- Handling or splitting wages (Vilambu never touches staff pay)
- Chat, ratings of caterers, shared district bench, analytics dashboards
- Razorpay (stub an interface only; see Section 9)

## 4. Tech stack (decided)

- **Next.js (App Router) + TypeScript (strict)** — single full-stack app. Use the current stable versions; check docs if unsure of APIs.
- **Tailwind CSS + shadcn/ui**, mobile-first (design at 360px width first)
- **PostgreSQL (Neon) + Prisma**
- **Inngest** for all scheduled/background work
- **Web Push** via `web-push` (VAPID) + a service worker (Serwist or hand-written `sw.js`) + web app manifest
- **Firebase Phone Auth** (client) → verify ID token server-side with `firebase-admin` → issue our own httpOnly session cookie (signed JWT via `jose`, 90 days)
- **Zod** for validation, **React Hook Form** for forms
- **next-intl** for `ml` / `en`
- **Leaflet + OpenStreetMap** for the venue pin picker (no paid maps)
- **Vitest** (unit/integration), **Playwright** (e2e, mobile viewport)
- Deploy: **Vercel**; DB: **Neon**; jobs: **Inngest Cloud**

## 5. Architecture rules

- Business logic lives in `src/server/services/*` (pure TS functions taking a Prisma client/transaction). Route handlers, server actions and Inngest functions are thin wrappers that call services. (So the backend can be split out later without rewrites.)
- All DB writes that affect capacity run inside a transaction with row locking (Section 7.1).
- Store all times in UTC; display in `Asia/Kolkata`.
- Money is integer rupees (`Int`), never floats.
- Every server action/route checks auth + role + caterer ownership. Never trust IDs from the client without checking membership.
- Phone numbers stored in E.164 (`+91XXXXXXXXXX`).

Suggested structure:

```
src/
  app/
    (marketing)/page.tsx            # landing
    s/[code]/page.tsx               # public shift page
    login/ onboarding/ me/ ...      # worker
    c/ ...                          # caterer dashboard
    admin/ ...
    api/inngest/route.ts
    api/push/subscribe/route.ts
  server/
    services/  claims.ts events.ts scoring.ts checkin.ts billing.ts auth.ts notify.ts
    inngest/   client.ts functions/*.ts
    db.ts
  lib/  i18n/ validators/ utils/
  messages/ en.json ml.json
prisma/schema.prisma
```

## 6. Data model (Prisma — starting point, refine if needed)

```prisma
enum MemberRole { OWNER SUPERVISOR }
enum EventStatus { OPEN CLOSED CANCELLED COMPLETED }
enum ClaimStatus { CONFIRMED WAITLISTED RECONFIRMED RELEASED CANCELLED CHECKED_IN NO_SHOW }
enum PlanStatus { TRIAL ACTIVE EXPIRED }

model User {
  id          String   @id @default(cuid())
  phone       String   @unique
  name        String?
  locale      String   @default("ml")
  createdAt   DateTime @default(now())
  deletedAt   DateTime?
  worker      WorkerProfile?
  memberships Member[]
  claims      Claim[]
  pushSubs    PushSubscription[]
}

model WorkerProfile {
  id             String   @id @default(cuid())
  userId         String   @unique
  user           User     @relation(fields: [userId], references: [id])
  area           String
  adultConfirmedAt DateTime
  consentAt      DateTime
  attendedCount  Int      @default(0)
  noShowCount    Int      @default(0)
  lateDropCount  Int      @default(0)
  score          Float?   // null until >= 3 counted shifts
}

model PushSubscription {
  id        String   @id @default(cuid())
  userId    String
  user      User     @relation(fields: [userId], references: [id])
  endpoint  String   @unique
  p256dh    String
  auth      String
  createdAt DateTime @default(now())
}

model Caterer {
  id          String     @id @default(cuid())
  name        String
  area        String
  district    String     @default("Kannur")
  upiNote     String?
  planStatus  PlanStatus @default(TRIAL)
  trialEndsAt DateTime
  paidUntil   DateTime?
  createdAt   DateTime   @default(now())
  members     Member[]
  events      Event[]
  payments    Payment[]
}

model Member {
  id        String     @id @default(cuid())
  catererId String
  caterer   Caterer    @relation(fields: [catererId], references: [id])
  userId    String
  user      User       @relation(fields: [userId], references: [id])
  role      MemberRole
  @@unique([catererId, userId])
}

model Event {
  id                   String      @id @default(cuid())
  code                 String      @unique // short public code for /s/[code], e.g. 6 chars, no ambiguous letters
  catererId            String
  caterer              Caterer     @relation(fields: [catererId], references: [id])
  title                String
  venueName            String
  venueAddress         String?
  mapsUrl              String?
  venueLat             Float
  venueLng             Float
  reportAt             DateTime
  endAt                DateTime
  dressCode            String?
  dropNote             String?     // transport / drop-off arrangement
  notes                String?
  status               EventStatus @default(OPEN)
  opensAt              DateTime    @default(now())
  priorityMinScore     Float?      // e.g. 0.9
  priorityWindowMins   Int?        // e.g. 30
  reconfirmLeadHours   Int         @default(12)
  reconfirmWindowHours Int         @default(3)
  createdById          String
  createdAt            DateTime    @default(now())
  updatedAt            DateTime    @updatedAt
  roles                Role[]
  claims               Claim[]
}

model Role {
  id         String  @id @default(cuid())
  eventId    String
  event      Event   @relation(fields: [eventId], references: [id])
  name       String  // "Server", "Counter", "Cleaning"
  headcount  Int
  payPerHead Int     // rupees, display only
  claims     Claim[]
}

model Claim {
  id                String      @id @default(cuid())
  eventId           String
  event             Event       @relation(fields: [eventId], references: [id])
  roleId            String
  role              Role        @relation(fields: [roleId], references: [id])
  userId            String
  user              User        @relation(fields: [userId], references: [id])
  status            ClaimStatus
  confirmedAt       DateTime?
  reconfirmDeadline DateTime?
  reconfirmedAt     DateTime?
  releasedAt        DateTime?
  cancelledAt       DateTime?
  checkedInAt       DateTime?
  checkInLat        Float?
  checkInLng        Float?
  checkInDistanceM  Int?
  checkInFlagged    Boolean     @default(false) // no GPS / outside radius → supervisor approves
  addedManually     Boolean     @default(false)
  createdAt         DateTime    @default(now())
  @@unique([eventId, userId]) // one role per person per event
  @@index([roleId, status, createdAt])
}

model Payment {
  id          String   @id @default(cuid())
  catererId   String
  caterer     Caterer  @relation(fields: [catererId], references: [id])
  amount      Int
  method      String   @default("UPI_MANUAL")
  reference   String?  // UPI ref no.
  periodStart DateTime
  periodEnd   DateTime
  recordedAt  DateTime @default(now())
}
```

## 7. Business rules (implement exactly; unit-test each)

### 7.1 Claiming

- Claim is allowed only if: event `OPEN`, now < `reportAt`, user has a `WorkerProfile`, no existing claim for this event.
- **Priority window:** if `priorityMinScore` and `priorityWindowMins` are set, then between `opensAt` and `opensAt + window` only workers with `score >= priorityMinScore` (and ≥3 counted shifts) may claim. Others see "Opens for everyone at HH:MM".
- In a transaction: `SELECT ... FROM "Role" WHERE id = $1 FOR UPDATE`, count claims for that role with status in (`CONFIRMED`,`RECONFIRMED`,`CHECKED_IN`). If `< headcount` → `CONFIRMED`, else `WAITLISTED`. Waitlist order = `createdAt`.
- If the claim is made within `reconfirmLeadHours` of `reportAt` → set straight to `RECONFIRMED` (they just committed).
- **Test:** 50 parallel claims on headcount 30 → exactly 30 confirmed, 20 waitlisted, no duplicates.

### 7.2 Cancelling (by worker)

- Allowed until `reportAt`. Sets `CANCELLED`.
- If cancelled within `reconfirmLeadHours` of `reportAt` and the claim was confirmed → `lateDropCount += 1`.
- Any freed confirmed spot triggers waitlist promotion (7.4).

### 7.3 Reconfirmation (Inngest)

- At `reconfirmAt = reportAt − reconfirmLeadHours`: for every `CONFIRMED` claim set `reconfirmDeadline = reconfirmAt + reconfirmWindowHours` and send push: "Still coming to {title} tomorrow at {time}? Tap to confirm."
- Worker taps **Yes** → `RECONFIRMED`. Taps **No** → `CANCELLED` (counts as late drop).
- At deadline: remaining `CONFIRMED` → `RELEASED`, `lateDropCount += 1`, push "Your spot was released because you didn't confirm."
- Supervisor dashboard shows unconfirmed people with a **Remind on WhatsApp** button per person (`https://wa.me/<phone>?text=<prefilled Malayalam/English>`).

### 7.4 Waitlist promotion

- Triggered on any `RELEASED` / `CANCELLED` of a confirmed claim, or headcount increase.
- Promote the oldest `WAITLISTED` claim for that role (inside a locked transaction).
- If promotion happens **after** `reconfirmAt`: status `CONFIRMED`, `reconfirmDeadline = min(now + 60 min, reportAt − 60 min)`, push "A spot opened for you — confirm by HH:MM". If they don't confirm by then → release and promote next.
- If promotion happens before `reconfirmAt`: plain `CONFIRMED`, push "You're in!".
- Stop promoting once `now > reportAt − 60 min`; after that the supervisor handles gaps manually.

### 7.5 Check-in

- Allowed from `reportAt − 60 min` to `endAt`.
- Get browser geolocation; compute haversine distance to venue. `≤ 300 m` → `CHECKED_IN`. Otherwise, or if GPS denied → `CHECKED_IN` with `checkInFlagged = true` for supervisor approval/rejection.
- Supervisor can mark any person checked-in or no-show manually.

### 7.6 Completion & scoring (Inngest)

- At `endAt + 2h`: claims still `CONFIRMED`/`RECONFIRMED` (not checked in, not manually marked) → `NO_SHOW`. Event → `COMPLETED`.
- `CHECKED_IN` → `attendedCount += 1`; `NO_SHOW` → `noShowCount += 1`.
- Supervisor can correct a no-show within 48h of `endAt`; scores recompute.
- **Score** = `attended / (attended + noShow + 0.5 × lateDrop)`, shown only when `attended + noShow + lateDrop ≥ 3`; otherwise show "New".
- Event edits/cancellation must cancel/reschedule its Inngest jobs (use `cancelOn` with an `event/updated` / `event/cancelled` event and re-schedule).

### 7.7 Plans & billing

- New caterer: `TRIAL`, `trialEndsAt = now + 14 days`.
- If not `ACTIVE` and trial ended (`EXPIRED`): can't create new events; existing events keep working.
- Billing page shows price, a UPI deep link `upi://pay?pa={UPI_ID}&pn=Vilambu&am={amount}&cu=INR&tn=Vilambu%20{catererId}` (button opens GPay/PhonePe on mobile) plus a QR of the same string, and "Send screenshot on WhatsApp" link to my number.
- Admin records a `Payment` → sets `ACTIVE`, `paidUntil = periodEnd`. Daily Inngest cron flips to `EXPIRED` when `paidUntil`/`trialEndsAt` passes.
- Prices from env/config: founding ₹499/month, Pro ₹999/month, per-event ₹149 (per-event can be display-only in v1).

### 7.8 Safety & privacy

- Onboarding requires ticking "I am 18 years or older" (store timestamp) and consent to the privacy notice.
- Collect only phone, name, area. No ID documents, no photos in v1.
- Shift page always shows end time and drop-off note before claiming.
- Terms: the caterer is the employer and is responsible for age checks and wages; Vilambu only coordinates.
- `/me` → **Delete my account**: anonymise user (phone hashed, name removed), cancel future claims, delete push subs.

## 8. Screens

Worker (mobile-first, Malayalam default, toggle to English)

- `/s/[code]` — event card (caterer, date, report/end time, venue + map link, dress code, drop note), roles with "x of y filled" and pay, **I'm in** per role. Logged-out → login → back to same page. Footer: "Powered by Vilambu · Caterers: free 14-day trial".
- `/login` — phone + OTP (Firebase, invisible reCAPTCHA)
- `/onboarding` — name, area (select: Kannur, Thalassery, Taliparamba, Payyanur, Mattannur, Iritty, Other), 18+ checkbox, consent
- `/me` — upcoming & past shifts, status chips, score badge, **Enable notifications** prompt (with iPhone "Add to Home Screen" instructions), delete account
- `/me/claims/[id]` — reconfirm Yes/No, cancel, **I've arrived**

Caterer

- `/c/signup` — business name, area
- `/c` — events list (upcoming first) with fill %, trial/plan banner
- `/c/events/new` + `/c/events/[id]/edit` — form incl. Leaflet pin picker, roles repeater, priority window toggle
- `/c/events/[id]` — live roster (poll every 5s): per role confirmed / reconfirmed / waitlist / checked-in / flagged; actions: add by phone, remove, mark attended/no-show, approve flagged, Remind on WhatsApp; **Share** sheet with Malayalam + English message, copy button and `https://wa.me/?text=` button; **Export CSV** (name, phone, role, status, check-in time, pay)
- `/c/settings` — profile, members (add supervisor by phone), billing

Admin: `/admin` — caterers table (plan, trial end, paid until, events count), record payment, extend trial.

Marketing: `/` — Malayalam-first landing for caterers (problem → 3 steps → price → WhatsApp contact). `/privacy`, `/terms`.

## 9. Integrations

- **Firebase Phone Auth** — client SDK on `/login`; POST ID token to `/api/auth/session`; server verifies with `firebase-admin`, upserts `User`, sets cookie. Add a **dev bypass** (`AUTH_DEV_BYPASS=true` → any phone, OTP `000000`) for local/e2e only; must be impossible in production.
- **Web Push** — `/api/push/subscribe` saves subscription; `notify.ts` sends to all of a user's subs, deletes 404/410 subs. Notification click opens the relevant `/me/claims/[id]`.
- **Inngest** — functions: `event.scheduleLifecycle` (sleepUntil reconfirmAt → send → sleepUntil deadline → release+promote → sleepUntil endAt+2h → complete+score), `claim.promoteWaitlist`, `claim.promotionDeadline`, `billing.dailyExpiry` (cron). Idempotent steps.
- **Payments** — define `PaymentProvider` interface with `ManualUpiProvider` only. Razorpay later.

## 10. Environment variables

```
DATABASE_URL=
SESSION_SECRET=
NEXT_PUBLIC_APP_URL=
NEXT_PUBLIC_FIREBASE_API_KEY=
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=
NEXT_PUBLIC_FIREBASE_PROJECT_ID=
FIREBASE_ADMIN_PROJECT_ID=
FIREBASE_ADMIN_CLIENT_EMAIL=
FIREBASE_ADMIN_PRIVATE_KEY=
VAPID_PUBLIC_KEY=
VAPID_PRIVATE_KEY=
VAPID_SUBJECT=mailto:
INNGEST_EVENT_KEY=
INNGEST_SIGNING_KEY=
UPI_ID=
SUPPORT_WHATSAPP=+91
ADMIN_PHONES=+91...,+91...
AUTH_DEV_BYPASS=false
```

Provide `.env.example` and a `scripts/generate-vapid.ts`.

## 11. Quality bar

- TypeScript strict, ESLint, Prettier. No `any` in services.
- Unit tests for every rule in Section 7 (use a test DB or Prisma transactions rolled back).
- Playwright e2e at 360×800: caterer creates event → worker claims → waitlist → reconfirm flow (with time mocked) → check-in → export.
- Seed script: 1 caterer, 2 events, 60 fake workers.
- Lighthouse PWA installable; shift page loads fast on 3G (keep JS small; server components by default).
- All user-facing strings via next-intl (`messages/ml.json`, `messages/en.json`). I will review Malayalam copy; write clear simple Malayalam.

## 12. Build order (stop after each for review)

1. **Foundation** — scaffold, Tailwind + shadcn, Prisma schema + migration, Neon, next-intl, Firebase login + session cookie, dev bypass, `/onboarding`, deploy to Vercel. _Done when:_ I can log in on my phone and see `/me`.
2. **Caterer + events** — caterer signup, members, event create/edit/cancel with roles + Leaflet pin, share message composer. _Done when:_ I get a working `/s/[code]` link to paste in WhatsApp.
3. **Claiming** — shift page, claim with row-lock + waitlist, cancel, `/me` lists. Concurrency test passes.
4. **Live roster** — caterer event page, manual add/remove, CSV export.
5. **Reconfirmation** — service worker, manifest, push subscribe, Inngest lifecycle, release + promotion, WhatsApp remind buttons. Tests with mocked time.
6. **Check-in + scoring** — geofence check-in, flagged approvals, auto no-show, score + priority window.
7. **Billing + launch** — trial/expiry, UPI billing page, admin, landing, privacy/terms, delete account, seed + Playwright e2e, production checklist.

## 13. Kickoff prompt (paste into Claude Code)

> Read `VILAMBU_SPEC.md` fully. Then start **Session 1 only**. Before coding, list any decisions in the spec you think are wrong or risky and ask me. Use the latest stable versions and check official docs for Next.js, Prisma, Inngest, Firebase and next-intl APIs rather than guessing. Keep business logic in `src/server/services`. When Session 1 is done: run lint, typecheck and tests, summarise what changed and what I need to set up manually (accounts, keys), then stop.

## 14. Manual setup I do myself (not Claude Code)

- Firebase project → enable Phone sign-in → add Vercel domain to authorised domains
- Neon database, Vercel project, Inngest Cloud app
- Generate VAPID keys (script)
- My UPI ID for the billing page
- Domain later (start with `*.vercel.app`)
