import {
  ALL_FORMATS,
  BlobSource,
  getFirstEncodableAudioCodec,
  getFirstEncodableVideoCodec,
  CanvasSink,
  Conversion,
  Input,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
  StreamTarget,
} from 'mediabunny';
import type { Detector } from './detector';
import { Anonymizer } from './effects';
import { outputName } from './image';
import { createOutput } from './opfs';
import type { Progress, Response } from './protocol';
import { sized } from './geometry';
import { DEFAULT_TRACK_OPTIONS, fillTracks } from './tracker';
import type { Region, Settings, Size } from './types';

/** Long side of the frames the detector scans; tiles recover small faces. */
const SCAN_LONG_SIDE = 1920;
const PREVIEW_EVERY_MS = 700;
const PREVIEW_LONG_SIDE = 640;

export interface VideoJobControl {
  canceled: boolean;
  conversion?: Conversion;
}

type Post = (msg: Response, transfer?: Transferable[]) => void;

class Rate {
  private times: number[] = [];
  tick(): void {
    const now = performance.now();
    this.times.push(now);
    while (this.times.length > 2 && now - this.times[0] > 3000) this.times.shift();
  }
  get perSecond(): number {
    const n = this.times.length;
    if (n < 2) return 0;
    return ((n - 1) * 1000) / (this.times[n - 1] - this.times[0]);
  }
}

function nearestIndex(sorted: number[], t: number): number {
  let lo = 0;
  let hi = sorted.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] < t) lo = mid + 1;
    else hi = mid;
  }
  if (lo > 0 && Math.abs(sorted[lo - 1] - t) < Math.abs(sorted[lo] - t)) lo--;
  return lo;
}

async function preview(source: CanvasImageSource & { width: number; height: number }, regions: Region[] | null, scale: number): Promise<ImageBitmap> {
  const f = Math.min(1, PREVIEW_LONG_SIDE / Math.max(source.width, source.height));
  const w = Math.max(1, Math.round(source.width * f));
  const h = Math.max(1, Math.round(source.height * f));
  const c = new OffscreenCanvas(w, h);
  const ctx = c.getContext('2d')!;
  ctx.drawImage(source, 0, 0, w, h);
  if (regions) {
    // Scan preview: outline what was found, in display pixels scaled down.
    ctx.strokeStyle = '#ff4f00';
    ctx.lineWidth = 2;
    const k = f / scale;
    for (const r of regions) ctx.strokeRect(r.x1 * k, r.y1 * k, (r.x2 - r.x1) * k, (r.y2 - r.y1) * k);
  }
  return c.transferToImageBitmap();
}

/**
 * Two passes over the video.
 *
 * Scan: decode every frame at scan resolution and find heads. Nothing is
 * written yet. Track: link detections across the whole timeline and fill
 * gaps in both directions. Render: decode again at full resolution, destroy
 * every region, and encode a fresh MP4 that streams to disk. The output
 * container is written from scratch with no metadata tags, so creation
 * dates, device names and GPS from the original never carry over.
 */
export async function runVideo(
  id: string,
  file: File,
  s: Settings,
  detector: Detector,
  post: Post,
  ctl: VideoJobControl,
): Promise<void> {
  const progress = (p: Omit<Progress, 'type' | 'id'>) => post({ type: 'progress', id, ...p });
  const warnings: string[] = [];

  using input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack().catch(() => null);
  if (!track) throw new Error("This file has no video track this browser can read.");
  if (!(await track.canDecode())) {
    const codec = (await track.getCodec()) ?? 'unknown';
    throw new Error(`This browser can't decode ${codec.toUpperCase()} video. Try Chrome, or convert the file to H.264 MP4.`);
  }

  const display: Size = { width: track.displayWidth, height: track.displayHeight };
  const stats = await track.computePacketStats();
  const totalFrames = Math.max(1, stats.packetCount);
  const fps = stats.averagePacketRate > 0 ? stats.averagePacketRate : 30;

  const long = Math.max(display.width, display.height);
  const scanScale = Math.min(1, SCAN_LONG_SIDE / long);
  const scan: Size = {
    width: Math.max(2, Math.round((display.width * scanScale) / 2) * 2),
    height: Math.max(2, Math.round((display.height * scanScale) / 2) * 2),
  };
  const toDisplay = display.width / scan.width;
  const duration = await track.computeDuration().catch(() => totalFrames / fps);
  post({ type: 'video-info', id, width: display.width, height: display.height, fps, frames: totalFrames, duration, backend: detector.backend });

  // Pass 1: scan.
  const sink = new CanvasSink(track, { width: scan.width, height: scan.height, fit: 'fill', poolSize: 2 });
  const timestamps: number[] = [];
  const frames: Region[][] = [];
  const rate = new Rate();
  let lastPreview = 0;
  let maxHeads = 0;
  let sentHits = 0;
  const flushHits = () => {
    const hits = new Uint8Array(frames.length - sentHits);
    for (let i = sentHits; i < frames.length; i++) hits[i - sentHits] = frames[i].length ? 1 : 0;
    post({ type: 'coverage', id, offset: sentHits, total: Math.max(frames.length, totalFrames), hits }, [hits.buffer]);
    sentHits = frames.length;
  };
  for await (const wc of sink.canvases()) {
    if (ctl.canceled) return;
    const regions = (await detector.detect(wc.canvas, scan, { threshold: s.threshold, detail: s.detail })).map(
      (r) => ({ ...r, x1: r.x1 * toDisplay, y1: r.y1 * toDisplay, x2: r.x2 * toDisplay, y2: r.y2 * toDisplay }),
    );
    timestamps.push(wc.timestamp);
    frames.push(regions);
    maxHeads = Math.max(maxHeads, regions.length);
    rate.tick();
    const done = frames.length;
    const r = rate.perSecond;
    progress({ stage: 'scan', done, total: Math.max(done, totalFrames), rate: r, eta: r ? (totalFrames - done) / r + totalFrames / Math.max(r * 2.5, 1) : undefined });
    const now = performance.now();
    if (now - lastPreview > PREVIEW_EVERY_MS) {
      lastPreview = now;
      flushHits();
      const bmp = await preview(wc.canvas, sized(regions, s.size), toDisplay);
      post({ type: 'preview', id, bitmap: bmp, regions: regions.length }, [bmp]);
    }
  }
  if (!frames.length) throw new Error('No frames could be decoded from this video.');
  flushHits();

  // Track: link and fill across the timeline.
  progress({ stage: 'track', done: 0, total: 1 });
  const filled = fillTracks(frames, display, { fps, ...DEFAULT_TRACK_OPTIONS });
  const covered = filled.reduce((n, f) => n + (f.length ? 1 : 0), 0);
  const finalHits = new Uint8Array(filled.map((f) => (f.length ? 1 : 0)));
  post({ type: 'coverage', id, offset: 0, total: filled.length, hits: finalHits, final: true }, [finalHits.buffer]);
  progress({ stage: 'track', done: 1, total: 1 });
  if (ctl.canceled) return;

  // Pass 2: render and encode.
  const out = await createOutput(outputName(file.name, 'mp4'));
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: false }),
    target: new StreamTarget(out.stream as WritableStream, { chunked: true, chunkSize: 8 * 1024 * 1024 }),
  });

  // Photos on iPhone only takes video it plays natively: H.264 (or HEVC)
  // with AAC audio. Prefer those whenever this browser can encode them; AAC
  // from the source is then copied untouched.
  const videoCodec =
    (await getFirstEncodableVideoCodec(['avc', 'hevc'], { width: display.width, height: display.height, quality: QUALITY_HIGH })) ??
    undefined;
  const audioTrack = s.keepAudio ? await input.getPrimaryAudioTrack().catch(() => null) : null;
  const audioCodec = audioTrack
    ? ((await getFirstEncodableAudioCodec(['aac'], {
        numberOfChannels: audioTrack.numberOfChannels,
        sampleRate: audioTrack.sampleRate,
      })) ?? undefined)
    : undefined;

  const canvas = new OffscreenCanvas(display.width, display.height);
  const ctx = canvas.getContext('2d')!;
  const anon = new Anonymizer();
  const renderRate = new Rate();
  let rendered = 0;
  lastPreview = 0;

  const conversion = await Conversion.init({
    input,
    output,
    tracks: 'primary',
    // No tags at all, and no creation time (the muxer would stamp the current time).
    tags: { creationTime: null },
    video: {
      allowTransformationMetadata: false,
      forceTranscode: true,
      codec: videoCodec,
      quality: QUALITY_HIGH,
      processedWidth: display.width,
      processedHeight: display.height,
      process: async (sample) => {
        sample.drawWithFit(ctx, { fit: 'fill' });
        const regions = filled[nearestIndex(timestamps, sample.timestamp)] ?? [];
        anon.apply(ctx, display, regions, s);
        rendered++;
        renderRate.tick();
        const r = renderRate.perSecond;
        progress({ stage: 'render', done: rendered, total: Math.max(rendered, frames.length), rate: r, eta: r ? (frames.length - rendered) / r : undefined });
        const now = performance.now();
        if (now - lastPreview > PREVIEW_EVERY_MS) {
          lastPreview = now;
          const bmp = await preview(canvas, null, 1);
          post({ type: 'preview', id, bitmap: bmp }, [bmp]);
        }
        return canvas;
      },
    },
    audio: s.keepAudio ? { codec: audioCodec, quality: QUALITY_HIGH } : { discard: true },
  });
  ctl.conversion = conversion;

  if (!conversion.isValid) {
    await out.discard();
    const why = conversion.discardedTracks.find((d) => d.track.isVideoTrack())?.reason ?? 'unknown';
    throw new Error(
      why === 'no_encodable_target_codec'
        ? `This browser can't encode video at ${display.width}×${display.height}. Try Chrome on a computer.`
        : `This video can't be converted here (${why.replaceAll('_', ' ')}).`,
    );
  }
  for (const d of conversion.discardedTracks) {
    if (d.track.isAudioTrack() && d.reason !== 'discarded_by_user') warnings.push('The audio track could not be kept in this browser, so the output is silent.');
  }

  try {
    await conversion.execute();
  } catch (e) {
    await out.discard();
    if (ctl.canceled) return;
    throw e;
  }
  if (ctl.canceled) {
    await out.discard();
    return;
  }
  progress({ stage: 'encode', done: 1, total: 1 });
  const f = await out.file();
  post({ type: 'done', id, file: new File([f], f.name, { type: 'video/mp4' }), covered, frames: frames.length, maxHeads, warnings });
}
