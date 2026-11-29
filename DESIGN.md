---
name: Nhịp
description: Ứng dụng quản lý ngày sống cùng bầu trời và khu vườn theo thời gian thực.
colors:
  sun-gold: "#FFD27A"
  meadow-mint: "#7CE3B0"
  amber-apricot: "#FFB45C"
  blossom-rose: "#FF9AC6"
  clear-sky: "#9EC2FF"
  dusk-iris: "#8F7BFF"
  urgent-coral: "#FF7A5C"
  sky-morning-top: "#4F95DC"
  sky-morning-horizon: "#F6E3C2"
  sky-day-top: "#2F84DD"
  sky-day-horizon: "#D6EDF9"
  sky-sunset-top: "#33478A"
  sky-sunset-horizon: "#FFB46B"
  sky-night-top: "#070F24"
  sky-night-horizon: "#22325C"
  hill-day: "#5F9F5C"
  hill-night: "#16263B"
  ink-primary: "#FFFFFF"
  ink-on-light: "#13221A"
  ink-journal: "#FBF7EE"
  badge-urgent: "#C83E25"
  modal-glass: "#0D162A"
typography:
  display:
    fontFamily: "Bricolage Grotesque, sans-serif"
    fontSize: "2.25rem"
    fontWeight: 800
    lineHeight: 1.05
    letterSpacing: "-0.03em"
  headline:
    fontFamily: "Bricolage Grotesque, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.18
    letterSpacing: "-0.02em"
  title:
    fontFamily: "DM Sans, sans-serif"
    fontSize: "1rem"
    fontWeight: 700
    lineHeight: 1.35
    letterSpacing: "-0.01em"
  body:
    fontFamily: "DM Sans, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 500
    lineHeight: 1.55
    letterSpacing: "0em"
  editorial:
    fontFamily: "Newsreader, Georgia, serif"
    fontSize: "1.125rem"
    fontWeight: 400
    lineHeight: 1.72
    letterSpacing: "0em"
  label:
    fontFamily: "DM Sans, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "0.06em"
rounded:
  sm: "10px"
  md: "16px"
  lg: "22px"
  shell: "28px"
  pill: "999px"
spacing:
  xs: "6px"
  sm: "12px"
  md: "20px"
  lg: "28px"
components:
  button-primary:
    backgroundColor: "{colors.ink-primary}"
    textColor: "{colors.ink-on-light}"
    rounded: "{rounded.pill}"
    padding: "0 18px"
    height: "40px"
  button-ai:
    backgroundColor: "{colors.dusk-iris}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.pill}"
    padding: "0 18px"
    height: "40px"
  chip-filter:
    backgroundColor: "rgba(255,255,255,0.08)"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.pill}"
    padding: "0 13px"
    height: "32px"
  input-capture:
    backgroundColor: "rgba(255,255,255,0.09)"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.lg}"
    padding: "0 16px"
    height: "52px"
---

# Design System: Nhịp

## Overview

**Creative North Star: "Khu Vườn Theo Nhịp Trời" (The Living Sky Sanctuary)**

Nhịp is a calm, human-paced daily rhythm application whose soul lives on the `Hôm nay` screen: a live sky that shifts through sunrise, clear morning, warm afternoon, coral sunset, and starlit night above layered hills where every completed task blooms into a flower and every habit waters a plant. Users should feel that stepping from `Hôm nay` into `Hộp việc`, `Lịch`, `Thống kê`, or `Nhật ký` is simply turning toward a quiet wooden-and-glass desk overlooking the same living garden — never leaving the sanctuary for a cold, generic dark SaaS dashboard.

Because Nhịp combines **Experience** (`Hôm nay`, `Nhật ký`) and **Operate / Read** (`Hộp việc`, `Lịch`, `Thống kê`), visual richness is never scattered decoration. Every screen earns one unmistakable focal centerpiece connected to real time, light, or botanical progress, while operational controls remain crisp, fast, keyboard-first, and effortlessly legible across every hour of the day.

**Key Characteristics:**
- Real-time sky atmosphere (Morning, Noon, Afternoon, Sunset, Night) softly illuminating the outer frame, top atmospheric skylight band, and live timeline gradients.
- Botanical progression metaphors (seeds in Inbox, sprouts and blooming flowers in Calendar Month, living mood orbs in Journal) drawn in crisp, lightweight inline SVG geometry — never generic emoji or heavy raster illustrations.
- Restrained tonal layering instead of card-in-card nesting; strong tabular numerals (`font-variant-numeric: tabular-nums`) on all clocks, durations, and metrics.
- Instantaneous, calm interaction: 150–250ms transitions for operational actions, spring micro-feedback only for moments of completion or delight, full respect for `prefers-reduced-motion`.

## Colors

Nhịp uses a sky-adaptive neutral shell anchored by one solar primary accent and semantic category hues that carry meaning across tasks, calendar blocks, charts, and flowers.

### Primary
- **Sun Gold** (`#FFD27A`): The solar heart of Nhịp — live current-time needle, golden-hour peaks in Stats, focus timer arc, keyboard focus ring (`:focus-visible`), and sunlit morning warmth.

### Secondary
- **Meadow Mint** (`#7CE3B0`): Growth and completion — completed tasks, target-hit streaks, open free-slot recommendations (`✦ Nhịp gợi ý`), and the `Học tập` label.
- **Dusk Iris** (`#8F7BFF`): Reserved strictly for **Trợ lý Nhịp** AI surfaces, AI scheduling triggers (`Nhịp tự xếp`, `Nhịp xếp giúp`), and smart coaching insights. Never used as generic background decoration.

### Tertiary (Semantic Labels & Botanical Petals)
- **Amber Apricot** (`#FFB45C`): `Công việc` label and warm schedule blocks.
- **Blossom Rose** (`#FF9AC6`): `Cá nhân` label and flower blossoms.
- **Clear Sky** (`#9EC2FF`): `Thể thao` / health label and calm baseline bars.
- **Urgent Coral** (`#FF7A5C`): Overdue deadlines, `Gấp` indicator, and destructive actions (always paired with Undo).

### Neutral & Living Sky Surfaces
- **Sky-Tinted Shell Veil**: Adaptive dark-sky translucent veil (`rgba(10, 20, 40, 0.58)` to `rgba(11, 20, 39, 0.78)`) over the blurred live sky and hills so white ink (`#FFFFFF`) and soft sky-tinted secondary ink (`rgba(255, 255, 255, 0.86)` / `rgba(255, 255, 255, 0.72)`) stay comfortably above 4.5:1 contrast even at bright 12:00 noon.
- **Editorial Paper Ink** (`#FBF7EE`): Warm off-white ink reserved exclusively for `Nhật ký` titles and long-form reflection prose.

### Named Rules
**The Living Horizon Rule.** Every sub-page preserves a visible connection to the current hour's sky (through the frosted skylight crown, ambient corner light wash, or daylight timeline band) so the app breathes as one continuous day.

**The Four-Hour Contrast Rule.** Body copy and input placeholders must hold ≥4.5:1 contrast and display numerals ≥3:1 across Morning (`07:30`), Afternoon (`15:00`), Sunset (`17:45`), and Night (`21:00`). Secondary text is always tinted from luminous white/sky rather than flat gray.

**The Dusk Iris Reserve Rule.** `#8F7BFF` belongs exclusively to Trợ lý Nhịp intelligence and AI nudges; never spend it on ordinary UI chrome.

## Typography

**Display Font:** `Bricolage Grotesque` (fallback: `sans-serif`)
**Body / UI Font:** `DM Sans` (fallback: `sans-serif`)
**Editorial Journal Font:** `Newsreader` (fallback: `Georgia, serif`)

**Character:** `Bricolage Grotesque` brings warm, slightly organic personality to page titles and large figures without losing crispness; `DM Sans` delivers high-legibility operational UI at 13–15px with clean Vietnamese diacritics; `Newsreader` slows the tempo down for evening reflection in `Nhật ký`.

### Hierarchy
- **Display** (`800`, `32px–36px`, `1.05`, `-0.03em`): Top page titles (`Hộp việc`, `Lịch`, `Thống kê`, `Nhật ký`) and primary editorial numbers.
- **Headline** (`700–800`, `22px–28px`, `1.18`, `-0.02em`): Focal card headlines (Inbox card deck title, Journal evening greeting, Calendar selected date).
- **Title** (`700`, `15px–16px`, `1.35`, `-0.01em`): Panel headers and task names.
- **Body** (`500`, `14px–15px`, `1.55`, `0em`): Operational metadata, schedule labels, and assistant responses (65–75ch max measure for prose).
- **Editorial** (`400 / italic`, `17px–19px`, `1.72`): `Nhật ký` writing prompts, diary entries, and highlighted date phrases.
- **Label** (`700`, `12px`, `1.2`, `0.06em`): Short metadata tags, clock ticks (`tabular-nums`), and keyboard badges.

### Named Rules
**The No-Eyebrow Rule.** Never place an uppercase kicker/eyebrow above a page or card heading. Let the heading and its inline secondary count carry the hierarchy directly.

**The Tabular Clock Rule.** Every time (`08:30 – 10:00`), duration (`1 giờ 45`), streak, and percentage uses `font-variant-numeric: tabular-nums` so scanning vertical columns never jitters.

## Layout

Desktop frames the app inside a `16px` outer margin showing the live sky and hill backdrop: a floating `236px` glass navigation rail on the left and a spacious rounded content canvas (`border-radius: 28px`) filling the remaining viewport.

- **Two-zone operational rhythm:** Operational pages (`Hộp việc`, `Lịch`, `Nhật ký`) pair a primary focus canvas (`1fr`) with one quiet contextual companion rail (`280px–340px`) separated by a hairline divider (`rgba(255, 255, 255, 0.1)`) or soft tonal shift — never two competing card walls.
- **Generous breathing room without dead space:** Desktop `1366×768` must display the primary focal canvas and primary action cleanly above the fold with zero accidental bottom clipping and zero horizontal overflow.
- **Structural responsiveness:** Collapse companion panels cleanly below `1100px`; switch to the dedicated mobile-native shell (`src/mobile/`) at `<= 900px`.

## Elevation & Depth

Nhịp uses **atmospheric tonal layering** over the live blurred sky rather than heavy drop shadows.

- **Canvas Shell:** Deep sky-tinted frosted glass (`backdrop-filter: blur(28px) saturate(1.25)`) framed by a single soft top-light edge (`inset 0 1px 0 rgba(255, 255, 255, 0.18)`).
- **Active Surface / Focal Canvas:** Subtle elevated tonal wash (`rgba(255, 255, 255, 0.065)`) with a hairline stroke (`1px solid rgba(255, 255, 255, 0.11)`), never stacked more than one level deep.
- **Floating Overlays (Popovers, Modals, Command Palette):** Deep opaque-tinted night slate (`rgba(12, 20, 38, 0.94)`) with diffuse ambient shadow (`0 28px 64px -20px rgba(0, 0, 0, 0.65)`) so popovers float unmistakably above dense timelines.

### Named Rules
**The One-Layer Surface Rule.** Never nest a bordered card inside another bordered card. Use hairline dividers, whitespace, or a single tonal shift inside a section.

**The Single-Elevation Rule.** Declare depth once — either a subtle tonal surface + hairline border, or a floating overlay shadow. Avoid loud borders combined with diffuse glow halos.

## Shapes

- **Shell & Canvas:** Softly organic rounded corners (`28px` outer page shell, `20px–22px` focal panes, `14px–16px` rows and schedule blocks).
- **Interactive Controls:** Full pills (`999px`) for primary buttons, segmented view switches, and label filter chips; rounded `10px–12px` corners for inline micro-actions and tooltips.
- **Botanical & Honest Affordance Geometry:** Non-tickable inbox rows use a solid `9px` category dot paired with a subtle 6-dot drag grip (`⋮⋮`, revealing drag-to-schedule affordance) rather than hollow checkbox rings; 6-petal flower blooms and soft circular mood orbs (`46px` luminous spheres) unify the visual grammar with `Hôm nay`.

### Named Rules
**The No-Side-Bar Rule.** Never add a colored vertical bar or thick `border-left` down the side of a rounded card or block. Represent label color through a solid dot indicator, soft full-block hue tint (`color-mix` 16–22%), or leading icon badge.

**The Honest Affordance Rule.** Never render a hollow circle (`○`) on a non-checkable row — hollow rings signify completion checkboxes. Reserve hollow rings strictly for interactive checkboxes (`Thói quen`, `Hôm nay`, `Mục tiêu`); use solid category dots + subtle drag grips on triage/inbox lists.

**The Figure-Ground Free Space Rule.** On vertical timelines (`Hộp việc`, `Lịch — Ngày`), real scheduled commitments use frosted tinted surfaces with explicit timestamps, while open free gaps and AI suggestions must stay recessed (transparent or ultra-light fill, thin `1px dashed` outline, `>= 6px` vertical inset from neighboring blocks) so free air visibly breathes between tasks.

**The Neutral Chart Luminance Rule.** Goal-achievement charts (`Thống kê — Nhịp tập trung`) encode attainment via pure Daylight Luminance (luminous pearl-white = met goal, frosted neutral mist = below goal, dashed goal frame + rising fill = today in progress) and NEVER reuse the 4 category hues (`Công việc / Học tập / Sức khỏe / Cá nhân`) so charts never collide semantically with `Phân bổ theo nhãn`.

## Components

### Buttons
- **Primary Action:** Solid crisp white pill (`#FFFFFF`, `#13221A` ink, `height: 40px`, `padding: 0 18px`, `font-weight: 700`). One primary white button per focal view.
- **AI Action:** Soft Dusk Iris pill (`linear-gradient(135deg, #8F7BFF, #6C8CFF)`) used solely for Trợ lý Nhịp actions (`Nhịp tự xếp`, `Nhịp xếp giúp`).
- **Secondary / Ghost:** Translucent pill (`rgba(255, 255, 255, 0.09)`, `border: 1px solid rgba(255, 255, 255, 0.16)`), lifting subtly on hover (`translateY(-1px)`, `180ms`).

### Segmented View Switchers & Filter Chips
- **Segmented Control:** Single recessed glass track (`rgba(255, 255, 255, 0.08)`, `padding: 4px`, `border-radius: 999px`) with crisp white active pill (`#FFFFFF` / `#13221A`).
- **Label Chips:** Soft translucent pills carrying an `8px` category dot and inline tabular count; active chip flips to high-contrast white pill.

### Capture Input (Hộp việc Quick-Add)
- **Focal Capture Bar:** Spacious `52px` sky-lit input with leading botanical seed/plus icon, live NLP understanding chips ("Nhịp hiểu là") rising underneath as the user types, and a subtle `N` keyboard hint. Focus ring uses warm Sun Gold (`rgba(255, 210, 122, 0.28)`).

### Living Sky Timeline (Hộp việc & Lịch)
- **Daylight Rhythm Axis:** Vertical ambient gradient following Nhịp's real `skyAt(hour)` colors from `06:00` dawn peach through clear noon azure to twilight indigo — giving immediate temporal orientation at a glance.
- **Now Needle:** Luminous `2px` Sun Gold line with a crisp solar dot and live clock pill.
- **Schedule Blocks:** Opaque category-tinted rounded blocks (`11px–14px`) matching `No-Side-Bar Rule` (label expressed cleanly by block hue + border, without left side bars or redundant interior dots), always sitting above the golden Now needle (`z-index: 3` over `z-index: 2`) so the current-time line never crosses block text.

### Botanical Month Garden (Lịch Tháng)
- Each day cell is a miniature garden plot: empty soil (`< 0`), planted seed (`< 40%`), tender sprout (`40–79%`), blooming 6-petal flower (`≥ 80%`), or dashed solar-ringed Today bud — making monthly consistency visible in one glance.

### Mood Sanctuary (Nhật ký)
- **Luminous Mood Orbs:** Five sculpted radial-gradient spheres (`Vui`, `Ổn`, `Bình thường`, `Hơi mệt`, `Căng thẳng`) whose selection washes the top of the writing canvas with a gentle matching ambient glow.

### Modals, Popovers & Slide Panels
- **Unified Sky-Frosted Shell:** Every overlay dialog (`CommandPalette`, `SettingsModal`, `ShortcutsModal`, `AuthModal`, `FeedbackModal`, `Welcome`, `GoalForm`, `HabitFormPop`) and floating slide panel (`.agent-panel`) shares the `.nscrim` (`rgba(4,9,20,0.54)`, `blur(12px)`) and `.nmod` sky-frosted canvas (`modal-glass` `#0D162A` at `80–88%` opacity, `blur(28–32px) saturate(1.4)`, `28px` modal / `22px` popover radius, `1px` specular rim + explicit `×` close button — never opaque flat `#16213A` or thick rounded top borders).
- **Accessible Count Badges:** Unread/pending badges on the sidebar inbox and Trợ lý FAB use `badge-urgent` (`#C83E25` with `#FFFFFF` ink, `>= 4.5:1` WCAG AA contrast).

## Do's and Don'ts

### Do:
- **Do** let the live hour's sky tint the top horizon glow and timeline light so every page feels connected to `Hôm nay`.
- **Do** use Nhịp's authored inline SVG icon set (`1.8px` round-cap stroke) and botanical seed/sprout/flower vectors consistently across every screen.
- **Do** enforce `tabular-nums` on every clock, duration, KPI figure, and day counter.
- **Do** preserve instant keyboard paths (`N`, `Ctrl+K`, `Esc`, `j/k`, `t/l/s/x`, `Ctrl+Z` Undo) and accessible `>= 44px` hit areas on primary controls.
- **Do** theme browser defaults (custom 5px rounded arrow-free glass scrollbars on Chromium/Edge, Sun Gold `:focus-visible` outlines, translucent text selection).

### Don't:
- **Don't** place uppercase eyebrow/kicker labels above headings.
- **Don't** draw colored vertical bars down the left side of rounded cards or schedule blocks.
- **Don't** nest bordered cards inside bordered cards or fall back to 3 identical SaaS KPI boxes.
- **Don't** use Unicode symbols or emoji in place of authored SVG icons.
- **Don't** let bright Morning/Noon skies wash out white typography — always maintain the adaptive sky-scrim floor (≥4.5:1 contrast).
- **Don't** add gratuitous entrance choreography or continuous animations on Operate screens; reserve motion for state transitions and completion moments.
