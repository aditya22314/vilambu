# Agent development workflow

```mermaid
flowchart TD
    A[Read AGENTS.md and the user request] --> B[Check the PRD, feature spec, code, and tests]
    B --> C[Plan the smallest complete change]
    C --> D[Implement on a separate branch when requested]
    D --> E[Verify acceptance criteria and review the diff]
    E -->|Issue found| D
    E -->|Checks complete| F[Update the spec and hand over evidence]
```

## 1. Define the outcome

Identify the user, the flow, and the expected behavior. Read the relevant
[feature spec](specs/README.md), then trace the actual route, action, service, and test. For a bug,
record the observed behavior and the expected behavior. For new behavior, write observable
acceptance criteria before implementation.

Use the [task plan template](TASK_PLAN_TEMPLATE.md) for work that spans multiple steps or layers.
A small fix can keep its plan in the task or PR. Resolve routine implementation choices from the
repo. Bring conflicting product requirements or changes to the requested scope to the owner.

## 2. Prepare the branch and local environment

Check `git status` and the base revision. Preserve existing edits. A separate worktree is useful
when another checkout has local changes or is serving a demo. Follow the
[README](../README.md#quick-start-local) for dependencies, `.env.local`, database migrations, and
seed data. Use disposable local databases for destructive seed or reset commands and a separate
`TEST_DATABASE_URL` for tests. Use the dev OTP bypass only for local development and tests.

## 3. Build in reviewable steps

- Start with the business rule and its observable effect. Reuse the current entry points and
  services, and cover a new or previously missed regression at the lowest layer that tests it.
- Complete the feature through the normal UI or API. Update both locale catalogs when copy changes.
  Verify role access, ownership, and error handling through the real action or route if affected.
- For database changes, include the Prisma schema, migration, and snapshot together. Check behavior
  with existing records. For job changes, check retries, timing boundaries, and stale versions.
- Update the PRD if scope changes, or the affected spec if behavior changes. Record why a decision
  was made when its reason would be hard to recover from the code or diff.

## 4. Review the change

Planning, implementation, and review are passes through the same task. A single agent can do all
three. If multiple agents are explicitly requested, give each a bounded area and have the lead
integrate and verify the full result. During review, compare the diff against the acceptance
criteria and inspect critical flows through their normal entry points.

## Verification

For application changes, run the repository checks from the worktree under review. Configure
`DATABASE_URL` for the build, `TEST_DATABASE_URL` for the test suite, and a local `SESSION_SECRET`
of at least 32 characters for the auth tests.

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

Use a targeted test run while iterating, for example `npm test -- tests/claims.test.ts`. The full
Vitest suite applies migrations to the test database and runs database-backed files serially.

| Change                   | Additional check when applicable                                                                                                                      |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Worker or caterer UI     | Walk the affected journey at a mobile viewport in Malayalam and English. Cover sign-in return, loading, empty, or retry states touched by the change. |
| Claims or scheduled jobs | Check concurrency, deadline boundaries, retries, or stale versions using the real service and a controlled clock.                                     |
| Auth or roster access    | Check an authorized actor and a worker or user from another caterer who should be denied.                                                             |
| Schema or billing        | Check existing data and the affected transition, including how older rows or active events behave.                                                    |
| Documentation only       | Check relative links and anchors, formatting, and the diff. Compare named rules and commands to the implementation.                                   |

## 5. Hand off

Append a short entry to [the agent log](AGENT_LOG.md). Include what users can now do, the spec or
rule affected, checks and results, and anything that remains open or needs a product decision.
Include the branch and PR link when applicable. Report checks that were skipped or could not run,
with the specific reason. For production setup and integration verification, use the
[deployment guide](DEPLOY.md).

## Example agent request

> Follow `AGENTS.md` and the shift lifecycle spec. Make the worker's existing reconfirmation
> deadline easier to find on the shift detail page. Keep the deadline rules and job scheduling as
> they are. Verify the change on mobile in Malayalam and English and report the checks you ran.
