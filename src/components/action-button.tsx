"use client";

import { useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/server/actions/result";

/**
 * Calls a (bound) server action and toasts translated errors. Placeholder for the design agent.
 *   <ActionButton action={cancelClaimAction.bind(null, { claimId })}>Cancel</ActionButton>
 */
export function ActionButton({
  action,
  children,
  confirm,
  successMessage,
  variant,
  className,
}: {
  action: () => Promise<ActionResult<unknown>>;
  children: React.ReactNode;
  confirm?: string;
  successMessage?: string;
  variant?: React.ComponentProps<typeof Button>["variant"];
  className?: string;
}) {
  const t = useTranslations("errors");
  const [pending, start] = useTransition();
  return (
    <Button
      variant={variant}
      className={className}
      disabled={pending}
      onClick={() => {
        if (confirm && !window.confirm(confirm)) return;
        start(async () => {
          const r = await action();
          if (!r.ok) toast.error(t(r.error));
          else if (successMessage) toast.success(successMessage);
        });
      }}
    >
      {children}
    </Button>
  );
}
