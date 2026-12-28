<script lang="ts">
  import { store, ValidationError } from '../../db';
  import { formatDate, today } from '../../lib/date';
  import type { Metric } from '../../lib/model';
  import { formatInput, formatNumber, parseDecimal } from '../../lib/number';
  import { showToast } from '../dialogs.svelte';
  import { live } from '../live.svelte';

  const data = live(async () => {
    const [metrics, goals, settings] = await Promise.all([store.activeMetrics(), store.goals(), store.settings()]);
    return { metrics, goals, settings };
  });

  let targets = $state<Record<string, string>>({});
  let height = $state('');
  let errors = $state<Record<string, string>>({});
  let initialized = false;

  $effect(() => {
    const d = data.value;
    if (!d || initialized) return;
    initialized = true;
    for (const m of d.metrics) {
      const g = d.goals.find((x) => x.metricId === m.id);
      targets[m.id] = g ? formatInput(g.target, m.decimals) : '';
    }
    height = d.settings.heightCm ? formatInput(d.settings.heightCm, 0) : '';
  });

  async function saveGoal(m: Metric) {
    errors = { ...errors, [m.id]: '' };
    const v = parseDecimal(targets[m.id] ?? '');
    try {
      if (v === null) {
        await store.deleteGoal(m.id);
        showToast(`Ziel für ${m.name} entfernt.`, undefined, 4000);
        return;
      }
      if (Number.isNaN(v)) throw new ValidationError('Bitte eine Zahl eingeben.');
      const existing = data.value?.goals.find((g) => g.metricId === m.id);
      const entries = await store.entriesFor(m.id);
      const latest = entries.at(-1);
      // Startwert: beim ersten Festlegen der letzte Messwert, sonst bleibt der bisherige Start.
      const start = existing ?? { startValue: latest?.value ?? v, startDate: today() };
      await store.setGoal({ metricId: m.id, target: v, startValue: start.startValue, startDate: start.startDate });
      showToast(`Ziel für ${m.name} gespeichert.`, undefined, 4000);
    } catch (e) {
      errors = { ...errors, [m.id]: e instanceof ValidationError ? e.message : 'Speichern fehlgeschlagen.' };
    }
  }

  async function restart(m: Metric) {
    const g = data.value?.goals.find((x) => x.metricId === m.id);
    const latest = (await store.entriesFor(m.id)).at(-1);
    if (!g || !latest) return;
    await store.setGoal({ ...g, startValue: latest.value, startDate: today() });
    showToast(`Neuer Startwert für ${m.name}: ${formatNumber(latest.value, m.decimals)} ${m.unit}.`, undefined, 4000);
  }

  async function saveHeight(e: SubmitEvent) {
    e.preventDefault();
    errors = { ...errors, height: '' };
    const v = parseDecimal(height);
    try {
      if (v !== null && Number.isNaN(v)) throw new ValidationError('Bitte eine Zahl eingeben.');
      await store.updateSettings({ heightCm: v === null ? null : Math.round(v) });
      showToast(v === null ? 'Körpergröße entfernt.' : 'Körpergröße gespeichert.', undefined, 4000);
    } catch (err) {
      errors = { ...errors, height: err instanceof ValidationError ? err.message : 'Speichern fehlgeschlagen.' };
    }
  }
</script>

<section class="card" id="ziele" aria-labelledby="goals-title">
  <h2 id="goals-title" tabindex="-1">Ziele</h2>
  <p class="muted small">Ein Ziel erscheint im Diagramm als feine Linie. Leer lassen und speichern entfernt es.</p>
  {#each data.value?.metrics ?? [] as m (m.id)}
    {const g = $derived(data.value?.goals.find((x) => x.metricId === m.id))}
    <form class="goal-row" onsubmit={(e) => { e.preventDefault(); void saveGoal(m); }}>
      <label class="field grow">
        <span>{m.name} <span class="unit">({m.unit})</span></span>
        <input
          type="text"
          inputmode="decimal"
          autocomplete="off"
          bind:value={targets[m.id]}
          aria-invalid={errors[m.id] ? 'true' : undefined}
          aria-describedby="goal-info-{m.id}"
        />
      </label>
      <button class="btn">Speichern<span class="sr-only">: Ziel {m.name}</span></button>
      <p class="muted small full" id="goal-info-{m.id}">
        {#if g}Start: {formatNumber(g.startValue, m.decimals)} {m.unit} am {formatDate(g.startDate)}
          · <button type="button" class="link-btn" onclick={() => restart(m)}>Ab heute neu starten</button>{/if}
      </p>
      {#if errors[m.id]}<p class="error full">{errors[m.id]}</p>{/if}
    </form>
  {/each}
</section>

<section class="card" id="koerper" aria-labelledby="body-title">
  <h2 id="body-title" tabindex="-1">Körpergröße</h2>
  <form class="goal-row" onsubmit={saveHeight}>
    <label class="field grow">
      <span>Körpergröße <span class="unit">(cm)</span></span>
      <input type="text" inputmode="numeric" autocomplete="off" bind:value={height} aria-invalid={errors.height ? 'true' : undefined} />
    </label>
    <button class="btn">Speichern<span class="sr-only">: Körpergröße</span></button>
    <p class="muted small full">Wird nur für das Verhältnis von Bauchumfang zu Körpergröße verwendet.</p>
    {#if errors.height}<p class="error full">{errors.height}</p>{/if}
  </form>
</section>
