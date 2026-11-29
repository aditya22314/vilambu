import { getServerTranslator } from "@/lib/i18n/translator";
import { waDigits } from "@/lib/phone";
import { formatDate, formatTime } from "@/lib/time";
import { config } from "../config";

export interface ShareEventInfo {
  code: string;
  title: string;
  venueName: string;
  reportAt: Date;
  endAt: Date;
  dressCode?: string | null;
  dropNote?: string | null;
  catererName: string;
  roles: { name: string; headcount: number; payPerHead: number; filled?: number }[];
}

export function shiftUrl(code: string, base = config.appUrl) {
  return `${base}/s/${code}`;
}

/**
 * WhatsApp group message for an event. Shows remaining spots per role when `filled` is given.
 */
export function composeShareMessage(
  e: ShareEventInfo,
  locale: "ml" | "en",
  base = config.appUrl,
): string {
  const t = getServerTranslator(locale);
  const lines = [
    t("whatsapp.shareHeader", { caterer: e.catererName }),
    t("whatsapp.shareEvent", { title: e.title }),
    t("whatsapp.shareDate", { date: formatDate(e.reportAt, locale) }),
    t("whatsapp.shareTimes", {
      report: formatTime(e.reportAt, locale),
      end: formatTime(e.endAt, locale),
    }),
    t("whatsapp.shareVenue", { venue: e.venueName }),
  ];
  if (e.dressCode) lines.push(t("whatsapp.shareDress", { dress: e.dressCode }));
  if (e.dropNote) lines.push(t("whatsapp.shareDrop", { drop: e.dropNote }));
  lines.push("");
  for (const r of e.roles) {
    const remaining = Math.max(0, r.headcount - (r.filled ?? 0));
    lines.push(t("whatsapp.shareRole", { name: r.name, count: remaining, pay: r.payPerHead }));
  }
  lines.push("", t("whatsapp.shareCta"), shiftUrl(e.code, base));
  return lines.join("\n");
}

/** Both languages, Malayalam first (for the share sheet). */
export function composeShareMessages(e: ShareEventInfo, base = config.appUrl) {
  return { ml: composeShareMessage(e, "ml", base), en: composeShareMessage(e, "en", base) };
}

/** https://wa.me/?text=... — opens WhatsApp's chat picker. */
export function waShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/** https://wa.me/<digits>?text=... — opens a chat with one person. */
export function waChatUrl(phone: string, text: string): string {
  return `https://wa.me/${waDigits(phone)}?text=${encodeURIComponent(text)}`;
}

/** Supervisor "Remind on WhatsApp" button for an unconfirmed person (Spec 7.3). */
export function composeRemindMessage(
  input: { name: string | null; title: string; reportAt: Date; claimId: string },
  locale: "ml" | "en",
  base = config.appUrl,
) {
  const t = getServerTranslator(locale);
  return t("whatsapp.remind", {
    name: input.name ?? "",
    title: input.title,
    when: `${formatDate(input.reportAt, locale)}, ${formatTime(input.reportAt, locale)}`,
    url: `${base}/me/claims/${input.claimId}`,
  });
}

export function remindUrl(
  input: { phone: string; name: string | null; title: string; reportAt: Date; claimId: string },
  locale: "ml" | "en",
  base = config.appUrl,
) {
  return waChatUrl(input.phone, composeRemindMessage(input, locale, base));
}

/** "Send screenshot on WhatsApp" link to the support number on the billing page. */
export function paymentScreenshotUrl(
  input: { amount: number; catererName: string; catererId: string },
  locale: "ml" | "en",
) {
  const t = getServerTranslator(locale);
  return waChatUrl(
    config.supportWhatsapp,
    t("whatsapp.paymentScreenshot", {
      amount: input.amount,
      caterer: input.catererName,
      catererId: input.catererId,
    }),
  );
}
