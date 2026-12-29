<script lang="ts">
  import { APP } from '../../../app.config';
  import { store } from '../../db';
  import { rangeBounds, toSeconds, type CustomRange, type RangeKey } from '../../lib/chartData';
  import RangeControl from '../RangeControl.svelte';
  import { addDays, formatDate, formatLongDate, today as getToday, type IsoDate } from '../../lib/date';
  import type { Metric } from '../../lib/model';
  import { formatNumber, formatSigned } from '../../lib/number';
  import {
    describeMissing,
    monthComparison,
    sortPoints,
    trend as computeTrend,
    TREND_RULES,
    weekComparison,
    type Point,
  } from '../../lib/trend';
  import TrendChart from '../chart/TrendChart.svelte';
  import { showToast } from '../dialogs.svelte';
  import { saveExport, savedMessage } from '../exporting';
  import { isIos, isStandalone } from '../files';
  import { live } from '../live.svelte';
  import { router } from '../router.svelte';

  const DAY = 86_400;
  const today: IsoDate = getToday();

  const data = live(async () => {
    const [metrics, snap] = await Promise.all([store.activeMetrics(), store.snapshot()]);
    const points = new Map<string, Point[]>();
    for (const e of snap.entries) {
      const list = points.get(e.metricId) ?? [];
      list.push({ date: e.date, value: e.value });
      points.set(e.metricId, list);
    }
    for (const [k, v] of points) points.set(k, sortPoints(v));
    return { metrics, points, days: snap.days, tags: snap.tags, goals: snap.goals };
  });

  let range = $state<RangeKey>('90');
  let custom = $state<CustomRange>({ from: addDays(today, -89), to: today });
  let selected = $state<string[]>(['weight', 'waist']);
  let content = $state({ charts: true, trend: true, comparisons: true, table: false, tags: false, notes: false });
  let reportEl: HTMLElement | undefined = $state();

  const metrics = $derived((data.value?.metrics ?? []).filter((m) => selected.includes(m.id)));
  const first = $derived(
    metrics
      .map((m) => data.value?.points.get(m.id)?.[0]?.date)
      .filter((x): x is IsoDate => !!x)
      .sort()[0],
  );
  const bounds = $derived(rangeBounds(range, today, first, custom));
  const view = $derived({ min: toSeconds(bounds[0]) - DAY / 2, max: toSeconds(bounds[1]) + DAY / 2 });
  const inRange = (pts: Point[]) => pts.filter((p) => p.date >= bounds[0] && p.date <= bounds[1]);
  const pointsOf = (m: Metric) => data.value?.points.get(m.id) ?? [];
  const tagName = $derived(new Map((data.value?.tags ?? []).map((t) => [t.id, t.name])));

  /** Wertetabelle: eine Zeile pro Tag im Zeitraum, neueste zuerst. */
  const rows = $derived.by(() => {
    const map = new Map<IsoDate, Record<string, number>>();
    for (const m of metrics) for (const p of inRange(pointsOf(m))) (map.get(p.date) ?? map.set(p.date, {}).get(p.date)!)[m.id] = p.value;
    if (content.tags || content.notes) {
      for (const d of data.value?.days ?? []) {
        if (d.date < bounds[0] || d.date > bounds[1]) continue;
        if ((content.tags && d.tagIds.length) || (content.notes && d.note)) if (!map.has(d.date)) map.set(d.date, {});
      }
    }
    const dayMap = new Map((data.value?.days ?? []).map((d) => [d.date, d]));
    return [...map.entries()].sort(([a], [b]) => (a < b ? 1 : -1)).map(([date, values]) => ({ date, values, day: dayMap.get(date) }));
  });

  const showIosHint = isIos() && isStandalone();

  function toggleMetric(id: string, on: boolean) {
    selected = on ? [...selected, id] : selected.filter((x) => x !== id);
  }

  /** Ersatzweg: eigenständige HTML-Datei mit Diagrammen als Bild, z. B. zum Öffnen in Safari. */
  async function shareHtml() {
    if (!reportEl) return;
    const clone = reportEl.cloneNode(true) as HTMLElement;
    const originals = reportEl.querySelectorAll('canvas');
    clone.querySelectorAll('canvas').forEach((c, i) => {
      const img = document.createElement('img');
      img.src = originals[i]!.toDataURL('image/png');
      img.alt = 'Diagramm';
      img.style.width = '100%';
      c.replaceWith(img);
    });
    clone.querySelectorAll('.u-over, .u-under, .chart-tip, .sr-only').forEach((el) => el.remove());
    const css = [...document.styleSheets]
      .flatMap((s) => {
        try {
          return [...s.cssRules].map((r) => r.cssText);
        } catch {
          return [];
        }
      })
      .join('\n');
    const html = `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${APP.name} Bericht ${today}</title><style>${css}</style></head><body class="print-file">${clone.outerHTML}</body></html>`;
    const r = await saveExport(html, `${APP.id}-bericht-${today}.html`, 'text/html;charset=utf-8', { preferShare: true });
    if (r) showToast(savedMessage('Bericht', r), undefined, 5000);
  }
</script>

<div class="no-print">
  <h1 tabindex="-1">Bericht</h1>
  <p><a href={router.href('einstellungen')}>← Einstellungen</a></p>

  <form class="card stack report-options" onsubmit={(e) => e.preventDefault()}>
    <div>
      <p class="legend-like">Zeitraum</p>
      <RangeControl bind:range bind:custom name="report-range" />
    </div>
    <fieldset>
      <legend>Messgrößen</legend>
      {#each data.value?.metrics ?? [] as m (m.id)}
        <label class="check"><input type="checkbox" checked={selected.includes(m.id)} onchange={(e) => toggleMetric(m.id, e.currentTarget.checked)} /> {m.name}</label>
      {/each}
    </fieldset>
    <fieldset>
      <legend>Inhalt</legend>
      <label class="check"><input type="checkbox" bind:checked={content.charts} /> Diagramme</label>
      <label class="check"><input type="checkbox" bind:checked={content.trend} /> Trend</label>
      <label class="check"><input type="checkbox" bind:checked={content.comparisons} /> Vergleiche</label>
      <label class="check"><input type="checkbox" bind:checked={content.table} /> Wertetabelle</label>
      <label class="check"><input type="checkbox" bind:checked={content.tags} /> Tags</label>
      <label class="check"><input type="checkbox" bind:checked={content.notes} /> Notizen</label>
    </fieldset>
    <div class="row">
      <button type="button" class="btn primary" onclick={() => print()}>Drucken oder als PDF speichern</button>
      <button type="button" class="btn" onclick={shareHtml}>Als Datei teilen</button>
    </div>
    {#if showIosHint}
      <p class="notice">
        <span>
          Falls sich in der installierten App kein Druckdialog öffnet: „Als Datei teilen“ wählen, die Datei in Safari
          oder in der Dateien-App öffnen und dort über „Teilen → Drucken“ drucken oder als PDF sichern.
        </span>
      </p>
    {:else}
      <p class="muted small">Im Druckdialog lässt sich als Ziel „Als PDF speichern“ wählen.</p>
    {/if}
  </form>
  <h2 class="preview-title">Vorschau</h2>
</div>

<article class="report" bind:this={reportEl} aria-label="Bericht">
  <header class="report-head">
    <h1>{APP.name}: Verlauf</h1>
    <p>{formatDate(bounds[0])} bis {formatDate(bounds[1])} · erstellt am {formatDate(today)}</p>
  </header>

  {#if metrics.length === 0}
    <p>Keine Messgröße gewählt.</p>
  {/if}

  {#each metrics as m (m.id)}
    {const all = $derived(pointsOf(m))}
    {const pts = $derived(inRange(all))}
    {const t = $derived(computeTrend(all, today, m.trendProfile))}
    {const goal = $derived(data.value?.goals.find((g) => g.metricId === m.id))}
    <section class="report-metric">
      <h2>{m.name} <span class="unit">({m.unit})</span></h2>
      {#if pts.length === 0}
        <p>Keine Werte im Zeitraum.</p>
      {:else}
        <p>
          {pts.length} {pts.length === 1 ? 'Messung' : 'Messungen'} · niedrigster Wert {formatNumber(Math.min(...pts.map((p) => p.value)), m.decimals)}
          · höchster Wert {formatNumber(Math.max(...pts.map((p) => p.value)), m.decimals)} · letzter Wert
          {formatNumber(pts.at(-1)!.value, m.decimals)} {m.unit} ({formatDate(pts.at(-1)!.date)})
          {#if goal}· Ziel {formatNumber(goal.target, m.decimals)} {m.unit}{/if}
        </p>
        {#if content.charts}
          <div class="report-chart">
            <TrendChart
              metric={m}
              points={all}
              days={content.tags ? (data.value?.days ?? []) : []}
              tags={data.value?.tags ?? []}
              {goal}
              trend={t}
              showTags={content.tags}
              {today}
              view={view}
              limits={view}
              height={220}
              interactive={false}
            />
          </div>
        {/if}
        {#if content.trend}
          <p>
            <strong>Trend:</strong>
            {#if t.ok}
              {formatSigned(t.perWeek, Math.min(m.decimals + 1, 3))} {m.unit} pro Woche,
              {{ up: 'steigend', down: 'fallend', none: 'kein klarer Trend' }[t.direction]}
              (95-%-Intervall {formatSigned(t.ciLow, Math.min(m.decimals + 1, 3))} bis {formatSigned(t.ciHigh, Math.min(m.decimals + 1, 3))};
              {t.n} Werte der letzten {TREND_RULES[m.trendProfile].windowDays} Tage)
            {:else}
              {describeMissing(t)}
            {/if}
          </p>
        {/if}
        {#if content.comparisons}
          {const w = $derived(weekComparison(all, today))}
          {const mo = $derived(monthComparison(all, today))}
          <table class="report-table compact">
            <thead><tr><th scope="col">Zeitraum</th><th scope="col">Durchschnitt</th><th scope="col">Messungen</th></tr></thead>
            <tbody>
              {#each [['Diese Woche', w.current], ['Vorwoche', w.previous], ['Dieser Monat', mo.current], ['Vormonat', mo.previous]] as const as [label, s] (label)}
                <tr>
                  <td>{label}</td>
                  <td>{s.mean === null ? '–' : `${formatNumber(s.mean, m.decimals)} ${m.unit}`}</td>
                  <td>{s.n}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        {/if}
      {/if}
    </section>
  {/each}

  {#if content.table && rows.length}
    <section class="report-values">
      <h2>Werte</h2>
      <table class="report-table">
        <thead>
          <tr>
            <th scope="col">Datum</th>
            {#each metrics as m (m.id)}<th scope="col">{m.name} ({m.unit})</th>{/each}
            {#if content.tags}<th scope="col">Tags</th>{/if}
            {#if content.notes}<th scope="col">Notiz</th>{/if}
          </tr>
        </thead>
        <tbody>
          {#each rows as r (r.date)}
            <tr>
              <td>{formatDate(r.date)}</td>
              {#each metrics as m (m.id)}<td>{r.values[m.id] === undefined ? '' : formatNumber(r.values[m.id]!, m.decimals)}</td>{/each}
              {#if content.tags}<td>{(r.day?.tagIds ?? []).flatMap((id) => tagName.get(id) ?? []).join(', ')}</td>{/if}
              {#if content.notes}<td class="note">{r.day?.note ?? ''}</td>{/if}
            </tr>
          {/each}
        </tbody>
      </table>
    </section>
  {/if}
  <footer class="report-foot">Erstellt mit {APP.name} am {formatLongDate(today)}. Alle Angaben stammen aus eigenen Messungen.</footer>
</article>
