/**
 * Haptic feedback, always a supplement to visible feedback, never the only
 * signal. Android and other browsers with the Vibration API get patterns.
 * iOS Safari has no Vibration API, but toggling a native switch control
 * (`<input type="checkbox" switch>`, Safari 18+) plays the system tick, so a
 * hidden one is clicked instead; iOS only allows it close to a user gesture,
 * so milestone haptics there are best effort.
 */
type Pattern = 'tap' | 'tick' | 'success' | 'warn' | 'error';

const PATTERNS: Record<Pattern, number[]> = {
  tap: [8],
  tick: [4],
  success: [14, 70, 22],
  warn: [24, 90, 24],
  error: [40, 60, 40, 60, 40],
};

const IOS_TICKS: Record<Pattern, number> = { tap: 1, tick: 1, success: 2, warn: 2, error: 3 };

let enabled = true;
let iosLabel: HTMLLabelElement | null = null;

const canVibrate = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';

function iosSwitch(): HTMLLabelElement | null {
  if (iosLabel) return iosLabel;
  if (typeof document === 'undefined') return null;
  const label = document.createElement('label');
  label.setAttribute('aria-hidden', 'true');
  label.style.cssText = 'position:fixed;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);opacity:0;pointer-events:none;';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.setAttribute('switch', '');
  input.tabIndex = -1;
  label.appendChild(input);
  document.body.appendChild(label);
  iosLabel = label;
  return label;
}

export function setHaptics(on: boolean): void {
  enabled = on;
}

export function haptic(p: Pattern): void {
  if (!enabled) return;
  if (canVibrate) {
    navigator.vibrate(PATTERNS[p]);
    return;
  }
  const label = iosSwitch();
  if (!label) return;
  for (let i = 0; i < IOS_TICKS[p]; i++) setTimeout(() => label.click(), i * 90);
}
