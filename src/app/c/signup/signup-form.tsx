"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowRight, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AREAS } from "@/lib/constants";
import { callAction } from "@/lib/call-action";
import { createCatererAction } from "@/server/actions/caterer";

const DISTRICTS = [
  "Kasaragod",
  "Kannur",
  "Wayanad",
  "Kozhikode",
  "Malappuram",
  "Palakkad",
  "Thrissur",
  "Ernakulam",
  "Idukki",
  "Kottayam",
  "Alappuzha",
  "Pathanamthitta",
  "Kollam",
  "Thiruvananthapuram",
];

export function SignupForm() {
  const t = useTranslations();
  const router = useRouter();
  const [name, setName] = useState("");
  const [area, setArea] = useState("");
  const [district, setDistrict] = useState("Kannur");
  const [errors, setErrors] = useState<Record<string, boolean>>({});
  const [pending, start] = useTransition();
  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        const errs = { name: name.trim().length < 2, area: area.trim().length < 2 };
        setErrors(errs);
        if (errs.name || errs.area) return;
        start(async () => {
          const r = await callAction(() => createCatererAction({ name, area, district }));
          if (!r.ok) {
            if (r.fieldErrors)
              setErrors(Object.fromEntries(Object.keys(r.fieldErrors).map((k) => [k, true])));
            return void toast.error(t(`errors.${r.error}`));
          }
          // Straight to the first event: that's why they signed up. replace: Back shouldn't
          // reopen the signup form (a second submit would create a second business).
          router.replace(`/c/events/new?caterer=${r.data.catererId}`);
        });
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="name">{t("caterer.businessName")}</Label>
        <Input
          id="name"
          autoComplete="organization"
          placeholder={t("caterer.businessNamePlaceholder")}
          value={name}
          maxLength={80}
          aria-invalid={errors.name || undefined}
          onChange={(e) => setName(e.target.value)}
        />
        {errors.name && <p className="text-bad text-sm font-semibold">{t("eventForm.required")}</p>}
      </div>
      <div className="space-y-2">
        <Label htmlFor="area">{t("caterer.area")}</Label>
        <Input
          id="area"
          list="area-suggestions"
          placeholder={t("caterer.areaPlaceholder")}
          value={area}
          maxLength={60}
          aria-invalid={errors.area || undefined}
          onChange={(e) => setArea(e.target.value)}
        />
        <datalist id="area-suggestions">
          {AREAS.filter((a) => a !== "Other").map((a) => (
            <option key={a} value={a} />
          ))}
        </datalist>
        {errors.area && <p className="text-bad text-sm font-semibold">{t("eventForm.required")}</p>}
      </div>
      <div className="space-y-2">
        <Label htmlFor="district">{t("caterer.district")}</Label>
        <Input
          id="district"
          list="district-suggestions"
          value={district}
          maxLength={40}
          onChange={(e) => setDistrict(e.target.value)}
        />
        <datalist id="district-suggestions">
          {DISTRICTS.map((d) => (
            <option key={d} value={d} />
          ))}
        </datalist>
      </div>
      <Button type="submit" size="lg" className="w-full" disabled={pending}>
        {pending && <Loader2 className="animate-spin" aria-hidden />}
        {t("caterer.signupSubmit")}
        {!pending && <ArrowRight aria-hidden />}
      </Button>
    </form>
  );
}
