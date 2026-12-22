<script lang="ts">
  import { Anonymizer } from '../engine/effects';
  import { sized } from '../engine/geometry';
  import type { Region } from '../engine/types';
  import { engine, type Job } from '../lib/engine.svelte';
  import { megabytes } from '../lib/format';

  let { job, dragging, onpick }: { job: Job | null; dragging: boolean; onpick: () => void } = $props();

  let box: HTMLDivElement | undefined = $state();
  let canvas: HTMLCanvasElement | undefined = $state();
  let size = $state({ w: 0, h: 0 });
  let rubber = $state<{ x0: number; y0: number; x1: number; y1: number } | null>(null);

  const anon = new Anonymizer();
  const reviewing = $derived(job?.kind === 'photo' && (job.state === 'review' || job.state === 'done' || job.state === 'rendering'));
  const editable = $derived(job?.kind === 'photo' && job.state === 'review');
  const picture = $derived(reviewing ? job?.review : job?.preview);
  const m = $derived(engine.model);
  const aspect = $derived(picture ? picture.width / picture.height : job?.width && job.height ? job.width / job.height : null);

  $effect(() => {
    if (!box) return;
    const ro = new ResizeObserver(([e]) => {
      size = { w: e.contentRect.width, h: e.contentRect.height };
    });
    ro.observe(box);
    return () => ro.disconnect();
  });

  /** Where the picture sits inside the stage, in CSS pixels. */
  function fit(pw: number, ph: number) {
    const s = Math.min(size.w / pw, size.h / ph);
    const w = pw * s;
    const h = ph * s;
    return { x: (size.w - w) / 2, y: (size.h - h) / 2, w, h, s };
  }

  $effect(() => {
    const c = canvas;
    const pic = picture;
    const j = job;
    const st = engine.settings;
    // Track the fields the drawing depends on.
    void [size.w, size.h, j?.regions, j?.off, st.effect, st.blocks, st.shape, st.fill, st.size, rubber];
    if (!c || !pic || !j || !size.w) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    c.width = Math.round(size.w * dpr);
    c.height = Math.round(size.h * dpr);
    const ctx = c.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);

    const f = fit(pic.width, pic.height);
    const fw = Math.max(1, Math.round(f.w * dpr));
    const fh = Math.max(1, Math.round(f.h * dpr));
    const work = new OffscreenCanvas(fw, fh);
    const wctx = work.getContext('2d')!;
    wctx.imageSmoothingQuality = 'high';
    wctx.drawImage(pic, 0, 0, fw, fh);

    if (reviewing && j.width) {
      // Show the real effect, so review matches the saved file.
      const k = fw / j.width;
      const scaled = j.active.map((r) => ({ ...r, x1: r.x1 * k, y1: r.y1 * k, x2: r.x2 * k, y2: r.y2 * k }));
      anon.apply(wctx, { width: fw, height: fh }, scaled, $state.snapshot(st));
    }
    ctx.drawImage(work, Math.round(f.x * dpr), Math.round(f.y * dpr));

    if (reviewing && j.width) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const k = f.w / j.width;
      ctx.font = `12px ${getComputedStyle(c).getPropertyValue('--mono') || 'monospace'}`;
      ctx.textBaseline = 'top';
      sized(j.regions, st.size).forEach((r, i) => {
        const on = !j.off.includes(i);
        const x = f.x + r.x1 * k;
        const y = f.y + r.y1 * k;
        const w = (r.x2 - r.x1) * k;
        const h = (r.y2 - r.y1) * k;
        ctx.save();
        ctx.beginPath();
        ctx.rect(f.x, f.y, f.w, f.h);
        ctx.clip();
        ctx.lineWidth = 2;
        ctx.strokeStyle = on ? '#ff4f00' : '#f2f2ef';
        ctx.setLineDash(on ? [] : [6, 5]);
        ctx.strokeRect(x, y, w, h);
        ctx.restore();
        const label = `H${i + 1}${on ? '' : ' off'}${r.source === 'manual' ? ' +' : ''}`;
        const lw = ctx.measureText(label).width + 8;
        const ly = Math.max(f.y, y - 18);
        const lx = Math.min(Math.max(f.x, x), f.x + f.w - lw);
        ctx.fillStyle = on ? '#ff4f00' : '#f2f2ef';
        ctx.fillRect(lx, ly, lw, 17);
        ctx.fillStyle = '#111111';
        ctx.fillText(label, lx + 4, ly + 2);
      });
      if (rubber) {
        ctx.setLineDash([6, 5]);
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#ff4f00';
        ctx.strokeRect(rubber.x0, rubber.y0, rubber.x1 - rubber.x0, rubber.y1 - rubber.y0);
      }
    }
  });

  // Review editing: tap a head to switch it off or on; drag to add a region.
  let downAt: { x: number; y: number; id: number } | null = null;

  function toImage(ev: PointerEvent): { x: number; y: number } | null {
    if (!job?.review || !canvas || !job.width) return null;
    const rect = canvas.getBoundingClientRect();
    const f = fit(job.review.width, job.review.height);
    const k = job.width / f.w;
    return { x: (ev.clientX - rect.left - f.x) * k, y: (ev.clientY - rect.top - f.y) * k };
  }

  function hit(p: { x: number; y: number }): number {
    if (!job) return -1;
    const shown = sized(job.regions, engine.settings.size);
    for (let i = shown.length - 1; i >= 0; i--) {
      const r = shown[i];
      if (p.x >= r.x1 && p.x <= r.x2 && p.y >= r.y1 && p.y <= r.y2) return i;
    }
    return -1;
  }

  function down(ev: PointerEvent) {
    if (!editable || !canvas) return;
    canvas.setPointerCapture(ev.pointerId);
    const rect = canvas.getBoundingClientRect();
    downAt = { x: ev.clientX - rect.left, y: ev.clientY - rect.top, id: ev.pointerId };
  }

  function move(ev: PointerEvent) {
    if (!downAt || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = ev.clientX - rect.left;
    const y = ev.clientY - rect.top;
    if (Math.hypot(x - downAt.x, y - downAt.y) > 6) {
      rubber = { x0: Math.min(downAt.x, x), y0: Math.min(downAt.y, y), x1: Math.max(downAt.x, x), y1: Math.max(downAt.y, y) };
    }
  }

  function up(ev: PointerEvent) {
    if (!downAt || !job) return;
    const start = downAt;
    downAt = null;
    const r = rubber;
    rubber = null;
    if (r && r.x1 - r.x0 > 10 && r.y1 - r.y0 > 10 && canvas && job.review) {
      const f = fit(job.review.width, job.review.height);
      const k = job.width / f.w;
      const region: Region = {
        x1: (r.x0 - f.x) * k,
        y1: (r.y0 - f.y) * k,
        x2: (r.x1 - f.x) * k,
        y2: (r.y1 - f.y) * k,
        score: 1,
        source: 'manual',
        partial: false,
      };
      engine.addRegion(job, region);
      return;
    }
    const p = toImage(ev);
    if (!p) return;
    void start;
    const i = hit(p);
    if (i >= 0) engine.toggleRegion(job, i);
  }
</script>

<div class={['stage', { dragging, editable, 'empty-stage': !job }]} style:--aspect={aspect ?? undefined} bind:this={box}>
  {#if !job}
    <div class="empty">
      <h1>Drop photos or videos here</h1>
      <p>
        Faces and heads are found and destroyed on this device. Nothing is uploaded, and the files you save carry no
        location or camera data.
      </p>
      <button class="choose" type="button" onclick={onpick}>Choose files</button>
      <p class="mono note">
        {#if m.state === 'loading'}
          {m.total && m.loaded >= m.total ? 'Detector starting' : `Detector loading${m.total ? ` · ${megabytes(m.loaded)} of ${megabytes(m.total)}` : ''}`}
        {:else if m.state === 'ready'}
          Detector ready on this device
        {:else if m.state === 'error'}
          {m.error}
        {/if}
      </p>
    </div>
  {:else if job.state === 'error'}
    <div class="empty">
      <h2>Couldn't process {job.name}</h2>
      <p>{job.error}</p>
    </div>
  {:else if !picture}
    <div class="empty">
      <h2 class="mono">{job.name}</h2>
      <p class="mono note">
        {job.state === 'waiting' ? 'Waiting for the file ahead of it' : job.kind === 'photo' ? 'Finding heads' : 'Opening video'}
      </p>
    </div>
  {/if}
  <canvas
    bind:this={canvas}
    class={{ hidden: !picture || job?.state === 'error' }}
    onpointerdown={down}
    onpointermove={move}
    onpointerup={up}
    onpointercancel={() => {
      downAt = null;
      rubber = null;
    }}
    aria-label={editable ? 'Photo under review. Tap a head to switch it off or on; drag to cover another area.' : 'Preview'}
  ></canvas>
</div>

<style>
  .stage {
    position: relative;
    background: var(--stage);
    color: var(--stage-ink);
    height: clamp(300px, 58vh, 560px);
    overflow: hidden;
    border: var(--stage-frame, 0);
    outline: 2px solid transparent;
    outline-offset: -2px;
    transition: outline-color 160ms var(--ease);
  }
  .stage.dragging {
    outline-color: var(--orange);
  }
  canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    touch-action: none;
  }
  .editable canvas {
    cursor: crosshair;
  }
  canvas.hidden {
    display: none;
  }
  .empty {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--s4);
    padding: var(--s6);
    max-width: 40rem;
  }
  h1 {
    font-size: var(--t-xxl);
    font-weight: 700;
    line-height: 1.1;
  }
  h2 {
    font-size: var(--t-xl);
    font-weight: 700;
    overflow-wrap: anywhere;
  }
  .empty p {
    max-width: 34rem;
    color: var(--stage-ink);
  }
  .note {
    font-size: var(--t-s);
    opacity: 0.85;
  }
  .choose {
    background: var(--orange);
    color: var(--on-orange);
    font-weight: 700;
    font-size: var(--t-l);
    padding: var(--s3) var(--s5);
    min-height: 48px;
    transition: background-color 160ms var(--ease);
  }
  .choose:hover {
    background: #ff6a26;
  }
  .choose:focus-visible {
    outline-color: var(--stage-ink);
  }
  @media (max-width: 720px) {
    .stage {
      height: clamp(240px, 52vh, 460px);
    }
    .stage.empty-stage {
      height: auto;
    }
    .stage:not(.empty-stage) {
      height: auto;
      aspect-ratio: var(--aspect, 4 / 3);
      max-height: 70vh;
      min-height: 200px;
    }
    .empty {
      padding: var(--s5) var(--s4);
    }
    h1 {
      font-size: 1.625rem;
    }
  }
</style>
