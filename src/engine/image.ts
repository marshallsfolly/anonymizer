import type { Detector } from './detector';
import { Anonymizer } from './effects';
import { storeBlob } from './opfs';
import type { Region, Settings, Size } from './types';

/** iOS Safari refuses canvases above ~16.7 MP; other engines allow far more. */
const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && 'ontouchend' in self);
const MAX_AREA = IOS ? 16_777_216 : 120_000_000;

export interface LoadedImage {
  bitmap: ImageBitmap;
  size: Size;
  /** True when the photo had to be scaled down to fit this browser's canvas limit. */
  downscaled: boolean;
  name: string;
  type: string;
}

export async function loadImage(file: File): Promise<LoadedImage> {
  let bitmap: ImageBitmap;
  try {
    // Applies the EXIF orientation, so pixels match what the visitor sees.
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    const kind = file.type || file.name.split('.').pop() || 'this file';
    throw new Error(`This browser can't open ${kind} images. Convert it to JPEG or PNG and try again.`);
  }
  let { width, height } = bitmap;
  let downscaled = false;
  if (width * height > MAX_AREA) {
    const f = Math.sqrt(MAX_AREA / (width * height));
    width = Math.floor(width * f);
    height = Math.floor(height * f);
    const scaled = await createImageBitmap(bitmap, { resizeWidth: width, resizeHeight: height, resizeQuality: 'high' });
    bitmap.close();
    bitmap = scaled;
    downscaled = true;
  }
  return { bitmap, size: { width, height }, downscaled, name: file.name, type: file.type };
}

export async function analyzeImage(img: LoadedImage, detector: Detector, s: Settings): Promise<Region[]> {
  // Photos are scanned once, so they always get at least the high tile pass.
  const detail = s.detail === 'standard' ? 'high' : s.detail;
  return detector.detect(img.bitmap, img.size, { threshold: s.threshold, padding: s.padding, detail, photo: true });
}

/** A small copy for the review screen. */
export async function reviewBitmap(img: LoadedImage, maxSide = 1600): Promise<ImageBitmap> {
  const f = Math.min(1, maxSide / Math.max(img.size.width, img.size.height));
  return createImageBitmap(img.bitmap, {
    resizeWidth: Math.round(img.size.width * f),
    resizeHeight: Math.round(img.size.height * f),
    resizeQuality: 'high',
  });
}

function outputType(input: string): { type: string; ext: string; quality?: number } {
  if (input === 'image/png' || input === 'image/gif') return { type: 'image/png', ext: 'png' };
  // Photos on iPhone may refuse WebP; JPEG always saves.
  if (input === 'image/webp' && !IOS) return { type: 'image/webp', ext: 'webp', quality: 0.92 };
  return { type: 'image/jpeg', ext: 'jpg', quality: 0.92 };
}

export function outputName(name: string, ext: string): string {
  const base = name.replace(/\.[^.]+$/, '') || 'image';
  return `${base}-anonymized.${ext}`;
}

/**
 * Draw the photo, destroy every region, and re-encode from raw pixels. A
 * canvas export carries no EXIF, GPS, XMP, maker notes or embedded thumbnail
 * (which would otherwise still show the original face).
 */
export async function renderImage(img: LoadedImage, regions: Region[], s: Settings): Promise<File> {
  const canvas = new OffscreenCanvas(img.size.width, img.size.height);
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img.bitmap, 0, 0);
  new Anonymizer().apply(ctx, img.size, regions, s);

  let out = outputType(img.type);
  let blob = await canvas.convertToBlob({ type: out.type, quality: out.quality });
  if (blob.type !== out.type) {
    // Some engines cannot encode WebP; fall back to JPEG.
    out = { type: 'image/jpeg', ext: 'jpg', quality: 0.92 };
    blob = await canvas.convertToBlob({ type: out.type, quality: out.quality });
  }
  const file = await storeBlob(outputName(img.name, out.ext), blob);
  return new File([file], file.name, { type: out.type });
}
