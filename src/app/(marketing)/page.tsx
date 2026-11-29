import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import {
  ArrowRight,
  BellRing,
  CalendarPlus,
  Check,
  MapPinCheck,
  MessageCircle,
  Phone,
  PhoneCall,
  Send,
  TriangleAlert,
  UserX,
} from "lucide-react";
import { FillMeter } from "@/components/fill-meter";
import { ScoreBadge } from "@/components/score-badge";
import { buttonVariants } from "@/components/ui/button";
import { displayPhone } from "@/lib/format";
import { waDigits } from "@/lib/phone";
import { cn } from "@/lib/utils";
import { config } from "@/server/config";

/** Malayalam-first landing for caterers: problem → 3 steps → price → WhatsApp contact. */
export default async function Home() {
  const [t, locale] = [await getTranslations("landing"), await getLocale()];
  const support = config.supportWhatsapp;
  const waHref = support
    ? `https://wa.me/${waDigits(support)}?text=${encodeURIComponent(locale === "ml" ? "നമസ്കാരം, Vilambu-നെക്കുറിച്ച് അറിയണം." : "Hi, I'd like to know about Vilambu.")}`
    : null;
  const price = config.prices.FOUNDING;

  return (
    <div className="space-y-16 sm:space-y-24">
      {/* Hero */}
      <section className="bg-leaf-veins bleed-gutter relative overflow-hidden px-5 pt-10 pb-12 text-white sm:mx-0 sm:rounded-[2rem] sm:px-10 sm:pt-14 lg:px-14">
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <div className="space-y-5">
            <p className="bg-turmeric text-turmeric-ink inline-flex rounded-full px-3 py-1 text-sm font-bold">
              {t("kicker")}
            </p>
            <h1 className="text-[2.2rem] leading-[1.2] font-bold text-white sm:text-5xl sm:leading-[1.15]">
              {t("heroTitle")}
            </h1>
            <p className="max-w-xl text-lg text-white/90">{t("heroBody")}</p>
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <Link
                href="/c/signup"
                className={cn(
                  buttonVariants({ variant: "turmeric", size: "xl" }),
                  "w-full sm:w-auto",
                )}
              >
                {t("ctaStart")}
                <ArrowRight aria-hidden />
              </Link>
              {waHref && (
                <a
                  href={waHref}
                  target="_blank"
                  rel="noreferrer"
                  className={cn(
                    buttonVariants({ variant: "outline", size: "xl" }),
                    "w-full border-white/40 bg-white/10 text-white hover:bg-white/20 hover:text-white sm:w-auto",
                  )}
                >
                  <MessageCircle aria-hidden />
                  {t("ctaWhatsApp")}
                </a>
              )}
            </div>
            <p className="text-[0.95rem] font-semibold text-white/85">
              {t("ctaNote", { amount: price })}
            </p>
          </div>
          <PhoneMock
            caterer={t("mockCaterer")}
            title={t("mockTitle")}
            venue={t("mockVenue")}
            role={t("mockRole")}
            locale={locale}
          />
        </div>
      </section>

      {/* Problem */}
      <section className="space-y-6">
        <h2 className="text-3xl font-semibold">{t("problemTitle")}</h2>
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {(
            [
              [PhoneCall, t("problem1")],
              [UserX, t("problem2")],
              [TriangleAlert, t("problem3")],
            ] as const
          ).map(([Icon, text]) => (
            <li
              key={text}
              className="bg-card flex gap-3 rounded-2xl border p-5 shadow-[var(--shadow-card)]"
            >
              <span className="bg-bad-soft text-bad inline-flex size-11 shrink-0 items-center justify-center rounded-xl">
                <Icon className="size-5" aria-hidden />
              </span>
              <p className="pt-1 text-[1.05rem] font-medium">{text}</p>
            </li>
          ))}
        </ul>
      </section>

      {/* Steps */}
      <section className="space-y-6">
        <h2 className="text-3xl font-semibold">{t("stepsTitle")}</h2>
        <ol className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {(
            [
              [CalendarPlus, t("step1Title"), t("step1Body")],
              [Send, t("step2Title"), t("step2Body")],
              [BellRing, t("step3Title"), t("step3Body")],
            ] as const
          ).map(([Icon, title, body], i) => (
            <li
              key={title}
              className="bg-card relative space-y-3 overflow-hidden rounded-2xl border p-6 shadow-[var(--shadow-card)]"
            >
              <span
                aria-hidden
                className="font-display text-leaf-soft absolute -top-4 right-3 text-[6.5rem] leading-none font-bold"
              >
                {i + 1}
              </span>
              <span className="bg-primary text-primary-foreground relative inline-flex size-12 items-center justify-center rounded-2xl">
                <Icon className="size-6" aria-hidden />
              </span>
              <h3 className="relative text-xl font-semibold">{title}</h3>
              <p className="text-muted-foreground relative text-[1rem]">{body}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Trust */}
      <section className="bg-turmeric/15 border-turmeric/50 grid grid-cols-1 items-center gap-6 rounded-3xl border p-6 sm:p-10 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="space-y-3">
          <h2 className="text-3xl font-semibold">{t("trustTitle")}</h2>
          <p className="text-lg">{t("trustBody")}</p>
        </div>
        <ul className="bg-card divide-y rounded-2xl border shadow-[var(--shadow-card)]" aria-hidden>
          {[
            ["Anu K", 0.97, "RECONFIRMED"],
            ["Rahul P", 0.92, "CHECKED_IN"],
            ["Fathima M", null, "CONFIRMED"],
          ].map(([name, score]) => (
            <li key={name as string} className="flex items-center justify-between px-4 py-3">
              <span className="font-semibold">{name as string}</span>
              <ScoreBadge score={score as number | null} />
            </li>
          ))}
        </ul>
      </section>

      {/* Price */}
      <section className="grid grid-cols-1 gap-6 md:grid-cols-2 md:items-center">
        <div className="space-y-3">
          <h2 className="text-3xl font-semibold">{t("priceTitle")}</h2>
          <p className="text-muted-foreground text-lg">{t("priceFoundingNote")}</p>
          <p className="text-primary font-semibold">{t("priceServers")}</p>
        </div>
        <div className="bg-card border-primary space-y-5 rounded-3xl border-2 p-6 shadow-[var(--shadow-lift)]">
          <p className="flex items-baseline gap-2">
            <span className="font-display tabular text-5xl font-bold">
              {t("priceFounding", { amount: price })}
            </span>
            <span className="text-muted-foreground text-lg font-semibold">/ {t("pricePer")}</span>
          </p>
          <ul className="space-y-2.5">
            {[
              t("priceIncludes1"),
              t("priceIncludes2"),
              t("priceIncludes3"),
              t("priceIncludes4"),
            ].map((x) => (
              <li key={x} className="flex gap-2.5">
                <Check className="text-primary mt-1 size-5 shrink-0" strokeWidth={3} aria-hidden />
                <span className="font-medium">{x}</span>
              </li>
            ))}
          </ul>
          <Link href="/c/signup" className={cn(buttonVariants({ size: "lg" }), "w-full")}>
            {t("ctaStart")}
            <ArrowRight aria-hidden />
          </Link>
        </div>
      </section>

      {/* Contact */}
      <section className="bg-card space-y-4 rounded-3xl border p-6 text-center shadow-[var(--shadow-card)] sm:p-10">
        <h2 className="text-3xl font-semibold">{t("contactTitle")}</h2>
        <p className="text-muted-foreground mx-auto max-w-lg text-lg">{t("contactBody")}</p>
        {support && (
          <div className="flex flex-col justify-center gap-3 sm:flex-row">
            {waHref && (
              <a
                href={waHref}
                target="_blank"
                rel="noreferrer"
                className={buttonVariants({ variant: "whatsapp", size: "lg" })}
              >
                <MessageCircle aria-hidden />
                {t("ctaWhatsApp")}
              </a>
            )}
            <a
              href={`tel:${support}`}
              className={buttonVariants({ variant: "outline", size: "lg" })}
            >
              <Phone aria-hidden />
              <span className="tabular">{displayPhone(support)}</span>
            </a>
          </div>
        )}
      </section>

      {/* Workers */}
      <section className="bg-leaf-soft flex flex-col items-start gap-3 rounded-2xl p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-3">
          <MapPinCheck className="text-primary mt-1 size-6 shrink-0" aria-hidden />
          <div>
            <h2 className="text-lg font-semibold">{t("workerTitle")}</h2>
            <p className="text-secondary-foreground">{t("workerBody")}</p>
          </div>
        </div>
        <Link href="/me" className={buttonVariants({ variant: "outline" })}>
          {t("workerCta")}
          <ArrowRight aria-hidden />
        </Link>
      </section>
    </div>
  );
}

/** Static illustration of the shift page inside a phone, shared from a WhatsApp chat. */
async function PhoneMock({
  caterer,
  title,
  venue,
  role,
  locale,
}: {
  caterer: string;
  title: string;
  venue: string;
  role: string;
  locale: string;
}) {
  const t = await getTranslations("shift");
  return (
    <div aria-hidden className="mx-auto w-full max-w-[19rem] rotate-[1.5deg]">
      <div className="rounded-[2.2rem] border-[6px] border-[oklch(0.2_0.03_150)] bg-[oklch(0.2_0.03_150)] shadow-2xl">
        <div className="bg-paper text-foreground overflow-hidden rounded-[1.8rem]">
          <div className="bg-leaf-veins px-4 pt-5 pb-4 text-white">
            <p className="text-xs font-semibold text-white/80">
              {caterer} · {t("needsStaff")}
            </p>
            <p className="font-display text-xl font-semibold">{title}</p>
            <div className="mt-2 flex items-end gap-2 text-sm font-bold">
              <span>{locale === "ml" ? "ഡിസം 12" : "Sat, 12 Dec"}</span>
              <span className="tabular">10:00 AM → 3:00 PM</span>
            </div>
          </div>
          <div className="space-y-3 p-3">
            <p className="text-muted-foreground truncate text-xs font-semibold">{venue}</p>
            <div className="bg-card space-y-2 rounded-xl border p-3">
              <div className="flex items-baseline justify-between">
                <span className="font-semibold">{role}</span>
                <span className="font-display tabular text-lg font-bold">₹600</span>
              </div>
              <FillMeter filled={18} total={25} />
              <p className="text-primary text-xs font-semibold">{t("spotsLeft", { count: 7 })}</p>
              <span className="bg-primary text-primary-foreground flex h-10 items-center justify-center rounded-lg text-sm font-bold">
                {t("imIn")}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
