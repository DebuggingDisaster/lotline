<script lang="ts">
  import { formatDate, toLocalDate, type IsoDate } from '../../lib/date';
  import type { Goal, Metric } from '../../lib/model';
  import { formatNumber, formatSigned } from '../../lib/number';
  import {
    describeMissing,
    estimateGoal,
    monthComparison,
    movingAverage,
    TREND_RULES,
    weekComparison,
    type Comparison,
    type Point,
    type Trend,
  } from '../../lib/trend';
  import { router } from '../router.svelte';

  interface Props {
    metric: Metric;
    points: Point[];
    trend: Trend;
    goal?: Goal | undefined;
    heightCm: number | null;
    today: IsoDate;
  }

  let { metric, points, trend, goal, heightCm, today }: Props = $props();

  const dec = $derived(metric.decimals);
  const fmt = (v: number, d = dec) => `${formatNumber(v, d)} ${metric.unit}`;
  const last = $derived(points.at(-1));
  const lastAvg = $derived(points.length ? movingAverage(points).at(-1)! : null);
  const week = $derived(weekComparison(points, today));
  const month = $derived(monthComparison(points, today));
  const slopeDec = $derived(Math.min(dec + 1, 3));
  const estimate = $derived(goal ? estimateGoal(trend, goal.target, today, goal.startValue) : null);
  const monthFormat = new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric' });
  const direction = $derived(
    trend.ok ? { up: 'steigend', down: 'fallend', none: 'kein klarer Trend' }[trend.direction] : '',
  );

  /** Anteil des Weges vom Start zum Ziel, gemessen am aktuellen 7-Tage-Durchschnitt. */
  const progress = $derived.by(() => {
    if (!goal || lastAvg === null || goal.startValue === goal.target) return null;
    return (goal.startValue - lastAvg) / (goal.startValue - goal.target);
  });

  const ratio = $derived(metric.id === 'waist' && heightCm && lastAvg !== null ? (last!.value / heightCm) : null);

  function count(n: number) {
    return `${n} ${n === 1 ? 'Messung' : 'Messungen'}`;
  }
</script>

{#snippet compare(title: string, c: Comparison, cur: string, prev: string)}
  <div class="cmp">
    <h3>{title}</h3>
    <dl>
      <div>
        <dt>{cur}</dt>
        <dd>{c.current.mean === null ? '–' : `Ø ${fmt(c.current.mean)}`} <span class="muted">({count(c.current.n)})</span></dd>
      </div>
      <div>
        <dt>{prev}</dt>
        <dd>{c.previous.mean === null ? '–' : `Ø ${fmt(c.previous.mean)}`} <span class="muted">({count(c.previous.n)})</span></dd>
      </div>
      {#if c.diff !== null}
        <div>
          <dt>Unterschied</dt>
          <dd>{formatSigned(c.diff, dec)} {metric.unit}</dd>
        </div>
      {/if}
    </dl>
  </div>
{/snippet}

<div class="stats">
  <section class="card stat" aria-labelledby="st-now">
    <h2 id="st-now">Aktuell</h2>
    {#if last}
      <p class="big">{fmt(last.value)}</p>
      <p class="muted">am {formatDate(last.date)}</p>
      {#if lastAvg !== null && points.length > 1}<p class="muted">Ø 7 Tage: {fmt(lastAvg)}</p>{/if}
    {:else}
      <p class="muted">Noch keine Werte.</p>
    {/if}
  </section>

  <section class="card stat" aria-labelledby="st-trend">
    <h2 id="st-trend">Trend</h2>
    {#if trend.ok}
      <p class="big">{formatSigned(trend.perWeek, slopeDec)} {metric.unit} <span class="per">pro Woche</span></p>
      <p><strong>{direction}</strong></p>
      <p class="muted small">
        95-%-Intervall: {formatSigned(trend.ciLow, slopeDec)} bis {formatSigned(trend.ciHigh, slopeDec)} {metric.unit} pro Woche.
        Grundlage: {trend.n} Werte der letzten {TREND_RULES[metric.trendProfile].windowDays} Tage.
        {#if trend.direction === 'none'}Das Intervall enthält null, daher lässt sich keine Richtung ablesen.{/if}
      </p>
    {:else}
      <p>{describeMissing(trend)}</p>
    {/if}
  </section>

  <section class="card stat" aria-labelledby="st-goal">
    <h2 id="st-goal">Ziel</h2>
    {#if goal}
      <p class="big">{fmt(goal.target)}</p>
      <p class="muted small">Start: {fmt(goal.startValue)} am {formatDate(goal.startDate)}</p>
      {#if progress !== null}
        <div class="progress" role="img" aria-label="{formatNumber(Math.max(0, progress) * 100, 0)} % des Weges">
          <div class="bar" style:width="{Math.min(100, Math.max(0, progress * 100))}%"></div>
        </div>
        <p class="small">
          {formatNumber(Math.max(0, progress) * 100, 0)} % des Weges
          {#if lastAvg !== null && progress < 1} · noch {fmt(Math.abs(goal.target - lastAvg))}{/if}
        </p>
      {/if}
      {#if estimate?.kind === 'date'}
        <p class="small">
          Voraussichtlich <strong>ca. {monthFormat.format(toLocalDate(estimate.date))}</strong>. Das ist eine Schätzung
          auf Basis des aktuellen Trends.
        </p>
      {:else if estimate?.kind === 'beyond'}
        <p class="small muted">Beim aktuellen Trend dauert es länger als 12 Monate.</p>
      {:else if estimate?.kind === 'reached'}
        <p class="small">Die Trendlinie hat den Zielwert erreicht.</p>
      {:else}
        <p class="small muted">Ein Zieldatum lässt sich nur bei klarem Trend in Richtung Ziel schätzen.</p>
      {/if}
      <a class="small-link" href={router.href('einstellungen', { abschnitt: 'ziele' })}>Ziel ändern</a>
    {:else}
      <p class="muted">Kein Ziel festgelegt.</p>
      <a class="small-link" href={router.href('einstellungen', { abschnitt: 'ziele' })}>Ziel festlegen</a>
    {/if}
  </section>

  <section class="card stat wide" aria-labelledby="st-cmp">
    <h2 id="st-cmp">Vergleich</h2>
    <div class="cmp-grid">
      {@render compare('Woche', week, 'Diese Woche', 'Vorwoche')}
      {@render compare('Monat', month, 'Dieser Monat', 'Vormonat')}
    </div>
  </section>

  {#if metric.id === 'waist'}
    <section class="card stat wide" aria-labelledby="st-ratio">
      <h2 id="st-ratio">Verhältnis Bauchumfang zu Körpergröße</h2>
      {#if ratio !== null}
        <p class="big">{formatNumber(ratio, 2)}</p>
        <p class="muted small">
          Letzter Bauchumfang ({fmt(last!.value)}) geteilt durch die Körpergröße ({formatNumber(heightCm!, 0)} cm).
          Das Verhältnis wird als einfache Kennzahl für die Verteilung von Körperfett verwendet. Es ist keine Diagnose;
          für eine Einschätzung ist eine ärztliche Beratung der richtige Weg.
        </p>
      {:else if !heightCm}
        <p class="muted">
          Trage in den <a href={router.href('einstellungen', { abschnitt: 'koerper' })}>Einstellungen</a> deine Körpergröße
          ein, dann erscheint hier das Verhältnis.
        </p>
      {:else}
        <p class="muted">Noch kein Bauchumfang eingetragen.</p>
      {/if}
    </section>
  {/if}
</div>
