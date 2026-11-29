import { addDays, toIstLocalInput } from "@/lib/time";
import type { EventFormInitial } from "./event-form";

/** Defaults for a brand-new event: tomorrow 10:00–15:00 IST in Kannur, one Server role. */
export function newEventInitial(now: Date, locale: string): EventFormInitial {
  const tomorrow = toIstLocalInput(addDays(now, 1)).slice(0, 10);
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
    roles: [{ name: locale === "ml" ? "വിളമ്പൽ" : "Server", headcount: 20, payPerHead: 600 }],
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
