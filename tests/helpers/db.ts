import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

let client: PrismaClient | null = null;

export function testDb(): PrismaClient {
  if (!client) {
    client = new PrismaClient({
      adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL!, max: 20 }),
    });
  }
  return client;
}

const TABLES = [
  "RateLimit",
  "NotificationLog",
  "PushSubscription",
  "Payment",
  "Claim",
  "Role",
  "Event",
  "Member",
  "Caterer",
  "WorkerProfile",
  "User",
];

export async function resetDb() {
  const db = testDb();
  await db.$executeRawUnsafe(`TRUNCATE ${TABLES.map((t) => `"${t}"`).join(", ")} CASCADE`);
}
