#!/usr/bin/env node
/**
 * `prisma generate` wrapper. Generation doesn't need the native schema-engine, but the Prisma CLI
 * tries to download it; in offline/sandboxed environments point it at a dummy binary.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";

const env = { ...process.env };
if (!env.PRISMA_SCHEMA_ENGINE_BINARY && fs.existsSync("/bin/false")) {
  env.PRISMA_SCHEMA_ENGINE_BINARY = "/bin/false";
}
const r = spawnSync("npx", ["prisma", "generate"], {
  stdio: "inherit",
  env,
  shell: process.platform === "win32",
});
process.exit(r.status ?? 1);
