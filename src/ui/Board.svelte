<script lang="ts">
  import { engine, type Job } from '../lib/engine.svelte';
  import { clock, count, percent } from '../lib/format';

  const jobs = $derived(engine.jobs);
  const doneCount = $derived(jobs.filter((j) => j.state === 'done').length);
  const selected = $derived(engine.selected);

  function status(j: Job): string {
    switch (j.state) {
      case 'waiting':
        return 'Waiting';
      case 'scanning':
        return j.kind === 'photo' ? 'Finding heads' : `Scanning ${percent(j.done, j.total)}`;
      case 'tracking':
        return 'Linking frames';
      case 'rendering':
        return j.kind === 'photo' ? 'Saving' : `Rendering ${percent(j.done, j.total)}`;
      case 'review':
        return j.regions.length ? 'Check, then anonymize' : 'No heads found: check by eye';
      case 'done':
        return j.saved ? (engine.toPhotos ? 'Saved to Photos' : 'Saved') : 'Ready to save';
      case 'canceled':
        return 'Stopped';
      case 'error':
        return 'Failed';
    }
  }

  function heads(j: Job): string {
    if (j.kind === 'photo') return j.state === 'review' ? count(j.active.length) : count(j.heads);
    return j.maxHeads != null ? `${count(j.maxHeads)} max` : '—';
  }

  const frames = (j: Job) => (j.kind === 'photo' ? '1' : count(j.frames));
</script>

<section class="board" aria-labelledby="board-title">
  <h2 id="board-title" class="sr-only">Files</h2>
  <table>
    <thead>
      <tr>
        <th scope="col" class="no">No.</th>
        <th scope="col">File</th>
        <th scope="col" class="type">Type</th>
        <th scope="col" class="r frames">Frames</th>
        <th scope="col" class="r">Heads</th>
        <th scope="col">Status</th>
        <th scope="col" class="r">Left</th>
        <th scope="col"><span class="sr-only">Actions</span></th>
      </tr>
    </thead>
    <tbody>
      {#if !jobs.length}
        <tr class="none">
          <td class="no">—</td>
          <td class="file" colspan="5">No files yet. Each file you add gets a row: what was found, and how long is left.</td>
          <td class="r left">—</td>
          <td class="actions"></td>
        </tr>
      {/if}
        {#each jobs as j (j.id)}
          <tr
            class={{
              run: j.running,
              wait: j.state === 'waiting',
              attn: (j.state === 'review' && !j.regions.length) || j.state === 'error',
              sel: selected === j && !j.running,
            }}
          >
            <td class="no">{String(j.no).padStart(2, '0')}</td>
            <td class="file">
              <button type="button" class="name" onclick={() => (engine.selectedId = j.id)} aria-current={selected === j}>
                {j.name}
              </button>
            </td>
            <td class="type">{j.kind === 'photo' ? 'Photo' : 'Video'}</td>
            <td class="r frames">{frames(j)}</td>
            <td class="r heads">{heads(j)}</td>
            <td class="status">
              {status(j)}
              {#if j.state === 'error' && j.error}<span class="detail">{j.error}</span>{/if}
              {#each j.warnings as w (w)}<span class="detail">{w}</span>{/each}
            </td>
            <td class="r left">{clock(engine.leftFor(j))}</td>
            <td class="actions">
              <div class="acts">
                {#if j.state === 'done'}
                  <button type="button" class="link-btn" onclick={() => engine.save(j)}>
                    {engine.toPhotos ? 'Save to Photos' : 'Save'}
                  </button>
                  {#if engine.canShare(j)}
                    <button type="button" class="link-btn" onclick={() => engine.share(j)}>Share</button>
                  {/if}
                {:else if j.running || j.state === 'waiting'}
                  <button type="button" class="link-btn" onclick={() => engine.cancel(j)}>Stop</button>
                {/if}
                {#if j.state === 'error' || j.state === 'canceled' || j.state === 'done'}
                  <button type="button" class="link-btn" onclick={() => engine.retry(j)}>Run again</button>
                {/if}
                {#if !j.running}
                  <button type="button" class="link-btn" onclick={() => engine.remove(j)} aria-label="Remove {j.name}">Remove</button>
                {/if}
              </div>
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  {#if jobs.length}
    <div class="foot">
      <span>{count(jobs.length)} {jobs.length === 1 ? 'file' : 'files'} · {count(doneCount)} done</span>
      <span>Total left {clock(engine.totalLeft || undefined)}</span>
    </div>
  {/if}
</section>

<style>
  .board {
    border-top: var(--frame);
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: var(--t-m);
  }
  th {
    text-align: left;
    font-weight: 500;
    padding: var(--s3) var(--s3) var(--s2);
    border-bottom: 1px solid var(--ink);
    white-space: nowrap;
  }
  td {
    padding: var(--s3);
    border-bottom: var(--divide);
    vertical-align: top;
  }
  .r {
    text-align: right;
    white-space: nowrap;
  }
  .no {
    width: 4ch;
  }
  .file {
    max-width: 22rem;
  }
  .name {
    text-align: left;
    overflow-wrap: anywhere;
    text-decoration: none;
  }
  .name:hover {
    text-decoration: underline;
    text-decoration-color: var(--orange);
  }
  .detail {
    display: block;
    margin-top: var(--s1);
    font-family: var(--font);
    font-size: var(--t-s);
    color: var(--mute);
    max-width: 40ch;
  }
  .acts {
    display: flex;
    gap: var(--s4);
    justify-content: flex-end;
    white-space: nowrap;
  }
  tr.run td {
    background: var(--orange);
    color: var(--on-orange);
    font-weight: 700;
    border-color: var(--orange);
  }
  tr.run .detail {
    color: var(--on-orange);
  }
  tr.wait td {
    color: var(--mute);
  }
  tr.attn td.status {
    font-weight: 700;
  }
  tr.sel td {
    background: var(--wash);
  }
  .foot {
    display: flex;
    justify-content: space-between;
    padding: var(--s2) var(--s3);
    font-family: var(--mono);
    font-variant-numeric: tabular-nums;
    font-size: var(--t-s);
  }
  tr.none td {
    color: var(--mute);
  }

  /* Phones: each row becomes a stacked block, same reading order. */
  @media (max-width: 720px) {
    thead {
      display: none;
    }
    table,
    tbody {
      display: block;
    }
    tr {
      display: grid;
      grid-template-columns: 3ch 1fr auto;
      grid-template-areas:
        'no file left'
        'no status status'
        'no meta meta'
        'no actions actions';
      column-gap: var(--s3);
      row-gap: var(--s1);
      padding: var(--s3) 0;
      border-bottom: var(--divide);
    }
    td {
      display: block;
      padding: 0;
      border: 0;
    }
    tr.run {
      background: var(--orange);
      color: var(--on-orange);
      padding: var(--s3) var(--s2);
    }
    tr.run td {
      background: none;
    }
    tr.sel {
      background: var(--wash);
    }
    tr.sel td {
      background: none;
    }
    .no {
      grid-area: no;
    }
    .file {
      grid-area: file;
      max-width: none;
    }
    .left {
      grid-area: left;
    }
    .status {
      grid-area: status;
    }
    .type,
    .frames {
      display: none;
    }
    .heads {
      grid-area: meta;
      text-align: left;
    }
    .heads::before {
      content: 'Heads ';
    }
    .actions {
      grid-area: actions;
    }
    .acts {
      justify-content: flex-start;
    }
    .actions:empty,
    .actions:has(.acts:empty) {
      display: none;
    }
  }
</style>
