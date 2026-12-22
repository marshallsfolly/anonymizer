<script lang="ts">
  import { engine } from './lib/engine.svelte';
  import { clock, count, percent } from './lib/format';
  import Board from './ui/Board.svelte';
  import CoverageStrip from './ui/CoverageStrip.svelte';
  import HowItWorks from './ui/HowItWorks.svelte';
  import Settings from './ui/Settings.svelte';
  import Stage from './ui/Stage.svelte';
  import TopBar from './ui/TopBar.svelte';

  let input: HTMLInputElement | undefined = $state();
  let dragging = $state(false);
  let notice = $state('');
  const WIDE = '(min-width: 721px)';
  let wide = $state(window.matchMedia(WIDE).matches);
  let settingsOpen = $state(false);

  const job = $derived(engine.selected);

  $effect(() => {
    const mq = window.matchMedia(WIDE);
    const set = () => (wide = mq.matches);
    set();
    mq.addEventListener('change', set);
    return () => mq.removeEventListener('change', set);
  });

  function pick() {
    input?.click();
  }

  function take(files: Iterable<File>) {
    const { skipped } = engine.add(files);
    notice = skipped.length
      ? `Skipped ${skipped.length === 1 ? 'a file that is not a photo or video' : `${skipped.length} files that are not photos or videos`}: ${skipped.join(', ')}`
      : '';
  }

  // Drop anywhere on the page.
  $effect(() => {
    let depth = 0;
    const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes('Files');
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth++;
      dragging = true;
    };
    const over = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault();
    };
    const leave = () => {
      depth = Math.max(0, depth - 1);
      if (!depth) dragging = false;
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      dragging = false;
      if (e.dataTransfer?.files.length) take(e.dataTransfer.files);
    };
    const paste = (e: ClipboardEvent) => {
      const files = e.clipboardData?.files;
      if (files?.length) take(files);
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragover', over);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    window.addEventListener('paste', paste);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragover', over);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
      window.removeEventListener('paste', paste);
    };
  });

  // Keep the page from being closed by accident mid-job.
  $effect(() => {
    const guard = (e: BeforeUnloadEvent) => {
      if (engine.busy || engine.finished.some((j) => !j.saved)) e.preventDefault();
    };
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  });

  const primary = $derived.by(() => {
    const jobs = engine.jobs;
    if (!jobs.length) return { label: 'Choose files', sub: '', act: pick };
    const review = engine.inReview;
    if (review.length) {
      const heads = review.reduce((n, j) => n + j.active.length, 0);
      return {
        label: review.length === 1 ? 'Anonymize photo' : `Anonymize ${review.length} photos`,
        sub: `${count(heads)} ${heads === 1 ? 'head' : 'heads'}`,
        act: () => engine.renderPhotos(),
      };
    }
    const running = jobs.find((j) => j.running && j.kind === 'video');
    if (running) {
      return {
        label: running.state === 'scanning' ? 'Stop scan' : 'Stop',
        sub: `${clock(engine.leftFor(running))} left`,
        act: () => engine.cancel(running),
      };
    }
    const unsaved = engine.finished.filter((j) => !j.saved);
    if (unsaved.length) {
      const photos = unsaved.filter((j) => j.kind === 'photo').length;
      const videos = unsaved.length - photos;
      if (engine.toPhotos) {
        return {
          label: unsaved.length === 1 ? 'Save to Photos' : `Save all ${unsaved.length} to Photos`,
          sub: '',
          act: () => engine.saveAll(),
        };
      }
      return {
        label: unsaved.length === 1 ? 'Save' : `Save all ${unsaved.length}`,
        sub: photos > 1 ? (videos ? `${photos} photos zipped` : 'as zip') : '',
        act: () => engine.saveAll(),
      };
    }
    return { label: 'Add files', sub: '', act: pick };
  });

  const settingsSummary = $derived(
    `${engine.settings.effect[0].toUpperCase()}${engine.settings.effect.slice(1)}${
      engine.settings.effect === 'pixelate' || engine.settings.effect === 'blur' ? ` · ${engine.settings.blocks} blocks` : ''
    }`,
  );
</script>

<input
  bind:this={input}
  type="file"
  multiple
  accept="image/*,video/*,.heic,.heif,.mov,.mkv,.m4v"
  hidden
  onchange={(e) => {
    const t = e.currentTarget;
    if (t.files?.length) take(t.files);
    t.value = '';
  }}
/>

<TopBar />

<main class="work">
  <section class="stage-col" aria-label="Preview">
    <Stage {job} {dragging} onpick={pick} />
    {#if job}
      <div class="meta mono">
        <span class="what">
          {[job.name, job.width ? `${job.width}×${job.height}` : '', job.kind === 'video' && job.fps ? `${job.fps.toFixed(2)} fps` : '']
            .filter(Boolean)
            .join(' · ')}
        </span>
        <span>
          {#if job.kind === 'video' && job.running && job.state !== 'tracking'}
            frame {count(job.done)} / {count(job.total)}
          {:else if job.kind === 'video' && job.state === 'done'}
            {count(job.covered)} of {count(job.frames)} frames covered
          {:else if job.kind === 'photo' && job.state === 'review'}
            {count(job.active.length)} covered
          {/if}
        </span>
      </div>
      {#if job.kind === 'video' && job.coverage.length}
        <CoverageStrip coverage={job.coverage} total={job.frames ?? job.coverage.length} position={job.state === 'scanning' ? job.done : 0} />
      {/if}
      {#if job.kind === 'photo' && job.state === 'review'}
        <div class="regions">
          {#if job.regions.length}
            <span class="lbl">Heads</span>
            {#each job.regions as r, i (i)}
              <button
                type="button"
                class={['chip mono', { off: job.off.includes(i) }]}
                aria-pressed={!job.off.includes(i)}
                onclick={() => engine.toggleRegion(job, i)}
              >
                H{i + 1}{r.source === 'manual' ? '+' : ''}
              </button>
            {/each}
          {/if}
          <span class="tip">
            {job.regions.length ? 'Tap a head to switch it off. ' : 'No heads were found. '}Drag on the photo to cover anything missed.
          </span>
        </div>
      {/if}
    {/if}
  </section>

  <aside class="side" aria-label="Settings">
    <details class="settings" open={wide || settingsOpen} ontoggle={(e) => {
        if (!wide) settingsOpen = e.currentTarget.open;
      }}>
      <summary><span>Settings</span><span class="mono">{settingsSummary}</span></summary>
      <Settings />
    </details>
    <div class="action" hidden={!engine.jobs.length}>
      <button type="button" class="primary" onclick={primary.act}>
        <span>{primary.label}</span>
        {#if primary.sub}<span class="mono">{primary.sub}</span>{/if}
      </button>
      {#if engine.jobs.length && primary.act !== pick}
        <button type="button" class="link-btn add" onclick={pick}>Add files</button>
      {/if}
      {#if engine.toPhotos && engine.finished.some((j) => !j.saved)}
        <p class="notice">In the share sheet, choose Save Image or Save Video to put it in Photos.</p>
      {/if}
      {#if engine.notice || notice}<p class="notice" role="status">{engine.notice || notice}</p>{/if}
    </div>
  </aside>
</main>

<div class="board-wrap">
  <Board />
</div>

<HowItWorks />

<p class="sr-only" aria-live="polite">{engine.announcement}</p>
{#if job?.running}
  <p class="sr-only" role="status">
    {job.name}: {job.state === 'tracking' ? 'linking frames' : `${percent(job.done, job.total)}`}
  </p>
{/if}

<style>
  .work {
    display: grid;
    grid-template-columns: minmax(0, 2fr) minmax(300px, 1fr);
    gap: var(--s6);
    padding: var(--s5) var(--gutter) 0;
    max-width: 1600px;
    margin: 0 auto;
  }
  .meta {
    display: flex;
    justify-content: space-between;
    gap: var(--s4);
    font-size: var(--t-s);
    margin: var(--s2) 0 var(--s2);
  }
  .what {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .regions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s2);
    padding: var(--s2) 0;
    border-top: var(--divide);
    font-size: var(--t-s);
  }
  .lbl {
    font-weight: 500;
    margin-right: var(--s1);
  }
  .chip {
    min-width: 44px;
    min-height: 32px;
    padding: 0 var(--s2);
    background: var(--orange);
    color: var(--on-orange);
    font-size: var(--t-s);
  }
  .chip.off {
    background: transparent;
    color: var(--ink);
    outline: 1px dashed var(--ink);
    outline-offset: -1px;
  }
  .tip {
    color: var(--mute);
  }
  .settings summary {
    display: none;
  }
  .action {
    margin-top: var(--s5);
  }
  .action[hidden] {
    display: none !important;
  }
  .add {
    margin-top: var(--s3);
    font-size: var(--t-m);
  }
  .notice {
    margin-top: var(--s3);
    font-size: var(--t-s);
    color: var(--mute);
    overflow-wrap: anywhere;
  }
  .board-wrap {
    padding: var(--s6) var(--gutter) 0;
    max-width: 1600px;
    margin: 0 auto;
  }

  @media (max-width: 720px) {
    .work {
      grid-template-columns: 1fr;
      gap: var(--s4);
      padding-top: 0;
      padding-left: 0;
      padding-right: 0;
    }
    .meta {
      flex-direction: column;
      gap: 0;
    }
    .what {
      white-space: normal;
      overflow-wrap: anywhere;
    }
    .stage-col > :global(:not(.stage)) {
      margin-left: var(--gutter);
      margin-right: var(--gutter);
    }
    .side {
      padding: 0 var(--gutter);
    }
    .settings summary {
      display: flex;
      justify-content: space-between;
      align-items: center;
      min-height: 48px;
      border-top: var(--frame);
      border-bottom: var(--divide);
      font-weight: 500;
      cursor: pointer;
      list-style: none;
    }
    .settings summary::-webkit-details-marker {
      display: none;
    }
    .settings[open] summary {
      margin-bottom: var(--s4);
    }
    .action {
      position: fixed;
      left: 0;
      right: 0;
      bottom: 0;
      z-index: 10;
      margin: 0;
      padding: var(--s2) var(--gutter) calc(var(--s2) + env(safe-area-inset-bottom));
      background: var(--paper);
      border-top: var(--frame);
      display: grid;
      grid-template-columns: 1fr auto;
      gap: var(--s2);
    }
    .add {
      margin: 0;
      padding: 0 var(--s4);
      border: var(--frame);
      text-decoration: none;
      min-height: 56px;
    }
    .notice {
      grid-column: 1 / -1;
      margin: 0;
    }
    .board-wrap {
      padding-top: var(--s4);
    }
    :global(body:has(.action:not([hidden]))) {
      padding-bottom: calc(88px + env(safe-area-inset-bottom));
    }
  }
</style>
