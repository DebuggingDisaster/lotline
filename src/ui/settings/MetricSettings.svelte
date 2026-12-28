<script lang="ts">
  import { store } from '../../db';
  import { METRIC_TEMPLATES, type Metric, type MetricTemplate } from '../../lib/model';
  import { confirmDialog, showToast } from '../dialogs.svelte';
  import { live } from '../live.svelte';
  import MetricEditor from './MetricEditor.svelte';

  const data = live(async () => {
    const metrics = await store.metrics();
    const counts = await Promise.all(metrics.map((m) => store.countEntries(m.id)));
    return metrics.map((m, i) => ({ metric: m, count: counts[i]! }));
  });

  let editing = $state<{ metric: Metric | null; template: MetricTemplate | null; count: number } | null>(null);

  const existingNames = $derived(new Set((data.value ?? []).map((x) => x.metric.name.toLowerCase())));
  const templates = $derived(METRIC_TEMPLATES.filter((t) => !existingNames.has(t.name.toLowerCase())));

  async function move(index: number, dir: -1 | 1) {
    const list = (data.value ?? []).map((x) => x.metric.id);
    const j = index + dir;
    if (j < 0 || j >= list.length) return;
    [list[index], list[j]] = [list[j]!, list[index]!];
    await store.reorderMetrics(list);
  }

  async function toggleArchive(m: Metric) {
    await store.updateMetric(m.id, { archived: !m.archived });
    showToast(m.archived ? `${m.name} wird wieder angezeigt.` : `${m.name} ausgeblendet. Die Werte bleiben erhalten.`, undefined, 4000);
  }

  async function remove(m: Metric, count: number) {
    const ok = await confirmDialog({
      title: `${m.name} endgültig löschen?`,
      message:
        count === 0
          ? 'Es gibt noch keine Werte für diese Messgröße.'
          : `Dabei werden ${count} ${count === 1 ? 'Wert' : 'Werte'} unwiderruflich gelöscht. Zum Behalten der Werte stattdessen „Ausblenden“ wählen.`,
      confirmLabel: 'Endgültig löschen',
      danger: true,
      ...(count > 0 ? { typeToConfirm: m.name } : {}),
    });
    if (!ok) return;
    await store.deleteMetric(m.id);
    showToast(`${m.name} gelöscht.`, undefined, 4000);
  }

  async function addTemplate(t: MetricTemplate) {
    // Blutdruck besteht aus zwei Messgrößen; beide zusammen anlegen.
    if (t.name.startsWith('Blutdruck')) {
      for (const bp of METRIC_TEMPLATES.filter((x) => x.name.startsWith('Blutdruck') && !existingNames.has(x.name.toLowerCase()))) {
        await store.addMetric({ ...bp });
      }
      showToast('Blutdruck systolisch und diastolisch angelegt.', undefined, 4000);
      return;
    }
    editing = { metric: null, template: t, count: 0 };
  }
</script>

<section class="card" id="messgroessen" aria-labelledby="metrics-title">
  <h2 id="metrics-title" tabindex="-1">Messgrößen</h2>
  <ul class="list">
    {#each data.value ?? [] as { metric: m, count }, i (m.id)}
      <li class={{ archived: m.archived }}>
        <span class="grow">
          <strong>{m.name}</strong> <span class="unit">({m.unit})</span>
          <br /><span class="muted small">{count} {count === 1 ? 'Wert' : 'Werte'}{m.archived ? ' · ausgeblendet' : ''}</span>
        </span>
        <span class="row tight">
          <button type="button" class="icon-btn small-icon" aria-label="Nach oben: {m.name}" disabled={i === 0} onclick={() => move(i, -1)}>↑</button>
          <button type="button" class="icon-btn small-icon" aria-label="Nach unten: {m.name}" disabled={i === (data.value?.length ?? 0) - 1} onclick={() => move(i, 1)}>↓</button>
          <button type="button" class="btn small" onclick={() => (editing = { metric: m, template: null, count })}>
            Bearbeiten<span class="sr-only">: {m.name}</span>
          </button>
          <button type="button" class="btn small" onclick={() => toggleArchive(m)}>
            {m.archived ? 'Einblenden' : 'Ausblenden'}<span class="sr-only">: {m.name}</span>
          </button>
          <button type="button" class="btn small danger-text" onclick={() => remove(m, count)}>
            Löschen<span class="sr-only">: {m.name}</span>
          </button>
        </span>
      </li>
    {/each}
  </ul>
  <div class="row">
    <button type="button" class="btn" onclick={() => (editing = { metric: null, template: null, count: 0 })}>Neue Messgröße …</button>
  </div>
  {#if templates.length}
    <p class="muted small">
      Vorlagen:
      {#each templates.filter((t) => t.name !== 'Blutdruck diastolisch') as t (t.name)}
        <button type="button" class="link-btn" onclick={() => addTemplate(t)}>{t.name.startsWith('Blutdruck') ? 'Blutdruck' : t.name} ({t.unit})</button>{' '}
      {/each}
    </p>
  {/if}
</section>

{#if editing}
  <MetricEditor metric={editing.metric} template={editing.template} valueCount={editing.count} onclose={() => (editing = null)} />
{/if}
