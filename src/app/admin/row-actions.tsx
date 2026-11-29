"use client";

import { useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CalendarPlus, IndianRupee, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { ActionButton } from "@/components/action-button";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { formatDate } from "@/lib/time";
import { callAction } from "@/lib/call-action";
import { extendTrialAction, recordPaymentAction } from "@/server/actions/admin";

function addMonths(d: Date, months: number) {
  const x = new Date(d);
  x.setMonth(x.getMonth() + months);
  return x;
}

export function AdminRowActions({
  catererId,
  name,
  tier,
  paidUntil,
  prices,
  ownerPhone,
}: {
  catererId: string;
  name: string;
  tier: "FOUNDING" | "PRO";
  paidUntil: string | null;
  prices: { FOUNDING: number; PRO: number };
  ownerPhone: string | null;
}) {
  const t = useTranslations("admin");
  const te = useTranslations("errors");
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const [planTier, setPlanTier] = useState(tier);
  const [months, setMonths] = useState("1");
  const [amount, setAmount] = useState(String(prices[tier]));
  const [reference, setReference] = useState("");
  const [pending, start] = useTransition();
  const [openedAt] = useState(() => Date.now());
  const base = new Date(Math.max(openedAt, paidUntil ? new Date(paidUntil).getTime() : 0));
  const periodEnd = addMonths(base, Number(months));

  return (
    <div className="flex flex-wrap gap-2">
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>
          <Button size="sm" className="max-sm:min-h-11">
            <IndianRupee aria-hidden />
            {t("recordPayment")}
          </Button>
        </SheetTrigger>
        <SheetContent side="bottom">
          <SheetHeader>
            <SheetTitle>{t("recordTitle", { name })}</SheetTitle>
          </SheetHeader>
          <form
            className="grid gap-4 px-5 pb-5 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              start(async () => {
                const r = await callAction(() =>
                  recordPaymentAction({
                    catererId,
                    amount: Number(amount),
                    reference: reference || null,
                    periodEnd,
                    planTier,
                  }),
                );
                if (!r.ok) return void toast.error(te(r.error));
                const until = formatDate(periodEnd, locale);
                // Nothing tells the owner otherwise; one tap sends them a receipt note.
                toast.success(t("recordedUntilToast", { date: until }), {
                  duration: 12_000,
                  action:
                    ownerPhone && !ownerPhone.startsWith("deleted:")
                      ? {
                          label: t("tellOwner"),
                          onClick: () =>
                            window.open(
                              `https://wa.me/${ownerPhone.replace(/\D/g, "")}?text=${encodeURIComponent(
                                t("tellOwnerMessage", {
                                  amount: Number(amount),
                                  date: until,
                                  reference: reference || "—",
                                }),
                              )}`,
                              "_blank",
                            ),
                        }
                      : undefined,
                });
                setOpen(false);
                setReference("");
              });
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor={`tier-${catererId}`}>{t("tier")}</Label>
              <NativeSelect
                id={`tier-${catererId}`}
                value={planTier}
                onChange={(e) => {
                  const v = e.target.value as "FOUNDING" | "PRO";
                  setPlanTier(v);
                  setAmount(String(prices[v] * Number(months)));
                }}
              >
                <option value="FOUNDING">FOUNDING · ₹{prices.FOUNDING}</option>
                <option value="PRO">PRO · ₹{prices.PRO}</option>
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`months-${catererId}`}>{t("months")}</Label>
              <NativeSelect
                id={`months-${catererId}`}
                value={months}
                onChange={(e) => {
                  setMonths(e.target.value);
                  setAmount(String(prices[planTier] * Number(e.target.value)));
                }}
              >
                {[1, 3, 6, 12].map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`amount-${catererId}`}>{t("amount")}</Label>
              <Input
                id={`amount-${catererId}`}
                inputMode="numeric"
                className="tabular"
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`ref-${catererId}`}>{t("reference")}</Label>
              <Input
                id={`ref-${catererId}`}
                className="tabular"
                value={reference}
                maxLength={80}
                onChange={(e) => setReference(e.target.value)}
              />
            </div>
            <p className="bg-ok-soft text-ok rounded-xl px-3 py-2 text-sm font-semibold sm:col-span-2">
              {t("activeUntilPreview", { date: formatDate(periodEnd, locale) })}
            </p>
            <Button
              type="submit"
              size="lg"
              className="sm:col-span-2"
              disabled={pending || !Number(amount)}
            >
              {pending && <Loader2 className="animate-spin" aria-hidden />}
              {t("record")}
            </Button>
          </form>
        </SheetContent>
      </Sheet>
      <ActionButton
        size="sm"
        variant="outline"
        className="max-sm:min-h-11"
        action={extendTrialAction.bind(null, { catererId, days: 7 })}
        onSuccess={(d) => {
          const until = (d as { trialEndsAt: string | Date }).trialEndsAt;
          toast.success(t("extendedToast", { date: formatDate(new Date(until), locale) }));
        }}
      >
        <CalendarPlus aria-hidden />
        {t("extendDays", { days: 7 })}
      </ActionButton>
    </div>
  );
}
