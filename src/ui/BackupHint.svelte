<script lang="ts">
  /**
   * Hinweis auf der Startseite, wenn ein Backup ansteht.
   * - Automatisches Backup an: nach dessen Intervall (Standard wöchentlich).
   *   Mit Ordner nur, wenn der Browser eine Bestätigung braucht oder ein Fehler auftrat.
   * - Automatisches Backup aus: nach 30 Tagen bzw. wenn noch nie gesichert wurde.
   */
  import { store } from '../db';
  import { device } from '../db/device';
  import { isDue } from '../lib/autoBackup';
  import { autoState, writeToFolder } from './autoBackup.svelte';
  import { showToast } from './dialogs.svelte';
  import { exportJson, savedMessage } from './exporting';
  import { live } from './live.svelte';
  import { router } from './router.svelte';

  const DAY = 86_400_000;

  const info = live(async () => {
    const [config, s, last] = await Promise.all([device.autoBackup(), store.settings(), store.lastChangeAt()]);
    const due = config.enabled
      ? // Mit Ordner zählt nur das letzte Backup im Ordner, sonst jedes Backup.
        isDue({ lastChangeAt: last, lastBackupAt: config.dir ? config.lastRunAt : s.lastBackupAt, frequency: config.frequency, now: Date.now() })
      : last > 0 && (s.lastBackupAt === null || (last > s.lastBackupAt && Date.now() - s.lastBackupAt >= 30 * DAY));
    return { config, due, never: s.lastBackupAt === null };
  });

  const kind = $derived.by(() => {
    const v = info.value;
    if (!v?.due) return null;
    if (v.config.enabled && v.config.dir) {
      if (v.config.lastError) return 'error';
      if (autoState.needsPermission) return 'permission';
      return null; // läuft von selbst
    }
    return v.never ? 'never' : 'manual';
  });

  let busy = $state(false);

  async function saveNow() {
    busy = true;
    try {
      if (kind === 'permission' || kind === 'error') {
        if (await writeToFolder(true)) showToast(`Backup gespeichert in „${info.value?.config.dirName}“.`, undefined, 4000);
      } else {
        const r = await exportJson();
        if (r) showToast(savedMessage('Backup', r), undefined, 5000);
      }
    } finally {
      busy = false;
    }
  }
</script>

{#if kind}
  <aside class="notice" aria-label="Hinweis zur Sicherung">
    <p>
      {#if kind === 'never'}
        Du hast noch keine Sicherung erstellt. Die Daten liegen nur auf diesem Gerät.
      {:else if kind === 'manual'}
        Ein Backup ist fällig. Die Daten liegen nur auf diesem Gerät.
      {:else if kind === 'permission'}
        Für das automatische Backup in „{info.value?.config.dirName}“ braucht der Browser einmal deine Bestätigung.
      {:else}
        Automatisches Backup fehlgeschlagen: {info.value?.config.lastError}
      {/if}
    </p>
    <button type="button" class="btn small primary" disabled={busy} onclick={saveNow}>Jetzt sichern</button>
    <a class="small-link" href={router.href('einstellungen', { abschnitt: 'sicherung' })}>Einstellungen</a>
  </aside>
{/if}
