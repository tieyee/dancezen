---
name: DanceZen
description: Learn a dance from any video, counted in eights, on your own device.
colors:
  floor: "#121114"
  panel: "#1b1a1e"
  panel-2: "#242328"
  panel-3: "#302f35"
  stage-black: "#000000"
  line: "rgb(255 244 230 / 0.08)"
  line-2: "rgb(255 244 230 / 0.15)"
  text: "#f4efe7"
  text-2: "#b5aea4"
  text-3: "#8d877e"
  maple: "#e0a458"
  maple-hi: "#f0bd7a"
  maple-tint: "rgb(224 164 88 / 0.14)"
  on-maple: "#1c1307"
  rec: "#ff4a3d"
  danger-text: "#ff8f85"
  ok: "#6fd18f"
  tape-pink: "#ff6b98"
  tape-yellow: "#f2d13c"
  tape-cyan: "#4fc6e3"
  tape-white: "#ece8e1"
  scrim: "rgb(10 9 11 / 0.66)"
typography:
  count:
    fontFamily: "Archivo, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "56px"
    fontWeight: 800
    lineHeight: 1
    fontVariation: "'wdth' 125"
    fontFeature: "'tnum'"
  wordmark:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "24px"
    fontWeight: 800
    letterSpacing: "-0.01em"
    fontVariation: "'wdth' 125"
  display:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "clamp(34px, 8vw, 52px)"
    fontWeight: 800
    lineHeight: 1.04
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 750
    letterSpacing: "-0.01em"
  title:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 650
  body:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 600
    fontVariation: "'wdth' 90"
rounded:
  s: "10px"
  m: "14px"
  l: "20px"
  stage: "16px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  side-w: "384px"
components:
  button:
    backgroundColor: "{colors.panel-2}"
    textColor: "{colors.text}"
    rounded: "{rounded.m}"
    height: "48px"
    padding: "0 18px"
  button-hover:
    backgroundColor: "{colors.panel-3}"
  button-primary:
    backgroundColor: "{colors.maple}"
    textColor: "{colors.on-maple}"
    rounded: "{rounded.m}"
    height: "48px"
    padding: "0 18px"
  button-primary-hover:
    backgroundColor: "{colors.maple-hi}"
  button-lg:
    height: "56px"
    padding: "0 24px"
  play:
    backgroundColor: "{colors.maple}"
    textColor: "{colors.on-maple}"
    rounded: "{rounded.pill}"
    size: "72px"
  round:
    backgroundColor: "{colors.panel-2}"
    textColor: "{colors.text}"
    rounded: "{rounded.pill}"
    size: "52px"
  tool:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.text-2}"
    rounded: "{rounded.m}"
    height: "64px"
  tool-on:
    backgroundColor: "{colors.maple-tint}"
    textColor: "{colors.maple-hi}"
  chip:
    backgroundColor: "{colors.panel-2}"
    textColor: "{colors.text}"
    rounded: "{rounded.pill}"
    height: "36px"
    padding: "0 14px"
  chip-on:
    backgroundColor: "{colors.maple-tint}"
    textColor: "{colors.maple-hi}"
  input:
    backgroundColor: "{colors.floor}"
    textColor: "{colors.text}"
    rounded: "12px"
    height: "48px"
    padding: "0 14px"
  tab:
    textColor: "{colors.text-2}"
    rounded: "{rounded.s}"
    height: "40px"
  tab-selected:
    backgroundColor: "{colors.panel-3}"
    textColor: "{colors.text}"
  count-badge:
    backgroundColor: "{colors.scrim}"
    textColor: "{colors.text}"
    rounded: "{rounded.m}"
  card:
    backgroundColor: "{colors.panel}"
    rounded: "18px"
  stop:
    backgroundColor: "{colors.rec}"
    textColor: "#ffffff"
    rounded: "18px"
    height: "72px"
---

# Design System: DanceZen

## Overview

**Creative North Star: "The Studio After Hours"**

A rehearsal studio with the lights half down: marley-black floor, charcoal panels raised off it, a pure black stage where the video plays, honey-maple for anything you press, and spike tape only where it marks something. The app keeps time in counts, not seconds, so the count numerals and the count timeline are the loudest type on screen.

Density is low and targets are big because the user stands a couple of metres away. The video is always the largest thing on a practice screen; controls sit under it on a phone and in a right-hand column on a laptop.

**Key Characteristics:**
- Warm near-black ground, tonal panels, no light mode.
- One accent (maple) for action and "now"; spike-tape colours for meaning only.
- One type family (Archivo variable); its wide 125% cut is reserved for count numerals and the wordmark.
- Drawn 2px line icons, generous radii, 48px minimum controls.

## Colors

A dark, warm-neutral palette with one honey accent and a small, strictly semantic tape set.

### Primary
- **Honey Maple** (`maple`): the sprung floor's colour. Primary buttons, Play, the current count's 1, the current eight on the timeline, active loop band and A/B tabs, focus ring, slider fill. Always with `on-maple` text.
- **Maple Light** (`maple-hi`): hover on maple, and text on `maple-tint` (selected chips, tools, loop strip, links).

### Tertiary (spike tape, meaning only)
- **Tape Pink** (`tape-pink`): Arms flag, and the Flag button disc.
- **Tape Yellow** (`tape-yellow`): Legs flag.
- **Tape Cyan** (`tape-cyan`): Timing flag.
- **Tape White** (`tape-white`): Other flag.
- **Got-it Green** (`ok`): passed sections, "Got it", success.
- **Record Red** (`rec`): recording light, Record disc, Stop bar, stage outline while recording. `danger-text` is its readable text form on dark.

### Neutral
- **Marley Floor** (`floor`): page ground; also input and segmented-control wells.
- **Charcoal Panel 1–3** (`panel`, `panel-2`, `panel-3`): raised surfaces, button fill, selected tab / hover, in that order.
- **Stage Black** (`stage-black`): behind every video.
- **Chalk / Dust / Ash** (`text`, `text-2`, `text-3`): primary, secondary, tertiary text.
- **Hairlines** (`line`, `line-2`): warm-white borders at 8% and 15%.
- **Scrim** (`scrim`): pills and badges floating over video.

**The Tape Means Something Rule.** Pink, yellow, cyan, white, green and red each carry one fixed meaning. Never use them as decoration or to make a screen "colourful".

**The One Maple Rule.** Maple marks what you press or where you are now. One maple-filled control per cluster (Play, or the primary button); everything else is charcoal.

## Typography

**Display Font:** Archivo variable (weights 100–900, widths 62–125%), self-hosted `archivo.woff2`, falling back to system-ui.

**Character:** one grotesque doing everything; width is the expressive axis. Wide and heavy means "count"; normal width is for reading; 90% / 75% condensed squeezes deck labels in tight spots.

### Hierarchy
- **Count** (800, 125% wide, tabular, 56px badge / 104px TV / up to 220px count-in / 36–56px speed and BPM readouts): count numerals and big numeric readouts.
- **Wordmark** (800, 125% wide, 24px, 20px under 420px): "DanceZen" only.
- **Display** (800, 100% width, clamp(34px, 8vw, 52px), 1.04): empty-state headline.
- **Headline** (750, 28px): screen titles like "Your dances".
- **Title** (650–700, 17–18px): top bar, sheet and section titles, card titles.
- **Body** (400, 16px, 1.45): text; secondary copy in `text-2`, max ~40ch in empty states.
- **Label** (600, 13px, 90% width): deck and tool labels, meta lines; tabular numerals wherever numbers change.

**The Wide Cut Is for Counting Rule.** Only count numerals, numeric readouts and the wordmark use the 125% cut. Headlines stay at 100%.

**The Tabular Numbers Rule.** Every changing number (times, counts, speeds, BPM, takes) uses tabular figures so it never jitters.

## Layout

Phone: one column, rows top bar → tabs → stage (takes all remaining height) → count timeline → deck. Gutters 12px on practice screens, 16px elsewhere. Spacing steps in 4px: 4 / 6 / 8 / 10 / 12 / 16 / 24.

Laptop (≥900px) or phone landscape under 560px tall: stage and timeline on the left; a 384px side column (320px in short landscape) on the right holding tabs and the pane. The practice deck sits at the bottom of that column, level with the timeline. Review uses the same split with the result bar over the stage. Library and settings cap at 1200px / 1000px; library cards in a 280px-min auto-fill grid.

Short screens (portrait under 740px, landscape under 560px) shrink Play, discs, tools and timeline one step and hide the learn tip; nothing else moves.

## Elevation & Depth

Depth is tonal: floor → panel → panel-2 → panel-3, plus warm hairlines. Shadows are soft and only on things that float.

### Shadow Vocabulary
- **Play lift** (`0 6px 16px rgb(0 0 0 / 0.45)`): the Play button only.
- **Floating self-view** (`0 8px 24px rgb(0 0 0 / 0.5)`): corner camera over the stage.
- **Sheet** (`0 -12px 40px rgb(0 0 0 / 0.5)`, centred `0 20px 60px rgb(0 0 0 / 0.55)`).
- **Toast** (`0 10px 30px rgb(0 0 0 / 0.45)`).
- **Focus glow** (`0 0 0 3px rgb(224 164 88 / 0.22)`): inputs on focus.

**The Flat Floor Rule.** Panels, cards, tools and rows never cast shadows; they sit on the floor by tone and hairline.

## Shapes

Generously rounded, never sharp: 10px small, 14px for buttons and tools, 16px stage, 18px cards and Stop, 20px sheets and drop zone. Play, round transport buttons, chips and pills are full circles or capsules. Spike-tape marks are the one deliberate square-ish shape: 2px-radius strips and tabs (flag tape, A/B tabs, eight markers, legend swatches). Dashed borders only for drop/edit zones (drop area, tap pad, zoom frame).

## Components

### Buttons
- **Shape:** gently rounded (`rounded.m`), 48px; `sm` 40px, `lg` 56px.
- **Primary:** maple fill, `on-maple` text, 600 weight; hover to maple-hi.
- **Default:** panel-2 fill, `line-2` hairline; hover panel-3. Press scales to 0.98.
- **Quiet / Danger / OK:** transparent with `text-2`; red-tinted 14% with `danger-text`; green fill with dark text.
- **Icon button:** 44px square, 12px radius, transparent, panel-2 on hover.

### Transport deck (signature)
Record disc (red dot) and Flag disc (tape pink) as 52px labelled circles; −8 / +8 skips labelled in counts; a 72px maple Play in the middle with soft lift; below, a row of 64px tools (Speed, Mirror, Loop, Beat, Camera) that turn maple-tint with maple-hi text when on. While recording the deck becomes one 72px red Stop bar.

### Count timeline (signature)
A 64px canvas on a panel-2 track. Each eight's 1 is a strip of spike tape labelled with its eight number in the wide cut; the current eight's strip and label turn maple. Other beats are 1px ticks. Flags are tape pins in their tag colour; A and B are tape tabs under the track (maple when the loop is on). The playhead is a 2px chalk line. Without a beat grid it falls back to second ticks in normal width.

### Count badge
Scrim capsule in the stage's top-right corner: big wide count numeral (maple on the 1) over a small "eight N" line. Pulses 1.14 → 1 on each beat.

### Chips and pills
Capsules, 36px, panel-2 with hairline; selected = maple-tint fill, maple border, maple-hi text. Pills (32px) are always maple-tint.

### Tabs and segmented controls
Three equal tabs in a panel trough; selected tab is panel-3 with chalk text. Segmented controls do the same inside a floor-coloured well.

### Inputs
48px, floor fill, `line-2` hairline, 12px radius; focus = maple border plus focus glow. Switches and sliders fill with maple; thumbs are warm white.

### Cards and rows
Panel fill, `line` hairline, 14–18px radius, no shadow; hover raises the border to `text-3`; selected rows get a maple border.

### Sheets and toasts
Bottom sheets on phone (top corners 20px), centred dialogs from 720px; rise 24px over 240ms. Toasts are a darker charcoal capsule-card with a maple-hi text action.

### Motion
One easing, `cubic-bezier(0.2, 0.8, 0.2, 1)`; 100ms press, 150ms colour, 200–320ms entrances. Motion means time: beat pulse, count-in pop, record blink, the 8-step empty-state demo. All of it collapses under reduced motion.

## Do's and Don'ts

### Do:
- **Do** keep the video the biggest thing on every practice screen, on pure black.
- **Do** label time in counts and eights (−8 / +8, "eight 3"), not seconds, wherever a beat grid exists.
- **Do** keep every control at least 44px, primary deck controls 52–72px.
- **Do** use tabular figures for every changing number.
- **Do** draw icons as 2px round-cap line SVGs at 24px (20px in buttons, 16px in chips).

### Don't:
- **Don't** use tape colours (pink, yellow, cyan, white, green, red) for anything but their fixed meanings.
- **Don't** set headlines or body text in the 125% wide cut; it belongs to counts and the wordmark.
- **Don't** put shadows on panels, cards or tools; depth comes from tone.
- **Don't** add a second accent or a light theme.
