"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createEventAction, updateEventAction } from "@/server/actions/caterer";
import type { EventFormValues } from "@/lib/validators/event";

/**
 * Minimal event form (placeholder). Design agent: replace with RHF + Leaflet pin picker +
 * priority-window toggle. Dates are sent as IST datetime-local strings (server parses them).
 */
export function EventForm(props: {
  catererId: string;
  eventId?: string;
  initial?: Partial<EventFormValues> & { reportAtLocal?: string; endAtLocal?: string };
  /** Fields this placeholder form doesn't edit but must keep on update. */
  passthrough?: Partial<EventFormValues>;
}) {
  const t = useTranslations();
  const router = useRouter();
  const [pending, start] = useTransition();
  const i = props.initial ?? {};
  const [v, setV] = useState({
    title: (i.title as string) ?? "",
    venueName: (i.venueName as string) ?? "",
    venueLat: String(i.venueLat ?? "11.8745"),
    venueLng: String(i.venueLng ?? "75.3704"),
    reportAt: i.reportAtLocal ?? "",
    endAt: i.endAtLocal ?? "",
    dressCode: (i.dressCode as string) ?? "",
    dropNote: (i.dropNote as string) ?? "",
  });
  const [roles, setRoles] = useState(
    (i.roles as
      { id?: string; name: string; headcount: number; payPerHead: number }[] | undefined) ?? [
      { name: "Server", headcount: 20, payPerHead: 600 },
    ],
  );
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setV({ ...v, [k]: e.target.value });

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const data: EventFormValues = {
            ...props.passthrough,
            ...v,
            venueLat: Number(v.venueLat),
            venueLng: Number(v.venueLng),
            roles,
          };
          const r = props.eventId
            ? await updateEventAction({ eventId: props.eventId, data })
            : await createEventAction({ catererId: props.catererId, data });
          if (!r.ok) {
            toast.error(
              t(`errors.${r.error}`) +
                (r.fieldErrors ? ` (${Object.keys(r.fieldErrors).join(", ")})` : ""),
            );
            return;
          }
          router.push(`/c/events/${r.data.eventId}`);
        });
      }}
    >
      {(
        [
          ["title", "text"],
          ["venueName", "text"],
          ["venueLat", "text"],
          ["venueLng", "text"],
          ["reportAt", "datetime-local"],
          ["endAt", "datetime-local"],
          ["dressCode", "text"],
          ["dropNote", "text"],
        ] as const
      ).map(([k, type]) => (
        <div key={k} className="space-y-1">
          <Label htmlFor={k}>{k}</Label>
          <Input id={k} type={type} value={v[k]} onChange={set(k)} />
        </div>
      ))}
      <div className="space-y-2">
        {roles.map((r, idx) => (
          <div key={idx} className="grid grid-cols-3 gap-2">
            <Input
              value={r.name}
              onChange={(e) =>
                setRoles(roles.map((x, j) => (j === idx ? { ...x, name: e.target.value } : x)))
              }
            />
            <Input
              type="number"
              value={r.headcount}
              onChange={(e) =>
                setRoles(
                  roles.map((x, j) =>
                    j === idx ? { ...x, headcount: Number(e.target.value) } : x,
                  ),
                )
              }
            />
            <Input
              type="number"
              value={r.payPerHead}
              onChange={(e) =>
                setRoles(
                  roles.map((x, j) =>
                    j === idx ? { ...x, payPerHead: Number(e.target.value) } : x,
                  ),
                )
              }
            />
          </div>
        ))}
        <Button
          type="button"
          variant="outline"
          onClick={() => setRoles([...roles, { name: "", headcount: 1, payPerHead: 600 }])}
        >
          + role
        </Button>
      </div>
      <Button type="submit" className="w-full" disabled={pending}>
        {t("common.save")}
      </Button>
    </form>
  );
}
