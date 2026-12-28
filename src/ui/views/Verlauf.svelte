<script lang="ts">
  import { store } from '../../db';
  import { formatLongDate, formatMediumDate } from '../../lib/date';
  import { formatNumber } from '../../lib/number';
  import { showToast } from '../dialogs.svelte';
  import { live } from '../live.svelte';
  import { router } from '../router.svelte';
  import Kalender from '../history/Kalender.svelte';
  import { historyView } from '../history/state.svelte';

  const PAGE = 60;

  let filter = $state('');
  let limit = $state(PAGE);

  const days = live(
    () => store.listDays(filter || undefined),
    () => filter,
  );
  const metrics = live(() => store.metrics());
  const tags = live(() => store.tags());
  const tagMap = $derived(new Map((tags.value ?? []).map((t) => [t.id, t])));
  const tagsOf = (ids: string[]) => ids.flatMap((id) => tagMap.get(id) ?? []);
  const shown = $derived((days.value ?? []).slice(0, limit));

  async function remove(date: import('../../lib/date').IsoDate) {
    const snap = await store.deleteDay(date);
    showToast(`Angaben vom ${formatLongDate(date)} gelöscht.`, {
      label: 'Rückgängig',
      run: () => store.restoreDay(snap),
    });
  }
</script>

<h1 tabindex="-1">Verlauf</h1>

<div class="toolbar">
  <fieldset class="segmented">
    <legend class="sr-only">Ansicht</legend>
    <label><input type="radio" bind:group={historyView.mode} value="list" /><span>Liste</span></label>
    <label><input type="radio" bind:group={historyView.mode} value="calendar" /><span>Kalender</span></label>
  </fieldset>
  <label class="field inline">
    <span>Filter</span>
    <select bind:value={filter} onchange={() => (limit = PAGE)}>
      <option value="">Alle Tage</option>
      {#each tags.value ?? [] as t (t.id)}
        <option value={t.id}>Tag: {t.name}</option>
      {/each}
    </select>
  </label>
  {#if days.value}
    <span class="muted" aria-live="polite">{days.value.length} {days.value.length === 1 ? 'Tag' : 'Tage'}</span>
  {/if}
</div>

{#if historyView.mode === 'calendar'}
  <section class="card" aria-label="Messkalender">
    <Kalender days={days.value ?? []} metrics={metrics.value ?? []} tags={tags.value ?? []} />
  </section>
{:else}
{#if days.value && days.value.length === 0}
  <p class="empty">
    {filter ? 'Keine Tage mit diesem Tag.' : 'Noch keine Einträge.'}
    {#if !filter}<a href={router.href('eingabe')}>Ersten Wert eintragen</a>{/if}
  </p>
{/if}

<ol class="history">
  {#each shown as day (day.date)}
    <li class="card day">
      <div class="day-head">
        <h2><span aria-hidden="true">{formatMediumDate(day.date)}</span><span class="sr-only">{formatLongDate(day.date)}</span></h2>
        <div class="day-actions">
          <a class="link-btn" href={router.href('eingabe', { datum: day.date })}>
            Bearbeiten<span class="sr-only">: {formatLongDate(day.date)}</span>
          </a>
          <button type="button" class="link-btn danger-text" onclick={() => remove(day.date)}>
            Löschen<span class="sr-only">: {formatLongDate(day.date)}</span>
          </button>
        </div>
      </div>
      {#if Object.keys(day.values).length}
        <dl class="values">
          {#each metrics.value ?? [] as m (m.id)}
            {#if day.values[m.id] !== undefined}
              <div>
                <dt>{m.name}</dt>
                <dd>{formatNumber(day.values[m.id]!, m.decimals)}&nbsp;{m.unit}</dd>
              </div>
            {/if}
          {/each}
        </dl>
      {/if}
      {#if day.tagIds.length}
        <ul class="chips static" aria-label="Tags">
          {#each tagsOf(day.tagIds) as t (t.id)}
            <li class="chip"><span class="dot" style:background={t.color} aria-hidden="true"></span>{t.name}</li>
          {/each}
        </ul>
      {/if}
      {#if day.note}<p class="note">{day.note}</p>{/if}
    </li>
  {/each}
</ol>

{#if days.value && days.value.length > limit}
  <button type="button" class="btn block" onclick={() => (limit += PAGE)}>
    Weitere anzeigen ({days.value.length - limit} übrig)
  </button>
{/if}
{/if}
