import { iou, isVisible, mergeRegions } from './geometry';
import type { Box, Region, Size } from './types';

export interface TrackOptions {
  fps: number;
  /** Longest run of missed frames bridged by interpolation, in seconds. */
  maxGapSeconds: number;
  /** How long a head stays covered before its first and after its last detection. */
  padSeconds: number;
  /** Detection stride (1 = every frame). Gaps up to the stride are always bridged. */
  stride: number;
}

export const DEFAULT_TRACK_OPTIONS: Omit<TrackOptions, 'fps'> = {
  maxGapSeconds: 0.8,
  padSeconds: 0.5,
  stride: 1,
};

interface Track {
  t: number[];
  boxes: Region[];
}

const center = (b: Box) => [(b.x1 + b.x2) / 2, (b.y1 + b.y2) / 2] as const;
const size = (b: Box) => Math.max(b.x2 - b.x1, b.y2 - b.y1);

function shift(b: Region, dx: number, dy: number, grow: number): Region {
  const [cx, cy] = center(b);
  const hw = ((b.x2 - b.x1) / 2) * grow;
  const hh = ((b.y2 - b.y1) / 2) * grow;
  return { ...b, x1: cx + dx - hw, y1: cy + dy - hh, x2: cx + dx + hw, y2: cy + dy + hh, source: 'track' };
}

function lerp(a: Region, b: Region, f: number): Region {
  return {
    x1: a.x1 + (b.x1 - a.x1) * f,
    y1: a.y1 + (b.y1 - a.y1) * f,
    x2: a.x2 + (b.x2 - a.x2) * f,
    y2: a.y2 + (b.y2 - a.y2) * f,
    score: Math.min(a.score, b.score),
    source: 'track',
    partial: a.partial || b.partial,
  };
}

/** Mean per-frame centre motion over up to `n` observations at one end of a track. */
function velocity(tr: Track, fromEnd: boolean, n = 5): [number, number] {
  const len = tr.t.length;
  if (len < 2) return [0, 0];
  const i0 = fromEnd ? Math.max(0, len - n) : 0;
  const i1 = fromEnd ? len - 1 : Math.min(len - 1, n - 1);
  const dt = tr.t[i1] - tr.t[i0];
  if (dt <= 0) return [0, 0];
  const [ax, ay] = center(tr.boxes[i0]);
  const [bx, by] = center(tr.boxes[i1]);
  return [(bx - ax) / dt, (by - ay) / dt];
}

/**
 * Link per-frame detections into tracks and return per-frame regions with
 * the holes filled. Because the whole video has been scanned first, gaps are
 * filled in both directions: a head the detector loses for a few frames
 * stays covered, and so do the frames just before it was first found (it
 * was entering, turning, or too blurred to detect) and just after it was
 * last seen (it was leaving the frame; its motion is extrapolated until the
 * box is fully outside).
 */
export function fillTracks(frames: Region[][], frame: Size, opts: TrackOptions): Region[][] {
  const n = frames.length;
  const maxGap = Math.max(Math.round(opts.maxGapSeconds * opts.fps), opts.stride * 2 + 1, 3);
  const pad = Math.max(Math.round(opts.padSeconds * opts.fps), opts.stride);

  const tracks: Track[] = [];
  let active: Track[] = [];
  for (let t = 0; t < n; t++) {
    const dets = frames[t];
    const used = new Set<number>();
    const pairs: { tr: Track; di: number; s: number }[] = [];
    for (const tr of active) {
      const last = tr.boxes[tr.boxes.length - 1];
      const gap = t - tr.t[tr.t.length - 1];
      const [vx, vy] = velocity(tr, true);
      const pred = shift(last, vx * gap, vy * gap, 1);
      const [px, py] = center(pred);
      const ps = size(pred);
      dets.forEach((d, di) => {
        const o = iou(pred, d);
        const [dx, dy] = center(d);
        const near = Math.hypot(dx - px, dy - py) < 0.6 * Math.max(ps, size(d));
        if (o > 0.15 || near) pairs.push({ tr, di, s: o + (near ? 0.1 : 0) });
      });
    }
    pairs.sort((a, b) => b.s - a.s);
    const matched = new Set<Track>();
    for (const p of pairs) {
      if (matched.has(p.tr) || used.has(p.di)) continue;
      matched.add(p.tr);
      used.add(p.di);
      p.tr.t.push(t);
      p.tr.boxes.push(dets[p.di]);
    }
    dets.forEach((d, di) => {
      if (used.has(di)) return;
      const tr: Track = { t: [t], boxes: [d] };
      tracks.push(tr);
      active.push(tr);
    });
    active = active.filter((tr) => t - tr.t[tr.t.length - 1] <= maxGap);
  }

  const out: Region[][] = frames.map((f) => [...f]);
  for (const tr of tracks) {
    // Bridge gaps between observations.
    for (let i = 1; i < tr.t.length; i++) {
      const ta = tr.t[i - 1];
      const tb = tr.t[i];
      for (let t = ta + 1; t < tb; t++) out[t].push(lerp(tr.boxes[i - 1], tr.boxes[i], (t - ta) / (tb - ta)));
    }
    // Lead in: run the first box backwards along its motion, growing slowly.
    const [v0x, v0y] = velocity(tr, false);
    const first = tr.boxes[0];
    for (let j = 1; j <= pad; j++) {
      const t = tr.t[0] - j;
      if (t < 0) break;
      const b = shift(first, -v0x * j, -v0y * j, 1 + 0.01 * j);
      if (!isVisible(b, frame)) break;
      out[t].push(b);
    }
    // Lead out: the same forwards from the last box.
    const [v1x, v1y] = velocity(tr, true);
    const last = tr.boxes[tr.boxes.length - 1];
    const tl = tr.t[tr.t.length - 1];
    for (let j = 1; j <= pad; j++) {
      const t = tl + j;
      if (t >= n) break;
      const b = shift(last, v1x * j, v1y * j, 1 + 0.01 * j);
      if (!isVisible(b, frame)) break;
      out[t].push(b);
    }
  }
  return out.map((f) => (f.length > 1 ? mergeRegions(f) : f));
}
