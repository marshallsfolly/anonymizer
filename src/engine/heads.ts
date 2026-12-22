import { touchesEdge } from './geometry';
import type { Box, Region, Size } from './types';

/** A person found by the pose model: box, score and 17 COCO keypoints (x, y, conf). */
export interface PoseDetection extends Box {
  score: number;
  kpts: Float32Array;
}

// COCO keypoint indices.
const NOSE = 0;
const L_EYE = 1;
const R_EYE = 2;
const L_EAR = 3;
const R_EAR = 4;
const L_SHOULDER = 5;
const R_SHOULDER = 6;

/** WIDER FACE boxes run roughly 0.8 wide for every 1 tall. */
const FACE_ASPECT = 0.8;

/** Edge band: a box within this share of its own size from the edge counts as cut off. */
const EDGE_BAND = 0.04;

/**
 * Restore the full extent of a face the frame edge cut off. The detector only
 * sees the visible part, so a half face at the left edge yields a box half
 * as wide as the real face; expanding that around its own centre would leave
 * the inner side under-covered. The missing side is rebuilt from the other
 * dimension and grown outward, past the edge, anchored on the inner side.
 */
export function restoreCutFace(face: Box, frame: Size): Box {
  const w = face.x2 - face.x1;
  const h = face.y2 - face.y1;
  const mx = Math.max(2, w * EDGE_BAND);
  const my = Math.max(2, h * EDGE_BAND);
  const b = { ...face };

  const wantW = Math.max(w, h * FACE_ASPECT);
  const atL = face.x1 <= mx;
  const atR = face.x2 >= frame.width - mx;
  if (atL && !atR) b.x1 = face.x2 - wantW;
  else if (atR && !atL) b.x2 = face.x1 + wantW;

  const wantH = Math.max(h, w / FACE_ASPECT);
  const atT = face.y1 <= my;
  const atB = face.y2 >= frame.height - my;
  if (atT && !atB) b.y1 = face.y2 - wantH;
  else if (atB && !atT) b.y2 = face.y1 + wantH;
  return b;
}

/**
 * Grow a face box into a whole-head box: hair above, ears at the sides, chin
 * and jaw below. The result is unclipped; drawing clips it to the frame.
 */
export function faceToHead(face: Box, score: number, frame: Size, padding = 1): Region {
  const f = restoreCutFace(face, frame);
  const w = f.x2 - f.x1;
  const h = f.y2 - f.y1;
  const cx = (f.x1 + f.x2) / 2;
  // A frontal face box is about 0.8 wide per 1 tall. A narrower box is a
  // face in profile, whose skull extends well behind it, on a side we can't
  // tell from the box: widen symmetrically to cover both.
  const aspect = w / h;
  const profile = Math.max(0, 0.78 - aspect) * 2.2;
  // Tight whole head at 100%: hair above, ears at the sides, chin below.
  const halfW = w * (0.72 + profile) * padding;
  const top = f.y1 - h * 0.42 * padding;
  const bottom = f.y2 + h * 0.08 * padding;
  const region = { x1: cx - halfW, y1: top, x2: cx + halfW, y2: bottom };
  return { ...region, score, source: 'face', partial: touchesEdge(face, frame, Math.max(2, w * EDGE_BAND)) };
}

/** True when any of nose, eyes or ears is visible. */
export function hasHeadPoint(k: Float32Array, kptThresh = 0.25): boolean {
  return [NOSE, L_EYE, R_EYE, L_EAR, R_EAR].some((i) => k[i * 3 + 2] >= kptThresh);
}

const kx = (k: Float32Array, i: number) => k[i * 3];
const ky = (k: Float32Array, i: number) => k[i * 3 + 1];
const kc = (k: Float32Array, i: number) => k[i * 3 + 2];
const dist = (k: Float32Array, a: number, b: number) => Math.hypot(kx(k, a) - kx(k, b), ky(k, a) - ky(k, b));

/**
 * Place a head from body keypoints. This is what covers people the face
 * model cannot see: turned away, in deep profile, looking down, or with the
 * face itself outside the frame. Size comes from the most generous reliable
 * cue (ears, eyes, nose-to-ear, shoulders), falling back to the person box;
 * position from the visible head points, else above the shoulders, else the
 * top of the person box.
 */
export function poseToHead(p: PoseDetection, frame: Size, padding = 1, kptThresh = 0.25): Region | null {
  const k = p.kpts;
  const vis = (i: number) => kc(k, i) >= kptThresh;
  const pw = p.x2 - p.x1;
  const ph = p.y2 - p.y1;
  if (pw <= 1 || ph <= 1) return null;

  const sizes: number[] = [];
  if (vis(L_EAR) && vis(R_EAR)) sizes.push(dist(k, L_EAR, R_EAR) * 1.35);
  if (vis(L_EYE) && vis(R_EYE)) sizes.push(dist(k, L_EYE, R_EYE) * 2.6);
  if (vis(NOSE) && vis(L_EAR)) sizes.push(dist(k, NOSE, L_EAR) * 1.7);
  if (vis(NOSE) && vis(R_EAR)) sizes.push(dist(k, NOSE, R_EAR) * 1.7);
  const shoulders = vis(L_SHOULDER) && vis(R_SHOULDER);
  if (shoulders) sizes.push(dist(k, L_SHOULDER, R_SHOULDER) * 0.55);

  // Person-box fallbacks. Height assumes a standing figure; when the box is
  // cut by the frame it under-reads, so width carries a floor too.
  const boxGuess = Math.max(pw * 0.3, ph * 0.12);
  let s = sizes.length ? Math.max(...sizes) : boxGuess;
  // Keypoint geometry collapses in profile and foreshortening; never go far
  // below what the person box implies, nor wider than the person.
  s = Math.min(Math.max(s, boxGuess * 0.6), pw * 1.1);
  if (!(s > 4)) return null;

  const head = [NOSE, L_EYE, R_EYE, L_EAR, R_EAR].filter(vis);
  let cx: number;
  let cy: number;
  const oneEar = vis(L_EAR) !== vis(R_EAR) ? (vis(L_EAR) ? L_EAR : R_EAR) : -1;
  if (head.length && oneEar >= 0 && vis(NOSE)) {
    // Profile: the face points are all in front of the skull, whose centre
    // sits about over the ear.
    cx = kx(k, oneEar);
    cy = head.reduce((a, i) => a + ky(k, i), 0) / head.length - s * 0.15;
  } else if (head.length) {
    cx = head.reduce((a, i) => a + kx(k, i), 0) / head.length;
    cy = head.reduce((a, i) => a + ky(k, i), 0) / head.length - s * 0.15;
  } else if (shoulders) {
    cx = (kx(k, L_SHOULDER) + kx(k, R_SHOULDER)) / 2;
    cy = (ky(k, L_SHOULDER) + ky(k, R_SHOULDER)) / 2 - s * 1.05;
  } else {
    cx = (p.x1 + p.x2) / 2;
    cy = p.y1 + s * 0.6;
  }

  const halfW = s * 0.65 * padding;
  const halfH = s * 0.8 * padding;
  const region = { x1: cx - halfW, y1: cy - halfH, x2: cx + halfW, y2: cy + halfH };
  // Head points carry the score; with none visible the person score is
  // discounted, because the head may simply be out of frame.
  const headConf = head.length ? Math.max(...head.map((i) => kc(k, i))) : 0;
  const score = head.length ? p.score * (0.5 + 0.5 * headConf) : p.score * 0.5;
  return { ...region, score, source: 'pose', partial: touchesEdge(region, frame, 2) };
}
