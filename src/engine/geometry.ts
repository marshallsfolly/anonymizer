import type { Box, Region, Size } from './types';

export const area = (b: Box): number => Math.max(0, b.x2 - b.x1) * Math.max(0, b.y2 - b.y1);

export function intersect(a: Box, b: Box): Box {
  return {
    x1: Math.max(a.x1, b.x1),
    y1: Math.max(a.y1, b.y1),
    x2: Math.min(a.x2, b.x2),
    y2: Math.min(a.y2, b.y2),
  };
}

export function iou(a: Box, b: Box): number {
  const i = area(intersect(a, b));
  if (i <= 0) return 0;
  return i / (area(a) + area(b) - i);
}

/** Share of `a` that lies inside `b`. */
export function containment(a: Box, b: Box): number {
  const aa = area(a);
  return aa > 0 ? area(intersect(a, b)) / aa : 0;
}

export function union(a: Box, b: Box): Box {
  return {
    x1: Math.min(a.x1, b.x1),
    y1: Math.min(a.y1, b.y1),
    x2: Math.max(a.x2, b.x2),
    y2: Math.max(a.y2, b.y2),
  };
}

export function clampToFrame(b: Box, f: Size): Box {
  return {
    x1: Math.max(0, Math.min(f.width, b.x1)),
    y1: Math.max(0, Math.min(f.height, b.y1)),
    x2: Math.max(0, Math.min(f.width, b.x2)),
    y2: Math.max(0, Math.min(f.height, b.y2)),
  };
}

export function scaleAround(b: Box, sx: number, sy = sx): Box {
  const cx = (b.x1 + b.x2) / 2;
  const cy = (b.y1 + b.y2) / 2;
  const hw = ((b.x2 - b.x1) / 2) * sx;
  const hh = ((b.y2 - b.y1) / 2) * sy;
  return { x1: cx - hw, y1: cy - hh, x2: cx + hw, y2: cy + hh };
}

/** True when the box comes within `margin` px of any frame edge or crosses it. */
export function touchesEdge(b: Box, f: Size, margin: number): boolean {
  return b.x1 <= margin || b.y1 <= margin || b.x2 >= f.width - margin || b.y2 >= f.height - margin;
}

export function isVisible(b: Box, f: Size): boolean {
  return b.x2 > 0 && b.y2 > 0 && b.x1 < f.width && b.y1 < f.height;
}

/**
 * Merge regions that describe the same head. Recall comes first, so merged
 * regions take the union of their boxes rather than the best-scoring one:
 * a face box and a pose-derived head box for the same person, or two halves
 * of a face split across tiles, become one region covering both.
 */
export function mergeRegions(regions: Region[], iouThresh = 0.3, containThresh = 0.55): Region[] {
  const sorted = [...regions].sort((a, b) => b.score - a.score);
  const out: Region[] = [];
  for (const r of sorted) {
    let merged = false;
    for (let i = 0; i < out.length; i++) {
      const o = out[i];
      if (iou(r, o) > iouThresh || containment(r, o) > containThresh || containment(o, r) > containThresh) {
        const u = union(o, r);
        out[i] = {
          ...u,
          score: Math.max(o.score, r.score),
          source: o.source,
          partial: o.partial || r.partial,
        };
        merged = true;
        break;
      }
    }
    if (!merged) out.push({ ...r });
  }
  // A union can newly overlap a neighbour; one more pass settles it.
  return out.length < regions.length ? mergeRegionsOnce(out, iouThresh, containThresh) : out;
}

function mergeRegionsOnce(regions: Region[], iouThresh: number, containThresh: number): Region[] {
  const out: Region[] = [];
  for (const r of regions) {
    const hit = out.findIndex(
      (o) => iou(r, o) > iouThresh || containment(r, o) > containThresh || containment(o, r) > containThresh,
    );
    if (hit >= 0) {
      const o = out[hit];
      out[hit] = { ...union(o, r), score: Math.max(o.score, r.score), source: o.source, partial: o.partial || r.partial };
    } else out.push(r);
  }
  return out;
}

/**
 * Apply the visitor's size setting: scale each detected head around its
 * centre. Regions the visitor drew by hand keep exactly the size drawn.
 */
export function sized(regions: Region[], percent: number): Region[] {
  const k = percent / 100;
  if (k === 1) return regions;
  return regions.map((r) => (r.source === 'manual' ? r : { ...r, ...scaleAround(r, k) }));
}

/** Plain greedy non-maximum suppression over scored boxes (model output). */
export function nms<T extends Box & { score: number }>(boxes: T[], thresh: number): T[] {
  const sorted = [...boxes].sort((a, b) => b.score - a.score);
  const keep: T[] = [];
  for (const b of sorted) {
    if (keep.every((k) => iou(k, b) <= thresh)) keep.push(b);
  }
  return keep;
}
