import { createTranslator } from "next-intl";
import en from "@/messages/en.json";
import ml from "@/messages/ml.json";
import { toLocale, type Locale } from "./config";

export const MESSAGES = { en, ml } as const;
export type Messages = typeof en;

/**
 * Translator usable outside React (services, push payloads, WhatsApp text, Inngest).
 * Same ICU syntax as next-intl.
 */
export function getServerTranslator(locale: string) {
  const l: Locale = toLocale(locale);
  return createTranslator({ locale: l, messages: MESSAGES[l] as Messages });
}
