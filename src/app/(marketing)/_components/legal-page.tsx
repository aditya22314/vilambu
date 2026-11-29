import { getLocale, getTranslations } from "next-intl/server";
import { FileWarning } from "lucide-react";
import { formatLongDate } from "@/lib/format";

/** Plain-language legal page. Copy lives in messages (legal.*); marked as draft. */
export async function LegalPage({
  title,
  intro,
  sections,
}: {
  title: string;
  intro: string;
  sections: { title: string; body: string }[];
}) {
  const [t, locale] = [await getTranslations("legal"), await getLocale()];
  return (
    <article className="mx-auto max-w-2xl space-y-6">
      <p className="border-wait/40 bg-wait-soft text-wait flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-bold">
        <FileWarning className="size-4 shrink-0" aria-hidden />
        {t("draft")}
      </p>
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold">{title}</h1>
        <p className="text-muted-foreground text-sm">
          {t("updated", { date: formatLongDate(new Date("2026-11-29T00:00:00+05:30"), locale) })}
        </p>
        <p className="text-lg">{intro}</p>
      </header>
      <div className="space-y-5">
        {sections.map((s, i) => (
          <section key={s.title} className="bg-card space-y-1.5 rounded-2xl border p-5">
            <h2 className="flex items-baseline gap-2 text-lg font-semibold">
              <span className="text-primary tabular font-sans text-sm font-bold">{i + 1}.</span>
              {s.title}
            </h2>
            <p className="text-[1rem] leading-relaxed">{s.body}</p>
          </section>
        ))}
      </div>
    </article>
  );
}
