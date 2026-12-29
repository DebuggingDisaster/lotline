<script lang="ts">
  import { store } from '../../db';
  import { formatDate, toIsoDate } from '../../lib/date';
  import { showToast } from '../dialogs.svelte';
  import { exportCsv, exportJson, savedMessage, type SaveResult } from '../exporting';
  import { importState } from '../importState.svelte';
  import { live } from '../live.svelte';
  import { router } from '../router.svelte';
  import EncryptDialog from './EncryptDialog.svelte';

  let encrypting = $state(false);

  const settings = live(() => store.settings());
  let busy = $state(false);

  async function run(fn: () => Promise<SaveResult | null>, what: string) {
    busy = true;
    try {
      const r = await fn();
      if (r) showToast(savedMessage(what, r), undefined, 5000);
    } catch (e) {
      console.error(e);
      showToast('Export fehlgeschlagen.');
    } finally {
      busy = false;
    }
  }

  function pick(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    importState.file = file;
    router.go('import');
  }
</script>

<section class="card" id="sicherung" aria-labelledby="backup-title">
  <h2 id="backup-title" tabindex="-1">Sicherung, Export und Import</h2>
  <p class="muted">
    Deine Daten liegen nur auf diesem Gerät. Ein Backup schützt vor Verlust, etwa wenn der Browserspeicher geleert wird.
    {#if settings.value}
      <br />Letztes Backup:
      <strong>{settings.value.lastBackupAt ? formatDate(toIsoDate(new Date(settings.value.lastBackupAt))) : 'noch nie'}</strong>
    {/if}
  </p>
  <div class="button-grid">
    <button type="button" class="btn primary" disabled={busy} onclick={() => run(exportJson, 'Backup')}>
      Backup exportieren (JSON)
    </button>
    <button type="button" class="btn" disabled={busy} onclick={() => (encrypting = true)}>
      Verschlüsseltes Backup …
    </button>
    <button type="button" class="btn" disabled={busy} onclick={() => run(exportCsv, 'Tabelle')}>
      Tabelle exportieren (CSV)
    </button>
    <label class="btn file-btn">
      Importieren …
      <input type="file" accept=".json,.csv,.txt,.xml,application/json,text/csv,text/xml" onchange={pick} />
    </label>
  </div>
  <p class="muted small">
    Das JSON-Backup enthält alles, auf Wunsch mit Passwort verschlüsselt. Die CSV-Tabelle enthält Messwerte, Tags und Notizen und lässt sich in einer
    Tabellenkalkulation öffnen. Importieren lassen sich eigene Backups und Tabellen; vor dem Import erscheint eine Vorschau.
  </p>
</section>

{#if encrypting}<EncryptDialog onclose={() => (encrypting = false)} />{/if}
