"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addMemberAction } from "@/server/actions/caterer";

export function AddMemberForm({ catererId }: { catererId: string }) {
  const t = useTranslations();
  const [phone, setPhone] = useState("");
  const [pending, start] = useTransition();
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await addMemberAction({ catererId, phone });
          if (!r.ok) return void toast.error(t(`errors.${r.error}`));
          setPhone("");
        });
      }}
    >
      <Input
        inputMode="tel"
        placeholder="98765 43210"
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
      />
      <Button type="submit" disabled={pending}>
        {t("caterer.addSupervisor")}
      </Button>
    </form>
  );
}
