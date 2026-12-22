# Anonymizer

Find and destroy faces and heads in photos and video, entirely in the browser. Nothing is uploaded.

**https://anonymizer.marshall.nexus**

## What it does

- **Whole heads, not just faces.** A face detector (YOLO11n, trained on WIDER FACE) finds faces, including small ones in crowds via overlapping tiles. A body-pose detector (YOLO26n-pose) places heads the face detector can't see: people turned away, in profile, looking down, or cut off by the edge of the frame.
- **Video, frame by frame, in two passes.** Every frame is scanned first. Detections are then linked into tracks across the whole timeline and gaps are filled in both directions, so a head the detector misses for a moment, or only catches as someone enters or leaves the frame, stays covered. Then every frame is drawn again and encoded to a new MP4.
- **Effects that can't be undone.** Pixelate, blur, solid fill or noise. Pixelate and blur start from a destroyed record of the head: a coarse grid anchored to the head (not the frame), with keyed noise fixed for the whole file and 16-level quantization, so neither deconvolution nor averaging across frames recovers it.
- **Nothing carried over.** Photos are re-encoded from raw pixels (no EXIF, GPS, XMP or embedded thumbnail). Videos are written as new files with no metadata tags and no creation time. Audio is kept unchanged unless you remove it.
- **Review.** Photos open in a review step: tap a head to switch it off, drag to cover anything missed.
- **Saving.** On iPhone and iPad, Save opens the share sheet; choose Save Image or Save Video to put the result in Photos (several files go in one sheet). Elsewhere, Save downloads the file; several photos download as one zip. Video is encoded as H.264 with AAC audio where the browser can, so Photos accepts it.
- **Private by construction.** Strict Content Security Policy (`connect-src 'self'`), no third-party requests, self-hosted fonts and models, and offline support after the first visit.

No detector is perfect. Check every photo where no heads were found, and play videos through before you publish. Voices, tattoos, clothing, name badges, vehicles and places can identify people too. A known gap: a person seen from behind whose body the pose model can't see (for example a child on someone's shoulders) may not be covered; use the review step.

## How it is built

- Svelte 5 + TypeScript + Vite, a single screen.
- [ONNX Runtime Web](https://onnxruntime.ai/) in a Web Worker: the WebGPU build where WebGPU works, the smaller WASM build (multithreaded via cross-origin isolation) otherwise. Runtime binaries are served same-origin in parts under 20 MiB.
- [Mediabunny](https://mediabunny.dev/) on WebCodecs for decoding and encoding video; output streams to the origin-private file system, so long recordings don't fill memory.
- Static assets on Cloudflare Workers.

Source layout: `src/engine/` holds detection, head geometry, tracking, effects and the video and photo pipelines; `src/ui/` holds the interface; `DESIGN.md` records the visual system.

## Development

Everything comes from the Nix flake: Node, wrangler, the npm dependencies (from `package-lock.json`), the model weights (pinned by hash), and the design tooling.

```sh
nix develop            # dev shell; links node_modules and public/models
npm run dev            # local dev server
npm run check          # type check
nix build              # production build in ./result
```

Deploy (needs `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` in the environment):

```sh
nix run .#deploy
```

## Models and licenses

- Face: [YOLOv11n face detection](https://huggingface.co/AdamCodd/YOLOv11n-face-detection), fine-tuned from Ultralytics YOLO11n on WIDER FACE.
- Pose: [Ultralytics YOLO26n-pose](https://github.com/ultralytics/assets/releases/tag/v8.4.0), AGPL-3.0.
- WIDER FACE is licensed for non-commercial research use.

Because the Ultralytics weights are AGPL-3.0, this project is licensed under the [GNU AGPL-3.0](LICENSE).
