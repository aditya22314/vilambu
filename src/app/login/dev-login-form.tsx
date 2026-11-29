"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Dev-only login (AUTH_DEV_BYPASS): any phone, OTP 000000. */
export function DevLoginForm({ next }: { next: string }) {
  const t = useTranslations();
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("000000");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await fetch("/api/auth/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone, otp }),
    });
    const body = await res.json();
    setBusy(false);
    if (!body.ok) {
      toast.error(t(`errors.${body.error}` as "errors.INTERNAL"));
      return;
    }
    router.push(
      body.needsOnboarding && !next.startsWith("/c") && !next.startsWith("/admin")
        ? `/onboarding?next=${encodeURIComponent(next)}`
        : next,
    );
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="space-y-1">
        <Label htmlFor="phone">{t("login.phone")}</Label>
        <Input
          id="phone"
          inputMode="tel"
          autoComplete="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="98765 43210"
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="otp">{t("login.otp")}</Label>
        <Input id="otp" inputMode="numeric" value={otp} onChange={(e) => setOtp(e.target.value)} />
      </div>
      <p className="text-muted-foreground text-xs">{t("login.devHint")}</p>
      <Button type="submit" className="w-full" disabled={busy}>
        {t("login.verify")}
      </Button>
    </form>
  );
}
