"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Loader2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input, NativeSelect } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { normalizeIndianPhone } from "@/lib/phone";
import { addWorkerAction } from "@/server/actions/roster";
import type { RosterRole } from "./types";

export function AddWorkerSheet({
  eventId,
  roles,
  onAdded,
}: {
  eventId: string;
  roles: RosterRole[];
  onAdded: () => void;
}) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  const [roleId, setRoleId] = useState(roles[0]?.id ?? "");
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [over, setOver] = useState(false);
  const [phoneError, setPhoneError] = useState(false);
  const [pending, start] = useTransition();
  const role = roles.find((r) => r.id === roleId);
  const isFull = role ? role.counts.filled >= role.headcount : false;

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="outline">
          <UserPlus aria-hidden />
          {t("roster.addByPhone")}
        </Button>
      </SheetTrigger>
      <SheetContent side="bottom">
        <SheetHeader>
          <SheetTitle>{t("roster.addTitle")}</SheetTitle>
          <SheetDescription>{t("roster.addBody")}</SheetDescription>
        </SheetHeader>
        <form
          className="space-y-4 px-5 pb-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (!normalizeIndianPhone(phone)) return setPhoneError(true);
            start(async () => {
              const r = await addWorkerAction({
                eventId,
                roleId,
                phone,
                name: name || null,
                overCapacity: over,
              });
              if (!r.ok) return void toast.error(t(`errors.${r.error}`));
              toast.success(t("roster.addedToast", { name: name || phone }));
              setPhone("");
              setName("");
              setOver(false);
              setOpen(false);
              onAdded();
            });
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="add-role">{t("roster.addRole")}</Label>
            <NativeSelect id="add-role" value={roleId} onChange={(e) => setRoleId(e.target.value)}>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.counts.filled}/{r.headcount})
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="add-phone">{t("roster.addPhone")}</Label>
            <Input
              id="add-phone"
              type="tel"
              inputMode="numeric"
              placeholder="98765 43210"
              value={phone}
              aria-invalid={phoneError || undefined}
              onChange={(e) => {
                setPhone(e.target.value);
                setPhoneError(false);
              }}
            />
            {phoneError && (
              <p className="text-bad text-sm font-semibold">{t("errors.INVALID_PHONE")}</p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="add-name">
              {t("roster.addName")}
              <span className="text-muted-foreground text-xs font-medium">
                ({t("common.optional")})
              </span>
            </Label>
            <Input
              id="add-name"
              value={name}
              maxLength={60}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          {isFull && (
            <div className="border-wait/30 bg-wait-soft space-y-2 rounded-xl border p-3">
              <p className="text-wait text-sm font-semibold">{t("roster.addFullHint")}</p>
              <label className="flex min-h-11 cursor-pointer items-center gap-3 font-medium">
                <Checkbox checked={over} onCheckedChange={(v) => setOver(v === true)} />
                {t("roster.addOverCapacity")}
              </label>
            </div>
          )}
          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={pending || (isFull && !over)}
          >
            {pending && <Loader2 className="animate-spin" aria-hidden />}
            {t("roster.addSubmit")}
          </Button>
        </form>
      </SheetContent>
    </Sheet>
  );
}
