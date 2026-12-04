# Shift lifecycle and attendance

The caterer needs a roster that reflects who still plans to come and who has arrived. Workers need
a clear reply deadline, their current status, and a way to check in at the venue.

## Reconfirm and fill gaps

- At the configured lead time (12 hours by default), ask confirmed workers if they are still
  coming. The reply window is configurable (3 hours by default). A late first run gives workers at
  least 30 minutes to answer, anchored to the first send so retries keep the same deadline.
- A timely Yes keeps the spot. A No cancels the claim. An expired confirmation releases the spot.
  Eligible late drops count toward the worker's reliability score. Staff can open a prefilled
  WhatsApp reminder, and subscribed workers can receive Web Push reminders.
- A freed spot or headcount increase can promote the oldest waiting claim for that role through
  the final cutoff, one hour before report time. When promoted at or after reconfirmation opens,
  the worker must reply by the earlier of 60 minutes after promotion and the cutoff. After the
  cutoff, the supervisor fills gaps manually. A pause blocks new booking while existing waitlist
  promotions can continue.

## Record attendance and reliability

- Workers can check in from one hour before report time through the event end. A reported location
  within 300 m records arrival. Missing location or a location farther away records a flagged
  arrival for staff review. An unreviewed flagged arrival can be retried with a location while
  the window is open, keeping the first arrival time.
- Owners and supervisors can see the roster, record attendance, handle walk-ins, review flags, and
  export attendance. They can make manual attendance corrections through 48 hours after event end.
- Completion runs two hours after event end. Held spots without an arrival are marked as no-shows.
  The score appears after at least three counted shifts. It divides attended shifts by attended
  shifts plus no-shows plus half the late drops. A no-show or automatic release on an assignment
  added by staff does not penalize someone who did not claim the shift themselves.

## Acceptance checks

| Scenario                                                                           | Expected result                                                                                              | Evidence                                                                                                          |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| One worker replies Yes and another misses the deadline                             | The first keeps their spot. The second loses it and the oldest eligible waiting worker gets the offer.       | [Reconfirmation tests](../../tests/cancel-reconfirm.test.ts)                                                      |
| A late job runs twice or an event timing edit leaves an older job queued           | A retry keeps the reply deadline and deduplicates notices. An older schedule version has no effect.          | [Reconfirmation tests](../../tests/cancel-reconfirm.test.ts) and [lifecycle tests](../../tests/lifecycle.test.ts) |
| A promoted worker has less than an hour before the cutoff                          | The reply deadline is capped at the cutoff. After the cutoff, automatic promotion stops.                     | [Reconfirmation tests](../../tests/cancel-reconfirm.test.ts)                                                      |
| A booked worker checks in near the venue, without GPS, or outside the allowed time | A nearby check-in is normal, missing GPS is flagged, and a new check-in outside the time window is rejected. | [Check-in tests](../../tests/checkin-scoring.test.ts)                                                             |
| A supervisor corrects a no-show after completion                                   | The roster and score reflect the correction when made within 48 hours of event end.                          | [Scoring tests](../../tests/checkin-scoring.test.ts)                                                              |

Implementation starts in [claims](../../src/server/services/claims.ts),
[check-in](../../src/server/services/checkin.ts), [scoring](../../src/server/services/scoring.ts), and
[Inngest handlers](../../src/server/inngest/handlers.ts). See the
[original lifecycle rules](../../VILAMBU_SPEC.md#73-reconfirmation-inngest) and the
[deployment guide](../DEPLOY.md) for verifying live integrations.
