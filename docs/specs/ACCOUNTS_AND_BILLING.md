# Accounts, roles, and billing

Vilambu uses a phone number as the sign-in identity. The same person can work shifts and belong to
one or more catering teams.

## Identity and permissions

- Phone OTP sign-in creates an app session. Before claiming a shift, new workers supply a name and
  area and confirm they are at least 18 and consent to the privacy notice. The local dev OTP bypass
  is available only outside production.
- Owners manage events, team membership, business settings, and billing for their catering team.
  Supervisors manage that team's rosters, including attendance, CSV export, and pause/resume of
  booking. Workers manage their own claims. Admin access uses the configured phone allowlist.
- On account deletion, revoke sessions, remove profile and subscriptions, anonymize identity, clear
  stored check-in coordinates, and cancel future claims. Attendance records remain for the caterer.
  A sole owner must resolve ownership before deleting their account.

## Trial and payment

- A new caterer gets a 14-day trial. When neither paid access nor the trial remains active, the
  caterer cannot create new events. Existing shift links and operations continue.
- The owner can open a UPI link or QR code and share payment confirmation. The Vilambu admin records
  the payment manually and the plan stays active through its paid-through date. The admin can also
  extend a trial. Caterers handle worker wages directly.

## Acceptance checks

| Scenario                                                              | Expected result                                                                                                             | Evidence                                                                                                               |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| A first-time worker signs in and returns to a shift                   | The worker is guided through profile and consent before booking.                                                            | [Claim tests](../../tests/claims.test.ts), [intent tests](../../tests/ux.test.ts), and a mobile onboarding walkthrough |
| A supervisor operates a roster or tries to change owner-only settings | Roster operations work for their own team. Owner-only actions and cross-team access are rejected on the server.             | [Ownership tests](../../tests/ownership.test.ts) and [action tests](../../tests/actions-authz.test.ts)                 |
| A worker deletes their account                                        | The user loses access, future spots are freed, and private data is removed or anonymized. A sole-owner deletion is refused. | [Account tests](../../tests/misc.test.ts) and [security tests](../../tests/security.test.ts)                           |
| A trial expires and an admin records payment                          | New event creation is blocked after expiry while existing events work, then restored through the paid period.               | [Billing tests](../../tests/events-billing.test.ts)                                                                    |

Implementation starts in [auth](../../src/server/auth/), [account](../../src/server/services/account.ts),
[team management](../../src/server/services/caterers.ts), and [billing](../../src/server/services/billing.ts).
See the [original billing and privacy rules](../../VILAMBU_SPEC.md#77-plans--billing).
