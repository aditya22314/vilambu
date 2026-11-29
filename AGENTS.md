<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Vilambu project notes (for all agents)

- Product spec: `VILAMBU_SPEC.md`. Hand-over log: `docs/AGENT_LOG.md` — read it first, append your section when done.
- Business logic lives in `src/server/services/*` (take a `Ctx`); server actions in `src/server/actions/*`
  are thin wrappers (auth → Zod → service). Read models for pages are in `src/server/queries/*`.
- Prisma 7 + `@prisma/adapter-pg`. The native schema-engine can't be downloaded in the sandbox, so
  migrations run through `scripts/prisma-wasm.mjs` (`npm run db:migrate`, `npm run db:migrate:create -- <name>`).
- Before finishing: `npm run lint && npx tsc --noEmit && npm test && npm run build`.
