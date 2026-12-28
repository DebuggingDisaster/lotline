<script lang="ts">
  import { store, ValidationError } from '../../db';
  import type { Metric, MetricTemplate, TrendProfile } from '../../lib/model';
  import { formatInput, parseDecimal } from '../../lib/number';

  interface Props {
    /** Zu bearbeitende Messgröße; null legt eine neue an. */
    metric: Metric | null;
    template?: MetricTemplate | null;
    /** Anzahl vorhandener Werte (sperrt die Einheit). */
    valueCount: number;
    onclose: () => void;
  }

  let { metric, template = null, valueCount, onclose }: Props = $props();

  // svelte-ignore state_referenced_locally
  const src = metric ?? template;
  let name = $state(src?.name ?? '');
  let unit = $state(src?.unit ?? '');
  let decimals = $state(String(src?.decimals ?? 1));
  let min = $state(src ? formatInput(src.min, 0) : '0');
  let max = $state(src ? formatInput(src.max, 0) : '100');
  let minSpan = $state(src ? formatInput(src.minSpan, src.minSpan % 1 ? 1 : 0) : '1');
  let profile = $state<TrendProfile>(src?.trendProfile ?? 'frequent');
  let error = $state('');
  let dialog: HTMLDialogElement;

  $effect(() => {
    dialog.showModal();
  });

  async function save(e: SubmitEvent) {
    e.preventDefault();
    error = '';
    const nums = [min, max, minSpan].map(parseDecimal);
    if (nums.some((n) => n === null || Number.isNaN(n))) {
      error = 'Bereich und Mindestspanne müssen Zahlen sein.';
      return;
    }
    const [lo, hi, span] = nums as number[];
    const input = { name, unit, decimals: Number(decimals), min: lo!, max: hi!, minSpan: span!, trendProfile: profile };
    try {
      if (metric) await store.updateMetric(metric.id, input);
      else await store.addMetric(input);
      dialog.close();
    } catch (err) {
      error = err instanceof ValidationError ? err.message : 'Speichern fehlgeschlagen.';
    }
  }
</script>

<dialog bind:this={dialog} aria-labelledby="metric-title" {onclose}>
  <form onsubmit={save} class="stack">
    <h2 id="metric-title" tabindex="-1">{metric ? `${metric.name} bearbeiten` : 'Neue Messgröße'}</h2>
    <label class="field">
      <span>Name</span>
      <input bind:value={name} maxlength="40" required />
    </label>
    <label class="field">
      <span>Einheit</span>
      <input bind:value={unit} maxlength="12" required disabled={valueCount > 0} aria-describedby="unit-hint" />
    </label>
    {#if valueCount > 0}
      <p class="muted small" id="unit-hint">Die Einheit ist fest, weil schon {valueCount} {valueCount === 1 ? 'Wert existiert' : 'Werte existieren'}.</p>
    {/if}
    <div class="row">
      <label class="field grow">
        <span>Nachkommastellen</span>
        <select bind:value={decimals}>
          {#each ['0', '1', '2', '3'] as d (d)}<option value={d}>{d}</option>{/each}
        </select>
      </label>
      <label class="field grow">
        <span>Kleinster Wert</span>
        <input bind:value={min} inputmode="decimal" />
      </label>
      <label class="field grow">
        <span>Größter Wert</span>
        <input bind:value={max} inputmode="decimal" />
      </label>
    </div>
    <label class="field">
      <span>Mindestspanne der y-Achse</span>
      <input bind:value={minSpan} inputmode="decimal" aria-describedby="span-hint" />
    </label>
    <p class="muted small" id="span-hint">Das Diagramm zeigt mindestens diese Spanne, damit kleine Schwankungen nicht übertrieben wirken.</p>
    <fieldset>
      <legend>Messhäufigkeit</legend>
      <label class="check"><input type="radio" bind:group={profile} value="frequent" /> Häufig, etwa täglich (Trend über 28 Tage)</label>
      <label class="check"><input type="radio" bind:group={profile} value="rare" /> Selten, etwa wöchentlich (Trend über 90 Tage)</label>
    </fieldset>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    <div class="actions">
      <button type="button" class="btn" onclick={() => dialog.close()}>Abbrechen</button>
      <button class="btn primary">Speichern</button>
    </div>
  </form>
</dialog>
