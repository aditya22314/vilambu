"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowRight, FlaskConical, Loader2, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { normalizeIndianPhone } from "@/lib/phone";
import { displayPhone } from "@/lib/format";
import {
  devOtpProvider,
  firebaseOtpProvider,
  OtpError,
  RECAPTCHA_CONTAINER_ID,
  type SessionResponse,
} from "./otp-providers";

const RESEND_SECONDS = 30;

/** Where to go after a successful login. Workers without a profile go through onboarding. */
export function afterLoginPath(r: SessionResponse, next: string) {
  const catererFlow = next.startsWith("/c") || next.startsWith("/admin");
  // An owner/supervisor who just opened the app (no particular page asked for) wants the
  // dashboard; sending them through worker onboarding was confusing for captains.
  if (r.needsOnboarding && next === "/me" && (r.isCatererMember || r.isAdmin)) {
    return r.isCatererMember ? "/c" : "/admin";
  }
  return r.needsOnboarding && !catererFlow ? `/onboarding?next=${encodeURIComponent(next)}` : next;
}

/** Two-step phone → OTP login. Self-contained; pick the provider with `mode`. */
export function PhoneLogin({ next, mode }: { next: string; mode: "dev" | "firebase" }) {
  const t = useTranslations();
  const router = useRouter();
  const provider = mode === "dev" ? devOtpProvider : firebaseOtpProvider;
  const [step, setStep] = useState<"phone" | "otp">("phone");
  const [phone, setPhone] = useState("");
  const [e164, setE164] = useState<string | null>(null);
  const [otp, setOtp] = useState(mode === "dev" ? "000000" : "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resendAt, setResendAt] = useState(0);
  const [nowTick, setNowTick] = useState(0);
  const otpRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (step !== "otp") return;
    otpRef.current?.focus();
    const id = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, [step]);

  const fail = (e: unknown) =>
    setError(
      t(
        `errors.${
          e instanceof OtpError
            ? e.code
            : e instanceof TypeError || !navigator.onLine
              ? "NETWORK"
              : "INTERNAL"
        }`,
      ),
    );

  async function send(target: string) {
    setBusy(true);
    setError(null);
    try {
      await provider.start(target);
      setE164(target);
      setStep("otp");
      const ts = Date.now();
      setNowTick(ts);
      setResendAt(ts + RESEND_SECONDS * 1000);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  async function verify(code = otp) {
    if (!e164 || busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await provider.verify(e164, code.trim());
      router.replace(afterLoginPath(r, next));
      router.refresh();
    } catch (e) {
      fail(e);
      setBusy(false);
    }
  }

  const secondsLeft = Math.max(0, Math.ceil((resendAt - nowTick) / 1000));

  return (
    <div className="space-y-4">
      {mode === "dev" && (
        <p className="border-wait/30 bg-wait-soft text-wait flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold">
          <FlaskConical className="size-4 shrink-0" aria-hidden />
          {t("login.devBanner")}
        </p>
      )}

      {step === "phone" ? (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const n = normalizeIndianPhone(phone);
            if (!n) return setError(t("errors.INVALID_PHONE"));
            void send(n);
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="phone">{t("login.phone")}</Label>
            <div className="flex">
              <span className="border-input bg-muted text-muted-foreground inline-flex h-12 items-center rounded-l-xl border border-r-0 px-3.5 text-base font-semibold">
                +91
              </span>
              <Input
                id="phone"
                name="phone"
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                className="rounded-l-none text-lg tracking-wide"
                placeholder={t("login.phonePlaceholder")}
                value={phone}
                maxLength={16}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? "login-error" : undefined}
                onChange={(e) => {
                  setPhone(e.target.value);
                  setError(null);
                }}
                autoFocus
              />
            </div>
          </div>
          {error && (
            <p id="login-error" role="alert" className="text-bad text-sm font-semibold">
              {error}
            </p>
          )}
          <Button type="submit" size="lg" className="w-full" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
            {busy ? t("login.sending") : t("login.sendOtp")}
            {!busy && <ArrowRight aria-hidden />}
          </Button>
        </form>
      ) : (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void verify();
          }}
        >
          <div className="bg-card flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5">
            <span className="text-[0.95rem]">
              {t("login.otpSentTo", { phone: e164 ? displayPhone(e164) : "" })}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setStep("phone");
                setError(null);
              }}
            >
              <Pencil aria-hidden />
              {t("login.changeNumber")}
            </Button>
          </div>
          <div className="space-y-2">
            <Label htmlFor="otp">{t("login.otp")}</Label>
            <Input
              ref={otpRef}
              id="otp"
              name="otp"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]*"
              maxLength={6}
              className="tabular h-14 text-center text-2xl font-bold tracking-[0.5em]"
              value={otp}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "login-error" : undefined}
              onChange={(e) => {
                const code = e.target.value.replace(/\D/g, "").slice(0, 6);
                setOtp(code);
                setError(null);
                // SMS autofill or the 6th digit: verify straight away (one less tap).
                if (code.length === 6 && code !== otp) void verify(code);
              }}
            />
          </div>
          {error && (
            <p id="login-error" role="alert" className="text-bad text-sm font-semibold">
              {error}
            </p>
          )}
          <Button type="submit" size="lg" className="w-full" disabled={busy || otp.length !== 6}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
            {busy ? t("login.verifying") : t("login.verify")}
          </Button>
          <div className="text-center">
            {secondsLeft > 0 ? (
              <p className="text-muted-foreground tabular text-sm">
                {t("login.resendIn", { seconds: secondsLeft })}
              </p>
            ) : (
              <Button
                type="button"
                variant="link"
                disabled={busy}
                onClick={() => e164 && send(e164)}
              >
                {t("login.resend")}
              </Button>
            )}
          </div>
        </form>
      )}
      <div id={RECAPTCHA_CONTAINER_ID} />
    </div>
  );
}
