<script lang="ts">
  /** Three square cells in an ink frame: fewer, value, more. */
  let {
    id,
    label,
    value = $bindable(),
    min,
    max,
    step = 1,
    format,
    lessLabel,
    moreLabel,
  }: {
    id: string;
    label: string;
    value: number;
    min: number;
    max: number;
    step?: number;
    format: (v: number) => string;
    lessLabel: string;
    moreLabel: string;
  } = $props();

  const clamp = (v: number) => Math.min(max, Math.max(min, Math.round(v / step) * step));
</script>

<div class="row">
  <span id="{id}-label">{label}</span>
  <div class="stepper" role="group" aria-labelledby="{id}-label">
    <button type="button" aria-label={lessLabel} disabled={value <= min} onclick={() => (value = clamp(value - step))}>
      <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10" /></svg>
    </button>
    <output class="mono" aria-live="polite">{format(value)}</output>
    <button type="button" aria-label={moreLabel} disabled={value >= max} onclick={() => (value = clamp(value + step))}>
      <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10M8 3v10" /></svg>
    </button>
  </div>
</div>

<style>
  .row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--s3);
    min-height: 48px;
    border-bottom: var(--divide);
    font-size: var(--t-m);
  }
  .stepper {
    display: flex;
    align-items: center;
    border: var(--frame);
  }
  button {
    display: grid;
    place-items: center;
    width: 40px;
    height: 36px;
  }
  button:hover:not(:disabled) {
    background: var(--wash);
  }
  button:disabled {
    opacity: 0.35;
  }
  svg {
    width: 16px;
    height: 16px;
    stroke: currentColor;
    stroke-width: 2;
    fill: none;
  }
  output {
    min-width: 9ch;
    text-align: center;
    border-left: var(--frame);
    border-right: var(--frame);
    padding: 0 var(--s2);
    line-height: 36px;
  }
</style>
