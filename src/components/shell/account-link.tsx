import Link from "next/link";
import { CircleUser, LogIn } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { cn } from "@/lib/utils";

/** Header button: "My shifts" when logged in, "Log in" otherwise. */
export async function AccountLink({
  loggedIn,
  next,
  className,
}: {
  loggedIn: boolean;
  next?: string;
  className?: string;
}) {
  const t = await getTranslations("nav");
  const href = loggedIn ? "/me" : `/login${next ? `?next=${encodeURIComponent(next)}` : ""}`;
  const Icon = loggedIn ? CircleUser : LogIn;
  const label = loggedIn ? t("myShifts") : t("login");
  return (
    <Link
      href={href}
      aria-label={label}
      className={cn(
        "border-input bg-card hover:bg-accent inline-flex h-11 items-center gap-1.5 rounded-full border px-3 text-sm font-semibold",
        className,
      )}
    >
      <Icon className="text-primary size-5" aria-hidden />
      <span className="hidden min-[400px]:inline">{label}</span>
    </Link>
  );
}
