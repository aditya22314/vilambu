import { z } from "zod";
import { isTrustedMapsUrl } from "@/lib/maps";
import { dateInput, id, optionalText } from "./common";

export const roleInputSchema = z.object({
  id: id.optional(),
  name: z.string().trim().min(1).max(40),
  headcount: z.coerce.number().int().min(1).max(500),
  payPerHead: z.coerce.number().int().min(0).max(100_000),
});

const eventFields = {
  title: z.string().trim().min(2).max(120),
  venueName: z.string().trim().min(2).max(120),
  venueAddress: optionalText(300),
  mapsUrl: z
    .string()
    .trim()
    .max(500)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null))
    .refine((v) => v === null || isTrustedMapsUrl(v), "MAPS_URL"),
  venueLat: z.coerce.number().min(-90).max(90),
  venueLng: z.coerce.number().min(-180).max(180),
  reportAt: dateInput,
  endAt: dateInput,
  dressCode: optionalText(200),
  dropNote: optionalText(300),
  notes: optionalText(1000),
  opensAt: dateInput.optional().nullable(),
  priorityMinScore: z.coerce.number().min(0).max(1).optional().nullable(),
  priorityWindowMins: z.coerce
    .number()
    .int()
    .min(5)
    .max(24 * 60)
    .optional()
    .nullable(),
  reconfirmLeadHours: z.coerce.number().int().min(2).max(48).default(12),
  reconfirmWindowHours: z.coerce.number().int().min(1).max(24).default(3),
  roles: z.array(roleInputSchema).min(1).max(10),
};

const baseEvent = z.object(eventFields);

export const eventInputSchema = baseEvent.superRefine((v, ctx) => {
  if (v.endAt <= v.reportAt)
    ctx.addIssue({ code: "custom", path: ["endAt"], message: "END_BEFORE_REPORT" });
  if (v.endAt.getTime() - v.reportAt.getTime() > 24 * 3600_000) {
    ctx.addIssue({ code: "custom", path: ["endAt"], message: "TOO_LONG" });
  }
  if ((v.priorityMinScore == null) !== (v.priorityWindowMins == null)) {
    ctx.addIssue({
      code: "custom",
      path: ["priorityWindowMins"],
      message: "PRIORITY_BOTH_OR_NONE",
    });
  }
  if (v.reconfirmWindowHours >= v.reconfirmLeadHours) {
    ctx.addIssue({ code: "custom", path: ["reconfirmWindowHours"], message: "WINDOW_GTE_LEAD" });
  }
  const names = v.roles.map((r) => r.name.toLowerCase());
  if (new Set(names).size !== names.length) {
    ctx.addIssue({ code: "custom", path: ["roles"], message: "DUPLICATE_ROLE" });
  }
});
export type EventInput = z.infer<typeof eventInputSchema>;
export type EventFormValues = z.input<typeof eventInputSchema>;
export type RoleInput = z.infer<typeof roleInputSchema>;
