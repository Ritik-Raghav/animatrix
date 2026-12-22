# Animatrix design system: Blue Pencil

Approved 2026-12-15. This file is the source of truth for how Animatrix looks, moves and reads. The tokens live in `apps/web/src/styles/tokens.css`; components read only those tokens. If a rule here and the code disagree, the code is wrong.

---

## 1. Brand identity

**Animatrix** turns any topic into a finished animated video, with the creator approving every step that matters.

**The idea.** Animators rough out a shot in non-photo blue pencil, mark the key poses in red, then clean up the drawing. Animatrix works the same way: drafts are rough, approvals make them clean, and the finished frame is the only full-colour thing on screen.

| Element         | Meaning                                                                                                              |
| --------------- | -------------------------------------------------------------------------------------------------------------------- |
| **Graphite**    | The neutral working surface. Grading suites keep surroundings neutral so they don't bias colour judgement; so do we. |
| **Blue pencil** | Anything rough, selected, in progress or focused: the draft, the playhead, the current selection, keyboard focus.    |
| **Key red**     | Keys and markers on a timeline, and errors or destructive actions. Never decorative.                                 |
| **The frame**   | The video itself. Always shown on the neutral stage at its true aspect ratio.                                        |

**Logo.** The **Ease** mark and the lowercase **animatrix** wordmark (chosen 2026-12-15). Full rules in section 1a.

**Voice.** Plain, specific, sentence case. Say what happens ("Generate scene", then "Scene generated"). Errors say what went wrong and how to fix it, without apologising. Use the subject's own words: scene, cue, key, take, rough, clean, lock.

## 1a. Logo

**The mark: Ease.** The ease-in-out curve every animator shapes in a graph editor. A motion starts rough (the blue point) and lands on a key (the red diamond). It stands for timing, which is what Animatrix gets right.

**The wordmark.** "animatrix" in Instrument Sans, weight 600, width 88, tracking −0.015em, with kerning, converted to outlines. The dot of the last "i" is a red key, echoing the mark. Always lowercase.

**Construction.** Drawn on a 32-unit grid, optically centred:

| Part        | Geometry                                                       |
| ----------- | -------------------------------------------------------------- |
| Curve       | `M3.9 23.6 C13.9 23.6 16.9 9.6 26.9 9.6`, stroke 3, round caps |
| Start point | circle at (3.9, 23.6), radius 2.4, blue                        |
| Key         | 5.2-unit square rotated 45° at (26.9, 9.6), red                |

One design at every size. The Bezier-handle variant is for illustrations only, never the logo.

**Files.** Masters are generated, never hand-edited: `brand/build.py` writes the SVGs and the in-app wordmark outlines; `brand/render.mjs` writes the PNGs, favicon set, web manifest and social image.

| File                                                      | Use                                                           |
| --------------------------------------------------------- | ------------------------------------------------------------- |
| `brand/svg/animatrix-lockup-{graphite,paper}.svg`         | The default logo: mark and wordmark side by side              |
| `brand/svg/animatrix-lockup-stacked-{graphite,paper}.svg` | Square spaces: splash screens, profile images                 |
| `brand/svg/animatrix-mark-{graphite,paper}.svg`           | The mark alone, when the name is already visible              |
| `brand/svg/animatrix-wordmark-{graphite,paper}.svg`       | The name alone, in running layouts                            |
| `…-black.svg`, `…-white.svg`                              | One colour: printing, stamps, watermarks, over photos         |
| `brand/svg/animatrix-app-icon*.svg`, `apps/web/public/`   | App icon, favicon (SVG, ICO), touch icon, PWA icons, `og.png` |

`graphite` versions go on dark backgrounds, `paper` versions on light ones.

**Lockup proportions.** The mark is 2.3× the wordmark's x-height and centres on the x-height; the gap is 0.28× the mark. In the app, use the `Lockup` component, which keeps these proportions. In the sidebar and the phone drawer the mark is 28 px and the wordmark 17.5 px tall.

**Clear space.** Keep at least the height of the wordmark's x-height clear on every side.

**Minimum sizes.** Mark: 16 px. Lockup: 72 px wide. Wordmark alone: 11 px tall.

**Don't:** recolour the curve or the key, swap blue and red, add glow, gradients, shadows or outlines, stretch or rotate it, put it on a busy image without the one-colour version, set the name in another typeface, capitalise it, or redraw it by hand.

## 2. Design principles

1. **The frame is the hero.** Chrome steps back; nothing competes with the video for colour or brightness.
2. **Every colour means something.** If a colour doesn't encode state, it is a neutral.
3. **Panels, not cards.** Structure comes from hairlines and alignment. Borders, fills and radius mark a separate object only when it really is one.
4. **Rough until approved.** Drafts look rough (blue, sketch-like); approved work looks clean. State is visible in form, not only in text.
5. **One bold moment per screen.** Everything else is quiet and disciplined.
6. **Fast and exact.** Motion confirms an action or shows what changed. It never delays the user.

## 3. Colour tokens

Dark ("Graphite") is the default; light ("Paper") is a full theme, not an inversion. The **stage** stays graphite in both themes so the frame is always judged against the same neutral surround.

| Token           | Dark      | Light     | Use                                                  |
| --------------- | --------- | --------- | ---------------------------------------------------- |
| `--bg`          | `#1D1E20` | `#F2F3F4` | App background                                       |
| `--panel`       | `#26272A` | `#FFFFFF` | Raised surfaces: composer, lists, menus              |
| `--panel-2`     | `#2E3033` | `#E9EBED` | Hover, pressed, inputs on panels                     |
| `--well`        | `#18191B` | `#E7E9EB` | Inset areas: timeline lanes, thumbnail mattes        |
| `--stage`       | `#18191B` | `#18191B` | Behind every video frame, both themes                |
| `--rule`        | `#34363A` | `#DCDFE2` | Hairlines                                            |
| `--rule-strong` | `#45474C` | `#C3C7CC` | Input borders, emphasised dividers                   |
| `--text`        | `#ECEDEE` | `#1B1C1E` | Primary text                                         |
| `--text-2`      | `#9A9CA1` | `#5B5F66` | Secondary text, placeholders                         |
| `--text-3`      | `#7A7D82` | `#80848A` | Disabled text only (exempt from contrast rules)      |
| `--blue`        | `#8FD2E8` | `#16698A` | Selection, focus, rough, in progress, primary action |
| `--on-blue`     | `#16191B` | `#FFFFFF` | Text on a blue fill                                  |
| `--red`         | `#F66A6E` | `#B42C35` | Keys, markers, errors, destructive                   |
| `--green`       | `#7CC79A` | `#22714A` | Done, published, healthy                             |
| `--amber`       | `#E6B85C` | `#7E570D` | Waiting, degraded                                    |
| `--blue-wash`   | blue 14%  | blue 12%  | Selected rows, rough fills                           |

**Contrast.** Every text token passes WCAG AA (4.5:1) on `--bg`, `--panel` and `--panel-2` in both themes, and blue, red, green and amber text pass on their own wash. Checked with a script on 2026-12-15; re-check whenever a token changes.

**Rules.**

- No gradients in the interface. Gradients belong to the artwork inside frames.
- No glows, no coloured shadows, no decorative blobs.
- Status colours (green, amber, red) are not accents: use them only for state.
- Content artwork (thumbnails, frames) uses the channel's own palette; chrome never borrows it.

## 4. Typography

One family: **Instrument Sans** (OFL, self-hosted from `@fontsource-variable/instrument-sans/wdth.css`), weights 400–700, width 75–100. The width axis does the work a second family would: condensed for display and dense labels, normal for reading.

**Scale** (px, from Bringhurst's classic scale): 11 · 12 · 13 · 14 · 16 · 18 · 21 · 24 · 36 · 48 · 60 · 72.

| Role                  | Size / line                   | Weight | Width | Tracking |
| --------------------- | ----------------------------- | ------ | ----- | -------- |
| Display               | 48–72 / 1.0                   | 600    | 82    | −0.025em |
| Title (page h1)       | 24–36 / 1.1                   | 600    | 85    | −0.02em  |
| Heading (section h2)  | 18–21 / 1.25                  | 600    | 90    | −0.01em  |
| Body                  | 14 / 20 (16 / 24 for reading) | 400    | 100   | 0        |
| UI label              | 13 / 18                       | 500    | 100   | 0        |
| Meta, timeline labels | 12 / 16                       | 500    | 85    | 0        |
| Micro (tick labels)   | 11 / 14                       | 500    | 80    | 0.01em   |

**Rules.**

- Sentence case everywhere. **No all-caps labels**, no tracked-out eyebrows above headings.
- Never highlight a single word in a headline with italics, weight or colour.
- Numbers that line up (timecode, durations, counts) use `tabular-nums`. No monospace face for data; code blocks use the system monospace.
- Timecode is `mm:ss` in lists and `hh:mm:ss:ff` in the editor.
- Running text stays under 72 characters per line. Headings use `text-wrap: balance`.

## 5. Spacing and grid

- **4 px grid.** Use Tailwind's spacing scale (multiples of 4 px). Common steps: 4, 8, 12, 16, 24, 32, 48, 64.
- **Shell:** sidebar 240 px expanded, 56 px collapsed; header 56 px.
- **Pages** ("desk" pages): content max 1280 px, 12 columns, 24 px gutters, 32 px page padding (16 px on phones).
- **Home and the topic queue** are a single 1024 px column, read top to bottom, with every section sharing one left edge. Home holds the composer and three short lists only: Waiting for you, In production and Up next (the first three topics). Sections are separated by space (56–64 px), each list starts with one hairline, and rows are one line on desktop. Anything that would add a fourth list belongs on its own screen: queue editing is on Topic queue, and decision history is in each project preview.
- **Editors** (timeline, storyboard): full bleed, resizable panels, no max width.
- Group siblings with `gap`, not margins.

## 6. Shape and elevation

| Element                                           | Radius |
| ------------------------------------------------- | ------ |
| App panels, sidebar, timeline, stage              | 0      |
| Chips, tags, timeline clips, thumbnails           | 4 px   |
| Buttons, inputs, segmented controls               | 6 px   |
| Floating layers: menus, popovers, dialogs, toasts | 10 px  |
| Status dots, avatars                              | full   |

**Elevation.** Inside the app plane there are no shadows: separation comes from `--rule` and surface steps. Only floating layers get `--shadow-float`. Thumbnails may sit in a 1 px `--rule` frame on `--well`.

## 7. Iconography

- **Lucide** at stroke width 1.5 (matches the pencil line weight), sizes 16 (dense UI) and 18 (navigation).
- Icons sit with a text label except in the collapsed sidebar and toolbars, where they get a tooltip and an `aria-label`.
- Custom marks: the **key** (a 45° square in `--red`) and the **playhead** (a 1.5 px `--blue` line).
- No emoji in the interface.

## 8. Components

| Component             | Variants                                                                                      | Notes                                                                                                                                                                                                                                                      |
| --------------------- | --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Button                | `primary` (blue fill), `secondary` (hairline), `ghost`, `danger` (red text, hairline), `icon` | Height 32 (sm), 36 (md), 44 (lg). Label stays when loading; a spinner replaces the icon so width doesn't jump.                                                                                                                                             |
| Input / textarea      | default, invalid (red border + message)                                                       | 6 px radius, `--rule-strong` border, `--panel-2` fill on panels. Placeholder uses `--text-2`.                                                                                                                                                              |
| Composer              | the large prompt field on Home and in the workspace                                           | The one place a field is display-sized. Its options sit in one row inside the field: input mode, then format, genre and tone as menus (`ChoiceMenu`: the button shows the choice, each option says what it means in one line). Submit with Ctrl/Cmd+Enter. |
| Segmented control     | for small exclusive choices (aspect ratio, view mode)                                         | Selected segment uses `--panel-2` and `--text`. For two choices, a blue edge slides with the selection over `--dur-base`.                                                                                                                                  |
| Chip                  | `rough` (blue), `key` (red), `done` (green), `waiting` (amber), `neutral`                     | 4 px radius, hairline border in the status colour at 45%. Only for real state.                                                                                                                                                                             |
| Tabs                  | underline                                                                                     | For a settings page with separate jobs (AI providers). Labels sit on one hairline; the selected tab gets a 2 px `--blue` edge. One line of live state under each label, with a status dot.                                                                 |
| Notice                | `waiting` (amber edge), `error` (red edge)                                                    | One line asking for the creator's action, with that action beside it. Shown only while it applies; never decorative.                                                                                                                                       |
| Progress strip        | 13 ticks, one per pipeline step                                                               | Done ticks `--text-2`, current tick `--blue`, waiting-for-you tick `--amber`.                                                                                                                                                                              |
| Thumbnail             | `clean` (artwork) or `rough` (blue line sketch)                                               | 16:9 on `--stage`; rough means the project hasn't reached animation yet.                                                                                                                                                                                   |
| Menu, popover, dialog | —                                                                                             | 10 px radius, `--panel`, `--shadow-float`, 1 px `--rule-strong`.                                                                                                                                                                                           |
| Checkbox              | —                                                                                             | 16 px square, 4 px radius, `--rule-strong` border on `--panel-2`; on, it fills `--blue` with an `--on-blue` tick. Label beside it, one line of description below.                                                                                          |
| Notification bell     | —                                                                                             | Header icon button with a blue dot while anything is unread. Its popover lists one-line rows: kind mark (amber dot waiting, green dot done, red key failed), title, subject, time, blue unread dot.                                                        |
| Toast                 | success, error, info                                                                          | Bottom right; error toasts say how to fix the problem.                                                                                                                                                                                                     |
| Empty state           | —                                                                                             | A short sentence saying what will appear and one action to make it appear. A rough sketch may illustrate it; no icon tiles, no glow.                                                                                                                       |

## 9. Interaction states

| State            | Treatment                                                                      |
| ---------------- | ------------------------------------------------------------------------------ |
| Hover            | Surface steps up one level (`--panel-2`), 120 ms. No movement, no scale.       |
| Pressed          | Surface steps up one more level; buttons move down 0.5 px.                     |
| Focus (keyboard) | 2 px `--blue` outline, 2 px offset, on every focusable element. Never removed. |
| Selected         | `--blue-wash` fill and a 1 px `--blue` edge or indicator.                      |
| Disabled         | 45% opacity, `not-allowed` cursor, no hover change.                            |
| Loading          | Skeletons in the shape of the content; never a full-page spinner.              |
| Error            | Red border or message at the place of the problem, with the fix.               |

## 10. Motion

| Token             | Value                            | Use                                                 |
| ----------------- | -------------------------------- | --------------------------------------------------- |
| `--dur-fast`      | 120 ms                           | Hover, press, colour changes                        |
| `--dur-base`      | 180 ms                           | Menus, popovers, tabs, toggles                      |
| `--dur-slow`      | 240 ms                           | Sidebar, panels, page enter                         |
| `--dur-signature` | 640 ms                           | Rough becoming clean (one per screen, at most)      |
| `--ease-out`      | `cubic-bezier(0.2, 0.7, 0.1, 1)` | Things arriving (default)                           |
| `--ease-in-out`   | `cubic-bezier(0.65, 0, 0.35, 1)` | Things moving between two places                    |
| Spring            | stiffness 520, damping 42        | Only for direct manipulation: drag, resize, reorder |

**Rules.**

- Animate only `transform` and `opacity` (and `clip-path` for the signature reveal).
- Motion answers an action. No looping decorative animation; the only continuous motion allowed is a live indicator (a running job's progress, a playing video).
- Dialogs stay horizontally centred throughout the transition. Layout owns placement. The panel rises 6 px and fades in over `--dur-base`, then fades out with the scrim over `--dur-fast`. Home previews sit at the viewport centre and scroll internally on short screens.
- Page enter: content fades in over `--dur-slow` with a 4 px rise. No per-section staggers.
- Respect `prefers-reduced-motion`: movement becomes an instant change or a fade; the signature reveal becomes a cut.
- Never block input while something animates.
- **Motion** (the library) handles UI motion. **GSAP** is reserved for the landing page's scroll sequence.

## 11. Responsive behaviour

Breakpoints (Tailwind): `sm` 640 · `md` 768 · `lg` 1024 · `xl` 1280 · `2xl` 1536.

| Width    | Behaviour                                                                                                                             |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| < 768    | Sidebar becomes a drawer. Pages stack to one column. Editors switch to **review mode**: watch, comment, approve; no timeline editing. |
| 768–1023 | Collapsed sidebar rail. Editors show the stage and a simplified timeline.                                                             |
| ≥ 1024   | Full layout.                                                                                                                          |

The page never scrolls horizontally; only timelines, reels and tables scroll inside their own containers.

QA viewports: 1920×1080, 1440×900, 1280×800, 768×1024, 390×844.

## 12. Accessibility

- WCAG 2.2 AA: text contrast 4.5:1, UI and focus indicators 3:1, in both themes.
- Every interactive element is reachable and usable by keyboard; focus is always visible; dialogs trap focus and restore it.
- Semantic HTML first (`nav`, `main`, `header`, `button`, lists, tables); ARIA only to fill gaps.
- Colour is never the only signal: state chips have text, the progress strip has a text label and a tooltip.
- Targets are at least 32 × 32 px on desktop and 44 × 44 px on touch.
- `prefers-reduced-motion` and `prefers-color-scheme` are honoured.
- axe-core reports no serious or critical issues on any page (Playwright test F28-T01).

## 13. Theme strategy

- Tokens are defined once in `tokens.css`: dark values on `:root`, light values under `.light` (the class set by the theme provider before first paint).
- Components never contain a literal colour; they use Tailwind classes mapped to tokens (`bg-panel`, `text-text-2`, `border-rule`).
- The stage and the artwork inside frames are theme-independent.

## 14. Keeping it consistent (and never generic)

Three automatic checks keep the interface on this system and away from generic "AI slop". They run in `bun run check` and in CI.

| Check                                                    | What it catches                                                                                                                                                                                                                                                                                                                                                           |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bun run lint:design` (`packages/config/design-lint.ts`) | In the source: gradients, glows, glass, literal colours, Tailwind's default palette, all-caps labels, pills, off-token radii and type sizes, shadows in the app plane, hover lift, `transition-all`, slow or looping motion, emoji, arrow CTAs, dot-joined meta, spaced em dashes, marketing filler, monospace outside `<code>`. It tests its own rules before every run. |
| Rendered audit (`e2e/design-audit.ts`)                   | On screen, in both themes: every text, background and border colour must be a token; no gradients, glows, glass, blurred shadows outside floating layers, all-caps, wide tracking, off-system fonts, tiny text, pills, emoji, arrow CTAs or centred-everything. Runs in `bun run qa:visual` and in `e2e/design.spec.ts`.                                                  |
| Screenshots                                              | `bun run qa:visual` at five sizes in both themes. Look at them: passing checks doesn't make a screen good.                                                                                                                                                                                                                                                                |

A justified exception is written where it happens: `design-lint-allow <rule>: <reason>`.

Before adding or changing UI:

1. Use an existing token and component. If one is missing, add it here first, then in code.
2. Run the checks above and look at the screenshots; fix what's generic.
3. Screenshots land in `docs/design/qa/<screen>/` (git-ignored; regenerate with `bun run qa:visual`).

**Never add:**

- Purple or blue gradients, glows, glass panels, blurred blobs, animated backgrounds.
- Grids of identical rounded cards, bento layouts, big-number stat tiles.
- Pill-shaped buttons, all-caps eyebrow labels, `01 / 02 / 03` markers on things that aren't a sequence.
- Badges that don't encode state.
- Emoji icons, stock photos, uncustomised library components.
- Motion on every hover, staggered fade-ups on every section.
- Marketing filler ("seamless", "supercharge", "next-level") and arrows appended to buttons.
