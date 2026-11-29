#!/usr/bin/env node
/**
 * Offline-friendly Prisma migrations using the official @prisma/schema-engine-wasm
 * (the native schema-engine binary can't be downloaded in this sandbox).
 *
 * Usage:
 *   node scripts/prisma-wasm.mjs create <name>   # diff snapshot -> schema.prisma, write a new migration, apply it
 *   node scripts/prisma-wasm.mjs deploy          # apply pending migrations (same table as `prisma migrate deploy`)
 *   node scripts/prisma-wasm.mjs reset           # drop public schema, re-apply all migrations
 *
 * Uses DATABASE_URL_UNPOOLED / DIRECT_URL if set, else DATABASE_URL (loaded from .env.local / .env). Where the native engine is available
 * (Vercel, CI with internet) plain `prisma migrate deploy` works on the same migrations folder.
 */
import fs from "node:fs";
import path from "node:path";
import { config as loadEnv } from "dotenv";
import pg from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { bindMigrationAwareSqlAdapterFactory } from "@prisma/driver-adapter-utils";

loadEnv({ path: ".env.local", quiet: true });
loadEnv({ quiet: true });

const root = process.cwd();
const schemaPath = path.join(root, "prisma/schema.prisma");
const migrationsDir = path.join(root, "prisma/migrations");
/** Copy of schema.prisma as of the latest migration (used to diff new migrations offline). */
const snapshotPath = path.join(migrationsDir, "schema.snapshot.prisma");
// Migrations want a direct (session) connection, not Neon's PgBouncer pooler: prefer the
// unpooled URL the Neon/Vercel integration provides, and fall back to DATABASE_URL.
const url = process.env.DATABASE_URL_UNPOOLED || process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");

async function loadEngine() {
  const pkgDir = path.join(root, "node_modules/@prisma/schema-engine-wasm");
  const bg = await import(path.join(pkgDir, "schema_engine_bg.js"));
  const bytes = fs.readFileSync(path.join(pkgDir, "schema_engine_bg.wasm"));
  const imports = { "./schema_engine_bg.js": bg };
  const { instance } = await WebAssembly.instantiate(bytes, imports);
  bg.__wbg_set_wasm(instance.exports);
  instance.exports.__wbindgen_start();
  return bg;
}

function listMigrations() {
  fs.mkdirSync(migrationsDir, { recursive: true });
  const lockPath = path.join(migrationsDir, "migration_lock.toml");
  const dirs = fs
    .readdirSync(migrationsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
  return {
    baseDir: migrationsDir,
    lockfile: {
      path: "migration_lock.toml",
      content: fs.existsSync(lockPath) ? fs.readFileSync(lockPath, "utf8") : null,
    },
    shadowDbInitScript: "",
    migrationDirectories: dirs.map((name) => {
      const file = path.join(migrationsDir, name, "migration.sql");
      return {
        path: name,
        migrationFile: {
          path: "migration.sql",
          content: fs.existsSync(file)
            ? { tag: "ok", value: fs.readFileSync(file, "utf8") }
            : { tag: "error", value: "missing migration.sql" },
        },
      };
    }),
  };
}

const filters = { externalTables: [], externalEnums: [] };

async function main() {
  const [cmd, name] = process.argv.slice(2);
  const bg = await loadEngine();
  const pool = new pg.Pool({ connectionString: url });
  const factory = bindMigrationAwareSqlAdapterFactory(new PrismaPg(pool));
  const schema = fs.readFileSync(schemaPath, "utf8");
  const engine = await bg.SchemaEngine.new(
    { datamodels: [["schema.prisma", schema]] },
    (msg) => {
      if (process.env.DEBUG_SCHEMA_ENGINE) console.error(msg);
    },
    factory,
  );

  if (cmd === "reset") {
    await pool.query("DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;");
    console.log("Schema reset.");
  }

  if (cmd === "create") {
    if (!name) throw new Error("usage: create <name>");
    // Bring DB up to date first so the diff only contains new changes.
    await engine.applyMigrations({ migrationsList: listMigrations(), filters });
    // Diff schema snapshots (no DB introspection needed): state at the last migration → now.
    const existing = listMigrations();
    const hasSnapshot = fs.existsSync(snapshotPath);
    if (existing.migrationDirectories.length && !hasSnapshot) {
      throw new Error(
        `Missing ${path.relative(root, snapshotPath)} (schema at the last migration).`,
      );
    }
    const res = await engine.diff({
      from: hasSnapshot
        ? {
            tag: "schemaDatamodel",
            files: [{ path: "schema.prisma", content: fs.readFileSync(snapshotPath, "utf8") }],
          }
        : { tag: "empty" },
      to: { tag: "schemaDatamodel", files: [{ path: "schema.prisma", content: schema }] },
      script: true,
      exitCode: null,
      filters,
    });
    const sql = (res.stdout ?? "").trim();
    if (!sql || sql.startsWith("-- This is an empty migration")) {
      console.log("No schema changes.");
    } else {
      const ts = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
      const dir = path.join(migrationsDir, `${ts}_${name.replace(/[^a-z0-9_]/gi, "_")}`);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, "migration.sql"), sql + "\n");
      const lock = path.join(migrationsDir, "migration_lock.toml");
      if (!fs.existsSync(lock)) {
        fs.writeFileSync(
          lock,
          '# Please do not edit this file manually\n# It should be added in your version-control system (e.g., Git)\nprovider = "postgresql"\n',
        );
      }
      fs.writeFileSync(snapshotPath, schema);
      console.log("Created", path.relative(root, dir));
    }
  }

  if (cmd === "create" || cmd === "deploy" || cmd === "reset") {
    const out = await engine.applyMigrations({ migrationsList: listMigrations(), filters });
    console.log(
      out.appliedMigrationNames.length
        ? `Applied: ${out.appliedMigrationNames.join(", ")}`
        : "Database is up to date.",
    );
  } else {
    throw new Error(`unknown command ${cmd}`);
  }
  engine.free?.();
  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
