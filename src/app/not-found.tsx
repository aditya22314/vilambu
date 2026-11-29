import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { SearchX } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { buttonVariants } from "@/components/ui/button";

export default async function NotFound() {
  const t = await getTranslations();
  return (
    <div className="px-gutter flex min-h-dvh flex-col items-center py-10">
      <Link href="/">
        <Logo />
      </Link>
      <div className="flex max-w-md flex-1 flex-col items-center justify-center text-center">
        <span className="bg-leaf-soft text-primary mb-4 inline-flex size-16 items-center justify-center rounded-full">
          <SearchX className="size-8" aria-hidden />
        </span>
        <p className="font-display text-muted-foreground text-5xl font-bold">404</p>
        <h1 className="mt-2 text-2xl font-semibold">{t("pages.notFoundTitle")}</h1>
        <p className="text-muted-foreground mt-2">{t("pages.notFoundBody")}</p>
        <Link href="/" className={buttonVariants({ size: "lg", className: "mt-6" })}>
          {t("common.home")}
        </Link>
      </div>
    </div>
  );
}
