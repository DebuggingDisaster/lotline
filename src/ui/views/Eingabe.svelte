<script lang="ts">
  import { store, ValidationError } from '../../db';
  import { addDays, formatDate, formatLongDate, isIsoDate, today, type IsoDate } from '../../lib/date';
  import type { Metric } from '../../lib/model';
  import { inRange } from '../../lib/model';
  import { formatInput, formatNumber, parseDecimal } from '../../lib/number';
  import BackupHint from '../BackupHint.svelte';
  import { confirmDialog, editState, showToast } from '../dialogs.svelte';
  import { live } from '../live.svelte';
  import MeasureGuide from '../MeasureGuide.svelte';
  import { router } from '../router.svelte';
  import TagPicker from '../TagPicker.svelte';
  import { requestPersistOnce } from '../storage.svelte';

  /** Abweichung vom letzten Wert, ab der nachgefragt wird. */
  const DEVIATION = 0.1;

  const metrics = live(() => store.activeMetrics());
  const tags = live(() => store.tags());

  const initial = router.params.get('datum');
  let date = $state<IsoDate>(initial && isIsoDate(initial) && initial <= today() ? initial : today());
  let texts = $state<Record<string, string>>({});
  let note = $state('');
  let tagIds = $state<string[]>([]);
  let errors = $state<Record<string, string>>({});
  let formError = $state('');
  let existing = $state(false);
  let saving = $state(false);
  let guideOpen = $state(false);
  /** Während des Ladens sind die Felder schreibgeschützt, damit nichts Eingetipptes überschrieben wird. */
  let loading = $state(true);
  let loadedSnapshot = '';

  const snapshot = () => JSON.stringify([texts, note.trim(), [...tagIds].sort()]);

  // Nach Wechsel über einen Link (#/eingabe?datum=…) das Datum übernehmen.
  $effect(() => {
    const p = router.params.get('datum');
    if (router.page === 'eingabe' && p && isIsoDate(p) && p <= today()) date = p;
  });

  // Vorhandene Angaben des gewählten Tages laden.
  $effect(() => {
    const d = date;
    void load(d);
  });

  async function load(d: IsoDate) {
    loading = true;
    const [record, all] = await Promise.all([store.getDay(d), store.metrics()]);
    if (d !== date) return;
    const t: Record<string, string> = {};
    for (const m of all) {
      const v = record?.values[m.id];
      t[m.id] = v === undefined ? '' : formatInput(v, m.decimals);
    }
    texts = t;
    note = record?.note ?? '';
    tagIds = record?.tagIds ?? [];
    existing = record !== undefined;
    errors = {};
    formError = '';
    loadedSnapshot = snapshot();
    editState.dirty = false;
    loading = false;
  }

  $effect(() => {
    editState.dirty = snapshot() !== loadedSnapshot;
  });

  function onDateInput(e: Event) {
    const v = (e.currentTarget as HTMLInputElement).value;
    if (isIsoDate(v)) date = v > today() ? today() : v;
  }

  function validate(list: Metric[]): Record<string, number | null> | null {
    const next: Record<string, string> = {};
    const values: Record<string, number | null> = {};
    for (const m of list) {
      const v = parseDecimal(texts[m.id] ?? '');
      if (v === null) {
        values[m.id] = null;
      } else if (Number.isNaN(v)) {
        next[m.id] = 'Bitte eine Zahl eingeben, z. B. 80,5.';
      } else if (!inRange(m, v)) {
        next[m.id] = `Erlaubt sind ${formatNumber(m.min, 0)} bis ${formatNumber(m.max, 0)} ${m.unit}.`;
      } else {
        values[m.id] = v;
      }
    }
    errors = next;
    return Object.keys(next).length ? null : values;
  }

  async function deviations(list: Metric[], values: Record<string, number | null>): Promise<string[]> {
    const lines: string[] = [];
    for (const m of list) {
      const v = values[m.id];
      if (v === null || v === undefined) continue;
      const prev = await store.previousValue(m.id, date);
      if (!prev || prev.value === 0) continue;
      const diff = Math.abs(v - prev.value) / Math.abs(prev.value);
      if (diff > DEVIATION) {
        lines.push(
          `${m.name}: ${formatNumber(v, m.decimals)} ${m.unit}, zuletzt ${formatNumber(prev.value, m.decimals)} ${m.unit} am ${formatDate(prev.date)} (${formatNumber(diff * 100, 0)} % Unterschied)`,
        );
      }
    }
    return lines;
  }

  async function save(e: SubmitEvent) {
    e.preventDefault();
    formError = '';
    const list = metrics.value ?? [];
    const values = validate(list);
    if (!values) {
      document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      return;
    }
    const empty = Object.values(values).every((v) => v === null) && note.trim() === '' && tagIds.length === 0;
    saving = true;
    try {
      if (empty) {
        if (!existing) {
          formError = 'Bitte mindestens ein Feld ausfüllen.';
          return;
        }
        const ok = await confirmDialog({
          title: 'Angaben des Tages löschen?',
          message: `Alle Felder sind leer. Sollen die Angaben vom ${formatDate(date)} gelöscht werden?`,
          confirmLabel: 'Löschen',
          danger: true,
        });
        if (!ok) return;
        const snap = await store.deleteDay(date);
        await load(date);
        showToast(`Angaben vom ${formatDate(date)} gelöscht.`, {
          label: 'Rückgängig',
          run: async () => {
            await store.restoreDay(snap);
            await load(date);
          },
        });
        return;
      }
      const lines = await deviations(list, values);
      if (lines.length) {
        const ok = await confirmDialog({
          title: 'Wert prüfen',
          message: 'Folgende Werte weichen um mehr als 10 % vom letzten Wert ab. Ist das richtig?',
          details: lines,
          confirmLabel: 'Trotzdem speichern',
          cancelLabel: 'Korrigieren',
        });
        if (!ok) return;
      }
      await store.saveDay({ date, values, note, tagIds });
      requestPersistOnce();
      await load(date);
      showToast(`Gespeichert für ${date === today() ? 'heute' : formatDate(date)}.`, undefined, 4000);
    } catch (err) {
      formError = err instanceof ValidationError ? err.message : 'Speichern fehlgeschlagen.';
      if (!(err instanceof ValidationError)) console.error(err);
    } finally {
      saving = false;
    }
  }
</script>

<h1 tabindex="-1">Eingabe</h1>

<BackupHint />

<form class="entry" onsubmit={save} novalidate>
  <div class="date-row">
    <button
      type="button"
      class="icon-btn"
      aria-label="Vorheriger Tag"
      onclick={() => (date = addDays(date, -1))}>‹</button
    >
    <label class="date-field">
      <span class="sr-only">Datum</span>
      <input type="date" value={date} max={today()} oninput={onDateInput} required />
    </label>
    <button
      type="button"
      class="icon-btn"
      aria-label="Nächster Tag"
      disabled={date >= today()}
      onclick={() => (date = addDays(date, 1))}>›</button
    >
  </div>
  <p class="date-caption">
    {date === today() ? 'Heute, ' : ''}{formatLongDate(date)}
    {#if existing}<span class="badge">Angaben vorhanden – bearbeiten</span>{/if}
  </p>

  <div class="card fields">
    {#each metrics.value ?? [] as m (m.id)}
      <div class="field metric-field">
        <div class="label-row">
          <label for="v-{m.id}">{m.name} <span class="unit">({m.unit})</span></label>
          {#if m.id === 'waist'}
            <button type="button" class="link-btn" onclick={() => (guideOpen = true)}>Wie messen?</button>
          {/if}
        </div>
        <input
          id="v-{m.id}"
          type="text"
          inputmode="decimal"
          autocomplete="off"
          enterkeyhint="done"
          bind:value={texts[m.id]}
          readonly={loading}
          aria-invalid={errors[m.id] ? 'true' : undefined}
          aria-describedby={errors[m.id] ? `e-${m.id}` : undefined}
        />
        {#if errors[m.id]}<p class="error" id="e-{m.id}">{errors[m.id]}</p>{/if}
      </div>
    {:else}
      {#if metrics.value}
        <p class="muted">Keine aktiven Messgrößen. In den Einstellungen lassen sich welche einblenden.</p>
      {/if}
    {/each}
  </div>

  <details class="card extras" open={tagIds.length > 0 || note !== '' || undefined}>
    <summary>Tags und Notiz{tagIds.length || note ? ' ·' : ''} {tagIds.length ? `${tagIds.length} Tag${tagIds.length > 1 ? 's' : ''}` : ''}{tagIds.length && note ? ', ' : ''}{note ? 'Notiz' : ''}</summary>
    <fieldset class="tags">
      <legend>Tags</legend>
      <TagPicker tags={tags.value ?? []} bind:selected={tagIds} disabled={loading} />
      <a class="small-link" href={router.href('einstellungen')}>Tags verwalten</a>
    </fieldset>
    <label class="field">
      <span>Notiz</span>
      <textarea rows="3" maxlength="2000" bind:value={note} readonly={loading}></textarea>
    </label>
  </details>

  {#if formError}<p class="error" role="alert">{formError}</p>{/if}

  <button type="submit" class="btn primary block" disabled={saving || loading}>Speichern</button>
</form>

<MeasureGuide bind:open={guideOpen} />
