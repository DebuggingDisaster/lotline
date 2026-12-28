<script lang="ts">
  import { parseCsv, type Delimiter } from '../lib/csv';
  import {
    analyzeCsv,
    DATE_FORMATS,
    readForeignCsv,
    type ColumnRole,
    type CsvAnalysis,
    type DateFormat,
  } from '../lib/import/foreign-csv';
  import type { ImportData } from '../lib/import/types';
  import type { Metric } from '../lib/model';

  interface Props {
    text: string;
    metrics: Metric[];
    oncontinue: (data: ImportData) => void;
    oncancel: () => void;
  }
  let { text, metrics, oncontinue, oncancel }: Props = $props();

  // svelte-ignore state_referenced_locally
  let analysis = $state<CsvAnalysis>(analyzeCsv(text, metrics));
  const o = $derived(analysis.options);

  const delimiters: { value: Delimiter; label: string }[] = [
    { value: ';', label: 'Semikolon ;' },
    { value: ',', label: 'Komma ,' },
    { value: '\t', label: 'Tabulator' },
  ];

  function setDelimiter(d: Delimiter) {
    analysis = analyzeCsv(text, metrics, d);
  }

  function setHeader(has: boolean) {
    const all = parseCsv(text, o.delimiter);
    const width = Math.max(0, ...all.slice(0, 50).map((r) => r.length));
    analysis.options.hasHeader = has;
    analysis.header = has ? (all[0] ?? []) : Array.from({ length: width }, (_, i) => `Spalte ${i + 1}`);
    analysis.rows = has ? all.slice(1) : all;
    while (analysis.options.columns.length < analysis.header.length) analysis.options.columns.push({ kind: 'ignore' });
  }

  function roleKey(r: ColumnRole): string {
    return r.kind === 'metric' ? `metric:${r.metricId}` : r.kind;
  }

  function setRole(i: number, key: string) {
    const cols = analysis.options.columns;
    let role: ColumnRole;
    if (key.startsWith('metric:')) role = { kind: 'metric', metricId: key.slice(7), conversion: 'none' };
    else role = { kind: key as 'ignore' | 'date' | 'note' | 'tags' };
    // Datum und jede Messgröße nur einmal.
    cols.forEach((c, j) => {
      if (j !== i && roleKey(c) === key && (key === 'date' || key.startsWith('metric:'))) cols[j] = { kind: 'ignore' };
    });
    cols[i] = role;
  }

  function unitOf(id: string) {
    return metrics.find((m) => m.id === id)?.unit;
  }

  const hasDate = $derived(o.columns.some((c) => c.kind === 'date'));
  const hasContent = $derived(o.columns.some((c) => c.kind === 'metric' || c.kind === 'note' || c.kind === 'tags'));
  const ready = $derived(hasDate && hasContent && o.dateFormat !== null);
  const ambiguous = $derived(analysis.dateCandidates.length > 1);
  const sampleDate = $derived.by(() => {
    const i = o.columns.findIndex((c) => c.kind === 'date');
    return analysis.rows.find((r) => r[i]?.trim())?.[i] ?? '';
  });

  function next() {
    oncontinue(readForeignCsv(analysis.rows, analysis.options, metrics, o.hasHeader ? 2 : 1));
  }
</script>

<section class="card stack" aria-labelledby="map-title">
  <h2 id="map-title">Tabelle zuordnen</h2>
  <p class="muted small">Die Einstellungen wurden erkannt. Bitte prüfen und bei Bedarf ändern.</p>

  <div class="map-options">
    <label class="field">
      <span>Trennzeichen</span>
      <select value={o.delimiter} onchange={(e) => setDelimiter(e.currentTarget.value as Delimiter)}>
        {#each delimiters as d (d.value)}<option value={d.value}>{d.label}</option>{/each}
      </select>
    </label>
    <label class="field">
      <span>Dezimalzeichen</span>
      <select bind:value={analysis.options.decimal}>
        <option value=",">Komma (80,5)</option>
        <option value=".">Punkt (80.5)</option>
      </select>
    </label>
    <label class="field">
      <span>Datumsformat</span>
      <select
        value={o.dateFormat ?? ''}
        onchange={(e) => (analysis.options.dateFormat = (e.currentTarget.value || null) as DateFormat | null)}
        aria-invalid={o.dateFormat === null ? 'true' : undefined}
        aria-describedby="date-hint"
      >
        <option value="" disabled>Bitte wählen …</option>
        {#each DATE_FORMATS as f (f.value)}
          <option value={f.value} disabled={analysis.dateCandidates.length > 0 && !analysis.dateCandidates.includes(f.value)}>{f.label}</option>
        {/each}
      </select>
    </label>
    <label class="check">
      <input type="checkbox" checked={o.hasHeader} onchange={(e) => setHeader(e.currentTarget.checked)} /> Erste Zeile ist Kopfzeile
    </label>
  </div>
  {#if ambiguous}
    <p class="notice" id="date-hint">
      Die Datumsangaben sind mehrdeutig, z. B. „{sampleDate}“ könnte Tag-Monat oder Monat-Tag sein. Bitte das Format wählen.
    </p>
  {:else if hasDate && analysis.dateCandidates.length === 0}
    <p class="error" id="date-hint">Die Datumsspalte passt zu keinem bekannten Format.</p>
  {/if}

  <div class="table-wrap">
    <table class="map-table">
      <thead>
        <tr>
          {#each analysis.header as h, i (i)}
            <th scope="col">
              <span class="col-name">{h}</span>
              <label class="sr-only" for="role-{i}">Zuordnung für {h}</label>
              <select id="role-{i}" value={roleKey(o.columns[i] ?? { kind: 'ignore' })} onchange={(e) => setRole(i, e.currentTarget.value)}>
                <option value="ignore">nicht importieren</option>
                <option value="date">Datum</option>
                {#each metrics as m (m.id)}<option value="metric:{m.id}">{m.name} ({m.unit})</option>{/each}
                <option value="note">Notiz</option>
                <option value="tags">Tags</option>
              </select>
              {#if o.columns[i]?.kind === 'metric'}
                {const col = $derived(o.columns[i] as Extract<ColumnRole, { kind: 'metric' }>)}
                {#if unitOf(col.metricId) === 'kg'}
                  <label class="check small">
                    <input type="checkbox" checked={col.conversion === 'lb-kg'} onchange={(e) => (col.conversion = e.currentTarget.checked ? 'lb-kg' : 'none')} />
                    Werte in Pfund
                  </label>
                {:else if unitOf(col.metricId) === 'cm'}
                  <label class="check small">
                    <input type="checkbox" checked={col.conversion === 'in-cm'} onchange={(e) => (col.conversion = e.currentTarget.checked ? 'in-cm' : 'none')} />
                    Werte in Zoll
                  </label>
                {/if}
              {/if}
            </th>
          {/each}
        </tr>
      </thead>
      <tbody>
        {#each analysis.rows.slice(0, 5) as row, r (r)}
          <tr>{#each analysis.header as _, i (i)}<td>{row[i] ?? ''}</td>{/each}</tr>
        {/each}
      </tbody>
    </table>
  </div>
  <p class="muted small">{analysis.rows.length} Datenzeilen. Gezeigt werden die ersten fünf.</p>

  {#if !hasDate}<p class="error">Bitte eine Spalte als Datum zuordnen.</p>{/if}
  {#if !hasContent}<p class="error">Bitte mindestens eine Spalte einer Messgröße, der Notiz oder den Tags zuordnen.</p>{/if}

  <div class="actions">
    <button type="button" class="btn" onclick={oncancel}>Abbrechen</button>
    <button type="button" class="btn primary" disabled={!ready} onclick={next}>Weiter zur Vorschau</button>
  </div>
</section>
