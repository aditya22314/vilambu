/**
 * True if a claim got its spot later than it was made, i.e. it came off the waitlist.
 * (A direct booking gets confirmedAt === createdAt, set in the same transaction.) Used for copy only:
 * a promoted worker is asked "A spot opened for you — confirm?" rather than "Still coming?".
 */
export function wasPromoted(c: { createdAt: Date | string; confirmedAt: Date | string | null }) {
  if (!c.confirmedAt) return false;
  return new Date(c.confirmedAt).getTime() - new Date(c.createdAt).getTime() > 1000;
}
