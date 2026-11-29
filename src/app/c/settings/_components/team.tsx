"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Crown, Loader2, ShieldCheck, Trash2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { ActionButton } from "@/components/action-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { displayPhone } from "@/lib/format";
import { normalizeIndianPhone } from "@/lib/phone";
import { addMemberAction, removeMemberAction } from "@/server/actions/caterer";

interface Member {
  id: string;
  role: "OWNER" | "SUPERVISOR";
  user: { id: string; name: string | null; phone: string };
}

export function Team({
  catererId,
  members,
  meId,
  isOwner,
}: {
  catererId: string;
  members: Member[];
  meId: string;
  isOwner: boolean;
}) {
  const t = useTranslations();
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [phoneError, setPhoneError] = useState(false);
  const [pending, start] = useTransition();

  return (
    <div className="space-y-4">
      <ul className="divide-y rounded-2xl border">
        {members.map((m) => {
          const label = m.user.name ?? displayPhone(m.user.phone);
          const Icon = m.role === "OWNER" ? Crown : ShieldCheck;
          return (
            <li key={m.id} className="flex min-h-16 items-center gap-3 px-4 py-2.5">
              <span className="bg-leaf-soft text-primary inline-flex size-10 shrink-0 items-center justify-center rounded-full">
                <Icon className="size-5" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">
                  {label}
                  {m.user.id === meId && (
                    <span className="text-muted-foreground ml-1.5 text-sm font-medium">
                      ({t("settings.you")})
                    </span>
                  )}
                </p>
                <p className="text-muted-foreground tabular text-sm">
                  {t(`settings.${m.role}`)} · {displayPhone(m.user.phone)}
                </p>
              </div>
              {isOwner && m.user.id !== meId && (
                <ActionButton
                  variant="ghost"
                  size="icon"
                  className="text-bad hover:bg-bad-soft hover:text-bad"
                  aria-label={t("roster.remove")}
                  action={removeMemberAction.bind(null, { catererId, memberId: m.id })}
                  successMessage={t("settings.removedToast")}
                  confirm={{
                    title: t("settings.removeTitle", { name: label }),
                    description: t("settings.removeBody"),
                    confirmLabel: t("settings.removeConfirm"),
                    destructive: true,
                  }}
                >
                  <Trash2 aria-hidden />
                </ActionButton>
              )}
            </li>
          );
        })}
      </ul>
      <p className="text-muted-foreground text-sm">{t("settings.membersHint")}</p>
      {isOwner && (
        <form
          className="bg-paper space-y-3 rounded-2xl border p-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!normalizeIndianPhone(phone)) return setPhoneError(true);
            start(async () => {
              const r = await addMemberAction({ catererId, phone, name: name || null });
              if (!r.ok) return void toast.error(t(`errors.${r.error}`));
              toast.success(t("settings.addedToast"));
              setPhone("");
              setName("");
            });
          }}
        >
          <p className="flex items-center gap-2 font-semibold">
            <UserPlus className="text-primary size-5" aria-hidden />
            {t("settings.addSupervisor")}
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="m-phone">{t("settings.supervisorPhone")}</Label>
              <Input
                id="m-phone"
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
              <Label htmlFor="m-name">
                {t("settings.supervisorName")}
                <span className="text-muted-foreground text-xs font-medium">
                  ({t("common.optional")})
                </span>
              </Label>
              <Input
                id="m-name"
                value={name}
                maxLength={60}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
          </div>
          <Button type="submit" variant="secondary" disabled={pending}>
            {pending ? <Loader2 className="animate-spin" aria-hidden /> : <UserPlus aria-hidden />}
            {t("settings.addSupervisor")}
          </Button>
        </form>
      )}
    </div>
  );
}
