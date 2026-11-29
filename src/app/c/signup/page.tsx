import { getTranslations } from "next-intl/server";
import { requireUserOrRedirect } from "@/server/auth/session";
import { SignupForm } from "./signup-form";

export default async function CatererSignupPage() {
  await requireUserOrRedirect("/c/signup");
  const t = await getTranslations("caterer");
  return (
    <main className="space-y-4">
      <h1 className="text-xl font-semibold">{t("signupTitle")}</h1>
      <SignupForm />
    </main>
  );
}
