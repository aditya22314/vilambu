"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createCatererAction } from "@/server/actions/caterer";

export function SignupForm() {
  const t = useTranslations();
  const router = useRouter();
  const [name, setName] = useState("");
  const [area, setArea] = useState("Kannur");
  const [pending, start] = useTransition();
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await createCatererAction({ name, area });
          if (!r.ok) return void toast.error(t(`errors.${r.error}`));
          router.push(`/c?caterer=${r.data.catererId}`);
        });
      }}
    >
      <div className="space-y-1">
        <Label htmlFor="name">{t("caterer.businessName")}</Label>
        <Input id="name" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="area">{t("onboarding.area")}</Label>
        <Input id="area" value={area} onChange={(e) => setArea(e.target.value)} />
      </div>
      <Button type="submit" className="w-full" disabled={pending}>
        {t("onboarding.submit")}
      </Button>
    </form>
  );
}
