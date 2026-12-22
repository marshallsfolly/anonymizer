<script lang="ts">
  import { count } from '../lib/format';

  /**
   * One hairline per frame: ink where a head is covered, wash where none,
   * orange at the frame being worked on. Long videos fold several frames into
   * one pixel column, which is inked if any of them is covered.
   */
  let { coverage, total, position }: { coverage: Uint8Array; total: number; position: number } = $props();

  let canvas: HTMLCanvasElement | undefined = $state();
  let width = $state(0);
  let scheme = $state(0);

  $effect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const bump = () => scheme++;
    mq.addEventListener('change', bump);
    return () => mq.removeEventListener('change', bump);
  });

  const covered = $derived(coverage.reduce((n, v) => n + v, 0));

  $effect(() => {
    const c = canvas;
    void [coverage, total, position, width, scheme];
    if (!c || !width) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const W = Math.round(width * dpr);
    const H = Math.round(22 * dpr);
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d')!;
    const css = getComputedStyle(c);
    const ink = css.getPropertyValue('--ink').trim() || '#111';
    const wash = css.getPropertyValue('--wash').trim() || '#ebebe8';
    const orange = css.getPropertyValue('--orange').trim() || '#ff4f00';
    const n = Math.max(1, total);
    const cols = Math.min(n, Math.floor(W / Math.max(1, dpr)));
    const colW = W / cols;
    const gap = colW > 3 * dpr ? dpr : 0;
    for (let col = 0; col < cols; col++) {
      const a = Math.floor((col * n) / cols);
      const b = Math.max(a + 1, Math.floor(((col + 1) * n) / cols));
      let hit = 0;
      let seen = false;
      for (let i = a; i < b && i < coverage.length; i++) {
        seen = true;
        if (coverage[i]) {
          hit = 1;
          break;
        }
      }
      ctx.fillStyle = hit ? ink : wash;
      if (!seen) ctx.globalAlpha = 0.5;
      ctx.fillRect(Math.floor(col * colW), 0, Math.max(1, Math.ceil(colW) - gap), H);
      ctx.globalAlpha = 1;
    }
    if (position > 0 && position < n) {
      ctx.fillStyle = orange;
      ctx.fillRect(Math.floor((position / n) * W) - dpr, 0, 3 * dpr, H);
    }
  });
</script>

<div class="strip" bind:clientWidth={width}>
  <canvas bind:this={canvas} aria-hidden="true"></canvas>
  <p class="sr-only">{count(covered)} of {count(total)} frames have a head covered.</p>
</div>

<style>
  .strip {
    border-top: 1px solid var(--ink);
    border-bottom: 1px solid var(--ink);
    padding: 3px 0;
  }
  canvas {
    display: block;
    width: 100%;
    height: 22px;
  }
</style>
