# Vilambu — Design review (agent 3)

Reviewer: design reviewer (did not make the design). Date: 2026-11-29.

**Method.** Seeded DB (`npm run db:seed`) plus a review-only script that adds a live event (started
30 min ago, with arrived / flagged / not-yet-arrived people), a tomorrow event with pending reconfirms,
a completed event, an expired caterer with no events, a brand-new worker and a user who still needs
onboarding. Headless Chrome screenshots at 360×800 (worker and caterer) and 1280×800 (caterer, admin and
landing), in `ml` and `en`. Full-page shots grow the viewport to the page height, so sticky bars sit in
place. `*-fold-*` shots are viewport-only: `shift-fold` is 360×640 (a phone with the browser bar
showing). An automated pass checked computed text contrast (real colours, blended through opacity
and alpha backgrounds) and measured every control's tap target.

- Before: `/home/claude/review/design/before/<screen>-<locale>-<width>.png` (86 files)
- After: `/home/claude/review/design/after/…` (same names)
- Contrast and tap-target audit: `review/design/audit-before.txt`, `audit-after.txt`
- Tools (outside the repo): `review/tools/{states.ts,shoot.mjs,audit.mjs}`

**Overall.** The design was already strong. It has a clear "rice paper and banana leaf" brand that reads
as local rather than template. The token contrast is real: the audit found no failing static text
pair. The type scale is consistent and the shift ticket is a signature pattern. The serious problems were
not about decoration. They were about **status honesty and the job of each screen**: a waitlisted
worker was shown a green "your spot" panel, and on a live event the supervisor's real question ("who
hasn't arrived?") showed up as calm green "Coming" rows. Everything below is ranked by how much it
hurts the task, not by how it looks.

Legend: ✅ fixed · ⏸ deferred.

## P0: misleads about status or blocks the core job

1. ✅ **A waitlisted worker sees a "booked" panel.** On `/s/[code]` the already-claimed banner was always
   the green success panel with "Your spot: Server". For a waitlist claim that reads as "I'm in", and a
   student may turn up. Cancelled, released and no-show claims got the same green panel and "Your spot"
   copy.
   _Before:_ `shift-waitlisted-en-360.png`. _After:_ the panel tone and text now follow the claim. Waitlist
   uses the wait tone, "You're on the waitlist (#2) · Server" and "you move up automatically". A pending
   reconfirm uses the attention tone, a "Confirm by 3:19 PM" chip and "Are you still coming?".
   Released, cancelled and no-show claims use their own tone and sentence (`BOOKED_TONE` in the page).
   The read model `getShiftPage` now returns `myClaim.waitlistPosition` (read-only).
2. ✅ **The live roster hides who is missing.** After report time, people who are confirmed but have not
   checked in were still listed as green "Coming" or "Confirmed", and the stat strip had no
   "missing" count. At the venue this is the supervisor's main question (Spec §1: "Supervisor sees who's
   missing").
   _Before:_ `c-roster-live-en-1280.png`, `c-roster-fold-*`. _After:_ once `now ≥ reportAt` they move into a
   **"Not here yet"** group (attention tone, shown second, after "Needs attention"). They get a new
   `NOT_ARRIVED` chip (MapPinOff icon plus label) and a one-tap **Call** button. The "Reconfirmed" stat
   tile becomes "Not here yet" (dashed attention tone when > 0). This is display grouping only; no
   statuses change.

## P1: wrong hierarchy, broken layout, failing a11y on a key path

3. ✅ **The shift page's primary action is below the fold.** The ticket fills the whole first screen.
   At 360×640 (a typical phone with the browser bar showing) not one role or "I'm in" button is visible,
   and nothing says there is more below.
   _Before:_ `shift-fold-ml-360.png`. _After:_ the "Pick your role · ₹600–750 ⌄" header is
   `position: sticky; bottom` inside the ticket wrapper. It floats at the bottom of the screen until
   the roles scroll in, then settles in place as the section title. It needs no JS and is a link to
   `#roles`.
4. ✅ **`/me` buries the one urgent thing.** A pending "still coming?" reply sat about 750 px down, under
   the profile card and the reminders prompt. _After:_ a **to-do card** at the top: "<event> — still
   coming? Reply by …" with "Reply now", or "At <venue>?" with "I've arrived" while check-in is
   open (at most two cards). The order is now to-do, profile and score, upcoming, reminders prompt, past,
   account. _Before/after:_ `me-ml-360.png`.
5. ✅ **The worker's own name was truncated** in the `/me` greeting ("നമസ്കാരം, Arju…"). It now wraps.
6. ✅ **The landing hero CTAs collided with the phone mock at 1280.** The WhatsApp button was cut under
   the mock (`landing-ml-1280.png`). The buttons now wrap.
7. ✅ **Onboarding's submit button was disabled until valid.** It showed a faded green button with
   white text at **2.74:1** and gave no reason. Workers didn't know what was missing. _After:_ the button
   is always enabled. On submit it shows "Pick your area" and "Tick both boxes to continue", with a
   dashed error border around the checkboxes (`onboarding-errors-*`).
8. ✅ **Priority-window CTA contrast was 3.24:1.** The information "Opens for everyone at 1:44 PM" was
   inside a disabled (opacity 0.5) button. It is now a dashed wait-tone notice at full contrast
   (`shift-priority-*`).
9. ✅ **Roster row actions were 36 px** (approve, reject, WhatsApp remind, ⋮). These are the actions a
   supervisor uses one-handed outdoors. They are now 44 px. Group headers are now headings instead of
   disabled buttons. Only "Dropped & no-shows" is a toggle, at 44 px.
10. ✅ **Dashboard past-events row unreadable on mobile.** In Malayalam the title was squeezed to "Ona…" by
    the date column and the chip (`c-dashboard-ml-360.png`). On mobile it is now a two-line title with
    "date · 4/5" underneath. Desktop is unchanged.
11. ✅ **Event titles truncated in `/me` lists.** The title is the identity of a shift ("Nikah reception
    — Sham…"). It is now `line-clamp-2`.

## P2: polish

12. ✅ "Shift has started" used the red destructive alert. It is not an error, so it now uses the neutral
    tone with a Flag icon. Paused uses the wait tone and cancelled keeps red.
13. ✅ Small targets: the back link, "Open in Maps" and the footer links were 20–36 px tall. All are now
    ≥ 44 px. Admin row buttons are 44 px on mobile.
14. ✅ Time ranges broke mid-range ("12:49 PM–5:19 / PM") in the roster header and event cards. They are
    now `nowrap`.
15. ✅ The expired caterer's empty state said "Create an event…", which they can't do. It now says "Renew
    your plan to create new events."
16. ✅ The landing failed the 10-second test on price: ₹499 appeared only far down the page. The hero note
    now reads "14 days free, then ₹499/month. No card. No app to install." The contact number is
    formatted ("99999 99999" instead of "+919999999999").
17. ✅ The dashboard did not mark an event that is happening now. The card now shows a pulsing
    "Happening now" line and a ring.
18. ✅ The roster action bar's "Shift page · CODE" was a ghost link that wrapped awkwardly. It is now an
    outline button like its siblings, with the code on a second line.
19. ✅ The mobile FAB covered the last past-event row. The page gets bottom padding when the FAB shows.
20. ✅ The Malayalam plan card read "മാസം ₹499", which wrapped to "മാസം" over "₹499". It is now
    "₹499 / മാസം", matching the landing.
21. ⏸ Titles break before the em dash ("Wedding sadya / — Anjali & Vivek") because `text-wrap: balance` is
    applied to user-entered titles. A non-breaking-space helper would fix it everywhere; left for now.
22. ⏸ The claim page for a pending reconfirm shows a status card holding only the chip, right above
    the "Are you still coming?" card. This is redundant but harmless.
23. ⏸ English times use the `en-IN` "10:30 am" while Malayalam shows "10:30 AM". This is consistent within
    each locale.
24. ⏸ Leaflet zoom controls are 30 px (third-party). The pin picker also has "Use my current location"
    and manual lat/lng at 44 px+.
25. ⏸ Share sheet: in Malayalam the link field truncates to "http://lo…" next to the wide "Copy link"
    button. The link is still copyable.
26. ⏸ Disabled buttons in general use `opacity: .5`, which is WCAG-exempt but weak outdoors. The two places
    where it carried information (7 and 8) are fixed.
27. ⏸ The desktop landing hero stacks its two CTAs at 1280 because the column is too narrow for both.
    This is intentional and better than the overlap, but a wider text column would let them sit side by
    side.

## What is good (keep)

- The token contrast holds in practice: after the fixes the audit finds **0 failing text pairs** across 16
  pages × 2 locales. Before, the only failures were the four disabled-state cases fixed in 7 and 8.
- Status chips always carry an icon and a label; attention states also use a dashed border.
- Malayalam line-height (1.7 body, 1.45 headings) holds up. There is no clipping of vowel signs
  anywhere, and the mixed Malayalam and Latin baseline in Anek and Figtree is clean.
- The shift ticket, date tiles and live roster feel made for this domain.
