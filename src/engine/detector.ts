import type * as Ort from 'onnxruntime-web/wasm';
import { mergeRegions, nms, touchesEdge } from './geometry';
import { faceToHead, hasHeadPoint, poseToHead, type PoseDetection } from './heads';
import type { Box, DetailLevel, Region, Size } from './types';

type OrtModule = typeof Ort;

const INPUT = 640;
const PAD_GRAY = 114;
const FACE_URL = '/models/face-yolo11n.onnx';
const POSE_URL = '/models/pose-yolo26n.onnx';
const ORT_BASE = `/ort/${__ORT_VERSION__}/`;
const KPTS = 17;

export type Backend = 'webgpu' | 'wasm';

export interface DetectOptions {
  threshold: number;
  padding: number;
  detail: DetailLevel;
  /** Photos are scanned once, so the pose model also runs on tiles. */
  photo?: boolean;
}

interface Candidate extends Box {
  score: number;
  kpts?: Float32Array;
}

/** A square crop of the source, letterboxed into the model input. */
interface Tile {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

/** Written by the build: the runtime binaries, split to fit the host's per-file limit. */
interface RuntimeManifest {
  webgpu: string[];
  wasm: string[];
}

export type LoadProgress = (loaded: number, total: number) => void;

async function fetchWithProgress(url: string, onBytes: (n: number, total: number) => void): Promise<Uint8Array> {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`Could not load ${url} (${res.status})`);
  const total = Number(res.headers.get('content-length')) || 0;
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.byteLength;
    onBytes(got, total);
  }
  return concat(parts, got);
}

function concat(parts: Uint8Array[], size = parts.reduce((n, p) => n + p.byteLength, 0)): Uint8Array {
  const out = new Uint8Array(size);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.byteLength;
  }
  return out;
}

async function webgpuUsable(): Promise<boolean> {
  try {
    const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
    return !!gpu && !!(await gpu.requestAdapter());
  } catch {
    return false;
  }
}

export class Detector {
  private canvas = new OffscreenCanvas(INPUT, INPUT);
  private ctx = this.canvas.getContext('2d', { willReadFrequently: true })!;
  private input = new Float32Array(3 * INPUT * INPUT);
  /** Detection calls share buffers and sessions, so they run one at a time. */
  private lock: Promise<unknown> = Promise.resolve();

  private constructor(
    private ort: OrtModule,
    private face: Ort.InferenceSession,
    private pose: Ort.InferenceSession,
    readonly backend: Backend,
    readonly threads: number,
  ) {}

  /**
   * Load the runtime and both models, all same-origin. WebGPU devices get
   * the WebGPU build of ONNX Runtime; others get the smaller WASM-only build.
   * The binaries are fetched here (not by the runtime) so loading can report
   * progress and so they can arrive in parts.
   */
  static async create(onProgress: LoadProgress): Promise<Detector> {
    const gpu = await webgpuUsable();
    const ort: OrtModule = gpu ? await import('onnxruntime-web/webgpu') : await import('onnxruntime-web/wasm');
    const manifest: RuntimeManifest = await (await fetch(`${ORT_BASE}manifest.json`)).json();
    const runtimeParts = gpu ? manifest.webgpu : manifest.wasm;

    const urls = [FACE_URL, POSE_URL, ...runtimeParts.map((p) => ORT_BASE + p)];
    const loaded = urls.map(() => 0);
    const sizes = urls.map(() => 0);
    const bytes = await Promise.all(
      urls.map((u, i) =>
        fetchWithProgress(u, (n, t) => {
          loaded[i] = n;
          sizes[i] = t || n;
          onProgress(
            loaded.reduce((a, b) => a + b, 0),
            sizes.reduce((a, b) => a + b, 0),
          );
        }),
      ),
    );
    const [faceBytes, poseBytes, ...runtime] = bytes;

    const threads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1;
    ort.env.wasm.wasmPaths = ORT_BASE;
    ort.env.wasm.wasmBinary = concat(runtime).buffer;
    ort.env.wasm.numThreads = threads;

    const make = async (ep: Backend) => {
      const opts: Ort.InferenceSession.SessionOptions = { executionProviders: [ep], graphOptimizationLevel: 'all' };
      const face = await ort.InferenceSession.create(faceBytes, opts);
      const pose = await ort.InferenceSession.create(poseBytes, opts);
      const d = new Detector(ort, face, pose, ep, threads);
      await d.warmup();
      return d;
    };

    if (gpu) {
      try {
        return await make('webgpu');
      } catch (e) {
        // The WebGPU build also carries the CPU backend; no second download.
        console.warn('WebGPU session failed, using WASM', e);
      }
    }
    return make('wasm');
  }

  private async warmup(): Promise<void> {
    const t = new this.ort.Tensor('float32', new Float32Array(3 * INPUT * INPUT), [1, 3, INPUT, INPUT]);
    await this.face.run({ [this.face.inputNames[0]]: t });
    await this.pose.run({ [this.pose.inputNames[0]]: t });
  }

  /**
   * Find every head in one frame. Faces are searched on the full frame and,
   * depending on detail, on overlapping edge-aligned tiles so small faces in
   * large frames are not shrunk away. The pose model places heads the face
   * model cannot see. Candidates touching the real frame edge get a lower
   * bar, because a face cut off by the frame scores lower than a whole one.
   */
  detect(src: CanvasImageSource, frame: Size, o: DetectOptions): Promise<Region[]> {
    const run = this.lock.then(() => this.detectNow(src, frame, o));
    this.lock = run.catch(() => undefined);
    return run;
  }

  private async detectNow(src: CanvasImageSource, frame: Size, o: DetectOptions): Promise<Region[]> {
    const regions: Region[] = [];
    const full: Tile = { sx: 0, sy: 0, sw: frame.width, sh: frame.height };

    const faceTiles = [full, ...tilesFor(frame, o.detail)];
    for (const tile of faceTiles) {
      const cands = await this.run(this.face, src, tile, frame, o.threshold, 0);
      for (const c of cands) regions.push(faceToHead(c, c.score, frame, o.padding));
    }

    const poseTiles = o.detail === 'maximum' || o.photo ? [full, ...tilesFor(frame, 'high')] : [full];
    for (const tile of poseTiles) {
      const cands = await this.run(this.pose, src, tile, frame, o.threshold, KPTS);
      for (const c of cands) {
        // A tile can cut a body apart: a torso, or arms alone, say nothing
        // about where the head is. Tiles only add heads they can see; the
        // full-frame pass places heads that are truly out of view.
        if (tile !== full && !(c.kpts && hasHeadPoint(c.kpts))) continue;
        const r = poseToHead(c as PoseDetection, frame, o.padding);
        if (r && r.score >= o.threshold * 0.5) regions.push(r);
      }
    }
    return mergeRegions(regions);
  }

  private async run(
    session: Ort.InferenceSession,
    src: CanvasImageSource,
    tile: Tile,
    frame: Size,
    threshold: number,
    nk: number,
  ): Promise<Candidate[]> {
    const scale = Math.min(INPUT / tile.sw, INPUT / tile.sh);
    const dw = tile.sw * scale;
    const dh = tile.sh * scale;
    const ox = (INPUT - dw) / 2;
    const oy = (INPUT - dh) / 2;

    const ctx = this.ctx;
    ctx.fillStyle = `rgb(${PAD_GRAY},${PAD_GRAY},${PAD_GRAY})`;
    ctx.fillRect(0, 0, INPUT, INPUT);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, tile.sx, tile.sy, tile.sw, tile.sh, ox, oy, dw, dh);
    const px = ctx.getImageData(0, 0, INPUT, INPUT).data;
    const plane = INPUT * INPUT;
    const inp = this.input;
    for (let i = 0, p = 0; i < plane; i++, p += 4) {
      inp[i] = px[p] / 255;
      inp[i + plane] = px[p + 1] / 255;
      inp[i + 2 * plane] = px[p + 2] / 255;
    }
    const tensor = new this.ort.Tensor('float32', inp, [1, 3, INPUT, INPUT]);
    const out = await session.run({ [session.inputNames[0]]: tensor });
    const t = out[session.outputNames[0]];
    const data = t.data as Float32Array;
    const [, a, b] = t.dims as number[];

    // Map model coordinates back to source pixels.
    const mx = (x: number) => tile.sx + (x - ox) / scale;
    const my = (y: number) => tile.sy + (y - oy) / scale;
    const edgeMargin = Math.max(frame.width, frame.height) * 0.01;
    const floor = threshold * 0.6;

    const cands: Candidate[] = [];
    const accept = (c: Candidate) => {
      if (c.score >= threshold || (c.score >= floor && touchesEdge(c, frame, edgeMargin))) cands.push(c);
    };

    if (a < b) {
      // Raw head, channels first: [cx, cy, w, h, class scores..., keypoints...] x N.
      const C = a;
      const N = b;
      const nc = C - 4 - nk * 3;
      for (let j = 0; j < N; j++) {
        let score = 0;
        for (let k = 0; k < nc; k++) score = Math.max(score, data[(4 + k) * N + j]);
        if (score < floor) continue;
        const cx = data[j];
        const cy = data[N + j];
        const w = data[2 * N + j];
        const h = data[3 * N + j];
        const c: Candidate = { x1: mx(cx - w / 2), y1: my(cy - h / 2), x2: mx(cx + w / 2), y2: my(cy + h / 2), score };
        if (nk) {
          const kp = new Float32Array(nk * 3);
          for (let k = 0; k < nk; k++) {
            const base = (4 + nc + k * 3) * N + j;
            kp[k * 3] = mx(data[base]);
            kp[k * 3 + 1] = my(data[base + N]);
            kp[k * 3 + 2] = data[base + 2 * N];
          }
          c.kpts = kp;
        }
        accept(c);
      }
      return nms(cands, 0.45);
    }

    // End-to-end head, rows: [x1, y1, x2, y2, score, class, keypoints...] x N.
    const N = a;
    const C = b;
    for (let j = 0; j < N; j++) {
      const r = j * C;
      const score = data[r + 4];
      if (score < floor) continue;
      const c: Candidate = { x1: mx(data[r]), y1: my(data[r + 1]), x2: mx(data[r + 2]), y2: my(data[r + 3]), score };
      if (nk) {
        const kp = new Float32Array(nk * 3);
        for (let k = 0; k < nk; k++) {
          kp[k * 3] = mx(data[r + 6 + k * 3]);
          kp[k * 3 + 1] = my(data[r + 7 + k * 3]);
          kp[k * 3 + 2] = data[r + 8 + k * 3];
        }
        c.kpts = kp;
      }
      accept(c);
    }
    return nms(cands, 0.7);
  }
}

/**
 * Overlapping square tiles aligned to the frame edges (first tile starts at
 * 0, last ends at the far edge), so a face at the border is seen at tile
 * scale, not shrunk with the whole frame. Overlap keeps any face that fits
 * in the overlap whole in at least one tile.
 */
export function tilesFor(frame: Size, detail: DetailLevel): Tile[] {
  const long = Math.max(frame.width, frame.height);
  if (detail === 'standard' || long <= INPUT * 1.5) return [];
  const overlap = 0.2;
  // high: about 2x2 on 1080p; maximum: tiles of at most 1024 px, which keeps
  // a 20 px face around 12 px at model scale on a 12 MP photo.
  const side =
    detail === 'maximum'
      ? Math.round(Math.min(Math.max(long / 3, INPUT), INPUT * 1.6))
      : Math.round(Math.min(Math.max(long / 1.8, INPUT), INPUT * 2));
  const steps = (len: number) => {
    if (len <= side) return [0];
    const n = Math.ceil((len - side) / (side * (1 - overlap))) + 1;
    return Array.from({ length: n }, (_, i) => Math.round(((len - side) * i) / (n - 1)));
  };
  const tiles: Tile[] = [];
  for (const sy of steps(frame.height)) {
    for (const sx of steps(frame.width)) {
      tiles.push({ sx, sy, sw: Math.min(side, frame.width), sh: Math.min(side, frame.height) });
    }
  }
  return tiles;
}
