"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { callAction } from "@/lib/call-action";
import type { ActionResult } from "@/server/actions/result";

export interface ConfirmSpec {
  title: string;
  description?: React.ReactNode;
  confirmLabel: string;
  destructive?: boolean;
}

type ButtonProps = Omit<React.ComponentProps<typeof Button>, "onClick" | "action">;

/**
 * Runs a (bound) server action with a pending spinner, optional confirm dialog, and toasts.
 *   <ActionButton action={cancelClaimAction.bind(null, { claimId })} successMessage="…">…</ActionButton>
 * Server actions already call refresh() on success, so the page re-renders by itself.
 */
export function ActionButton({
  action,
  children,
  confirm,
  successMessage,
  onSuccess,
  ...buttonProps
}: ButtonProps & {
  action: () => Promise<ActionResult<unknown>>;
  confirm?: ConfirmSpec;
  successMessage?: string;
  onSuccess?: (data: unknown) => void;
}) {
  const t = useTranslations();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);

  const run = () =>
    start(async () => {
      const r = await callAction(action);
      setOpen(false);
      if (!r.ok) {
        toast.error(t(`errors.${r.error}`));
        return;
      }
      if (successMessage) toast.success(successMessage);
      onSuccess?.(r.data);
    });

  return (
    <>
      <Button
        {...buttonProps}
        disabled={pending || buttonProps.disabled}
        aria-busy={pending || undefined}
        onClick={() => (confirm ? setOpen(true) : run())}
      >
        {pending && !confirm ? <Loader2 className="animate-spin" aria-hidden /> : null}
        {children}
      </Button>
      {confirm && (
        <AlertDialog open={open} onOpenChange={(o) => !pending && setOpen(o)}>
          <AlertDialogContent>
            <AlertDialogTitle>{confirm.title}</AlertDialogTitle>
            {confirm.description && (
              <AlertDialogDescription asChild>
                <div>{confirm.description}</div>
              </AlertDialogDescription>
            )}
            <AlertDialogFooter>
              <AlertDialogCancel disabled={pending}>{t("common.keep")}</AlertDialogCancel>
              <AlertDialogAction
                variant={confirm.destructive ? "destructive" : "default"}
                disabled={pending}
                onClick={(e) => {
                  e.preventDefault();
                  run();
                }}
              >
                {pending && <Loader2 className="animate-spin" aria-hidden />}
                {confirm.confirmLabel}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </>
  );
}
