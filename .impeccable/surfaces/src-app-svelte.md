---
version: 1
slug: "src-app-svelte"
primary_target: "src/App.svelte"
related_targets: []
---

# Surface brief: Anonymizer app (single screen)

Mode: Operate. Audience and job: see PRODUCT.md (high-stakes visitors on phones and laptops who must destroy every face and head in photos and video, on device).

Scope: the whole app surface (empty, loaded, scanning, review, rendering, done, error) at phone and desktop widths. Proof: covered heads visible on the stage, the board's counts and times, metadata always removed. No invented claims.

## Direction contract

THESIS: The anonymizer as a station departure board: every file is a row that counts down to done in strict tabular columns, the running row reversed in orange. It refuses the category default of a dashed drop box, a blue button and a percentage bar.

OWN-WORLD: White ground, ink #111 for type and structure (2px rules for frames, 1px for dividers), one International Orange #ff4f00 for what is running, what is covered and what needs action. Host Grotesk for words, Fragment Mono with tabular figures for every number and the whole board. Square corners, no shadows, no gradients. Dark scheme follows the system: ink ground, paper type, same orange.

STORY: The visitor drops or picks photos and videos, sees each head found outlined in orange on the stage, watches the board count down, reviews photos (tap to add or remove a region), saves or shares the results, and leaves knowing nothing was uploaded and which files to check by eye.

FIRST VIEWPORT: Top bar: name left, on-device status right. Desktop: preview stage over eight columns with the per-frame coverage strip under it; settings column right with the primary action at its foot; the board full width below, running row reversed in orange, total time left in its footer. Phone: stage first, board rows stacked under it, settings behind one disclosure, primary action fixed to the bottom edge. Empty: the stage is the drop target.

FORM: Departure board, position 7 of the grounded list; seed:19e07974a45f5404.

FINISH: "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"

## Raises kept from declined challengers

- Data field (ikeda-datamatics): one hairline per video frame in a coverage strip, ink where a head was covered.
- Mixtape card (cassette j-card): every row's time left right-aligned; the footer total adds up to the rows.
- Bitmap specimen (emigre): review shows the mosaic at whole-pixel scale; strength steps in whole blocks.
- Slide rack (timetable): one text size across the board; rank by weight and reversal only.
- Catalog grid (doujin catalog): batch photos repack in whole cells keyed to their board number.

## Anti-goals

No split-flap animation, LED dot type or station costume; the board is a plain accessible table. No hype copy, no shields or padlocks, no emoji.
