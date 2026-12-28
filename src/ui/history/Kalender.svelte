<script lang="ts">
  /**
   * Messkalender: Monatsansicht mit gemessenen Tagen. Ein Tipp auf einen Tag
   * öffnet ihn in der Eingabe. Gemessene Tage sind hinterlegt und tragen je
   * Messwert einen Punkt; die genauen Werte stehen im Namen des Links (Screenreader)
   * und im Tooltip.
   */
  import type { DayRecord } from '../../db';
  import { coverage, formatMonth, monthGrid, monthOf, shiftMonth, type MonthKey } from '../../lib/calendar';
  import { formatLongDate, today as getToday, type IsoDate } from '../../lib/date';
  import type { Metric, Tag } from '../../lib/model';
  import { formatNumber } from '../../lib/number';
  import { router } from '../router.svelte';
  import { historyView } from './state.svelte';

  let { days, metrics, tags }: { days: DayRecord[]; metrics: Metric[]; tags: Tag[] } = $props();

  const today = getToday();
  const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
  const WEEKDAYS_LONG = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];

  const month = $derived<MonthKey>(historyView.month ?? monthOf(today));
  const byDate = $derived(new Map(days.map((d) => [d.date, d])));
  const measured = $derived(new Set(days.filter((d) => Object.keys(d.values).length > 0).map((d) => d.date)));
  const tagMap = $derived(new Map(tags.map((t) => [t.id, t])));
  const grid = $derived(monthGrid(month));
  const cov = $derived(coverage(month, measured, today));
  const isCurrent = $derived(month.year === monthOf(today).year && month.month === monthOf(today).month);

  function go(delta: number) {
    historyView.month = shiftMonth(month, delta);
  }

  function describe(date: IsoDate, r: DayRecord | undefined): string {
    const parts = [formatLongDate(date)];
    if (!r) return `${parts[0]}: keine Angaben`;
    for (const m of metrics) {
      const v = r.values[m.id];
      if (v !== undefined) parts.push(`${m.name} ${formatNumber(v, m.decimals)} ${m.unit}`);
    }
    const t = r.tagIds.flatMap((id) => tagMap.get(id)?.name ?? []);
    if (t.length) parts.push(`Tags: ${t.join(', ')}`);
    if (r.note) parts.push('mit Notiz');
    return parts.join(', ');
  }
</script>

<div class="cal">
  <div class="cal-head">
    <button type="button" class="icon-btn" aria-label="Vorheriger Monat" onclick={() => go(-1)}>‹</button>
    <h2 aria-live="polite">{formatMonth(month)}</h2>
    <button type="button" class="icon-btn" aria-label="Nächster Monat" disabled={isCurrent} onclick={() => go(1)}>›</button>
    {#if !isCurrent}
      <button type="button" class="btn small" onclick={() => (historyView.month = monthOf(today))}>Heute</button>
    {/if}
  </div>

  <table class="cal-grid">
    <thead>
      <tr>
        {#each WEEKDAYS as w, i (w)}<th scope="col"><abbr title={WEEKDAYS_LONG[i]}>{w}</abbr></th>{/each}
      </tr>
    </thead>
    <tbody>
      {#each grid as week, wi (wi)}
        <tr>
          {#each week as date, di (di)}
            <td>
              {#if date}
                {const r = $derived(byDate.get(date))}
                {const count = $derived(r ? metrics.filter((m) => r.values[m.id] !== undefined).length : 0)}
                {#if date > today}
                  <span class="cal-day future" aria-hidden="true"><span class="num">{Number(date.slice(8))}</span></span>
                {:else}
                  <a
                    class={['cal-day', { measured: count > 0, today: date === today, info: !!r && count === 0 }]}
                    href={router.href('eingabe', { datum: date })}
                    aria-label={describe(date, r)}
                    title={describe(date, r)}
                  >
                    <span class="num">{Number(date.slice(8))}</span>
                    <span class="marks" aria-hidden="true">
                      {#each Array.from({ length: count }) as _, k (k)}<span class="mdot"></span>{/each}
                      {#if r?.note}<span class="nmark">✎</span>{/if}
                    </span>
                    {#if r?.tagIds.length}
                      <span class="tbar" aria-hidden="true">
                        {#each r.tagIds.flatMap((id) => tagMap.get(id) ?? []) as t (t.id)}<span style:background={t.color}></span>{/each}
                      </span>
                    {/if}
                  </a>
                {/if}
              {/if}
            </td>
          {/each}
        </tr>
      {/each}
    </tbody>
  </table>

  <p class="muted small">
    {#if cov.days > 0}Gemessen an {cov.measured} von {cov.days} Tagen{isCurrent ? ' bisher' : ''}.{/if}
    Hinterlegte Tage haben Messwerte, Punkte zeigen ihre Anzahl, ✎ eine Notiz, farbige Striche Tags.
  </p>
</div>
