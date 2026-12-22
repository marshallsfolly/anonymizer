---
name: Anonymizer
description: Find and destroy faces and heads in photos and video, on the device.
colors:
  paper: "#ffffff"
  ink: "#111111"
  international-orange: "#ff4f00"
  rule: "#d2d2ce"
  mute: "#4b4b48"
  wash: "#ebebe8"
  stage: "#161616"
  stage-ink: "#f2f2ef"
  paper-dark: "#111111"
  ink-dark: "#f2f2ef"
  rule-dark: "#3b3b39"
  mute-dark: "#b9b9b4"
  wash-dark: "#262624"
  stage-dark: "#000000"
typography:
  display:
    fontFamily: "Host Grotesk Variable, Host Grotesk, system-ui, sans-serif"
    fontSize: "2rem"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "-0.01em"
  title:
    fontFamily: "Host Grotesk Variable, Host Grotesk, system-ui, sans-serif"
    fontSize: "1.375rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.015em"
  action:
    fontFamily: "Host Grotesk Variable, Host Grotesk, system-ui, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 700
    lineHeight: 1.3
  body:
    fontFamily: "Host Grotesk Variable, Host Grotesk, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "Host Grotesk Variable, Host Grotesk, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 500
    lineHeight: 1.4
  data:
    fontFamily: "Fragment Mono, ui-monospace, monospace"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.45
    fontFeature: "tnum"
  data-small:
    fontFamily: "Fragment Mono, ui-monospace, monospace"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.4
    fontFeature: "tnum"
rounded:
  none: "0px"
spacing:
  s1: "4px"
  s2: "8px"
  s3: "12px"
  s4: "16px"
  s5: "24px"
  s6: "32px"
  s7: "48px"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    typography: "{typography.action}"
    rounded: "{rounded.none}"
    padding: "16px"
    height: "56px"
  button-primary-hover:
    backgroundColor: "{colors.international-orange}"
    textColor: "{colors.ink}"
  button-choose:
    backgroundColor: "{colors.international-orange}"
    textColor: "{colors.ink}"
    typography: "{typography.action}"
    rounded: "{rounded.none}"
    padding: "12px 24px"
    height: "48px"
  segment:
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.none}"
    height: "40px"
  segment-selected:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
  board-row:
    textColor: "{colors.ink}"
    typography: "{typography.data}"
    padding: "12px"
  board-row-running:
    backgroundColor: "{colors.international-orange}"
    textColor: "{colors.ink}"
  region-chip:
    backgroundColor: "{colors.international-orange}"
    textColor: "{colors.ink}"
    typography: "{typography.data-small}"
    rounded: "{rounded.none}"
    height: "32px"
---

# Design System: Anonymizer

## Overview

**Creative North Star: "The Departure Board"**

Every file is a row that counts down to done, set in strict tabular columns, with the running row reversed in orange. The page reads the way a station board does: a stressed person glances at it and knows what is happening, what comes next, and how long it will take. Everything else stays out of the way: white paper, ink rules, one signal colour.

The world lends type, palette, density and one signature move; the controls are standard web controls. It refuses the upload-tool default (a dashed drop box, a blue button, a percentage bar), and it refuses station costume: no split-flap animation, no LED dot type, no departure-board kitsch. The board is a plain, accessible table.

**Key Characteristics:**
- White ground, ink structure, one International Orange for what is running, covered, or needs action.
- Words in Host Grotesk; every number, and the whole board, in Fragment Mono with tabular figures.
- Square corners everywhere; no shadows, no gradients.
- A dark preview stage (the darkroom viewer) inside a light page; the whole system inverts under the system dark setting.

## Colors

Restrained: neutrals carry the page, and a single orange does every signalling job.

### Primary
- **International Orange** (#ff4f00): the running board row, outlines of covered heads, region chips, the "Choose files" action, primary-button hover, focus rings, text selection, the on-device square in the top bar. Never used for text on paper (contrast); ink text sits on it instead.

### Neutral
- **Paper** (#ffffff): page ground. Dark: #111111.
- **Ink** (#111111): type, 2px structural rules, the primary button. Dark: #f2f2ef.
- **Rule** (#d2d2ce): 1px dividers between rows and settings. Dark: #3b3b39.
- **Mute** (#4b4b48): hints, waiting rows, secondary copy. Dark: #b9b9b4.
- **Wash** (#ebebe8): hover fill, the selected board row, empty frames in the coverage strip. Dark: #262624.
- **Stage** (#161616) with **Stage Ink** (#f2f2ef): the preview area, always dark. Dark: #000000 with a 1px rule frame.

### Named Rules
**The One Signal Rule.** Orange marks exactly three things: what is running, what is covered, and what to do next. If an orange element is none of those, it is decoration and goes.

**The Ink Structure Rule.** Frames and section tops are 2px ink; dividers inside them are 1px rule. Nothing else draws a line.

## Typography

**Words:** Host Grotesk (variable), a neutral neo-grotesk in the Swiss tradition, self-hosted.
**Data:** Fragment Mono, a Helvetica-derived monospace, self-hosted, always with tabular figures.

### Hierarchy
- **Display** (700, 2rem, 1.1, -0.01em): the stage's empty-state headline and the "How it works" heading.
- **Title** (700, 1.375rem): the brand mark and stage messages.
- **Action** (700, 1.0625rem): primary and choose buttons, section terms.
- **Body** (400, 0.9375rem, 1.45, max 62ch): settings rows, explanations.
- **Label** (500, 0.8125rem): legends and hints.
- **Data** (Fragment Mono 400, 0.9375rem, tabular): the whole board, counts, times, frame numbers.
- **Data Small** (Fragment Mono 400, 0.8125rem): meta lines, row actions, status lines.

### Named Rules
**The One Size Board Rule.** The board uses one text size for every row and its header; rank comes from weight and reversal only.

## Layout

A two-column work area (stage 2fr, settings column min 300px, 32px gap, max 1600px) over a full-width board, then "How it works" below the fold in a three-column definition list (two under 1000px, one under 640px). Gutters are 32px, 16px on phones. Spacing follows 4, 8, 12, 16, 24, 32, 48px.

Under 720px the work area becomes one column: the stage runs edge to edge and follows the media's aspect ratio (max 70vh), settings collapse behind one disclosure, board rows stack, and the primary action is fixed to the bottom edge above the safe-area inset.

## Elevation & Depth

Flat. No shadows anywhere; depth is tonal (the dark stage inside the light page) and structural (2px ink frames). Motion is limited to state: 140 to 200ms colour transitions on an exponential ease-out (cubic-bezier(0.16, 1, 0.3, 1)), and none under reduced motion.

## Shapes

Square corners on every control, frame and chip (0px). The only curves are the covered regions themselves, drawn as rounded rectangles, ovals or boxes as the visitor chooses.

## Components

**Primary button.** The one action that matters now (choose, anonymize, stop, save). Ink fill, paper text, 56px tall, label left and a mono detail right ("1:43 left", "7 heads"). Hover fills orange with ink text; focus shows the orange ring; disabled drops to 45% opacity.

**Choose files.** Orange fill, ink text, 48px tall; lives on the empty stage, which is also the drop target (a 2px orange inset outline while dragging).

**Segmented control.** A native radio group drawn as square segments in a 2px ink frame; the selected segment is reversed (ink fill, paper text); hover fills wash.

**Settings row.** Label left, native select or stepper right, 48px rows divided by 1px rules. Selects are borderless with a drawn chevron; the stepper is three square cells in a 2px ink frame.

**Board (signature).** A semantic table: No., File, Type, Frames, Heads, Status, Left, actions. The running row is reversed in orange with bold ink type; the selected row fills wash; waiting rows are muted; a row that needs attention sets its status in bold. Row actions are underlined mono text buttons. The footer totals the time left, and the total equals the sum of the rows. Empty, it shows its columns and one waiting row.

**Coverage strip.** One hairline per video frame between 1px ink rules: ink where a head is covered, wash where none, orange at the frame being scanned.

**Region chips.** Orange chips (H1, H2, ...) under a photo in review; switched-off chips become dashed outlines. They mirror the outlines drawn on the stage, so review works by keyboard as well as by tapping.

## Do's and Don'ts

### Do:
- **Do** set every number in Fragment Mono with tabular figures (#111111 on #ffffff, or #f2f2ef on #111111).
- **Do** keep orange (#ff4f00) behind ink text only, never as text on paper.
- **Do** use 2px ink frames for structure and 1px #d2d2ce rules for division.
- **Do** keep corners square (0px) on every control.
- **Do** pair every haptic with a visible change and a polite screen-reader announcement.

### Don't:
- **Don't** add shadows, gradients, glass or glows.
- **Don't** animate the board like a split-flap display or use LED-style type.
- **Don't** introduce a second accent colour or blue links.
- **Don't** set prose in Fragment Mono; mono is for data, times and file names.
- **Don't** claim every face is found; the copy states what the tool does and what to check.
