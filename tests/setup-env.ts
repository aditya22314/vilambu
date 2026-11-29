import { config } from "dotenv";

config({ path: ".env.local", quiet: true });
config({ path: ".env.example", quiet: true });

process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5432/vilambu_test";
process.env.SESSION_SECRET ??= "test-secret-test-secret-test-secret-1234";
process.env.INNGEST_DISABLED = "true";
process.env.NOTIFY_PROVIDER = "console";
process.env.NEXT_PUBLIC_APP_URL = "https://vilambu.test";
process.env.UPI_ID = "vilambu@upi";
process.env.SUPPORT_WHATSAPP = "+919999999999";
process.env.ADMIN_PHONES = "+919000000001";
