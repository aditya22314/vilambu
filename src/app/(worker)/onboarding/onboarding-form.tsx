"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AREAS, type Area } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { callAction } from "@/lib/call-action";
import { readIntent, shiftCodeFromPath } from "@/lib/claim-intent";
import { completeOnboardingAction } from "@/server/actions/worker";

export function OnboardingForm({ next, defaultName }: { next: string; defaultName: string }) {
  const t = useTranslations();
  const router = useRouter();
  const [name, setName] = useState(defaultName);
  const [area, setArea] = useState<Area | null>(null);
  const [adult, setAdult] = useState(false);
  const [consent, setConsent] = useState(false);
  const [nameError, setNameError] = useState(false);
  // Errors show only after a submit attempt; the button stays enabled (a faded button gives no
  // reason and fails contrast in sunlight).
  const [tried, setTried] = useState(false);
  const [pending, start] = useTransition();
  // Came from "I'm in" on a shift page: the shift page books that role as soon as we return.
  const [booking, setBooking] = useState(false);
  useEffect(() => {
    const code = shiftCodeFromPath(next);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads localStorage after mount
    if (code && readIntent(code)) setBooking(true);
  }, [next]);
  const ready = name.trim().length >= 2 && area && adult && consent;
  const areaError = tried && !area;
  const checksError = tried && (!adult || !consent);

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (name.trim().length < 2) setNameError(true);
        if (!ready) return;
        start(async () => {
          const r = await callAction(() =>
            completeOnboardingAction({
              name,
              area,
              adultConfirmed: true,
              consent: true,
            }),
          );
          if (!r.ok) return void toast.error(t(`errors.${r.error}`));
          router.replace(next);
        });
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="name">{t("onboarding.name")}</Label>
        <Input
          id="name"
          autoComplete="given-name"
          placeholder={t("onboarding.namePlaceholder")}
          value={name}
          maxLength={60}
          aria-invalid={nameError || undefined}
          aria-describedby={nameError ? "name-error" : undefined}
          onChange={(e) => {
            setName(e.target.value);
            setNameError(false);
          }}
        />
        {nameError && (
          <p id="name-error" className="text-bad text-sm font-semibold">
            {t("onboarding.nameTooShort")}
          </p>
        )}
      </div>

      <fieldset
        className="space-y-2"
        aria-invalid={areaError || undefined}
        aria-describedby={areaError ? "area-error" : undefined}
      >
        <legend className="text-[0.95rem] font-semibold">{t("onboarding.area")}</legend>
        <p className="text-muted-foreground -mt-1 text-sm">{t("onboarding.areaHint")}</p>
        <div className="grid grid-cols-2 gap-2">
          {AREAS.map((a) => {
            const selected = area === a;
            return (
              <label
                key={a}
                className={cn(
                  "bg-card relative flex min-h-12 cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 font-semibold transition-colors [overflow-wrap:anywhere]",
                  "has-[:focus-visible]:ring-ring/50 has-[:focus-visible]:ring-[3px]",
                  selected
                    ? "border-primary bg-leaf-soft text-secondary-foreground border-2"
                    : "hover:bg-accent",
                )}
              >
                <input
                  type="radio"
                  name="area"
                  value={a}
                  checked={selected}
                  onChange={() => setArea(a)}
                  className="sr-only"
                />
                <span
                  aria-hidden
                  className={cn(
                    "inline-flex size-5 shrink-0 items-center justify-center rounded-full border-2",
                    selected ? "border-primary bg-primary text-primary-foreground" : "border-input",
                  )}
                >
                  {selected && <Check className="size-3" strokeWidth={3.5} />}
                </span>
                {t(`onboarding.${a}`)}
              </label>
            );
          })}
        </div>
        {areaError && (
          <p id="area-error" className="text-bad text-sm font-semibold">
            {t("onboarding.areaRequired")}
          </p>
        )}
      </fieldset>

      <div
        className={cn(
          "bg-card space-y-1 rounded-2xl border p-2",
          checksError && "border-bad/50 border-dashed",
        )}
      >
        <label className="hover:bg-accent/60 flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-2 py-2">
          <Checkbox checked={adult} onCheckedChange={(v) => setAdult(v === true)} />
          <span className="font-medium">{t("onboarding.adult")}</span>
        </label>
        <label className="hover:bg-accent/60 flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-2 py-2">
          <Checkbox checked={consent} onCheckedChange={(v) => setConsent(v === true)} />
          <span className="font-medium">
            {t.rich("onboarding.consent", {
              link: (c) => (
                <Link
                  href="/privacy"
                  target="_blank"
                  className="text-primary underline underline-offset-4"
                  onClick={(e) => e.stopPropagation()}
                >
                  {c}
                </Link>
              ),
            })}
          </span>
        </label>
        {checksError && (
          <p role="alert" className="text-bad px-2 pb-1 text-sm font-semibold">
            {t("onboarding.checksRequired")}
          </p>
        )}
      </div>

      <Button type="submit" size="lg" className="w-full" disabled={pending}>
        {pending && <Loader2 className="animate-spin" aria-hidden />}
        {booking ? t("onboarding.submitAndBook") : t("onboarding.submit")}
      </Button>
    </form>
  );
}
