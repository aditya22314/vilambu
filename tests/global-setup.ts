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
    env: { ...process.env, DATABASE_URL: url },
    stdio: "inherit",
  });
}
