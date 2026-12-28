<script lang="ts">
  /** Zeitraumwahl: feste Zeiträume oder ein eigener Von–Bis-Zeitraum. */
  import { RANGES, type CustomRange, type RangeKey } from '../lib/chartData';
  import { isIsoDate, today } from '../lib/date';

  let {
    range = $bindable(),
    custom = $bindable(),
    name = 'range',
  }: { range: RangeKey; custom: CustomRange; name?: string } = $props();

  const max = today();

  function set(which: 'from' | 'to', value: string) {
    if (isIsoDate(value)) custom = { ...custom, [which]: value };
  }
</script>

<fieldset class="segmented">
  <legend class="sr-only">Zeitraum</legend>
  {#each RANGES as r (r.key)}
    <label>
      <input type="radio" {name} bind:group={range} value={r.key} aria-label={r.long} />
      <span aria-hidden="true">{r.label}</span>
    </label>
  {/each}
</fieldset>
{#if range === 'custom'}
  <div class="custom-range">
    <label class="field inline">
      <span>Von</span>
      <input type="date" value={custom.from} {max} onchange={(e) => set('from', e.currentTarget.value)} />
    </label>
    <label class="field inline">
      <span>Bis</span>
      <input type="date" value={custom.to} {max} onchange={(e) => set('to', e.currentTarget.value)} />
    </label>
  </div>
{/if}
