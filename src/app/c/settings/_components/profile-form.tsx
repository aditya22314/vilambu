"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { callAction } from "@/lib/call-action";
import { updateCatererAction } from "@/server/actions/caterer";

export function ProfileForm({
  caterer,
  readOnly,
}: {
  caterer: { id: string; name: string; area: string; district: string; upiNote: string | null };
  readOnly: boolean;
}) {
  const t = useTranslations();
  const [v, setV] = useState({
    name: caterer.name,
    area: caterer.area,
    district: caterer.district,
    upiNote: caterer.upiNote ?? "",
  });
  const [pending, start] = useTransition();
  const field = (k: keyof typeof v) => ({
    id: `p-${k}`,
    value: v[k],
    disabled: readOnly,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value }),
  });
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await callAction(() =>
            updateCatererAction({
              catererId: caterer.id,
              name: v.name,
              area: v.area,
              district: v.district,
              upiNote: v.upiNote || null,
            }),
          );
          if (!r.ok) return void toast.error(t(`errors.${r.error}`));
          toast.success(t("settings.profileSaved"));
        });
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor="p-name">{t("caterer.businessName")}</Label>
        <Input maxLength={80} {...field("name")} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="p-area">{t("caterer.area")}</Label>
          <Input maxLength={60} {...field("area")} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="p-district">{t("caterer.district")}</Label>
          <Input maxLength={40} {...field("district")} />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="p-upiNote">
          {t("settings.upiNote")}
          <span className="text-muted-foreground text-xs font-medium">
            ({t("common.optional")})
          </span>
        </Label>
        <Input maxLength={200} {...field("upiNote")} />
        <p className="text-muted-foreground text-sm">{t("settings.upiNoteHint")}</p>
      </div>
      {!readOnly && (
        <Button type="submit" disabled={pending}>
          {pending && <Loader2 className="animate-spin" aria-hidden />}
          {t("common.save")}
        </Button>
      )}
    </form>
  );
}
