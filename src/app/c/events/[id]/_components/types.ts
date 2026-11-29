/** Roster data as the client sees it (dates are ISO strings after JSON). */
export interface RosterClaim {
  id: string;
  status:
    | "CONFIRMED"
    | "WAITLISTED"
    | "RECONFIRMED"
    | "RELEASED"
    | "CANCELLED"
    | "CHECKED_IN"
    | "NO_SHOW";
  createdAt: string;
  reconfirmDeadline: string | null;
  checkedInAt: string | null;
  checkInFlagged: boolean;
  checkInDistanceM: number | null;
  addedManually: boolean;
  lateDrop: boolean;
  user: { id: string; name: string | null; phone: string; score: number | null };
  remindUrl: string | null;
}

export interface RosterRole {
  id: string;
  name: string;
  headcount: number;
  payPerHead: number;
  counts: {
    filled: number;
    confirmed: number;
    reconfirmed: number;
    checkedIn: number;
    flagged: number;
    waitlisted: number;
    noShow: number;
  };
  claims: RosterClaim[];
}

export type EventStatus = "OPEN" | "CLOSED" | "CANCELLED" | "COMPLETED";

export interface RosterMeta {
  eventId: string;
  reportAt: string;
  endAt: string;
  correctionDeadline: string;
  isOwner: boolean;
}
