/**
 * iPhone and iPad (iPadOS reports itself as a Mac with touch). On these a
 * web page can't write to the photo library directly; the share sheet's
 * "Save Image" / "Save Video" is the way into Photos, while a download lands
 * in Files.
 */
export const isIOS =
  typeof navigator !== 'undefined' &&
  (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

export function canShareFiles(files: File[]): boolean {
  try {
    return typeof navigator.canShare === 'function' && navigator.canShare({ files });
  } catch {
    return false;
  }
}
