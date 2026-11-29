import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { LocaleSwitcher } from "@/components/locale-switcher";

// Placeholder landing — the design agent builds the real Malayalam-first marketing page.
export default async function Home() {
  const t = await getTranslations("common");
  return (
    <main className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">{t("appName")}</h1>
        <LocaleSwitcher />
      </div>
      <p>{t("tagline")}</p>
      <nav className="flex flex-col gap-2 underline">
        <Link href="/login">Login</Link>
        <Link href="/me">/me</Link>
        <Link href="/c">/c (caterer)</Link>
        <Link href="/c/signup">/c/signup</Link>
        <Link href="/admin">/admin</Link>
        <Link href="/privacy">{t("privacy")}</Link>
        <Link href="/terms">{t("terms")}</Link>
      </nav>
    </main>
  );
}
