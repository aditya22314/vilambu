import { execFileSync } from "node:child_process";
import { config } from "dotenv";

/** Applies migrations to the test database once per run. */
export default function setup() {
  config({ path: ".env.local", quiet: true });
  const url =
    process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5432/vilambu_test";
  if (!/_test\b|test/.test(url))
    throw new Error(`Refusing to run tests against non-test DB: ${url}`);
  execFileSync(process.execPath, ["scripts/prisma-wasm.mjs", "deploy"], {
    // Blank the migration-only URLs so a DATABASE_URL_UNPOOLED in .env.local can never win.
    env: { ...process.env, DATABASE_URL: url, DATABASE_URL_UNPOOLED: "", DIRECT_URL: "" },
    stdio: "inherit",
  });
}
