"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AREAS, type Area } from "@/lib/constants";
import { completeOnboardingAction } from "@/server/actions/worker";

export function OnboardingForm({ next, defaultName }: { next: string; defaultName: string }) {
  const t = useTranslations();
  const router = useRouter();
  const [name, setName] = useState(defaultName);
  const [area, setArea] = useState<Area>("Kannur");
  const [adult, setAdult] = useState(false);
  const [consent, setConsent] = useState(false);
  const [pending, start] = useTransition();

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await completeOnboardingAction({
            name,
            area,
            adultConfirmed: adult as true,
            consent: consent as true,
          });
          if (!r.ok) return void toast.error(t(`errors.${r.error}`));
          router.push(next);
        });
      }}
    >
      <div className="space-y-1">
        <Label htmlFor="name">{t("onboarding.name")}</Label>
        <Input id="name" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="area">{t("onboarding.area")}</Label>
        <select
          id="area"
          className="w-full rounded-md border p-2"
          value={area}
          onChange={(e) => setArea(e.target.value as Area)}
        >
          {AREAS.map((a) => (
            <option key={a}>{a}</option>
          ))}
        </select>
      </div>
      <label className="flex items-center gap-2">
        <Checkbox checked={adult} onCheckedChange={(v) => setAdult(v === true)} />{" "}
        {t("onboarding.adult")}
      </label>
      <label className="flex items-center gap-2">
        <Checkbox checked={consent} onCheckedChange={(v) => setConsent(v === true)} />{" "}
        {t("onboarding.consent")}
      </label>
      <Button type="submit" className="w-full" disabled={pending || !adult || !consent}>
        {t("onboarding.submit")}
      </Button>
    </form>
  );
}
