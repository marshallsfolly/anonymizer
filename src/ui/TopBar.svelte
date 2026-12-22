<script lang="ts">
  import { engine } from '../lib/engine.svelte';
  import { megabytes } from '../lib/format';

  const m = $derived(engine.model);
  const pct = $derived(m.total ? Math.min(100, Math.round((100 * m.loaded) / m.total)) : 0);
</script>

<header class="bar">
  <a class="brand" href="/" aria-label="Anonymizer, start over">Anonymizer</a>
  <div class="status">
    <span class="claim"><span class="sq" aria-hidden="true"></span>Runs on this device. Nothing is uploaded.</span>
    {#if m.state === 'loading'}
      <span class="mono load" role="status">
        {m.total && m.loaded >= m.total ? 'Detector starting' : `Loading detector ${m.total ? `${megabytes(m.loaded)} / ${megabytes(m.total)}` : ''}`}
        <span class="meter" aria-hidden="true"><i style:width="{pct}%"></i></span>
      </span>
    {:else if m.state === 'ready'}
      <span class="mono tech">
        {m.backend === 'webgpu' ? 'WebGPU' : `WASM · ${m.threads} ${m.threads === 1 ? 'thread' : 'threads'}`}{engine.offlineReady
          ? ' · offline ready'
          : ''}
      </span>
    {:else if m.state === 'error'}
      <span class="mono err" role="alert">Detector failed to load</span>
    {/if}
    <a href="#how">How it works</a>
  </div>
</header>

<style>
  .bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--s4);
    min-height: 64px;
    padding: var(--s3) var(--gutter);
    border-bottom: var(--frame);
  }
  .brand {
    font-weight: 700;
    font-size: var(--t-xl);
    letter-spacing: -0.015em;
    text-decoration: none;
  }
  .status {
    display: flex;
    align-items: center;
    gap: var(--s5);
    font-size: var(--t-s);
  }
  .claim {
    display: inline-flex;
    align-items: center;
    gap: var(--s2);
  }
  .sq {
    width: 10px;
    height: 10px;
    background: var(--orange);
    flex: none;
  }
  .load {
    display: inline-flex;
    align-items: center;
    gap: var(--s2);
  }
  .meter {
    display: inline-block;
    width: 72px;
    height: 6px;
    background: var(--wash);
  }
  .meter i {
    display: block;
    height: 100%;
    background: var(--orange);
    transition: width 200ms var(--ease);
  }
  .err {
    font-weight: 700;
  }
  @media (max-width: 900px) {
    .claim {
      display: none;
    }
  }
  @media (max-width: 520px) {
    .tech,
    .load {
      display: none;
    }
    .bar {
      min-height: 56px;
    }
  }
</style>
