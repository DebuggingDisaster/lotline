<script lang="ts">
  import type { ImportPlan, PlanItem, Status } from '../lib/import/plan';

  let {
    plan,
    conflicts = $bindable('keep'),
  }: { plan: ImportPlan; conflicts: 'keep' | 'overwrite' } = $props();

  const LIMIT = 200;
  const names: Record<Status, string> = { new: 'Neu', identical: 'Identisch', conflict: 'Konflikt', invalid: 'Fehlerhaft' };
  const hints: Record<Status, string> = {
    new: 'wird übernommen',
    identical: 'schon vorhanden, bleibt unverändert',
    conflict: 'abweichend vom vorhandenen Stand',
    invalid: 'wird nicht übernommen',
  };

  const all = $derived<PlanItem<unknown>[]>([...plan.problems, ...plan.metricUpdates, ...plan.entries, ...plan.days, ...plan.goals, ...plan.settings]);
  const by = (s: Status) => all.filter((i) => i.status === s);
</script>

<ul class="summary-grid" aria-label="Zusammenfassung">
  {#each ['new', 'identical', 'conflict', 'invalid'] as const as s (s)}
    <li class={s}><span class="n">{plan.counts[s]}</span><span class="k">{names[s]}</span></li>
  {/each}
</ul>

{#if plan.newMetrics.length}
  <p>
    Neue Messgrößen: {plan.newMetrics.map((m) => `${m.name} (${m.unit})`).join(', ')}
  </p>
{/if}
{#if plan.newTags.length}
  <p>Neue Tags: {plan.newTags.map((t) => t.name).join(', ')}</p>
{/if}
{#if plan.merged > 0}
  <p class="muted">{plan.merged} weitere Werte am selben Tag wurden zusammengefasst.</p>
{/if}

{#each ['conflict', 'invalid', 'new', 'identical'] as const as s (s)}
  {@render list(s, by(s))}
{/each}

{#snippet list(s: Status, items: PlanItem<unknown>[])}
  {#if items.length}
    <details open={s === 'conflict' || s === 'invalid' || undefined}>
      <summary>{names[s]}: {items.length} – {hints[s]}</summary>
      <ul class="item-list">
        {#each items.slice(0, LIMIT) as item, i (i)}
          <li>{item.label}{item.reason ? ` – ${item.reason}` : ''}</li>
        {/each}
        {#if items.length > LIMIT}<li>… und {items.length - LIMIT} weitere</li>{/if}
      </ul>
    </details>
  {/if}
{/snippet}

{#if plan.counts.conflict > 0}
  <fieldset class="choice">
    <legend>Bei Konflikten</legend>
    <label class="check"><input type="radio" bind:group={conflicts} value="keep" /> Vorhandene Werte behalten</label>
    <label class="check"><input type="radio" bind:group={conflicts} value="overwrite" /> Mit Werten aus der Datei überschreiben</label>
  </fieldset>
{/if}
