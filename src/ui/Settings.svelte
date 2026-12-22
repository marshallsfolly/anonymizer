<script lang="ts">
  import type { EffectKind } from '../engine/types';
  import { engine } from '../lib/engine.svelte';
  import Segmented from './Segmented.svelte';

  const s = engine.settings;
  const graded = $derived(s.effect === 'pixelate' || s.effect === 'blur');

  const effects: { value: EffectKind; label: string }[] = [
    { value: 'pixelate', label: 'Pixelate' },
    { value: 'blur', label: 'Blur' },
    { value: 'fill', label: 'Fill' },
    { value: 'noise', label: 'Noise' },
  ];

  const MIN_BLOCKS = 4;
  const MAX_BLOCKS = 16;
</script>

<div class="settings">
  <Segmented legend="Effect" name="effect" options={effects} bind:value={s.effect} />

  <dl class="rows">
    {#if graded}
      <div class="row">
        <dt id="strength-label">Strength</dt>
        <dd>
          <div class="stepper" role="group" aria-labelledby="strength-label">
            <button
              type="button"
              aria-label="Fewer blocks (stronger)"
              disabled={s.blocks <= MIN_BLOCKS}
              onclick={() => (s.blocks = Math.max(MIN_BLOCKS, s.blocks - 1))}
            >
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10" /></svg>
            </button>
            <output class="mono">{s.blocks} blocks</output>
            <button
              type="button"
              aria-label="More blocks (weaker)"
              disabled={s.blocks >= MAX_BLOCKS}
              onclick={() => (s.blocks = Math.min(MAX_BLOCKS, s.blocks + 1))}
            >
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10M8 3v10" /></svg>
            </button>
          </div>
        </dd>
      </div>
    {/if}
    <div class="row">
      <dt><label for="shape">Shape</label></dt>
      <dd>
        <select id="shape" bind:value={s.shape}>
          <option value="rounded">Rounded</option>
          <option value="ellipse">Oval</option>
          <option value="rect">Box</option>
        </select>
      </dd>
    </div>
    <div class="row">
      <dt><label for="cover">Cover</label></dt>
      <dd>
        <select id="cover" bind:value={s.padding}>
          <option value={1.15}>Whole head</option>
          <option value={1.45}>Generous</option>
        </select>
      </dd>
    </div>
    <div class="row">
      <dt><label for="sens">Sensitivity</label></dt>
      <dd>
        <select id="sens" bind:value={s.threshold}>
          <option value={0.35}>Standard</option>
          <option value={0.25}>High · finds more</option>
          <option value={0.15}>Highest · finds most</option>
        </select>
      </dd>
    </div>
    <div class="row">
      <dt><label for="detail">Detail</label></dt>
      <dd>
        <select id="detail" bind:value={s.detail}>
          <option value="standard">Fast</option>
          <option value="high">High · small faces</option>
          <option value="maximum">Maximum · crowds</option>
        </select>
      </dd>
    </div>
    <div class="row">
      <dt><label for="audio">Audio</label></dt>
      <dd>
        <select id="audio" bind:value={() => (s.keepAudio ? 'keep' : 'remove'), (v) => (s.keepAudio = v === 'keep')}>
          <option value="keep">Keep</option>
          <option value="remove">Remove</option>
        </select>
      </dd>
    </div>
    <div class="row">
      <dt>Metadata</dt>
      <dd class="fixed">Always removed</dd>
    </div>
  </dl>
  <p class="hint">
    {#if graded}Detail is destroyed before the effect is drawn, so it can't be reversed.{/if}
    Changes apply to photos when you save them and to videos you add next.
  </p>
</div>

<style>
  .rows {
    margin: 0;
    border-top: var(--divide);
  }
  .row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--s3);
    min-height: 48px;
    border-bottom: var(--divide);
  }
  dt {
    font-size: var(--t-m);
  }
  dd {
    margin: 0;
  }
  .fixed {
    padding-right: var(--s1);
  }
  select {
    appearance: none;
    font: inherit;
    color: inherit;
    background: transparent;
    border: 0;
    padding: var(--s2) calc(var(--s4) + 12px) var(--s2) var(--s2);
    text-align: right;
    text-align-last: right;
    cursor: pointer;
    background-image: linear-gradient(45deg, transparent 50%, currentColor 50%), linear-gradient(135deg, currentColor 50%, transparent 50%);
    background-position:
      calc(100% - 9px) 55%,
      calc(100% - 4px) 55%;
    background-size: 5px 5px;
    background-repeat: no-repeat;
  }
  select:hover {
    background-color: var(--wash);
  }
  option {
    color: #111;
    background: #fff;
  }
  .stepper {
    display: flex;
    align-items: center;
    border: var(--frame);
  }
  .stepper button {
    display: grid;
    place-items: center;
    width: 40px;
    height: 36px;
  }
  .stepper button:hover:not(:disabled) {
    background: var(--wash);
  }
  .stepper button:disabled {
    opacity: 0.35;
  }
  .stepper svg {
    width: 16px;
    height: 16px;
    stroke: currentColor;
    stroke-width: 2;
    fill: none;
  }
  .stepper output {
    min-width: 9ch;
    text-align: center;
    border-left: var(--frame);
    border-right: var(--frame);
    padding: 0 var(--s2);
    line-height: 36px;
  }
  .hint {
    margin-top: var(--s3);
    font-size: var(--t-s);
    color: var(--mute);
  }
</style>
