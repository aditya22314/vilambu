<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Developing Vilambu with agents

Vilambu helps Kerala caterers fill event crews from a link shared in WhatsApp. It is a mobile-first
Next.js app with Malayalam and English UI, PostgreSQL, Prisma, and Inngest.

## Start here

1. Read the [PRD](docs/PRD.md) for product intent and the [feature specs](docs/specs/README.md) for
   behavior and acceptance criteria. Use the [original MVP spec](VILAMBU_SPEC.md) for detailed
   rules and historical context.
2. Read the relevant handover entries in the [agent log](docs/AGENT_LOG.md), then inspect the
   feature's current code and tests. Use the [design guide](docs/DESIGN.md) for UI work and the
   [deployment guide](docs/DEPLOY.md) for release work. An old handover entry may describe behavior
   that has since changed.
3. Follow the [development workflow](docs/DEVELOPMENT_WORKFLOW.md). For multi-step changes, record
   the outcome, acceptance criteria, and verification plan using the
   [task plan template](docs/TASK_PLAN_TEMPLATE.md).

## Where changes belong

| Concern                              | Location                                       |
| ------------------------------------ | ---------------------------------------------- |
| Pages, layouts, and API entry points | `src/app/`                                     |
| Authentication and session handling  | `src/server/auth/`, `src/app/api/auth/`        |
| Input validation and action wrappers | `src/lib/validators/`, `src/server/actions/`   |
| Business rules and writes            | `src/server/services/` with `Ctx`              |
| Page and roster read models          | `src/server/queries/`                          |
| Scheduled jobs                       | `src/server/inngest/`                          |
| Schema, migrations, and seed data    | `prisma/`                                      |
| Malayalam and English messages       | `src/messages/ml.json`, `src/messages/en.json` |
| Automated tests and fixtures         | `tests/`                                       |

## Rules to preserve

- Keep server actions thin. Validate the input, establish the actor, and call the service. Enforce
  ownership and role checks on the server for each affected resource.
- Keep capacity-changing operations transactional. Reuse the shared role lock and preserve the
  one-claim-per-worker-per-event constraint. Send notifications and app events after commit.
- Keep time comparisons on the server, store UTC, and display event times in `Asia/Kolkata`. Use
  the shared event time helpers and injected clock for deadline tests.
- Keep scheduled work safe to retry. Timing edits and cancellations can leave stale jobs queued,
  so preserve the version and status checks. Use the migration scripts documented in the
  [README](README.md) and include the schema snapshot with a new migration.
- Add user-facing copy to both language catalogs. Check mobile layouts and the relevant loading,
  empty, error, and retry states when changing a flow.

## Verify and hand off

Run the checks in the [workflow](docs/DEVELOPMENT_WORKFLOW.md#verification), including the full
project checks for application changes. Report which checks ran and any gaps. Append a short
handover to [the agent log](docs/AGENT_LOG.md) with the scope, decisions, results, and open items.
