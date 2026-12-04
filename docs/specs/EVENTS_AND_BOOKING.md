# Event setup and booking

An owner creates a shareable event. A worker reads the shift details and claims one role from the
shared link. The same link stays usable as the event fills or the owner edits it.

## Event setup and sharing

- The owner supplies a venue pin, report and end times, and one or more roles with headcount and
  pay. The shift page shows the schedule, venue, dress instructions when supplied, and drop-off
  information before a worker commits. Display times in `Asia/Kolkata`.
- The event roster offers a public `/s/[code]` link and Malayalam and English messages that the
  caterer can copy or open in WhatsApp. The public response exposes shift details and role availability.
  Private roster data requires membership in the event's catering business.
- The owner can edit or cancel the event. Owners and supervisors can pause or reopen new booking.
  Pause and cancellation are distinct states. Cancellation ends active bookings without a late-drop
  penalty. Timing edits reschedule the lifecycle and invalidate stale job runs.

## Worker claim

- A worker can view the link before signing in. A booking tap can resume after phone sign-in and
  onboarding using a short-lived intent scoped to the shift. Joining a waitlist requires an explicit
  waitlist choice if the spot fills while the worker is away.
- A worker needs a profile and may claim one role per event. Claims open at the configured start and
  close on pause, cancellation, completion, or report time. The optional priority window gives early
  access to workers who meet the configured score and have at least three counted shifts.
- When a role has room, the worker holds a spot. A worker booking within the reconfirmation lead
  window goes straight to reconfirmed. When the role is full, a new claim joins that role's waitlist.
  The UI shows the difference between a held spot and a waitlist position.
- Serialize capacity changes with the role lock and keep the unique event/user claim constraint.
  Owner edits cannot reduce headcount below the number of active claims or delete a role with claims.
  The supervisor's explicit manual over-capacity action is separate from worker booking.

## Acceptance checks

| Scenario                                                      | Expected result                                                                                           | Evidence                                                                                               |
| ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| An owner publishes and shares an event                        | The public link opens the shift with schedule, venue, roles, available spots, and pay                     | [Event tests](../../tests/events-billing.test.ts) and a mobile share-to-shift walkthrough              |
| A logged-out worker taps to claim, then signs in and onboards | The worker returns to the same shift. A newly full role prompts for a waitlist choice.                    | [Intent tests](../../tests/ux.test.ts) and a mobile booking walkthrough                                |
| 50 workers claim 30 places in the same role                   | 30 hold spots and 20 are waitlisted. A repeat claim never creates a second row for that event and worker. | [Claim tests](../../tests/claims.test.ts)                                                              |
| A priority window or delayed opening is active                | Ineligible workers see when booking becomes available. Server-side rules block early claims.              | [Claim tests](../../tests/claims.test.ts)                                                              |
| An owner pauses, changes timing, or cancels an event          | New booking follows the event state. Stale schedule versions cannot perform lifecycle work.               | [Event tests](../../tests/events-billing.test.ts) and [lifecycle tests](../../tests/lifecycle.test.ts) |

Implementation starts in the [event service](../../src/server/services/events.ts),
[claim service](../../src/server/services/claims.ts), and [shift read model](../../src/server/queries/shift.ts).
See the [original rules](../../VILAMBU_SPEC.md#71-claiming) and
[shift lifecycle spec](SHIFT_LIFECYCLE.md) for what happens after booking.
