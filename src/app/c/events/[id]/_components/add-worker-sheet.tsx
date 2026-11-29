"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Contact, Loader2, UserPlus } from "lucide-react";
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
import { cn } from "@/lib/utils";
import { callAction } from "@/lib/call-action";
import { addWorkerAction } from "@/server/actions/roster";
import type { RosterRole } from "./types";

type ContactsApi = {
  select: (
    props: string[],
    opts?: { multiple?: boolean },
  ) => Promise<{ name?: string[]; tel?: string[] }[]>;
};
const contactsApi = () => (navigator as Navigator & { contacts?: ContactsApi }).contacts;
const noopSubscribe = () => () => {};

export function AddWorkerSheet({
  eventId,
  roles,
  onAdded,
  checkInOpen,
}: {
  eventId: string;
  roles: RosterRole[];
  onAdded: () => void;
  /** At the venue (check-in window open): default to "they're here now". */
  checkInOpen: boolean;
}) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  // Default to a role that still has room (a walk-in usually fills a gap).
  const [roleId, setRoleId] = useState(
    (roles.find((r) => r.counts.filled < r.headcount) ?? roles[0])?.id ?? "",
  );
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [over, setOver] = useState(false);
  const [arrived, setArrived] = useState(true);
  const [fullError, setFullError] = useState(false);
  // Android Chrome can pick from the phone's contacts (no typing numbers at a noisy venue).
  const canPickContact = useSyncExternalStore(
    noopSubscribe,
    () => Boolean(contactsApi()),
    () => false,
  );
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
            if (isFull && !over) return setFullError(true);
            start(async () => {
              const r = await callAction(() =>
                addWorkerAction({
                  eventId,
                  roleId,
                  phone,
                  name: name || null,
                  overCapacity: over,
                  arrived: checkInOpen && arrived,
                }),
              );
              if (!r.ok) return void toast.error(t(`errors.${r.error}`));
              toast.success(t("roster.addedToast", { name: name || phone }));
              setPhone("");
              setName("");
              setOver(false);
              setFullError(false);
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
            <div className="flex items-end justify-between gap-2">
              <Label htmlFor="add-phone">{t("roster.addPhone")}</Label>
              {canPickContact && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="min-h-11"
                  onClick={async () => {
                    try {
                      const [c] = (await contactsApi()?.select(["name", "tel"])) ?? [];
                      if (c?.tel?.[0]) {
                        setPhone(c.tel[0]);
                        setPhoneError(!normalizeIndianPhone(c.tel[0]));
                      }
                      if (c?.name?.[0] && !name) setName(c.name[0]);
                    } catch {
                      // picker closed or not allowed: keep typing
                    }
                  }}
                >
                  <Contact aria-hidden />
                  {t("roster.pickContact")}
                </Button>
              )}
            </div>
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
            <div
              className={cn(
                "border-wait/30 bg-wait-soft space-y-2 rounded-xl border p-3",
                fullError && !over && "border-bad/50 border-dashed",
              )}
            >
              <p className="text-wait text-sm font-semibold">{t("roster.addFullHint")}</p>
              <label className="flex min-h-11 cursor-pointer items-center gap-3 font-medium">
                <Checkbox
                  checked={over}
                  onCheckedChange={(v) => {
                    setOver(v === true);
                    setFullError(false);
                  }}
                />
                {t("roster.addOverCapacity")}
              </label>
              {fullError && !over && (
                <p role="alert" className="text-bad text-sm font-semibold">
                  {t("roster.addFullError")}
                </p>
              )}
            </div>
          )}
          {checkInOpen && (
            <label className="bg-info-soft border-info/30 flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 font-medium">
              <Checkbox checked={arrived} onCheckedChange={(v) => setArrived(v === true)} />
              {t("roster.addArrived")}
            </label>
          )}
          <Button type="submit" size="lg" className="w-full" disabled={pending}>
            {pending && <Loader2 className="animate-spin" aria-hidden />}
            {t("roster.addSubmit")}
          </Button>
        </form>
      </SheetContent>
    </Sheet>
  );
}
