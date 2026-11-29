"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Crown, Loader2, MessageCircle, ShieldCheck, Trash2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { ActionButton } from "@/components/action-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { displayPhone } from "@/lib/format";
import { normalizeIndianPhone, waDigits } from "@/lib/phone";
import { callAction } from "@/lib/call-action";
import { addMemberAction, removeMemberAction } from "@/server/actions/caterer";

interface Member {
  id: string;
  role: "OWNER" | "SUPERVISOR";
  user: { id: string; name: string | null; phone: string };
}

export function Team({
  catererId,
  catererName,
  members,
  meId,
  isOwner,
}: {
  catererId: string;
  catererName: string;
  members: Member[];
  meId: string;
  isOwner: boolean;
}) {
  const t = useTranslations();
  const [phone, setPhone] = useState("");
  // After adding a captain, offer a ready-made WhatsApp message telling them how to log in.
  const [invite, setInvite] = useState<{ phone: string; name: string } | null>(null);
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
                <p className="font-semibold break-words">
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
      {isOwner && invite && (
        <div className="border-ok/30 bg-ok-soft space-y-2 rounded-2xl border p-4">
          <p className="font-semibold">
            {t("settings.inviteTitle", { name: invite.name || displayPhone(invite.phone) })}
          </p>
          <Button asChild variant="whatsapp" className="w-full">
            <a
              href={`https://wa.me/${waDigits(invite.phone)}?text=${encodeURIComponent(
                t("settings.inviteMessage", {
                  caterer: catererName,
                  link: `${window.location.origin}/login?next=%2Fc`,
                }),
              )}`}
              target="_blank"
              rel="noreferrer"
              onClick={() => setInvite(null)}
            >
              <MessageCircle aria-hidden />
              {t("settings.inviteButton")}
            </a>
          </Button>
        </div>
      )}
      {isOwner && (
        <form
          className="bg-paper space-y-3 rounded-2xl border p-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!normalizeIndianPhone(phone)) return setPhoneError(true);
            start(async () => {
              const r = await callAction(() =>
                addMemberAction({ catererId, phone, name: name || null }),
              );
              if (!r.ok) return void toast.error(t(`errors.${r.error}`));
              toast.success(t("settings.addedToast"));
              setInvite({ phone: normalizeIndianPhone(phone) ?? phone, name });
              setPhone("");
              setName("");
            });
          }}
        >
          <p className="flex items-center gap-2 font-semibold">
            <UserPlus className="text-primary size-5" aria-hidden />
            {t("settings.addSupervisor")}
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
