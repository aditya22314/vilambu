/** Areas offered at onboarding (Spec Section 8). */
export const AREAS = [
  "Kannur",
  "Thalassery",
  "Taliparamba",
  "Payyanur",
  "Mattannur",
  "Iritty",
  "Other",
] as const;
export type Area = (typeof AREAS)[number];

export const CHECKIN_RADIUS_M = 300;
