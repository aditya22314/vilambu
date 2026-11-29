"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useFieldArray, useForm, useWatch, type FieldPath } from "react-hook-form";
import {
  Bus,
  CalendarClock,
  ChevronDown,
  Info,
  Loader2,
  MapPin,
  Plus,
  Settings2,
  Trash2,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { callAction } from "@/lib/call-action";
import {
  createEventAction,
  resolveMapsLinkAction,
  updateEventAction,
} from "@/server/actions/caterer";
import { coordsFromMapsUrl, isShortMapsLink, parseMapsShare } from "@/lib/maps";
import type { EventFormValues } from "@/lib/validators/event";
import { VenuePicker } from "./venue-picker";
import { ROLE_PRESETS } from "./event-initial";

export interface EventFormInitial {
  title: string;
  date: string; // YYYY-MM-DD (IST)
  reportTime: string; // HH:mm
  endTime: string; // HH:mm
  venueName: string;
  venueAddress: string;
  mapsUrl: string;
  venueLat: number;
  venueLng: number;
  dressCode: string;
  dropNote: string;
  notes: string;
  roles: { id?: string; name: string; headcount: number; payPerHead: number }[];
  priorityMinScore: number | null;
  priorityWindowMins: number | null;
  /** IST "YYYY-MM-DDTHH:mm" if bookings open later than "now". */
  opensAtLocal: string | null;
  opensAtIsFuture: boolean;
  reconfirmLeadHours: number;
  reconfirmWindowHours: number;
  /** Title of the event the defaults were copied from (new events only). */
  copiedFrom?: string | null;
}

interface FormState {
  title: string;
  date: string;
  reportTime: string;
  endTime: string;
  venueName: string;
  venueAddress: string;
  mapsUrl: string;
  venueLat: string;
  venueLng: string;
  dressCode: string;
  dropNote: string;
  notes: string;
  roles: { id?: string; name: string; headcount: number; payPerHead: number }[];
  priorityOn: boolean;
  priorityMinScore: string;
  priorityWindowMins: string;
  opensMode: "now" | "later";
  opensAt: string;
  reconfirmLeadHours: string;
  reconfirmWindowHours: string;
}

const KNOWN_CODES = [
  "END_BEFORE_REPORT",
  "TOO_LONG",
  "PRIORITY_BOTH_OR_NONE",
  "WINDOW_GTE_LEAD",
  "DUPLICATE_ROLE",
  "MAPS_URL",
] as const;

/** Server field path → form field. */
function mapField(key: string): FieldPath<FormState> | "rolesRoot" | null {
  if (key === "reportAt") return "reportTime";
  if (key === "endAt") return "endTime";
  if (key === "roles") return "rolesRoot";
  if (key === "priorityMinScore" || key === "priorityWindowMins") return "priorityWindowMins";
  if (key === "opensAt") return "opensAt";
  if (/^roles\.\d+\.(name|headcount|payPerHead)$/.test(key)) return key as FieldPath<FormState>;
  const direct = [
    "title",
    "venueName",
    "venueAddress",
    "mapsUrl",
    "venueLat",
    "venueLng",
    "dressCode",
    "dropNote",
    "notes",
    "reconfirmLeadHours",
    "reconfirmWindowHours",
  ];
  return direct.includes(key) ? (key as FieldPath<FormState>) : null;
}

function addDay(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + 1));
  return dt.toISOString().slice(0, 10);
}

export function EventForm({
  catererId,
  eventId,
  initial,
}: {
  catererId: string;
  eventId?: string;
  initial: EventFormInitial;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [rolesError, setRolesError] = useState<string | null>(null);
  const [mapsState, setMapsState] = useState<"idle" | "found" | "looking" | "notFound">("idle");
  // New events start with the pin on Kannur town. Every check-in would then be "too far", so
  // ask once before creating if the pin was never set (edits already have a real pin).
  const [pinSet, setPinSet] = useState(Boolean(eventId) || Boolean(initial.mapsUrl));
  const [pinWarned, setPinWarned] = useState(false);
  const [moreOpen, setMoreOpen] = useState(
    Boolean(initial.priorityMinScore) || initial.opensAtIsFuture,
  );

  const form = useForm<FormState>({
    defaultValues: {
      title: initial.title,
      date: initial.date,
      reportTime: initial.reportTime,
      endTime: initial.endTime,
      venueName: initial.venueName,
      venueAddress: initial.venueAddress,
      mapsUrl: initial.mapsUrl,
      venueLat: String(initial.venueLat),
      venueLng: String(initial.venueLng),
      dressCode: initial.dressCode,
      dropNote: initial.dropNote,
      notes: initial.notes,
      roles: initial.roles,
      priorityOn: initial.priorityMinScore != null,
      priorityMinScore: String(initial.priorityMinScore ?? 0.9),
      priorityWindowMins: String(initial.priorityWindowMins ?? 30),
      opensMode: initial.opensAtIsFuture ? "later" : "now",
      opensAt: initial.opensAtLocal ?? "",
      reconfirmLeadHours: String(initial.reconfirmLeadHours),
      reconfirmWindowHours: String(initial.reconfirmWindowHours),
    },
    mode: "onTouched",
  });
  const { register, control, setValue, setError, formState, handleSubmit } = form;
  const errors = formState.errors;
  const roles = useFieldArray({ control, name: "roles" });
  const w = useWatch({ control });
  const lat = Number(w.venueLat);
  const lng = Number(w.venueLng);
  const endsNextDay = Boolean(w.reportTime && w.endTime && w.endTime <= w.reportTime);
  const totals = useMemo(() => {
    const rs = w.roles ?? [];
    return {
      count: rs.reduce((s, r) => s + (Number(r?.headcount) || 0), 0),
      amount: rs.reduce(
        (s, r) => s + (Number(r?.headcount) || 0) * (Number(r?.payPerHead) || 0),
        0,
      ),
    };
  }, [w.roles]);
  const suggestions = t("eventForm.roleSuggestions").split(",");

  const err = (name: FieldPath<FormState>) => {
    const parts = name.split(".");
    let cur: unknown = errors;
    for (const p of parts) cur = (cur as Record<string, unknown> | undefined)?.[p];
    return (cur as { message?: string } | undefined)?.message;
  };
  const required = { required: t("eventForm.required") };

  /** Paste of a Maps link or of Google Maps' share text ("Name\nAddress\nhttps://maps.app.goo.gl/…"). */
  const applyMapsText = (raw: string) => {
    const { url, name, address } = parseMapsShare(raw);
    if (!url) {
      setMapsState("idle");
      return;
    }
    if (url !== raw) setValue("mapsUrl", url, { shouldDirty: true });
    if (name && !form.getValues("venueName")) setValue("venueName", name, { shouldDirty: true });
    if (address && !form.getValues("venueAddress"))
      setValue("venueAddress", address, { shouldDirty: true });
    const setPin = (c: { lat: number; lng: number }) => {
      setValue("venueLat", String(c.lat), { shouldDirty: true, shouldValidate: true });
      setValue("venueLng", String(c.lng), { shouldDirty: true, shouldValidate: true });
      setPinSet(true);
      setMapsState("found");
    };
    const c = coordsFromMapsUrl(url);
    if (c) return setPin(c);
    if (!isShortMapsLink(url)) return setMapsState("notFound");
    setMapsState("looking");
    void callAction(() => resolveMapsLinkAction({ url })).then((r) => {
      if (form.getValues("mapsUrl") !== url) return; // a newer paste won
      if (r.ok && r.data) {
        setPin(r.data);
        if (r.data.name && !form.getValues("venueName"))
          setValue("venueName", r.data.name, { shouldDirty: true });
      } else setMapsState("notFound");
    });
  };

  const onSubmit = handleSubmit((v) => {
    setRolesError(null);
    if (!pinSet && !pinWarned) {
      setPinWarned(true);
      document.getElementById("venue-pin")?.scrollIntoView({ block: "center", behavior: "smooth" });
      toast.warning(t("eventForm.pinNotSetToast"));
      return;
    }
    const reportAt = `${v.date}T${v.reportTime}`;
    const endAt = `${endsNextDay ? addDay(v.date) : v.date}T${v.endTime}`;
    let opensAt: string | null = null;
    if (v.opensMode === "later" && v.opensAt) opensAt = v.opensAt;
    else if (eventId && initial.opensAtIsFuture) opensAt = new Date().toISOString();
    const data: EventFormValues = {
      title: v.title,
      venueName: v.venueName,
      venueAddress: v.venueAddress || null,
      mapsUrl: v.mapsUrl || null,
      venueLat: Number(v.venueLat),
      venueLng: Number(v.venueLng),
      reportAt,
      endAt,
      dressCode: v.dressCode || null,
      dropNote: v.dropNote || null,
      notes: v.notes || null,
      opensAt,
      priorityMinScore: v.priorityOn ? Number(v.priorityMinScore) : null,
      priorityWindowMins: v.priorityOn ? Number(v.priorityWindowMins) : null,
      reconfirmLeadHours: Number(v.reconfirmLeadHours),
      reconfirmWindowHours: Number(v.reconfirmWindowHours),
      roles: v.roles.map((r) => ({
        ...(r.id ? { id: r.id } : {}),
        name: r.name,
        headcount: Number(r.headcount),
        payPerHead: Number(r.payPerHead),
      })),
    };
    start(async () => {
      const r = eventId
        ? await callAction(() => updateEventAction({ eventId, data }))
        : await callAction(() => createEventAction({ catererId, data }));
      if (!r.ok) {
        if (r.fieldErrors) {
          for (const [key, codes] of Object.entries(r.fieldErrors)) {
            const field = mapField(key);
            const code = codes[0];
            const msg = (KNOWN_CODES as readonly string[]).includes(code)
              ? t(`eventForm.${code as (typeof KNOWN_CODES)[number]}`)
              : t("eventForm.invalid");
            if (field === "rolesRoot") setRolesError(msg);
            else if (field) setError(field, { type: "server", message: msg });
            if (
              field === "priorityWindowMins" ||
              field === "opensAt" ||
              field?.startsWith("reconfirm")
            ) {
              setMoreOpen(true);
            }
          }
          toast.error(t("eventForm.fixErrors"));
        } else {
          toast.error(t(`errors.${r.error}`));
        }
        return;
      }
      toast.success(eventId ? t("eventForm.savedToast") : t("eventForm.createdToast"));
      // replace: Back from the roster must not land on a filled-in form (a second submit
      // would create a duplicate event).
      router.replace(`/c/events/${r.data.eventId}${eventId ? "" : "?share=1"}`);
    });
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      {initial.copiedFrom && (
        <p className="bg-leaf-soft text-secondary-foreground flex items-start gap-2 rounded-xl px-3 py-2.5 text-sm font-medium">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          {t("eventForm.copiedFrom", { title: initial.copiedFrom })}
        </p>
      )}
      {/* When */}
      <FormSection icon={CalendarClock} title={t("eventForm.sectionWhen")}>
        <Field label={t("eventForm.title")} error={err("title")} htmlFor="title">
          <Input
            id="title"
            placeholder={t("eventForm.titlePlaceholder")}
            maxLength={120}
            aria-invalid={!!err("title") || undefined}
            {...register("title", {
              ...required,
              minLength: { value: 2, message: t("eventForm.required") },
            })}
          />
        </Field>
        <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-3">
          <Field
            label={t("eventForm.date")}
            error={err("date")}
            htmlFor="date"
            className="col-span-2 sm:col-span-1"
          >
            <Input
              id="date"
              type="date"
              aria-invalid={!!err("date") || undefined}
              {...register("date", required)}
            />
          </Field>
          <Field label={t("eventForm.reportTime")} error={err("reportTime")} htmlFor="reportTime">
            <Input
              id="reportTime"
              type="time"
              aria-invalid={!!err("reportTime") || undefined}
              {...register("reportTime", required)}
            />
          </Field>
          <Field label={t("eventForm.endTime")} error={err("endTime")} htmlFor="endTime">
            <Input
              id="endTime"
              type="time"
              aria-invalid={!!err("endTime") || undefined}
              {...register("endTime", required)}
            />
          </Field>
        </div>
        {endsNextDay && (
          <p className="text-wait bg-wait-soft w-fit rounded-lg px-2.5 py-1 text-sm font-semibold">
            {t("eventForm.endsNextDay")}
          </p>
        )}
      </FormSection>

      {/* Where */}
      <FormSection icon={MapPin} title={t("eventForm.sectionWhere")}>
        <Field
          label={t("eventForm.mapsUrl")}
          optional
          htmlFor="mapsUrl"
          hint={
            mapsState === "found"
              ? t("eventForm.mapsUrlFound")
              : mapsState === "looking"
                ? t("eventForm.mapsUrlLooking")
                : mapsState === "notFound"
                  ? t("eventForm.mapsUrlNoPin")
                  : t("eventForm.mapsUrlHint")
          }
          hintTone={mapsState === "found" ? "ok" : mapsState === "notFound" ? "attn" : undefined}
          error={err("mapsUrl")}
        >
          <Input
            id="mapsUrl"
            type="url"
            inputMode="url"
            placeholder="https://maps.app.goo.gl/…"
            aria-invalid={!!err("mapsUrl") || undefined}
            {...register("mapsUrl", {
              onChange: (e: React.ChangeEvent<HTMLInputElement>) => applyMapsText(e.target.value),
            })}
            onPaste={(e) => {
              // Inputs drop the line breaks of Maps' share text; read the clipboard instead.
              const raw = e.clipboardData.getData("text");
              if (/\n/.test(raw) || !/^\s*https:\/\//i.test(raw)) {
                e.preventDefault();
                const { url } = parseMapsShare(raw);
                setValue("mapsUrl", url ?? raw.trim(), { shouldDirty: true });
                applyMapsText(raw);
              }
            }}
          />
        </Field>
        <Field label={t("eventForm.venueName")} error={err("venueName")} htmlFor="venueName">
          <Input
            id="venueName"
            placeholder={t("eventForm.venueNamePlaceholder")}
            maxLength={120}
            aria-invalid={!!err("venueName") || undefined}
            {...register("venueName", {
              ...required,
              minLength: { value: 2, message: t("eventForm.required") },
            })}
          />
        </Field>
        <Field
          label={t("eventForm.venueAddress")}
          optional
          htmlFor="venueAddress"
          error={err("venueAddress")}
        >
          <Input id="venueAddress" maxLength={300} {...register("venueAddress")} />
        </Field>
        <div
          id="venue-pin"
          className={cn(
            "scroll-mt-3 space-y-2",
            pinWarned &&
              !pinSet &&
              "border-attn/50 bg-attn-soft -mx-2 rounded-xl border border-dashed p-2",
          )}
        >
          <p className="text-[0.95rem] font-semibold">{t("eventForm.pin")}</p>
          <p className="text-muted-foreground -mt-1 text-sm">{t("eventForm.pinHint")}</p>
          {pinWarned && !pinSet && (
            <p role="alert" className="text-attn text-sm font-semibold">
              {t("eventForm.pinNotSet")}
            </p>
          )}
          <VenuePicker
            lat={lat}
            lng={lng}
            onChange={(la, ln) => {
              setValue("venueLat", String(la), { shouldDirty: true, shouldValidate: true });
              setValue("venueLng", String(ln), { shouldDirty: true, shouldValidate: true });
              setPinSet(true);
            }}
          />
          <details
            className="group"
            open={Boolean(err("venueLat") || err("venueLng")) || undefined}
          >
            <summary className="text-primary inline-flex min-h-11 cursor-pointer items-center gap-1 text-sm font-semibold">
              {t("eventForm.coordsToggle")}
              <ChevronDown
                className="size-4 transition-transform group-open:rotate-180"
                aria-hidden
              />
            </summary>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <Field label={t("eventForm.lat")} error={err("venueLat")} htmlFor="venueLat">
                <Input
                  id="venueLat"
                  inputMode="decimal"
                  className="tabular"
                  aria-invalid={!!err("venueLat") || undefined}
                  {...register("venueLat", {
                    ...required,
                    onChange: () => setPinSet(true),
                    validate: (v) =>
                      (Number.isFinite(Number(v)) && Math.abs(Number(v)) <= 90) ||
                      t("eventForm.invalid"),
                  })}
                />
              </Field>
              <Field label={t("eventForm.lng")} error={err("venueLng")} htmlFor="venueLng">
                <Input
                  id="venueLng"
                  inputMode="decimal"
                  className="tabular"
                  aria-invalid={!!err("venueLng") || undefined}
                  {...register("venueLng", {
                    ...required,
                    validate: (v) =>
                      (Number.isFinite(Number(v)) && Math.abs(Number(v)) <= 180) ||
                      t("eventForm.invalid"),
                    onChange: () => setPinSet(true),
                  })}
                />
              </Field>
            </div>
          </details>
        </div>
      </FormSection>

      {/* Roles */}
      <FormSection icon={Users} title={t("eventForm.sectionRoles")}>
        <datalist id="role-suggestions">
          {suggestions.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
        <ul className="space-y-3">
          {roles.fields.map((f, i) => (
            <li key={f.id} className="bg-paper rounded-2xl border p-3">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-2 gap-y-3 sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
                <Field
                  label={t("eventForm.roleName")}
                  htmlFor={`roles.${i}.name`}
                  error={err(`roles.${i}.name`)}
                  className="col-span-1 sm:col-span-1"
                >
                  <Input
                    id={`roles.${i}.name`}
                    list="role-suggestions"
                    placeholder={t("eventForm.roleNamePlaceholder")}
                    maxLength={40}
                    aria-invalid={!!err(`roles.${i}.name`) || undefined}
                    {...register(`roles.${i}.name`, required)}
                  />
                </Field>
                <div className="col-start-2 row-start-1 self-end sm:col-start-4">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={t("eventForm.removeRole")}
                    disabled={roles.fields.length === 1}
                    onClick={() => roles.remove(i)}
                    className="text-bad hover:bg-bad-soft hover:text-bad"
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </div>
                <div className="col-span-2 grid grid-cols-2 gap-2 sm:col-span-2 sm:col-start-2 sm:row-start-1">
                  <Field
                    label={t("eventForm.headcount")}
                    htmlFor={`roles.${i}.headcount`}
                    error={err(`roles.${i}.headcount`)}
                  >
                    <Input
                      id={`roles.${i}.headcount`}
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={500}
                      className="tabular"
                      aria-invalid={!!err(`roles.${i}.headcount`) || undefined}
                      {...register(`roles.${i}.headcount`, {
                        ...required,
                        min: { value: 1, message: t("eventForm.invalid") },
                        max: { value: 500, message: t("eventForm.invalid") },
                      })}
                    />
                  </Field>
                  <Field
                    label={t("eventForm.payPerHead")}
                    htmlFor={`roles.${i}.payPerHead`}
                    error={err(`roles.${i}.payPerHead`)}
                  >
                    <Input
                      id={`roles.${i}.payPerHead`}
                      type="number"
                      inputMode="numeric"
                      min={0}
                      step={10}
                      className="tabular"
                      aria-invalid={!!err(`roles.${i}.payPerHead`) || undefined}
                      {...register(`roles.${i}.payPerHead`, {
                        ...required,
                        min: { value: 0, message: t("eventForm.invalid") },
                      })}
                    />
                  </Field>
                </div>
              </div>
            </li>
          ))}
        </ul>
        {rolesError && <p className="text-bad text-sm font-semibold">{rolesError}</p>}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {ROLE_PRESETS.filter(
              (p) =>
                !(w.roles ?? []).some(
                  (r) =>
                    r?.name?.trim().toLowerCase() === p.en.toLowerCase() ||
                    r?.name?.trim() === p.ml,
                ),
            ).map((p) => (
              <Button
                key={p.en}
                type="button"
                variant="secondary"
                disabled={roles.fields.length >= 10}
                onClick={() =>
                  roles.append({
                    name: locale === "ml" ? p.ml : p.en,
                    headcount: p.headcount,
                    payPerHead: p.payPerHead,
                  })
                }
              >
                <Plus aria-hidden />
                {t("eventForm.addPreset", {
                  role: locale === "ml" ? p.ml : p.en,
                  amount: p.payPerHead,
                })}
              </Button>
            ))}
            <Button
              type="button"
              variant="ghost"
              disabled={roles.fields.length >= 10}
              onClick={() => roles.append({ name: "", headcount: 5, payPerHead: 600 })}
            >
              <Plus aria-hidden />
              {t("eventForm.addRole")}
            </Button>
          </div>
          <p className="tabular text-sm font-semibold">
            {t("eventForm.totals", {
              count: totals.count,
              amount: totals.amount.toLocaleString("en-IN"),
            })}
          </p>
        </div>
      </FormSection>

      {/* Info for staff */}
      <FormSection icon={Bus} title={t("eventForm.sectionInfo")}>
        <Field
          label={t("eventForm.dropNote")}
          htmlFor="dropNote"
          hint={t("eventForm.dropNoteHint")}
          optional
          error={err("dropNote")}
        >
          <Input
            id="dropNote"
            placeholder={t("eventForm.dropNotePlaceholder")}
            maxLength={300}
            {...register("dropNote")}
          />
        </Field>
        <Field
          label={t("eventForm.dressCode")}
          htmlFor="dressCode"
          optional
          error={err("dressCode")}
        >
          <Input
            id="dressCode"
            placeholder={t("eventForm.dressCodePlaceholder")}
            maxLength={200}
            {...register("dressCode")}
          />
        </Field>
        <Field label={t("eventForm.notes")} htmlFor="notes" optional error={err("notes")}>
          <Textarea
            id="notes"
            rows={3}
            placeholder={t("eventForm.notesPlaceholder")}
            maxLength={1000}
            {...register("notes")}
          />
        </Field>
      </FormSection>

      {/* More options */}
      <section className="bg-card rounded-2xl border shadow-[var(--shadow-card)]">
        <button
          type="button"
          className="flex min-h-14 w-full items-center gap-3 px-5 py-3 text-left"
          aria-expanded={moreOpen}
          onClick={() => setMoreOpen((o) => !o)}
        >
          <Settings2 className="text-primary size-5" aria-hidden />
          <span className="font-display flex-1 text-lg font-semibold">
            {t("eventForm.sectionMore")}
          </span>
          <ChevronDown
            className={cn("size-5 transition-transform", moreOpen && "rotate-180")}
            aria-hidden
          />
        </button>
        <div className={cn("space-y-5 border-t px-5 pt-4 pb-5", !moreOpen && "hidden")}>
          <div className="space-y-3">
            <label className="flex cursor-pointer items-start justify-between gap-4">
              <span>
                <span className="block font-semibold">{t("eventForm.priorityToggle")}</span>
                <span className="text-muted-foreground block text-sm">
                  {t("eventForm.priorityHint")}
                </span>
              </span>
              <Switch
                checked={Boolean(w.priorityOn)}
                onCheckedChange={(v) => setValue("priorityOn", v, { shouldDirty: true })}
                aria-label={t("eventForm.priorityToggle")}
              />
            </label>
            {w.priorityOn && (
              <div className="grid grid-cols-2 gap-3">
                <Field label={t("eventForm.priorityMinScore")} htmlFor="priorityMinScore">
                  <NativeSelect id="priorityMinScore" {...register("priorityMinScore")}>
                    {["0.8", "0.85", "0.9", "0.95"].map((s) => (
                      <option key={s} value={s}>
                        {Math.round(Number(s) * 100)}%
                      </option>
                    ))}
                  </NativeSelect>
                </Field>
                <Field
                  label={t("eventForm.priorityWindow")}
                  htmlFor="priorityWindowMins"
                  error={err("priorityWindowMins")}
                >
                  <NativeSelect id="priorityWindowMins" {...register("priorityWindowMins")}>
                    {["15", "30", "60", "120"].map((m) => (
                      <option key={m} value={m}>
                        {t("eventForm.minutes", { count: m })}
                      </option>
                    ))}
                  </NativeSelect>
                </Field>
              </div>
            )}
          </div>

          <fieldset className="space-y-2">
            <legend className="mb-2 font-semibold">{t("eventForm.opensAt")}</legend>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {(["now", "later"] as const).map((mode) => (
                <label
                  key={mode}
                  className={cn(
                    "flex min-h-12 cursor-pointer items-center gap-2 rounded-xl border px-3 font-medium",
                    w.opensMode === mode ? "border-primary bg-leaf-soft border-2" : "bg-card",
                  )}
                >
                  <input
                    type="radio"
                    value={mode}
                    className="size-4 accent-[var(--primary)]"
                    {...register("opensMode")}
                  />
                  {mode === "now" ? t("eventForm.opensNow") : t("eventForm.opensLater")}
                </label>
              ))}
            </div>
            {w.opensMode === "later" && (
              <Field label={t("eventForm.opensAt")} htmlFor="opensAt" error={err("opensAt")}>
                <Input id="opensAt" type="datetime-local" {...register("opensAt", required)} />
              </Field>
            )}
          </fieldset>

          <div className="grid grid-cols-2 gap-3">
            <Field
              label={t("eventForm.reconfirmLead")}
              htmlFor="reconfirmLeadHours"
              error={err("reconfirmLeadHours")}
            >
              <NativeSelect id="reconfirmLeadHours" {...register("reconfirmLeadHours")}>
                {[6, 8, 12, 18, 24, 36, 48].map((h) => (
                  <option key={h} value={h}>
                    {t("eventForm.reconfirmLeadValue", { count: h })}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field
              label={t("eventForm.reconfirmWindow")}
              htmlFor="reconfirmWindowHours"
              error={err("reconfirmWindowHours")}
            >
              <NativeSelect id="reconfirmWindowHours" {...register("reconfirmWindowHours")}>
                {[1, 2, 3, 4, 6].map((h) => (
                  <option key={h} value={h}>
                    {t("eventForm.hours", { count: h })}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          </div>
        </div>
      </section>

      {eventId && <p className="text-muted-foreground text-sm">{t("eventForm.editNote")}</p>}

      {/* Sticky submit on mobile. Sticky (not fixed) so it rests at the end of the form and never
          covers the footer; it sits under the keyboard like any bottom bar. */}
      <div
        data-sticky-submit
        className="bg-background/95 safe-bottom px-gutter bleed-gutter sticky bottom-0 z-30 border-t pt-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0 sm:backdrop-blur-none"
      >
        <Button
          type="submit"
          size="lg"
          className="mx-auto flex w-full max-w-lg sm:mx-0 sm:w-auto"
          disabled={pending}
        >
          {pending && <Loader2 className="animate-spin" aria-hidden />}
          {pending
            ? t("common.saving")
            : eventId
              ? t("eventForm.submitSave")
              : t("eventForm.submitCreate")}
        </Button>
      </div>
    </form>
  );
}

function FormSection({
  icon: Icon,
  title,
  children,
}: {
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="bg-card space-y-4 rounded-2xl border p-5 shadow-[var(--shadow-card)]">
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <Icon className="text-primary size-5" aria-hidden />
        {title}
      </h2>
      {children}
    </section>
  );
}

function Field({
  label,
  htmlFor,
  error,
  hint,
  hintTone,
  optional,
  className,
  children,
}: {
  label: string;
  htmlFor: string;
  error?: string;
  hint?: string;
  hintTone?: "ok" | "attn";
  optional?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const t = useTranslations("common");
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={htmlFor}>
        {label}
        {optional && (
          <span className="text-muted-foreground text-xs font-medium">({t("optional")})</span>
        )}
      </Label>
      {children}
      {error ? (
        <p className="text-bad text-sm font-semibold" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p
          className={cn(
            "text-sm",
            hintTone === "ok"
              ? "text-ok font-semibold"
              : hintTone === "attn"
                ? "text-attn font-semibold"
                : "text-muted-foreground",
          )}
        >
          {hint}
        </p>
      ) : null}
    </div>
  );
}
