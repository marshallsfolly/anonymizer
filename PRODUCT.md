# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Vite + TypeScript + Svelte 5, static assets on Cloudflare Workers at anonymizer.marshall.nexus. Inference with onnxruntime-web (WebGPU, falling back to multithreaded WASM) inside a Web Worker; video through Mediabunny on WebCodecs. Every dev dependency and the build come from the project's Nix flake.

## Users

People who must publish or hand over photos and video without exposing the people in them: journalists, activists, people documenting protests or incidents, and anyone else in that position. They are often under time pressure, sometimes on a phone, sometimes stressed, and the cost of a missed face can be someone's safety. The surface must stay simple enough for a first-time, non-technical visitor while the defaults are tuned for the high-stakes case.

## Product Purpose

Find every face and head in a photo or video and destroy it irreversibly, entirely on the visitor's device. Success: the output can be published with no identifiable face, no recoverable detail under the effect, and no metadata that points back to the device, place or person, and the visitor understands what was done before they share it.

## Positioning

Nothing is uploaded: detection, effects and encoding all run in the browser, and the page keeps working offline once loaded. It covers whole heads, not just frontal face boxes, so people turned away, in profile or cut off by the frame edge are still covered. It treats a miss as the worst failure: recall over precision, gaps between detections filled in both directions in video, and effects that cannot be reversed.

## Operating Context

- Single photos, batches of photos processed as a queue, phone video up to about ten minutes (including 4K and iPhone HEVC), and long recordings of 30 minutes or more.
- Phones and laptops, any modern browser; WebGPU when present, WASM otherwise.
- Long jobs: progress must stay legible for many minutes, output streams to disk rather than memory, and the visitor gets clear feedback (visual and haptic) at each milestone.

## Capabilities and Constraints

- Detection: a nano YOLO face model (WIDER FACE) plus a nano YOLO pose model whose keypoints place the head when the face is not visible. The anonymized region is the whole head.
- Edge cases that must be covered: faces turned away or in profile, partial faces and heads cut off by the frame edge, small faces in crowds (tiled inference), faces that blink in and out of detection across video frames.
- Effects: pixelate, blur, solid fill, noise, with intensity and shape settings; secure by default (detail destroyed before the effect so it cannot be reversed).
- Output strips all metadata (EXIF, GPS, container location atoms). Audio can be kept or removed.
- Review before export: the visitor sees what will be covered and can add or remove regions on photos.
- Privacy is structural: strict CSP, no third-party requests, no analytics, self-hosted fonts and models.
- Model weights are AGPL-3.0 (Ultralytics), so the project is AGPL-3.0 and public. WIDER FACE training data is licensed for non-commercial research.
- Undecided: whether long jobs can resume after the tab closes; manual region editing for video.

## Brand Commitments

- Working name "Anonymizer", from the URL; not otherwise confirmed.
- Binding visual constraint from the owner: "swiss mono design language or something similarly clean".
- Palette direction the owner approved: neutral white ground with ink, one International Orange accent, dark mode following the system setting.
- Must look beautiful and give visible progress plus haptic feedback.

## Evidence on Hand

None. No testimonials, user counts, benchmarks or press exist; do not invent any. No sample media with real faces may be committed to the repository.

## Product Principles

1. A missed face is the worst outcome; bias every default toward covering too much.
2. Nothing leaves the device, and the page proves it rather than claims it.
3. Irreversible by default; reversible effects are an explicit choice.
4. Simple for a stressed first-time visitor, precise for someone who checks the result frame by frame.
5. Honest about limits: say what was found, what was covered, and what the visitor should still check.

## Accessibility & Inclusion

WCAG 2.2 AA. Full keyboard operation, visible focus, reduced-motion support, haptics only as a supplement to visible feedback, and progress announced to screen readers.
