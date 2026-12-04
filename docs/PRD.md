# Vilambu product requirements

## Problem and goal

Kerala caterers often need 20–60 part-time staff for a wedding or event. Calling workers one at a
time takes coordination, and a verbal yes can turn into an empty spot on event day. Vilambu gives
each event one link that the caterer can share with existing WhatsApp groups and one live roster
that shows where the crew stands.

A successful first release lets a caterer publish an event from a phone, fill roles through the
link, replace workers who drop out, and see who has arrived when the shift starts.

## Users

| User          | What they need                                                                                       |
| ------------- | ---------------------------------------------------------------------------------------------------- |
| Caterer owner | Publish events, set headcounts and pay, share links, manage supervisors and the catering plan        |
| Supervisor    | See the live roster, fill last-minute gaps, contact workers, review check-ins, and export attendance |
| Worker        | See the shift details, claim a spot, confirm or cancel, check in, and view their reliability history |
| Vilambu admin | Extend trials and record manual payments from caterers                                               |

One person may be both a worker and a member of a catering business.

## Core journey

1. The owner adds the venue, reporting and end times, drop-off arrangements, roles, headcount, and
   pay. Vilambu produces a single event link and a share message in Malayalam or English.
2. A worker opens the link in a phone browser and reads the details before booking. Phone OTP
   sign-in and first-time worker onboarding lead back to the original shift. The worker gets a spot
   or joins that role's waitlist.
3. Before the event, booked workers are asked to reconfirm. Cancellations and unconfirmed spots
   can move to the next eligible person on the waitlist. The supervisor can send WhatsApp reminders.
4. At the event, workers check in near the venue. The supervisor reviews flagged arrivals, handles
   walk-ins, and can correct attendance. Workers build a reliability score as shifts are counted.
5. The caterer exports attendance for their records. The caterer handles staff wages directly.

## First-release scope

| Area             | Included                                                                                                                                            |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Booking          | Mobile web, Malayalam by default, English toggle, phone OTP, onboarding, public shift link, priority window, booking and waitlist                   |
| Event operations | Event creation, editing, pause/resume and cancellation, live roster, reminder jobs, manual WhatsApp sharing, location-based check-in and CSV export |
| Worker account   | Upcoming and past shifts, reminders, reliability score, consent and account deletion                                                                |
| Caterer account  | Owner/supervisor permissions, 14-day trial, manual UPI billing and admin payment recording                                                          |

Native apps, WhatsApp Business API automation, payroll, chat, a district-wide staffing marketplace,
and analytics dashboards are outside the first-release scope. Workers use Vilambu for free.
Caterers pay for the service after the trial. Plan prices are configurable.

## Release acceptance

- A caterer can share an event from a phone, and a first-time worker can complete booking from that
  link in either language.
- Concurrent bookings respect capacity and one claim per worker per event. The waitlist and
  reconfirmation rules produce a consistent roster through cancellations and job retries.
- Supervisors can tell who is still expected, who has arrived, and who needs review. Private roster
  information stays within the catering business.
- An owner can find pricing and manual UPI instructions. An admin can activate a plan after payment,
  and an expired plan blocks new events while existing shifts keep working.

## Pilot measures

These are proposed measures for a pilot. A baseline and targets still need to be agreed with the
product owner. Pilot measurement can start with manual records.

| Measure                  | Definition                                                                    |
| ------------------------ | ----------------------------------------------------------------------------- |
| Crew fill at report time | Filled slots at report time divided by requested slots, per role              |
| Reconfirmation rate      | Workers who confirmed again divided by workers asked to reconfirm             |
| No-show rate             | No-shows divided by expected arrivals after final roster corrections          |
| First-event activation   | Trial caterers who share their first event link divided by new trial caterers |

See the [feature specs](specs/README.md) for rules and checks, and the
[original MVP build spec](../VILAMBU_SPEC.md) for the full initial scope and build sequence.
