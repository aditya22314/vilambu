# Vilambu

Mobile-first PWA for Kerala caterers to fill event serving crews from one WhatsApp link.
[Product requirements](docs/PRD.md) · [Feature specs](docs/specs/README.md) ·
[Agent instructions](AGENTS.md) · [Development workflow](docs/DEVELOPMENT_WORKFLOW.md) ·
[Original MVP spec](VILAMBU_SPEC.md) · [Handover log](docs/AGENT_LOG.md)

**Stack:** Next.js 16 (App Router, TypeScript strict) · Tailwind 4 + shadcn/ui · PostgreSQL + Prisma 7
(driver adapter `pg`) · Inngest v4 · Web Push (`web-push`) · Firebase Phone Auth → own JWT cookie (`jose`) ·
Zod 4 · next-intl (ml default, en) · Vitest.

## Quick start (local)

Use Node.js 22 and a local PostgreSQL instance. Match `DATABASE_URL` and `TEST_DATABASE_URL` to
your local database credentials. The seed command clears existing data in `DATABASE_URL`.

```bash
# 1. Postgres 16 running locally with databases `vilambu` and `vilambu_test`
sudo service postgresql start

# 2. Install (runs `prisma generate` via postinstall)
npm ci

# 3. Create .env.local if needed, then fill in the database URLs and local settings
test -f .env.local || cp .env.example .env.local
# Set SESSION_SECRET (openssl rand -base64 32) and AUTH_DEV_BYPASS=true.
# Set INNGEST_DISABLED=true for local work without the Inngest dev server.

# 4. Database
npm run db:migrate           # apply migrations to DATABASE_URL
npm run db:seed              # 1 caterer, 2 events, 60 workers, claims

# 5. Run
npm run dev                  # http://localhost:3000
```

Dev login (only when `AUTH_DEV_BYPASS=true` **and** `NODE_ENV !== "production"`): go to `/login`, any Indian
mobile number, OTP `000000`. Seeded accounts:

| Who        | Phone                   |
| ---------- | ----------------------- |
| Admin      | 9000000001              |
| Owner      | 9000000002              |
| Supervisor | 9000000003              |
| Workers    | 9100000001 … 9100000060 |

### Background jobs (Inngest)

```bash
npm run inngest:dev          # Inngest dev server → http://localhost:8288, syncs /api/inngest
# and in .env.local: INNGEST_DEV=1, INNGEST_DISABLED= (empty)
```

With `INNGEST_DISABLED=true` events are not sent; a 15-minute sweep cron (when Inngest runs) catches up anything
missed, and all job steps are idempotent.

### Web Push

```bash
npm run vapid                # prints VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY
```

`NOTIFY_PROVIDER=console` logs notifications instead of sending them (default when VAPID keys are missing).

## Scripts

| Script                                                  | What                                                                                                                        |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev` / `build` / `start`                       | Next.js                                                                                                                     |
| `npm run lint` · `npm run typecheck` · `npm run format` | ESLint · `tsc --noEmit` · Prettier                                                                                          |
| `npm test`                                              | Vitest integration tests against `TEST_DATABASE_URL` (migrated automatically, truncated per test)                           |
| `npm run db:migrate`                                    | Apply pending migrations (`_prisma_migrations` table, same as `prisma migrate deploy`)                                      |
| `npm run db:migrate:create -- <name>`                   | Diff `prisma/migrations/schema.snapshot.prisma` → `schema.prisma`, write a new migration folder, update the snapshot, apply |
| `npm run db:reset`                                      | Drop schema + re-apply all migrations                                                                                       |
| `npm run db:seed`                                       | Seed dev data                                                                                                               |
| `npm run db:generate`                                   | `prisma generate`                                                                                                           |
| `npm run vapid`                                         | Generate VAPID keys                                                                                                         |

> **Why `scripts/prisma-wasm.mjs`?** Prisma's native schema-engine binary is downloaded from
> `binaries.prisma.sh`, which is blocked in our build sandbox. The script drives the official
> `@prisma/schema-engine-wasm` instead and writes standard Prisma migration folders. Where internet is
> available (Vercel/CI), `npx prisma migrate deploy` works on the same `prisma/migrations` folder.

## Production (Vercel + Neon + Inngest Cloud)

1. Set every variable from `.env.example` in Vercel (`AUTH_DEV_BYPASS=false`).
2. Build command `npm run build` (postinstall generates the Prisma client). Run migrations with
   `npx prisma migrate deploy` (or `npm run db:migrate`) against the Neon URL before/after deploy.
3. Inngest Cloud: add the app URL `https://<domain>/api/inngest`, set `INNGEST_EVENT_KEY` and `INNGEST_SIGNING_KEY`.
4. Firebase: enable Phone sign-in, add the Vercel domain to authorised domains, set `FIREBASE_ADMIN_*`.

## Layout

```
prisma/              schema.prisma, migrations/, seed.ts
scripts/             prisma-wasm.mjs (migrations), prisma-generate.mjs, generate-vapid.ts
src/app/             routes (placeholder UI) + api/ (auth, push, inngest, CSV export, roster JSON)
src/server/
  services/          business rules (claims, events, checkin, scoring, billing, roster, caterers, users,
                     account, export, whatsapp, notify, qr, shortcode, shared)
  actions/           server actions ("use server"), all return ActionResult<T>
  queries/           read models for pages (shift page, /me, roster, dashboard, settings, admin)
  inngest/           client, events, handlers (testable), functions
  auth/              JWT session cookie, verifiers (Firebase / dev bypass), firebase-admin
src/lib/             validators (Zod), i18n, time (IST), geo, phone, constants
src/messages/        ml.json, en.json
tests/               Vitest suites + helpers (mock clock ctx, fixtures)
```
