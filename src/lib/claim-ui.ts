import type { ChipStatus } from "@/components/status-chip";

type ClaimLike = {
  status: string;
  reconfirmDeadline?: Date | string | null;
  checkInFlagged?: boolean;
};

/**
 * The chip a claim should show. CONFIRMED with an open reconfirm deadline is "needs reply";
 * a flagged check-in is "check location". Everything else maps 1:1.
 */
export function claimChip(c: ClaimLike, now: number): ChipStatus {
  if (
    c.status === "CONFIRMED" &&
    c.reconfirmDeadline &&
    new Date(c.reconfirmDeadline).getTime() > now
  ) {
    return "NEEDS_RECONFIRM";
  }
  if (c.status === "CHECKED_IN" && c.checkInFlagged) return "FLAGGED";
  return c.status as ChipStatus;
}
