# Vilambu feature specs

Start with the [PRD](../PRD.md) for user goals and release scope. These feature specs describe
current behavior and give agents acceptance criteria to use when changing it.

| Spec                                                    | Covers                                                                         | Starting point                      |
| ------------------------------------------------------- | ------------------------------------------------------------------------------ | ----------------------------------- |
| [Event setup and booking](EVENTS_AND_BOOKING.md)        | Event publishing, WhatsApp sharing, claim eligibility, capacity, and waitlists | `/c/events/new`, `/s/[code]`        |
| [Shift lifecycle and attendance](SHIFT_LIFECYCLE.md)    | Reconfirmation, promotion, arrival, roster, and reliability                    | `/me/claims/[id]`, `/c/events/[id]` |
| [Accounts, roles, and billing](ACCOUNTS_AND_BILLING.md) | Phone login, onboarding, permissions, privacy, trials, and manual payments     | `/login`, `/c/settings`, `/admin`   |

The [original MVP build spec](../../VILAMBU_SPEC.md) records initial decisions and detailed rules.
The feature specs reflect the current implementation where it has evolved. If the docs and
implementation disagree, check the tests and [handover history](../AGENT_LOG.md), and surface
unresolved product decisions. Preserve verified existing behavior unless the task changes it.

When adding a spec, include the actors and entry points, expected behavior and boundary cases,
acceptance checks, and relevant code and tests. Link it here and from the PRD if scope changes.
