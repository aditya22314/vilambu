import "dotenv/config";
import { defineConfig } from "prisma/config";

// Prisma 7 config. DATABASE_URL comes from the environment (.env.local is loaded by
// scripts via dotenv; Vercel provides it in production).
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: process.env.DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5432/vilambu",
  },
});
