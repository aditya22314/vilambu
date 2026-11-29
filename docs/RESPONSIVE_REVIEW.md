# Vilambu: responsiveness review (agent 5)

Date: 2026-11-29. Scope: every route and key state, at every width and in every input mode
and condition in the brief. Business logic is unchanged.

## Method

An automated audit runs in headless Chrome against a production build (`next start`):

- **48 states × 2 locales × 16 viewport modes = 1,696 cases.**
- The states include the seed, the design reviewer's `states.ts` and the UX reviewer's
  60-person live roster.
- A new **long-text stress event** (`stress.ts`) adds a 90-character Malayalam title, a long
  venue, a long dress code and drop note, pay of ₹12,500, 3 roles and a worker named
  "ഉണ്ണികൃഷ്ണൻ ശ്രീധരൻ നമ്പ്യാർ കിഴക്കേവീട്ടിൽ".
- Dialogs and sheets are opened by the script: share, add by phone, person actions, delete
  account, cancel and decline a spot, cancel an event, record payment, and "More options".

**Viewport modes:** 320×640 · 360×800 · 390×844 · 412×915 · 768×1024 (portrait tablet) ·
1024×768 · 1280×800 · 1536×864 · 360×640 (short) · 800×360 (landscape) · 200 % zoom (1280×800 →
640×400 CSS px) · large system font (root 130 % at 360) · iPhone notch portrait (safe-area insets
47/34 via CDP `Emulation.setSafeAreaInsetsOverride`) · notch landscape (47/47/21) ·
`prefers-reduced-motion: reduce` · soft keyboard open (360×440).

**Checks per case** (`/home/claude/review/responsive/tools/inspect.js`):

- **Horizontal overflow:** document scroll width, plus the outermost offending elements, ignoring
  intentional scrollers.
- **Text:** clipped text (ellipsis, clamp, overflow hidden), text spilling out of buttons and
  chips, and overlapping text boxes (in flow; clamped to clip rects).
- **Tap targets:** below 44 px. Inline links in text are exempt; for checkboxes and radios the
  label counts.
- **Covered targets:** each target is scrolled to three positions and tested with
  `elementFromPoint`. A target is reported only if it can never be uncovered.
- **Stuck sticky bars:** checked for being hidden under another layer.
- **Soft keyboard:** each field is focused at 440 px height and checked for being covered.
- **Modals and sheets:** must fit the viewport, or scroll.
- **Safe area:** content under the notch or home indicator.
- **Images and maps:** sizing and dimensions.
- **Inputs:** font size below 16 px (iOS zoom on focus).
- **Motion:** infinite or transform animations left running under reduced motion.

The "before" numbers come from the UX-review commit (`91341fd`, built in a separate worktree on
:3007). The "after" numbers come from this branch on :3006, with the same DB and the same script.

- Tools: `/home/claude/review/responsive/tools/`
  - `audit.mjs` and `inspect.js`: the audit
  - `states.mjs`: the matrix
  - `snap.mjs` and `pairs.sh`: screenshots
  - `perf.mjs`: low-end Android emulation
  - `stress.ts`: the long-text stress event
  - `fonts-en.mjs`
- Results: `review/responsive/{before,after}/results.json` and `summary.txt`. Each folder also has
  `shots/`, the full screenshots of every failing case.
- Before/after pairs for eyeballing: `review/responsive/{before,after}/pairs/*.png` (15 pairs).

## Result

| Viewport                 | before: cases failing\* | after   |
| ------------------------ | ----------------------- | ------- |
| 320                      | 19 / 106                | 0 / 106 |
| 360                      | 17 / 106                | 0 / 106 |
| 390                      | 16 / 106                | 0 / 106 |
| 412                      | 16 / 106                | 0 / 106 |
| 768 · 1024 · 1280 · 1536 | 0 / 424 (see 7, 11)     | 0 / 424 |
| 360×640                  | 17 / 106                | 0 / 106 |
| 800×360 landscape        | 0 / 106 (see 9)         | 0 / 106 |
| 200 % zoom               | 0 / 106 (see 9)         | 0 / 106 |
| large font 130 %         | 91 / 106                | 0 / 106 |
| notch portrait           | 16 / 106                | 0 / 106 |
| notch landscape          | (safe area, see 10)     | 0 / 106 |
| reduced motion           | 17 / 106                | 0 / 106 |
| keyboard open            | 17 / 106                | 0 / 106 |

\*A case fails on horizontal overflow, a covered target, a hidden sticky bar, a field hidden by
the keyboard, overlapping or spilling text, or a dialog that doesn't fit.

| Check (all cases)                 | before | after                                                                |
| --------------------------------- | -----: | -------------------------------------------------------------------- |
| Cases with horizontal overflow    |     88 | **0**                                                                |
| Overflowing elements              |    232 | **0**                                                                |
| Sticky bar hidden when stuck      |     54 | **0**                                                                |
| Targets covered by a fixed bar    |    151 | **0**                                                                |
| Fields under the bottom bar (kbd) |      4 | **0**                                                                |
| Overlapping text                  |     29 | **0**                                                                |
| Text spilling out of its box      |     19 | **0**                                                                |
| Dialogs not fitting               |      6 | **0**                                                                |
| Tap targets < 44 px               |    587 | 59 (all the Leaflet drag marker, see "Left as is")                   |
| Safe-area hits                    |    488 | 49 (a back link's −4 px optical margin; sticky rows checked in flow) |
| Motion under reduce               |    145 | 8 (the form spinner, kept on purpose, slowed to 1.5 s)               |
| Clipped text                      |  1,549 | 428 (deliberate 2-line clamps on titles and venues; secondary lines) |

## Issues found and fixed

1. **The caterer dashboard scrolled sideways on every phone width** (+309 to +576 px with a long
   event title or venue; +25 px at 320 even with the seed). `ul.grid` had no column template, so
   the implicit `auto` column grew to the cards' min-content.
   The same bug was in `/c/settings` (billing card +3 px at 360 in Malayalam, +43 px at 320), in
   the alert dialog (`grid` → wider than the screen at large font), and in the signup, landing,
   share-sheet, roster and team grids.
   **Fix:** explicit `grid-cols-1`, and `minmax(0,…)` for the fr templates.
   _Pair:_ `c-dashboard-ml-360`, `c-settings-expired-ml-360`.
2. **The roster search and filter bar was hidden under the app header.** It was `sticky top-0` and
   the header is sticky too, so once you scrolled a 60-person roster the search disappeared.
   **Fix:** a new `.sticky-below-header` sits under the 113 px header. It only sticks on screens
   ≥ 700 px tall, so header plus bar stay under ~30 % of the height.
   _Pair:_ `c-roster-big-ml-360`.
3. **The roster truncated worker names** ("Fathima A…") at 390–1024 px. Two such rows can't be
   told apart. **Fix:** names wrap, and the score badge drops below them when needed. Status chips
   now wrap inside the pill instead of forcing the row wider. _Pair:_ `c-roster-big-en-390`.
4. **Fixed bottom bars covered content for good.** The event form's "Create event" bar covered the
   footer's Privacy and Terms links. The dashboard's floating "New event" button covered Terms.
   **Fix:** both are now `sticky` inside the page, so they float while scrolling and rest at the
   end of the content. The event form also sets `scroll-padding-bottom`, so a focused field or a
   scrolled-to error is never under the bar (keyboard check: 4 → 0). _Pair:_ `c-new-errors-en-360`.
5. **Large system font (130 %): 91 of 106 screens scrolled sideways.**
   - **Header:** the logo, the language button and the account button didn't fit. Below 17 rem
     (a container query) the header now shows the logo mark only, and the right-hand group never
     shrinks.
   - **Also fixed:** the score tiles on `/me` (labels cut off; they become label · value rows),
     the sticky "Pick your role" bar with a long pay range (it wraps instead of breaking a word
     every two letters), the role price overlapping "per head", the plan price breaking into
     three lines next to the "Expired" chip, and long Malayalam headings on the landing page.
   - **Global rule:** `body { overflow-wrap: break-word }`, plus `anywhere` on buttons and
     labels.
   - _Pairs:_ `claim-confirmed-en-font130`, `me-ml-font130`, `shift-long-ml-font130`,
     `landing-ml-font130`.
6. **The delete, cancel and decline dialogs at large font** were wider than the screen and could be
   taller than a landscape phone. They now use explicit columns, `max-h: 100dvh − 1.5 rem` with
   their own scroll, and safe-area insets. _Pair:_ `me-delete-en-font130`.
7. **Admin on a portrait tablet (768) and at 1024 in Malayalam:** the 7-column table scrolled
   sideways, and the actions were off-screen at x = 1,134. The table now shows only at ≥ 1280.
   Tablets get the cards, two per row. Row buttons are 44 px everywhere (they were 36 px on
   tablet). _Pair:_ `admin-ml-768`.
8. **Share sheet.** The ml/en tabs were 40 px and "Copy link" was 36 px; both are now 44 px. The
   link is shown in full (it wraps) instead of "http://lo…" (deferred item 25 in DESIGN_REVIEW).
   _Pair:_ `c-share-ml-360`.
9. **Landscape phones and 200 % zoom:** the sticky header (64–113 px) took a third of a 360 px
   high screen. The header is now sticky only when the viewport is at least 480 px tall. Anchors
   (`#roles`, `#billing`) and focus scrolling clear it through `scroll-padding-top`, and the old
   hard-coded `scroll-mt-20/24/32` are gone. _Pair:_ `shift-full-ml-land800`.
10. **Safe areas.** The app sets `viewport-fit=cover`, but nothing used the side insets, so in
    landscape on a notched iPhone the page text sat under the notch (488 hits). New
    `px-gutter` and `bleed-gutter` utilities give `max(1rem, env(safe-area-inset-*))` padding to
    the header, main, footer, sub-nav, the not-found page, the form bar and the roster bar. The
    shift page's sticky roles bar and the alert dialog clear the home indicator.
    _Pair:_ `c-roster-live-en-notchLand`.
11. **Leaflet zoom buttons were 30 px**, now 44 px (deferred item 24). **Reduced motion was
    ignored** (sheets slid, "Happening now" pinged forever, skeletons pulsed). A global
    `prefers-reduced-motion` rule now stops them. Spinners keep turning, slower, because they are
    the only sign that a tap registered.

## Low-end Android performance

**Method:** `perf.mjs`. Settings: 360×800 at DPR 2, **CPU 4× slowdown, DevTools "Slow 3G"
(2,000 ms RTT, 400 kbps)**, cold cache, Malayalam, median of 5 runs.

**Metrics:**

- **FCP and LCP** come from PerformanceObserver.
- **Hydrated** is the first moment a `<button>` carries React props, so a tap does something.
  This is the honest interactivity number; long-task TTI under-reads on this network.
- **Sizes** are bytes transferred (gzip).

| Page               | FCP s         | LCP s         | Hydrated s  | JS KB         | CSS KB | HTML KB | Fonts KB  |
| ------------------ | ------------- | ------------- | ----------- | ------------- | ------ | ------- | --------- |
| shift (logged out) | 5.4 → **2.5** | 5.9 → **3.7** | 12.9 → 14.0 | 182 → 183     | 14 → 0 | 22 → 67 | 225 → 225 |
| shift (worker)     | 5.4 → **2.4** | 5.8 → **2.9** | 12.9 → 13.9 | 182 → 183     | 14 → 0 | 20 → 63 | 225 → 225 |
| /me                | 5.4 → **2.4** | 5.8 → **3.5** | 13.3 → 14.4 | 205 → 206     | 14 → 0 | 23 → 67 | 222 → 222 |
| /me/claims/[id]    | 5.4 → **2.4** | 5.8 → **2.9** | 13.3 → 14.3 | 199           | 14 → 0 | 20 → 63 | 222       |
| /login             | 5.5 → **2.4** | 5.5 → **2.5** | 11.6 → 13.3 | 184 → 185     | 14 → 0 | 14 → 58 | 212       |
| /c/events/new      | 5.3 → **2.5** | 5.7 → **3.6** | 13.6 → 14.5 | 252 → **211** | 17 → 0 | 22 → 71 | 222       |
| /c/events/[id]     | 5.4 → **2.4** | 5.9 → **3.7** | 13.5 → 14.7 | 227 → 228     | 14 → 0 | 31 → 75 | 222       |

**What changed, and the trade-off**

- **`experimental.inlineCss`** inlines the 14 KB (gzip) Tailwind CSS into the HTML. It removes
  one render-blocking round trip, so **first paint is about 3 s earlier and LCP 2–3 s earlier**
  on every page. A server opening a WhatsApp link sees the shift (time, pay, drop-off) at
  ~2.5 s instead of ~5.5 s.
  - **Cost:** Next also embeds the CSS in the RSC payload, so the HTML grows by ~45 KB and
    hydration is **~1 s later**: about 14 s on Slow 3G, which is bandwidth-bound either way.
  - **Mitigations:** logged-out "I'm in" is a plain link that works before hydration, and React
    replays taps made during hydration.
  - **On 4G** (150 ms RTT) the two effects roughly cancel out.
  - **To revert:** delete the flag in `next.config.ts`.
- **Leaflet loads only when the map is within 300 px of the screen** (IntersectionObserver).
  Before, the 42 KB chunk and its long task ran on every event form at mount, and the UX flow
  ("Paste from Google Maps") usually doesn't need the map. `/c/events/new` drops **252 → 211 KB
  JS** on load; long-task TTI drops 17.0 → 14.7 s.
- **English pages no longer download Noto Sans Malayalam:** fonts **225 → 137 KB**
  (`fonts-en.mjs`). The only Malayalam body text on them was the "മലയാളം" language button. It
  now uses the display face, whose Malayalam subset is already loaded for the logo.
- **Images:** the only `<img>` is the Leaflet tile layer; no oversized images were found.
  Worker pages ship no Leaflet, no form library and no Radix dialog code apart from `/me` (the
  delete dialog).

**Not done (recommendations; each changes design or architecture):**

- **Fonts are now the largest download on worker pages** (222 KB, more than the JS). They
  compete with the JS for bandwidth, which is what keeps hydration near 13–14 s on Slow 3G.
  Options:
  - Drop Anek's Latin subset and let Latin headings use Figtree (−40 KB).
  - Use a single Malayalam family for body and headings (−66 or −89 KB).
  - Both are visual decisions for the owner or designer.
- **Sonner (10 KB) and intl-messageformat (13 KB)** ship on the shift page for one client
  island. Rendering the claim-button strings on the server and lazy-loading the toaster would
  save ~20 KB.

## Left as is

- **The Leaflet drag marker** is 32×42 px. Tapping anywhere on the map also moves the pin, and
  there are "Use my current location" and manual coordinates.
- **Deliberate clamps:** event titles and venues are clamped to 2 lines in lists (the full text is
  one tap away), and the caterer name on `/me` rows is truncated (secondary).
- **The `/c` sub-nav tabs** scroll sideways at 130 % font (an overflow-x scroller, by design).
- **The roster tools bar is static on screens under 700 px tall** (see 2).

## Notes for later agents

- **Gutters:** use `px-gutter` and `bleed-gutter`, not `px-4` and `-mx-4`, on full-width chrome
  and columns.
- **Grids:** always give a column template (`grid-cols-1`, `minmax(0,…)` in arbitrary templates).
- **Bottom bars** should be `sticky` inside the page, not `fixed`.
- **The sticky-below-header bar** uses `.sticky-below-header`.
- **Audit:** rerun with
  `PORT=<port> node /home/claude/review/responsive/tools/audit.mjs <out> [stateRe] [vpRe] _ 5`
  against `next start`. It needs the review states (`review/tools/states.ts`, `ux/tools/scen.ts
big`, `responsive/tools/stress.ts`). Time-dependent states (pending reconfirm, live event) go
  stale after a few hours.
