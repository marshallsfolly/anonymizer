<script lang="ts">
  import type { EffectKind } from '../engine/types';
  import { engine } from '../lib/engine.svelte';
  import Segmented from './Segmented.svelte';
import Stepper from './Stepper.svelte';

  const s = engine.settings;
  const graded = $derived(s.effect === 'pixelate' || s.effect === 'blur');

  const effects: { value: EffectKind; label: string }[] = [
    { value: 'pixelate', label: 'Pixelate' },
    { value: 'blur', label: 'Blur' },
    { value: 'fill', label: 'Fill' },
    { value: 'noise', label: 'Noise' },
  ];
</script>

<div class="settings">
  <Segmented legend="Effect" name="effect" options={effects} bind:value={s.effect} />

  <div class="rows">
    {#if graded}
      <Stepper
        id="strength"
        label="Strength"
        bind:value={s.blocks}
        min={4}
        max={16}
        format={(v) => `${v} blocks`}
        lessLabel="Fewer blocks (stronger)"
        moreLabel="More blocks (weaker)"
      />
    {/if}
    <Stepper
      id="size"
      label="Size"
      bind:value={s.size}
      min={60}
      max={160}
      step={10}
      format={(v) => `${v}%`}
      lessLabel="Smaller boxes"
      moreLabel="Larger boxes"
    />
    <div class="row">
      <span class="k"><label for="shape">Shape</label></span>
      <span class="v">
        <select id="shape" bind:value={s.shape}>
          <option value="rounded">Rounded</option>
          <option value="ellipse">Oval</option>
          <option value="rect">Box</option>
        </select>
      </span>
    </div>
    <div class="row">
      <span class="k"><label for="sens">Sensitivity</label></span>
      <span class="v">
        <select id="sens" bind:value={s.threshold}>
          <option value={0.35}>Standard</option>
          <option value={0.25}>High · finds more</option>
          <option value={0.15}>Highest · finds most</option>
        </select>
      </span>
    </div>
    <div class="row">
      <span class="k"><label for="detail">Detail</label></span>
      <span class="v">
        <select id="detail" bind:value={s.detail}>
          <option value="standard">Fast</option>
          <option value="high">High · small faces</option>
          <option value="maximum">Maximum · crowds</option>
        </select>
      </span>
    </div>
    <div class="row">
      <span class="k"><label for="audio">Audio</label></span>
      <span class="v">
        <select id="audio" bind:value={() => (s.keepAudio ? 'keep' : 'remove'), (v) => (s.keepAudio = v === 'keep')}>
          <option value="keep">Keep</option>
          <option value="remove">Remove</option>
        </select>
      </span>
    </div>
    <div class="row">
      <span class="k">Metadata</span>
      <span class="v fixed">Always removed</span>
    </div>
  </div>
  <p class="hint">
    {#if graded}Detail is destroyed before the effect is drawn, so it can't be reversed.{/if}
    Size 100% covers the whole head; smaller can leave hair, ears or the jaw edge showing. Changes apply to photos when
    you save them and to videos you add next.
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
  .k {
    font-size: var(--t-m);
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
  .hint {
    margin-top: var(--s3);
    font-size: var(--t-s);
    color: var(--mute);
  }
</style>
