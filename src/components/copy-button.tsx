"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older Android WebViews: fall back to a hidden textarea.
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }
}

export function CopyButton({
  text,
  label,
  toastMessage,
  ...props
}: Omit<React.ComponentProps<typeof Button>, "onClick"> & {
  text: string;
  label: string;
  toastMessage?: string;
}) {
  const t = useTranslations("common");
  const [done, setDone] = useState(false);
  return (
    <Button
      variant="outline"
      {...props}
      onClick={async () => {
        const ok = await copyText(text);
        if (!ok) return void toast.error(t("copyFailed"));
        setDone(true);
        toast.success(toastMessage ?? t("copied"));
        setTimeout(() => setDone(false), 2000);
      }}
    >
      {done ? <Check aria-hidden /> : <Copy aria-hidden />}
      {done ? t("copied") : label}
    </Button>
  );
}
