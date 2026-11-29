import { addDays, toIstLocalInput } from "@/lib/time";
import type { EventFormInitial } from "./event-form";

/** One-tap role presets on the event form (typical Kannur wedding rates; editable). */
export const ROLE_PRESETS = [
  { en: "Server", ml: "വിളമ്പൽ", headcount: 20, payPerHead: 600 },
  { en: "Counter", ml: "കൗണ്ടർ", headcount: 2, payPerHead: 700 },
  { en: "Cleaning", ml: "ക്ലീനിംഗ്", headcount: 3, payPerHead: 600 },
] as const;

/** The caterer's most recent event, to prefill a new one (roles, times, dress, drop-off). */
export interface LastEventTemplate {
  title: string;
  reportAt: Date;
  endAt: Date;
  dressCode: string | null;
  dropNote: string | null;
  reconfirmLeadHours: number;
  reconfirmWindowHours: number;
  roles: { name: string; headcount: number; payPerHead: number }[];
}

/**
 * Defaults for a brand-new event: tomorrow 10:00–15:00 IST in Kannur, one Server role.
 * With `last`, times, roles, dress code, drop-off and reminder settings come from the caterer's
 * previous event (most caterers run the same crew shape every time); title and venue stay empty.
 */
export function newEventInitial(
  now: Date,
  locale: string,
  last?: LastEventTemplate | null,
): EventFormInitial {
  const tomorrow = toIstLocalInput(addDays(now, 1)).slice(0, 10);
  if (last && last.roles.length > 0) {
    return {
      ...newEventInitial(now, locale),
      reportTime: toIstLocalInput(last.reportAt).slice(11, 16),
      endTime: toIstLocalInput(last.endAt).slice(11, 16),
      dressCode: last.dressCode ?? "",
      dropNote: last.dropNote ?? "",
      roles: last.roles.map((r) => ({
        name: r.name,
        headcount: r.headcount,
        payPerHead: r.payPerHead,
      })),
      reconfirmLeadHours: last.reconfirmLeadHours,
      reconfirmWindowHours: last.reconfirmWindowHours,
      copiedFrom: last.title,
    };
  }
  return {
    title: "",
    date: tomorrow,
    reportTime: "10:00",
    endTime: "15:00",
    venueName: "",
    venueAddress: "",
    mapsUrl: "",
    venueLat: 11.8745,
    venueLng: 75.3704,
    dressCode: "",
    dropNote: "",
    notes: "",
    roles: [
      {
        name: locale === "ml" ? ROLE_PRESETS[0].ml : ROLE_PRESETS[0].en,
        headcount: ROLE_PRESETS[0].headcount,
        payPerHead: ROLE_PRESETS[0].payPerHead,
      },
    ],
    priorityMinScore: null,
    priorityWindowMins: null,
    opensAtLocal: null,
    opensAtIsFuture: false,
    reconfirmLeadHours: 12,
    reconfirmWindowHours: 3,
  };
}

type EventRow = {
  title: string;
  venueName: string;
  venueAddress: string | null;
  mapsUrl: string | null;
  venueLat: number;
  venueLng: number;
  reportAt: Date;
  endAt: Date;
  dressCode: string | null;
  dropNote: string | null;
  notes: string | null;
  opensAt: Date;
  priorityMinScore: number | null;
  priorityWindowMins: number | null;
  reconfirmLeadHours: number;
  reconfirmWindowHours: number;
};

export function editEventInitial(
  e: EventRow,
  roles: { id: string; name: string; headcount: number; payPerHead: number }[],
  now: Date,
): EventFormInitial {
  const report = toIstLocalInput(e.reportAt);
  const end = toIstLocalInput(e.endAt);
  const future = e.opensAt > now;
  return {
    title: e.title,
    date: report.slice(0, 10),
    reportTime: report.slice(11, 16),
    endTime: end.slice(11, 16),
    venueName: e.venueName,
    venueAddress: e.venueAddress ?? "",
    mapsUrl: e.mapsUrl ?? "",
    venueLat: e.venueLat,
    venueLng: e.venueLng,
    dressCode: e.dressCode ?? "",
    dropNote: e.dropNote ?? "",
    notes: e.notes ?? "",
    roles,
    priorityMinScore: e.priorityMinScore,
    priorityWindowMins: e.priorityWindowMins,
    opensAtLocal: future ? toIstLocalInput(e.opensAt) : null,
    opensAtIsFuture: future,
    reconfirmLeadHours: e.reconfirmLeadHours,
    reconfirmWindowHours: e.reconfirmWindowHours,
  };
}
