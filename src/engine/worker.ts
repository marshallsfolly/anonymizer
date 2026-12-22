/// <reference lib="webworker" />
import { Detector } from './detector';
import { analyzeImage, loadImage, renderImage, reviewBitmap, type LoadedImage } from './image';
import { clearOutputs } from './opfs';
import type { Request, Response } from './protocol';
import { runVideo, type VideoJobControl } from './video';

const scope = self as unknown as DedicatedWorkerGlobalScope;
const post = (msg: Response, transfer: Transferable[] = []) => scope.postMessage(msg, transfer);

let detector: Promise<Detector> | null = null;
const images = new Map<string, LoadedImage>();
const videos = new Map<string, VideoJobControl>();
/** Cancels that arrive while a job is still queued. */
const canceledEarly = new Set<string>();

function getDetector(): Promise<Detector> {
  detector ??= Detector.create((loaded, total) => post({ type: 'load-progress', loaded, total })).then((d) => {
    post({ type: 'ready', backend: d.backend, threads: d.threads });
    return d;
  });
  detector.catch(() => (detector = null));
  return detector;
}

function message(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/**
 * Videos run one at a time (decoders and encoders are heavy on phones);
 * photos queue separately, so a photo added during a long video is scanned
 * between its frames instead of waiting for the whole video. The detector
 * itself serializes the calls.
 */
let videoQueue: Promise<void> = Promise.resolve();
let photoQueue: Promise<void> = Promise.resolve();
function enqueueVideo(task: () => Promise<void>): void {
  videoQueue = videoQueue.then(task, task);
}
function enqueuePhoto(task: () => Promise<void>): void {
  photoQueue = photoQueue.then(task, task);
}

scope.onmessage = (ev: MessageEvent<Request>) => {
  const req = ev.data;
  switch (req.type) {
    case 'init':
      void clearOutputs();
      getDetector().catch((e) => post({ type: 'error', message: message(e) }));
      return;

    case 'analyze-image':
      enqueuePhoto(async () => {
        try {
          post({ type: 'progress', id: req.id, stage: 'load', done: 0, total: 1 });
          const d = await getDetector();
          const img = await loadImage(req.file);
          post({ type: 'progress', id: req.id, stage: 'scan', done: 0, total: 1 });
          const regions = await analyzeImage(img, d, req.settings);
          images.set(req.id, img);
          const bitmap = await reviewBitmap(img);
          post(
            {
              type: 'analyzed',
              id: req.id,
              width: img.size.width,
              height: img.size.height,
              regions,
              bitmap,
              downscaled: img.downscaled,
            },
            [bitmap],
          );
        } catch (e) {
          post({ type: 'error', id: req.id, message: message(e) });
        }
      });
      return;

    case 'render-image':
      // Rendering needs no detector: run straight away.
      void (async () => {
        const img = images.get(req.id);
        if (!img) return post({ type: 'error', id: req.id, message: 'This photo is no longer loaded. Add it again.' });
        try {
          post({ type: 'progress', id: req.id, stage: 'render', done: 0, total: 1 });
          const file = await renderImage(img, req.regions, req.settings);
          const warnings = img.downscaled
            ? [`Saved at ${img.size.width}×${img.size.height}: this browser can't hold the full-resolution photo.`]
            : [];
          post({ type: 'done', id: req.id, file, covered: req.regions.length, warnings });
        } catch (e) {
          post({ type: 'error', id: req.id, message: message(e) });
        } finally {
          img.bitmap.close();
          images.delete(req.id);
        }
      })();
      return;

    case 'drop-image': {
      const img = images.get(req.id);
      img?.bitmap.close();
      images.delete(req.id);
      return;
    }

    case 'video':
      enqueueVideo(async () => {
        const ctl: VideoJobControl = { canceled: canceledEarly.delete(req.id) };
        if (ctl.canceled) return post({ type: 'canceled', id: req.id });
        videos.set(req.id, ctl);
        try {
          post({ type: 'progress', id: req.id, stage: 'load', done: 0, total: 1 });
          const d = await getDetector();
          await runVideo(req.id, req.file, req.settings, d, post, ctl);
          if (ctl.canceled) post({ type: 'canceled', id: req.id });
        } catch (e) {
          post(ctl.canceled ? { type: 'canceled', id: req.id } : { type: 'error', id: req.id, message: message(e) });
        } finally {
          videos.delete(req.id);
        }
      });
      return;

    case 'cancel': {
      const ctl = videos.get(req.id);
      if (ctl) {
        ctl.canceled = true;
        void ctl.conversion?.cancel();
      } else canceledEarly.add(req.id);
      return;
    }
  }
};
