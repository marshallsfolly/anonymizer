/** Axis-aligned box in source-image pixels. May extend past the frame. */
export interface Box {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** Where a region came from. Kept so the review step can explain it. */
export type RegionSource = 'face' | 'pose' | 'manual' | 'track';

/** One area to destroy: the whole head, in source pixels, unclipped. */
export interface Region extends Box {
  score: number;
  source: RegionSource;
  /** True when the region touches or crosses the frame edge. */
  partial: boolean;
}

export type EffectKind = 'pixelate' | 'blur' | 'fill' | 'noise';
export type ShapeKind = 'ellipse' | 'rounded' | 'rect';

/** How hard detection looks: more tiles find smaller faces, at a cost. */
export type DetailLevel = 'standard' | 'high' | 'maximum';

export interface Settings {
  effect: EffectKind;
  /** Blocks across a head for pixelate/blur. Lower destroys more. */
  blocks: number;
  shape: ShapeKind;
  /** Fill colour for the fill effect, as #rrggbb. */
  fill: string;
  /** Detection confidence floor, 0..1. Lower finds more. */
  threshold: number;
  /** Head box size as a percentage of the whole-head estimate (60..160). */
  size: number;
  detail: DetailLevel;
  keepAudio: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  effect: 'pixelate',
  blocks: 8,
  shape: 'rounded',
  fill: '#111111',
  threshold: 0.25,
  size: 100,
  detail: 'high',
  keepAudio: true,
};

export interface Size {
  width: number;
  height: number;
}
