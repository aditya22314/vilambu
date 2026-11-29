"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { extendTrialAction, recordPaymentAction } from "@/server/actions/admin";

export function AdminRowActions({ catererId }: { catererId: string }) {
  const [amount, setAmount] = useState("499");
  const [reference, setReference] = useState("");
  const [months, setMonths] = useState("1");
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap gap-2 pt-2">
      <Input
        className="w-20"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        aria-label="amount"
      />
      <Input
        className="w-28"
        placeholder="UPI ref"
        value={reference}
        onChange={(e) => setReference(e.target.value)}
      />
      <Input
        className="w-14"
        value={months}
        onChange={(e) => setMonths(e.target.value)}
        aria-label="months"
      />
      <Button
        size="sm"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const end = new Date();
            end.setMonth(end.getMonth() + Number(months || 1));
            const r = await recordPaymentAction({
              catererId,
              amount: Number(amount),
              reference,
              periodEnd: end,
            });
            if (r.ok) toast.success("Payment recorded");
            else toast.error(r.error);
          })
        }
      >
        Record payment
      </Button>
      <Button
        size="sm"
        variant="outline"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await extendTrialAction({ catererId, days: 7 });
            if (r.ok) toast.success("Trial +7 days");
            else toast.error(r.error);
          })
        }
      >
        Trial +7d
      </Button>
    </div>
  );
}
