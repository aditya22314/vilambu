import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { SearchX } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { displayPhone } from "@/lib/format";
import { getCurrentUser } from "@/server/auth/session";

/**
 * A booking link (e.g. from a notification) that isn't on this account — usually a shared
 * phone logged in with another number. Say which number is logged in and what to do.
 */
export default async function ClaimNotFound() {
  const [t, user] = [await getTranslations(), await getCurrentUser()];
  return (
    <div className="mx-auto flex max-w-md flex-col items-center py-10 text-center">
      <span className="bg-leaf-soft text-primary mb-4 inline-flex size-16 items-center justify-center rounded-full">
        <SearchX className="size-8" aria-hidden />
      </span>
      <h1 className="text-2xl font-semibold">{t("claim.notFoundTitle")}</h1>
      <p className="text-muted-foreground mt-2">
        {user
          ? t("claim.notFoundBody", { phone: displayPhone(user.phone) })
          : t("pages.notFoundBody")}
      </p>
      <Link href="/me" className={buttonVariants({ size: "lg", className: "mt-6" })}>
        {t("claim.backToShifts")}
      </Link>
    </div>
  );
}
