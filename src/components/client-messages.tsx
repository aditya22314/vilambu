import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import type { Messages } from "@/lib/i18n/translator";

type Namespace = keyof Messages;

/** Namespaces every client component may use (toasts, errors, status chips, shell). */
export const BASE_NAMESPACES: Namespace[] = ["common", "nav", "status", "errors", "pages"];

/**
 * Sends only the listed message namespaces to the browser (the full catalog is ~60 KB per
 * locale; the shift page only needs a few). Nest inside section layouts.
 */
export async function ClientMessages({
  namespaces,
  children,
}: {
  namespaces: Namespace[];
  children: React.ReactNode;
}) {
  const all = (await getMessages()) as Messages;
  const picked: Partial<Messages> = {};
  for (const ns of new Set([...BASE_NAMESPACES, ...namespaces])) {
    (picked as Record<string, unknown>)[ns] = all[ns];
  }
  return <NextIntlClientProvider messages={picked}>{children}</NextIntlClientProvider>;
}
