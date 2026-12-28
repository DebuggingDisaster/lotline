<script lang="ts">
  import { store } from '../../db';
  import { looksLikeBackup, parseBackup } from '../../lib/backup';
  import { cryptoAvailable, decryptText, DecryptError } from '../../lib/crypto';
  import type { Metric } from '../../lib/model';
  import type { HealthResponse } from '../../workers/health.worker';
  import CsvMapping from '../CsvMapping.svelte';
  import { planImport, type DuplicateMode, type ImportPlan } from '../../lib/import/plan';
  import { ImportError, type ImportData } from '../../lib/import/types';
  import { showToast } from '../dialogs.svelte';
  import { detect } from '../importer';
  import ImportPreview from '../ImportPreview.svelte';
  import { importState } from '../importState.svelte';
  import { router } from '../router.svelte';

  type Step =
    | { name: 'pick' }
    | { name: 'busy'; message: string; progress?: number; cancel?: () => void }
    | { name: 'mapping'; text: string; metrics: Metric[] }
    | { name: 'password'; json: unknown; error: string }
    | { name: 'preview'; data: ImportData; label: string; plan: ImportPlan }
    | { name: 'error'; message: string };

  let step = $state<Step>({ name: 'pick' });
  let fileName = $state('');
  let conflicts = $state<'keep' | 'overwrite'>('keep');
  let duplicates = $state<DuplicateMode>('earliest');

  $effect(() => {
    const f = importState.file;
    if (f) {
      importState.file = null;
      void start(f);
    }
  });

  async function start(file: File) {
    fileName = file.name;
    step = { name: 'busy', message: 'Datei wird gelesen …' };
    try {
      const d = await detect(file);
      if (d.kind === 'data') await preview(d.data, d.label);
      else if (d.kind === 'encrypted') {
        step = cryptoAvailable()
          ? { name: 'password', json: d.json, error: '' }
          : { name: 'error', message: 'Entschlüsseln ist nur über eine sichere Verbindung (https) möglich.' };
      }
      else if (d.kind === 'csv') step = { name: 'mapping', text: d.text, metrics: await store.metrics() };
      else readHealth(d.file);
    } catch (e) {
      step = { name: 'error', message: e instanceof ImportError ? e.message : 'Die Datei konnte nicht gelesen werden.' };
      if (!(e instanceof ImportError)) console.error(e);
    }
  }

  /** Apple-Health-Export stückweise in einem Web Worker lesen. */
  function readHealth(file: File) {
    const worker = new Worker(new URL('../../workers/health.worker.ts', import.meta.url), { type: 'module' });
    const cancel = () => {
      worker.terminate();
      step = { name: 'pick' };
      fileName = '';
    };
    step = { name: 'busy', message: 'Apple-Health-Export wird gelesen …', progress: 0, cancel };
    worker.onmessage = async (e: MessageEvent<HealthResponse>) => {
      const m = e.data;
      if (m.type === 'progress') step = { name: 'busy', message: step.name === 'busy' ? step.message : '', progress: m.read / m.total, cancel };
      else {
        worker.terminate();
        if (m.type === 'error') step = { name: 'error', message: 'Der Health-Export konnte nicht gelesen werden.' };
        else if (m.counts.weight + m.counts.waist === 0) step = { name: 'error', message: 'Im Export wurden weder Gewicht noch Bauchumfang gefunden.' };
        else await preview(m.data, `Apple Health (${m.counts.weight} Gewichts- und ${m.counts.waist} Bauchumfang-Werte)`);
      }
    };
    worker.onerror = () => {
      worker.terminate();
      step = { name: 'error', message: 'Der Health-Export konnte nicht gelesen werden.' };
    };
    worker.postMessage({ file });
  }

  let password = $state('');

  async function decrypt(e: SubmitEvent) {
    e.preventDefault();
    if (step.name !== 'password') return;
    const { json } = step;
    step = { name: 'busy', message: 'Entschlüsseln …' };
    try {
      const text = await decryptText(json, password);
      password = '';
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new DecryptError('corrupt', 'Die Datei ist beschädigt.');
      }
      if (!looksLikeBackup(parsed)) throw new DecryptError('corrupt', 'Die Datei ist beschädigt.');
      await preview(parseBackup(parsed), 'Verschlüsseltes Backup');
    } catch (err) {
      const message =
        err instanceof DecryptError || err instanceof ImportError ? err.message : 'Entschlüsseln fehlgeschlagen.';
      if (err instanceof DecryptError && err.kind === 'password') step = { name: 'password', json, error: message };
      else step = { name: 'error', message };
    }
  }

  async function preview(data: ImportData, label: string) {
    const plan = planImport(await store.snapshot(), data, { duplicates });
    step = { name: 'preview', data, label, plan };
  }

  async function replan() {
    if (step.name === 'preview') await preview(step.data, step.label);
  }

  async function apply() {
    if (step.name !== 'preview') return;
    const { data } = step;
    step = { name: 'busy', message: 'Import läuft …' };
    try {
      // Gegen den aktuellen Bestand neu planen, falls er sich seit der Vorschau geändert hat.
      const plan = planImport(await store.snapshot(), data, { duplicates });
      const { written } = await store.applyImport(plan, conflicts);
      showToast(`Import abgeschlossen: ${written} ${written === 1 ? 'Angabe' : 'Angaben'} übernommen.`);
      router.go('verlauf');
    } catch (e) {
      console.error(e);
      step = { name: 'error', message: 'Der Import ist fehlgeschlagen. Es wurde nichts verändert.' };
    }
  }

  function pick(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) void start(file);
  }

  const writable = $derived(
    step.name === 'preview'
      ? step.plan.counts.new + (conflicts === 'overwrite' ? step.plan.counts.conflict : 0) + step.plan.newTags.length + step.plan.newMetrics.length
      : 0,
  );
</script>

<h1 tabindex="-1">Import</h1>

<div class="import stack">
  {#if fileName}<p class="muted">Datei: <strong>{fileName}</strong></p>{/if}

  {#if step.name === 'pick' || step.name === 'error'}
    {#if step.name === 'error'}<p class="error" role="alert">{step.message}</p>{/if}
    <div class="card">
      <p>
        Importieren lassen sich eigene Backups (JSON), Tabellen (CSV) aus dieser oder anderen Apps und der
        Apple-Health-Export (<code>export.xml</code> aus der ZIP-Datei). Vor dem Import erscheint eine Vorschau.
      </p>
      <label class="btn primary file-btn">
        Datei wählen …
        <input type="file" accept=".json,.csv,.txt,.xml,application/json,text/csv,text/xml" onchange={pick} />
      </label>
    </div>
    <a href={router.href('einstellungen')}>Zurück zu den Einstellungen</a>
  {:else if step.name === 'busy'}
    <div class="card">
      <p role="status">{step.message}</p>
      {#if step.progress !== undefined}
        <progress max="1" value={step.progress} aria-label="Fortschritt"></progress>
      {/if}
      {#if step.cancel}
        <div class="actions"><button type="button" class="btn" onclick={step.cancel}>Abbrechen</button></div>
      {/if}
    </div>
  {:else if step.name === 'password'}
    <form class="card stack" onsubmit={decrypt}>
      <h2>Verschlüsseltes Backup</h2>
      <label class="field">
        <span>Passwort</span>
        <!-- svelte-ignore a11y_autofocus -->
        <input type="password" autocomplete="current-password" bind:value={password} required autofocus
          aria-invalid={step.error ? 'true' : undefined} />
      </label>
      {#if step.error}<p class="error" role="alert">{step.error} Es wurde nichts verändert.</p>{/if}
      <div class="actions">
        <a class="btn" href={router.href('einstellungen')}>Abbrechen</a>
        <button class="btn primary">Entschlüsseln</button>
      </div>
    </form>
  {:else if step.name === 'mapping'}
    <CsvMapping
      text={step.text}
      metrics={step.metrics}
      oncontinue={(data) => preview(data, 'Tabelle')}
      oncancel={() => router.go('einstellungen')}
    />
  {:else if step.name === 'preview'}
    <section class="card" aria-labelledby="preview-title">
      <h2 id="preview-title">Vorschau: {step.label}</h2>
      <ImportPreview plan={step.plan} bind:conflicts />
      {#if step.data.source !== 'backup' && (step.plan.merged > 0 || duplicates === 'average')}
        <fieldset class="choice">
          <legend>Mehrere Werte am selben Tag</legend>
          <label class="check"><input type="radio" bind:group={duplicates} value="earliest" onchange={replan} /> Frühesten Wert nehmen</label>
          <label class="check"><input type="radio" bind:group={duplicates} value="average" onchange={replan} /> Durchschnitt nehmen</label>
        </fieldset>
      {/if}
      <div class="actions">
        <a class="btn" href={router.href('einstellungen')}>Abbrechen</a>
        <button type="button" class="btn primary" disabled={writable === 0} onclick={apply}>
          {writable === 0 ? 'Nichts zu importieren' : 'Importieren'}
        </button>
      </div>
    </section>
  {/if}
</div>
