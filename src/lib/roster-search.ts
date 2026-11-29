/** Roster search: by name, or by any run of 3+ phone digits ("98765", "43210", "+91 98…"). */
export function matchesQuery(c: { user: { name: string | null; phone: string } }, q: string) {
  const query = q.trim().toLowerCase();
  if (!query) return true;
  const digits = query.replace(/\D/g, "");
  if (digits.length >= 3 && c.user.phone.replace(/\D/g, "").includes(digits)) return true;
  return (c.user.name ?? "").toLowerCase().includes(query);
}
