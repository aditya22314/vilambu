import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

/**
 * Prisma client singleton (Prisma 7 + node-postgres driver adapter).
 * Reused across hot reloads in dev to avoid exhausting connections.
 */
function createClient() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set");
  const adapter = new PrismaPg({
    connectionString,
    max: Number(process.env.DATABASE_POOL_MAX ?? 10),
  });
  return new PrismaClient({ adapter });
}

const globalForPrisma = globalThis as unknown as { __vilambuPrisma?: PrismaClient };

export const prisma: PrismaClient = globalForPrisma.__vilambuPrisma ?? createClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.__vilambuPrisma = prisma;

export type { PrismaClient };
