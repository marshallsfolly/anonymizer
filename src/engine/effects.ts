import { intersect, sized } from './geometry';
import type { Region, Settings, Size } from './types';

type Ctx2D = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

/**
 * Irreversible anonymization.
 *
 * Plain blur and plain mosaic leak: a Gaussian blur can be partly
 * deconvolved, a mosaic can be matched against candidate faces, and in video
 * a mosaic whose grid is fixed to the frame leaks sub-block detail as the
 * face moves across it. So every image-derived effect here starts from the
 * same destroyed record of the head, and only then draws it:
 *
 * 1. The head is reduced to a coarse grid (a few blocks across) that is
 *    anchored to the head, not the frame, so motion never re-samples it.
 * 2. Each block gets keyed noise and is quantized to 16 levels per channel.
 *    The noise is fixed per block for the whole job (a random per-job key
 *    that is never stored), so averaging frames cannot cancel it out.
 * 3. Pixelate draws those blocks hard-edged; blur draws them smoothly. Both
 *    carry no more information than the destroyed grid.
 *
 * Fill and noise carry no image information at all.
 */
export class Anonymizer {
  private readonly key: number;
  private small: OffscreenCanvas;
  private mid: OffscreenCanvas;
  private smallCtx: OffscreenCanvasRenderingContext2D;
  private midCtx: OffscreenCanvasRenderingContext2D;

  constructor() {
    const k = new Uint32Array(1);
    crypto.getRandomValues(k);
    this.key = k[0];
    this.small = new OffscreenCanvas(8, 8);
    this.mid = new OffscreenCanvas(32, 32);
    this.smallCtx = this.small.getContext('2d', { willReadFrequently: true })!;
    this.midCtx = this.mid.getContext('2d')!;
  }

  /** Draw every region onto `ctx`, which already holds the frame. */
  apply(ctx: Ctx2D, frame: Size, regions: Region[], s: Settings): void {
    for (const r of sized(regions, s.size)) this.applyOne(ctx, frame, r, s);
  }

  private applyOne(ctx: Ctx2D, frame: Size, r: Region, s: Settings): void {
    const vis = intersect(r, { x1: 0, y1: 0, x2: frame.width, y2: frame.height });
    if (vis.x2 - vis.x1 < 1 || vis.y2 - vis.y1 < 1) return;

    ctx.save();
    clipShape(ctx, r, s.shape);
    if (s.effect === 'fill') {
      ctx.fillStyle = s.fill;
      ctx.fillRect(vis.x1, vis.y1, vis.x2 - vis.x1, vis.y2 - vis.y1);
    } else if (s.effect === 'noise') {
      this.drawNoise(ctx, r);
    } else {
      this.drawDestroyed(ctx, r, s);
    }
    ctx.restore();
  }

  private drawDestroyed(ctx: Ctx2D, r: Region, s: Settings): void {
    const rw = r.x2 - r.x1;
    const rh = r.y2 - r.y1;
    const cols = Math.max(2, Math.round(s.blocks));
    const cell = rw / cols;
    const rows = Math.max(2, Math.ceil(rh / cell));

    // Two-step reduction so the block colours are area averages rather than
    // point samples. The source rect may extend past the frame; drawImage
    // clips it, leaving those cells transparent.
    const midW = cols * 4;
    const midH = rows * 4;
    this.resize(this.mid, midW, midH);
    this.midCtx.clearRect(0, 0, midW, midH);
    this.midCtx.imageSmoothingEnabled = true;
    this.midCtx.imageSmoothingQuality = 'high';
    this.midCtx.drawImage(ctx.canvas as CanvasImageSource, r.x1, r.y1, cols * cell, rows * cell, 0, 0, midW, midH);

    this.resize(this.small, cols, rows);
    this.smallCtx.clearRect(0, 0, cols, rows);
    this.smallCtx.imageSmoothingEnabled = true;
    this.smallCtx.imageSmoothingQuality = 'high';
    this.smallCtx.drawImage(this.mid, 0, 0, midW, midH, 0, 0, cols, rows);

    const img = this.smallCtx.getImageData(0, 0, cols, rows);
    this.destroy(img, cols, rows);
    this.smallCtx.putImageData(img, 0, 0);

    ctx.imageSmoothingEnabled = s.effect === 'blur';
    ctx.imageSmoothingQuality = 'high';
    if (s.effect === 'blur') {
      // Smooth upscale, then soften the bilinear diamonds where supported.
      if ('filter' in ctx) ctx.filter = `blur(${Math.max(1, cell * 0.45).toFixed(1)}px)`;
    }
    ctx.drawImage(this.small, 0, 0, cols, rows, r.x1, r.y1, cols * cell, rows * cell);
    if ('filter' in ctx) ctx.filter = 'none';
  }

  /** Make every block opaque, add keyed noise, and quantize. */
  private destroy(img: ImageData, cols: number, rows: number): void {
    const d = img.data;
    // Cells that fell entirely outside the frame take the mean of the rest,
    // so partial alpha can never let original pixels show through.
    let n = 0;
    let mr = 0;
    let mg = 0;
    let mb = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] > 0) {
        mr += d[i];
        mg += d[i + 1];
        mb += d[i + 2];
        n++;
      }
    }
    if (n) {
      mr /= n;
      mg /= n;
      mb /= n;
    }
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const i = (y * cols + x) * 4;
        if (d[i + 3] === 0) {
          d[i] = mr;
          d[i + 1] = mg;
          d[i + 2] = mb;
        }
        // Mostly luminance noise (shared by all channels) with a little per
        // channel, so the blocks stay natural-looking rather than confetti.
        const luma = (this.hash(x, y, 3) - 0.5) * 44;
        for (let c = 0; c < 3; c++) {
          const v = d[i + c] + luma + (this.hash(x, y, c) - 0.5) * 12;
          d[i + c] = Math.round(Math.min(255, Math.max(0, v)) / 17) * 17;
        }
        d[i + 3] = 255;
      }
    }
  }

  private drawNoise(ctx: Ctx2D, r: Region): void {
    const w = 48;
    const h = Math.max(8, Math.round((48 * (r.y2 - r.y1)) / (r.x2 - r.x1)));
    this.resize(this.small, w, h);
    const img = this.smallCtx.createImageData(w, h);
    const rnd = new Uint8Array(w * h);
    crypto.getRandomValues(rnd);
    for (let i = 0; i < rnd.length; i++) {
      const v = rnd[i] < 128 ? 24 : 232;
      img.data[i * 4] = v;
      img.data[i * 4 + 1] = v;
      img.data[i * 4 + 2] = v;
      img.data[i * 4 + 3] = 255;
    }
    this.smallCtx.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.small, 0, 0, w, h, r.x1, r.y1, r.x2 - r.x1, r.y2 - r.y1);
  }

  /** Keyed per-block noise in [0, 1). Stable for a block across a whole job. */
  private hash(x: number, y: number, c: number): number {
    let h = this.key ^ Math.imul(x + 1, 0x9e3779b1) ^ Math.imul(y + 1, 0x85ebca77) ^ Math.imul(c + 1, 0xc2b2ae3d);
    h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
    h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }

  private resize(c: OffscreenCanvas, w: number, h: number): void {
    if (c.width !== w) c.width = w;
    if (c.height !== h) c.height = h;
  }
}

export function clipShape(ctx: Ctx2D, r: Region, shape: Settings['shape']): void {
  const w = r.x2 - r.x1;
  const h = r.y2 - r.y1;
  ctx.beginPath();
  if (shape === 'ellipse') {
    // Slightly past the box so the face box corners stay covered.
    ctx.ellipse((r.x1 + r.x2) / 2, (r.y1 + r.y2) / 2, (w / 2) * 1.08, (h / 2) * 1.08, 0, 0, Math.PI * 2);
  } else if (shape === 'rounded' && 'roundRect' in ctx) {
    ctx.roundRect(r.x1, r.y1, w, h, Math.min(w, h) * 0.32);
  } else {
    ctx.rect(r.x1, r.y1, w, h);
  }
  ctx.clip();
}
