import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { BellRing, Link2, MapPinCheck } from "lucide-react";
import { requireUserOrRedirect } from "@/server/auth/session";
import { SignupForm } from "./signup-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("caterer");
  return { title: t("signupTitle") };
}

export default async function CatererSignupPage() {
  await requireUserOrRedirect("/c/signup");
  const t = await getTranslations("caterer");
  const perks = [
    [Link2, t("signupPerk1")],
    [BellRing, t("signupPerk2")],
    [MapPinCheck, t("signupPerk3")],
  ] as const;
  return (
    <div className="mx-auto grid max-w-4xl grid-cols-1 gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] md:items-start">
      <div className="bg-leaf-veins space-y-5 rounded-3xl p-6 text-white">
        <h1 className="text-[1.8rem] leading-tight font-semibold text-white">{t("signupTitle")}</h1>
        <p className="text-white/85">{t("signupSubtitle")}</p>
        <ul className="space-y-3">
          {perks.map(([Icon, text]) => (
            <li key={text} className="flex gap-3">
              <span className="bg-turmeric text-turmeric-ink inline-flex size-9 shrink-0 items-center justify-center rounded-full">
                <Icon className="size-[1.1rem]" aria-hidden />
              </span>
              <span className="pt-1.5 font-medium">{text}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="bg-card rounded-3xl border p-5 shadow-[var(--shadow-card)] md:p-6">
        <SignupForm />
      </div>
    </div>
  );
}
