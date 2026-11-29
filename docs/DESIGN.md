# Vilambu — Design notes

**Direction:** "rice paper and banana leaf". A warm off-white page, deep banana-leaf green for
brand and primary actions, turmeric yellow for the few things that deserve a highlight (early access,
high scores, the trial nudge). It should feel like a calm tool made for Kerala caterers, not a generic
SaaS template, and it has to read well in bright sun at a wedding venue on a ₹8,000 Android phone.

## Principles

1. **Phone first, 360 px.** Worker screens use a single `max-w-lg` column. Caterer and admin
   screens use `max-w-6xl` and turn into grids/tables at `sm`/`lg`.
2. **Big targets.** Buttons are at least 44 px (`default`), 52 px for primary mobile actions (`lg`),
   56 px for the screen's one key action (`xl`: I'm in, Yes I'm coming, I've arrived). Inputs are 48 px
   and 16 px text (no iOS zoom). Labels can wrap: button heights are minimums because Malayalam runs long.
   Icon buttons in lists (roster approve/reject/remind/call/⋮) are `size="icon"` (44 px), never `icon-sm`
   on touch screens. Text links that stand alone (back, Open in Maps, footer) get `min-h-11`.
3. **High contrast.** Every text/background pair in the tokens is ≥ 6:1 (WCAG AA with margin for
   glare). Inputs have a visible border (`--input`), not just a tint.
4. **Status is never colour alone.** `StatusChip` always shows icon + label; "needs attention" states
   also use a dashed border.
5. **Don't disable a submit button to signal "not valid yet".** A faded button gives no reason and drops
   below 3:1. Keep it enabled and show what's missing on submit (see onboarding). Information
   never goes inside a disabled control; use a tinted notice instead (priority window "Opens for everyone at …").
6. **Malayalam needs room.** `:lang(ml)` raises body line-height to 1.7 and headings to 1.45.
   Avoid letter-spacing and uppercase on text that may be Malayalam.
7. **Server components by default.** The shift page ships only a small client island (the claim
   button, the language toggle and toasts). `ClientMessages` sends only the message namespaces a section's
   client components use (shift page HTML went from ~112 KB to ~46 KB).

8. **Fits every screen** (see `docs/RESPONSIVE_REVIEW.md`). Use `px-gutter`/`bleed-gutter` for page gutters
   (they clear the notch in landscape). Always give a grid a column template (`grid-cols-1`,
   `minmax(0,…)`). Bottom action bars are `sticky` inside the page, never `fixed`. The header is
   sticky only on screens ≥ 30em tall, and in-page bars that stick under it use `.sticky-below-header`.
   Chips wrap rather than widen a row. Names are never truncated. Motion respects
   `prefers-reduced-motion`.

## Tokens (`src/app/globals.css`)

| Token                    | Value (oklch)       | Use                                     |
| ------------------------ | ------------------- | --------------------------------------- |
| `--paper` / `background` | 0.982 0.009 88      | Page                                    |
| `--foreground`           | 0.235 0.025 155     | Text (15.7:1 on paper)                  |
| `--leaf` / `primary`     | 0.47 0.12 150       | Primary buttons, links, meters          |
| `--leaf-deep`            | 0.36 0.08 152       | Brand bands (`.bg-leaf-veins`), hover   |
| `--leaf-soft`            | 0.945 0.035 140     | Secondary surfaces, icon wells          |
| `--turmeric`             | 0.8 0.15 80         | Highlights (with `--turmeric-ink` text) |
| `--muted-foreground`     | 0.47 0.025 110      | Secondary text (6.4:1)                  |
| `--destructive`          | 0.53 0.19 29        | Destructive actions                     |
| radius                   | 14 px (cards 18–24) |                                         |

**Status tones** (text on soft background, all ≥ 6:1):

| State                                    | Tone         | Icon                            |
| ---------------------------------------- | ------------ | ------------------------------- |
| Confirmed                                | `ok`         | CircleCheck                     |
| Coming (reconfirmed)                     | `ok` solid   | CheckCheck                      |
| Waitlist                                 | `wait`       | Hourglass                       |
| Needs reply (reconfirm)                  | `attn` ---   | BellRing                        |
| Check location (flagged)                 | `attn` ---   | ShieldAlert                     |
| Not here yet (roster, after report time) | `attn` ---   | MapPinOff                       |
| Arrived (checked in)                     | `info`       | MapPinCheck                     |
| No-show                                  | `bad`        | UserX                           |
| Released / Cancelled                     | `gone`       | Undo2/CircleX                   |
| Event open/paused/done                   | ok/wait/gone | Radio/PauseCircle/Flag          |
| Plan trial/active/expired                | wait/ok/bad  | Sprout/BadgeCheck/TriangleAlert |

## Type

Self-hosted through `@fontsource-variable/*` (no Google Fonts at runtime):

- **Anek Malayalam** (`font-display`): headings, numbers in tiles. Designed for Malayalam, with a matching Latin.
- **Figtree** for Latin body text, **Noto Sans Malayalam** for Malayalam body text (the browser falls back
  per glyph; unicode-range subsets mean a page only downloads what it renders).

## Brand

`public/brand/vilambu-mark.svg`: a banana leaf cut straight at the wide end, as it is served at a sadya,
with rice and a turmeric curry on it, on a deep-green rounded tile. `LogoMark` / `Logo` in
`src/components/brand/logo.tsx`. PWA icons, the maskable icon, the apple-touch icon, `icon.svg` and
`favicon.ico` come from `npm run icons` (`scripts/generate-icons.mjs`, sharp).

## Signature patterns

- **Shift ticket** (`/s/[code]`): a green band with a leaf-vein texture (caterer, title, date tile,
  report → end time), a perforated edge, then venue, drop-off (always shown, with a warning when there is
  none) and dress code. Roles are cards with the pay printed large, a fill meter, "x spots left" and one
  full-width CTA.
  The roles header ("Pick your role · ₹600–750 ⌄") is `sticky bottom-3` inside the ticket wrapper:
  on short screens it floats at the bottom until the roles scroll in, then rests as the section title.
  It needs no JS. If the viewer already has a claim, the banner tone and copy follow the claim chip
  (`BOOKED_TONE`): a waitlist is never green, and released, cancelled or no-show claims never say "your spot".
- **To-do card** (`/me`): at most two cards above everything else, one for a reconfirm reply (attention)
  and one for "At the venue?" while check-in is open (info). Each card links to the claim.
- **Date tile**: a calendar-style weekday, day and month block in IST, used across lists.
- **Live roster**: a stat strip (filled, reconfirmed, arrived, waitlist, needs you), then role cards
  grouped needs attention → arrived → coming → confirmed → waitlist → dropped (collapsed). Each person has
  one inline quick action (WhatsApp remind, approve/reject, or Call) and a ⋮ sheet with the rest.
  **Once report time passes**, held but unchecked-in people move to a "Not here yet" group (second,
  attention tone, `NOT_ARRIVED` chip, inline Call) and the "Reconfirmed" tile becomes "Not here yet".
  This is display only (`groupOf(c, started)` in `roster-view.tsx`).
- **Bottom sheets** for share, add by phone, person actions and record payment. They are thumb-reachable,
  and on desktop they are centred to `max-w-xl`.

## Components

`src/components/`: `brand/logo`, `shell/{site-shell,nav-tabs,account-link}`, `page-header`
(`PageHeader`, `SectionTitle`), `status-chip`, `score-badge`, `date-tile`, `fill-meter`, `info-row`,
`empty-state`, `action-button` (pending state, confirm dialog, toasts), `copy-button` (with a clipboard
fallback for old WebViews), `locale-switcher`, `skeletons`, `error-view`, `client-messages`,
`auth/{phone-login,otp-providers}`. UI primitives in `ui/` (restyled shadcn): button (variants
`whatsapp`, `turmeric`, `danger`), input/textarea/native-select, card, sheet, alert-dialog, switch,
checkbox, label, skeleton, sonner.

Dark theme: not designed yet. The tokens are set up for it (`.dark` variant), but only light ships.
