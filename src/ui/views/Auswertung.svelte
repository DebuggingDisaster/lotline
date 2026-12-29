<script lang="ts">
  import { store } from '../../db';
  import { previousYearSeries, rangeBounds, toSeconds } from '../../lib/chartData';
  import RangeControl from '../RangeControl.svelte';
  import { formatDate, toIsoDate, today as getToday, type IsoDate } from '../../lib/date';
  import { APP } from '../../../app.config';
  import { composeChartImage, slug } from '../chart/chartImage';
  import { showToast } from '../dialogs.svelte';
  import { saveExport, savedMessage } from '../exporting';
  import type { Day, Metric } from '../../lib/model';
  import { sortPoints, trend as computeTrend, type Point } from '../../lib/trend';
  import { analysis } from '../analysis/state.svelte';
  import Legend from '../analysis/Legend.svelte';
  import Stats from '../analysis/Stats.svelte';
  import TrendChart, { type View } from '../chart/TrendChart.svelte';
  import { live } from '../live.svelte';
  import { router } from '../router.svelte';

  const DAY = 86_400;
  const today: IsoDate = getToday();

  const data = live(async () => {
    const [metrics, s, days, tags, goals, settings] = await Promise.all([
      store.activeMetrics(),
      store.snapshot(),
      store.days(),
      store.tags(),
      store.goals(),
      store.settings(),
    ]);
    const points = new Map<string, Point[]>();
    for (const e of s.entries) {
      const list = points.get(e.metricId) ?? [];
      list.push({ date: e.date, value: e.value });
      points.set(e.metricId, list);
    }
    for (const [k, v] of points) points.set(k, sortPoints(v));
    return { metrics, points, days, tags, goals, settings };
  });

  const metrics = $derived(data.value?.metrics ?? []);
  const find = (id: string): Metric | undefined => metrics.find((m) => m.id === id) ?? metrics[0];
  const pointsOf = (m: Metric | undefined): Point[] => (m && data.value?.points.get(m.id)) || [];
  const goalOf = (m: Metric | undefined) => data.value?.goals.find((g) => g.metricId === m?.id);
  const days: Day[] = $derived(data.value?.days ?? []);
  const tags = $derived(data.value?.tags ?? []);

  const single = $derived(find(analysis.metricId));
  const shown = $derived(analysis.mode === 'single' ? [single] : [find(analysis.compareA), find(analysis.compareB)]);
  const shownMetrics = $derived(shown.filter((m): m is Metric => !!m));

  /** Frühestes Datum aller gezeigten Messgrößen. */
  const first = $derived(
    shownMetrics
      .map((m) => pointsOf(m)[0]?.date)
      .filter((x): x is IsoDate => !!x)
      .sort()[0],
  );
  const defaultView = $derived.by((): View => {
    const [from, to] = rangeBounds(analysis.range, today, first, analysis.custom);
    return { min: toSeconds(from) - DAY / 2, max: toSeconds(to) + DAY / 2 };
  });
  const limits = $derived<View>({
    min: Math.min(defaultView.min, first ? toSeconds(first) - 15 * DAY : defaultView.min),
    max: toSeconds(today) + 2 * DAY,
  });

  let view = $state<View>({ min: 0, max: 1 });
  // Bei Wechsel von Zeitraum oder Messgröße die Ansicht zurücksetzen.
  $effect(() => {
    view = defaultView;
  });
  const zoomed = $derived(Math.abs(view.min - defaultView.min) > 60 || Math.abs(view.max - defaultView.max) > 60);

  const usedTags = $derived.by(() => {
    if (!analysis.showTags) return [];
    const ids = new Set(days.flatMap((d) => d.tagIds));
    return tags.filter((t) => ids.has(t.id));
  });

  let charts: TrendChart[] = $state([]);
  const reset = () => (view = defaultView);

  let sharing = $state(false);

  /** Sichtbare Diagramme mit Titel, Zeitraum und Legende als PNG teilen oder speichern. */
  async function shareImage() {
    const parts = shownMetrics.flatMap((m, i) => {
      const c = charts[i]?.canvas();
      return c ? [{ canvas: c, ...(shownMetrics.length > 1 ? { label: `${m.name} (${m.unit})` } : {}) }] : [];
    });
    if (!parts.length) return;
    sharing = true;
    try {
      const from = toIsoDate(new Date(view.min * 1000 + DAY * 500));
      const to = toIsoDate(new Date(view.max * 1000 - DAY * 500));
      const legend = [
        'Punkte: Messwerte',
        'Linie: Durchschnitt der letzten 7 Tage',
        shownMetrics.some((m) => computeTrend(pointsOf(m), today, m.trendProfile).ok) ? 'gestrichelt: Trend' : '',
        shownMetrics.some((m) => goalOf(m)) ? 'fein gepunktet: Ziel' : '',
        analysis.mode === 'single' && analysis.previousYear ? 'dünne graue Linie: Vorjahr' : '',
        usedTags.length ? `Balken unten: Tags (${usedTags.map((t) => t.name).join(', ')})` : '',
      ]
        .filter(Boolean)
        .join(' · ');
      const blob = await composeChartImage({
        title: shownMetrics.length > 1 ? shownMetrics.map((m) => m.name).join(' und ') : `${shownMetrics[0]!.name} (${shownMetrics[0]!.unit})`,
        subtitle: `${formatDate(from)} bis ${formatDate(to)}`,
        parts,
        legend,
        footer: `Erstellt mit ${APP.name} am ${formatDate(today)}`,
      });
      const name = `${APP.id}-diagramm-${shownMetrics.map((m) => slug(m.name)).join('-')}-${today}.png`;
      const r = await saveExport(blob, name, 'image/png', { preferShare: true });
      if (r) showToast(savedMessage('Bild', r), undefined, 4000);
    } catch (e) {
      console.error(e);
      showToast('Das Bild konnte nicht erstellt werden.');
    } finally {
      sharing = false;
    }
  }
</script>

<h1 tabindex="-1">Auswertung</h1>

{#if data.value && metrics.length === 0}
  <p class="empty">Keine aktiven Messgrößen.</p>
{:else if data.value}
  <div class="controls">
    <fieldset class="segmented">
      <legend class="sr-only">Ansicht</legend>
      <label><input type="radio" bind:group={analysis.mode} value="single" /><span>Einzeln</span></label>
      <label><input type="radio" bind:group={analysis.mode} value="compare" /><span>Vergleich</span></label>
    </fieldset>

    {#if analysis.mode === 'single'}
      <label class="field inline">
        <span class="sr-only">Messgröße</span>
        <select bind:value={analysis.metricId}>
          {#each metrics as m (m.id)}<option value={m.id}>{m.name}</option>{/each}
        </select>
      </label>
    {:else}
      <label class="field inline">
        <span>Oben</span>
        <select bind:value={analysis.compareA}>
          {#each metrics as m (m.id)}<option value={m.id}>{m.name}</option>{/each}
        </select>
      </label>
      <label class="field inline">
        <span>Unten</span>
        <select bind:value={analysis.compareB}>
          {#each metrics as m (m.id)}<option value={m.id}>{m.name}</option>{/each}
        </select>
      </label>
    {/if}
  </div>

  <div class="controls">
    <RangeControl bind:range={analysis.range} bind:custom={analysis.custom} name="analysis-range" />
    <label class="check"><input type="checkbox" bind:checked={analysis.showTags} /> Tags</label>
    {#if analysis.mode === 'single'}
      <label class="check"><input type="checkbox" bind:checked={analysis.previousYear} /> Vorjahr</label>
    {/if}
  </div>

  <section class="card chart-card" aria-label="Diagramm">
    {#each shownMetrics as m, i (`${analysis.mode}-${i}-${m.id}`)}
      {const pts = $derived(pointsOf(m))}
      {#if analysis.mode === 'compare'}<h2 class="chart-title">{m.name} <span class="unit">({m.unit})</span></h2>{/if}
      {#if pts.length === 0}
        <p class="empty">
          Noch keine Werte für {m.name}.
          <a href={router.href('eingabe')}>Wert eintragen</a>
        </p>
      {:else}
        <TrendChart
          bind:this={charts[i]}
          metric={m}
          points={pts}
          {days}
          {tags}
          goal={goalOf(m)}
          trend={computeTrend(pts, today, m.trendProfile)}
          showTags={analysis.showTags}
          {today}
          bind:view
          {limits}
          syncKey={analysis.mode === 'compare' ? 'vergleich' : undefined}
          height={analysis.mode === 'compare' ? 220 : 280}
          previous={analysis.mode === 'single' && analysis.previousYear ? previousYearSeries(pts) : undefined}
          onreset={reset}
        />
        {#if pts.length === 1}
          <p class="muted small">Ein Wert. Für Durchschnitt und Trend braucht es weitere Messungen.</p>
        {/if}
      {/if}
    {/each}

    <div class="chart-foot">
      <Legend
        hasTrend={shownMetrics.some((m) => computeTrend(pointsOf(m), today, m.trendProfile).ok)}
        hasGoal={shownMetrics.some((m) => !!goalOf(m))}
        hasPrevious={analysis.mode === 'single' && analysis.previousYear}
        tags={usedTags}
      />
      <div class="zoom">
        <button type="button" class="icon-btn" aria-label="Verkleinern" onclick={() => charts[0]?.zoom(1.25)}>−</button>
        <button type="button" class="icon-btn" aria-label="Vergrößern" onclick={() => charts[0]?.zoom(0.8)}>+</button>
        {#if zoomed}
          <button type="button" class="btn small" onclick={reset}>Zurücksetzen</button>
        {/if}
        <button type="button" class="btn small" disabled={sharing || !shownMetrics.some((m) => pointsOf(m).length)} onclick={shareImage}>
          Als Bild teilen
        </button>
      </div>
    </div>
    <p class="muted small hint">
      Antippen oder überfahren zeigt Details. Verschieben durch Ziehen, zoomen mit zwei Fingern oder Strg + Mausrad.
    </p>
  </section>

  {#if analysis.mode === 'single' && single}
    <Stats
      metric={single}
      points={pointsOf(single)}
      trend={computeTrend(pointsOf(single), today, single.trendProfile)}
      goal={goalOf(single)}
      heightCm={data.value.settings.heightCm}
      {today}
    />
  {/if}
{/if}
