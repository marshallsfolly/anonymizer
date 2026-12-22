<script lang="ts" generics="T extends string | number">
  /** A native radio group drawn as a strip of square segments. */
  let {
    legend,
    name,
    options,
    value = $bindable(),
    hint,
  }: { legend: string; name: string; options: { value: T; label: string }[]; value: T; hint?: string } = $props();
</script>

<fieldset>
  <legend>{legend}</legend>
  <div class="seg" style:--n={options.length}>
    {#each options as o (o.value)}
      <label class={{ on: o.value === value }}>
        <input type="radio" {name} value={o.value} checked={o.value === value} onchange={() => (value = o.value)} />
        <span>{o.label}</span>
      </label>
    {/each}
  </div>
  {#if hint}<p class="hint">{hint}</p>{/if}
</fieldset>

<style>
  fieldset {
    border: 0;
    margin: 0 0 var(--s5);
    padding: 0;
    min-width: 0;
  }
  legend {
    padding: 0;
    margin-bottom: var(--s2);
    font-size: var(--t-s);
    font-weight: 500;
  }
  .seg {
    display: grid;
    grid-template-columns: repeat(var(--n), 1fr);
    border: var(--frame);
  }
  label {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 40px;
    padding: var(--s2) var(--s1);
    border-right: var(--frame);
    font-size: var(--t-m);
    text-align: center;
    cursor: pointer;
    transition: background-color 140ms var(--ease), color 140ms var(--ease);
  }
  label:last-child {
    border-right: 0;
  }
  label:hover:not(.on) {
    background: var(--wash);
  }
  label.on {
    background: var(--ink);
    color: var(--paper);
  }
  input {
    position: absolute;
    opacity: 0;
    inset: 0;
    margin: 0;
    cursor: pointer;
  }
  label:has(input:focus-visible) {
    outline: 2px solid var(--orange);
    outline-offset: 2px;
    z-index: 1;
  }
  .hint {
    margin-top: var(--s2);
    font-size: var(--t-s);
    color: var(--mute);
  }
</style>
