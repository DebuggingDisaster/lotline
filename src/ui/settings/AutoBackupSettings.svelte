<script lang="ts">
  import { store } from '../../db';
  import { device } from '../../db/device';
  import { FREQUENCIES, KEEP_OPTIONS, nextDueAt, type BackupFrequency } from '../../lib/autoBackup';
  import { formatDate, toIsoDate } from '../../lib/date';
  import { autoState, folderSupported, refreshAutoBackup, updateAutoBackupConfig, writeToFolder } from '../autoBackup.svelte';
  import { showToast } from '../dialogs.svelte';
  import { exportJson, savedMessage } from '../exporting';
  import { isIos } from '../files';
  import { live } from '../live.svelte';

  const data = live(async () => {
    const [config, settings] = await Promise.all([device.autoBackup(), store.settings()]);
    return { config, settings };
  });
  const c = $derived(data.value?.config);
  // Mit Ordner zählt das letzte Backup im Ordner, sonst jedes Backup.
  const last = $derived(c?.dir ? c.lastRunAt : (data.value?.settings.lastBackupAt ?? null));
  const next = $derived(c ? nextDueAt(last, c.frequency) : null);
  const day = (ms: number) => formatDate(toIsoDate(new Date(ms)));
  const dayTime = (ms: number) => `${day(ms)}, ${new Date(ms).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}`;
  let busy = $state(false);

  // Kontrolle des Ordners beim Öffnen und nach jeder Änderung der Einstellungen aktualisieren.
  $effect(() => {
    void data.value;
    void refreshAutoBackup();
  });


  async function now() {
    busy = true;
    try {
      if (c?.dir) {
        if (await writeToFolder(true)) showToast(`Backup gespeichert in „${c.dirName}“.`, undefined, 4000);
      } else {
        const r = await exportJson();
        if (r) showToast(savedMessage('Backup', r), undefined, 5000);
      }
    } finally {
      busy = false;
    }
  }

  function toLocation() {
    const el = document.getElementById('speicherort');
    el?.scrollIntoView({ block: 'start' });
    el?.querySelector<HTMLElement>('h2')?.focus();
  }
</script>

<section class="card" id="auto-backup" aria-labelledby="auto-title">
  <h2 id="auto-title" tabindex="-1">Automatisches Backup</h2>
  {#if c}
    <label class="check">
      <input type="checkbox" checked={c.enabled} onchange={(e) => updateAutoBackupConfig({ enabled: e.currentTarget.checked })} />
      Regelmäßig sichern
    </label>

    {#if c.enabled}
      <fieldset class="segmented">
        <legend class="sr-only">Häufigkeit</legend>
        {#each FREQUENCIES as f (f.value)}
          <label>
            <input
              type="radio"
              name="auto-frequency"
              value={f.value}
              checked={c.frequency === f.value}
              onchange={() => updateAutoBackupConfig({ frequency: f.value as BackupFrequency })}
            />
            <span>{f.label}</span>
          </label>
        {/each}
      </fieldset>

      <h3 class="sub">Speicherort</h3>
      {#if folderSupported && c.dir}
        <p>
          Ordner <strong>„{c.dirName}“</strong>
          (<button type="button" class="link-btn" onclick={toLocation}>ändern</button>)
        </p>
        <label class="field inline">
          <span>Aufbewahren</span>
          <select value={c.keep} onchange={(e) => updateAutoBackupConfig({ keep: Number(e.currentTarget.value) })}>
            {#each KEEP_OPTIONS as k (k)}<option value={k}>{k === 0 ? 'alle Backups' : `die letzten ${k} Backups`}</option>{/each}
          </select>
        </label>
        {#if autoState.needsPermission}
          <div class="notice" role="alert">
            <p>Der Browser braucht eine Bestätigung, bevor die App wieder in den Ordner schreiben darf.</p>
            <button type="button" class="btn small primary" disabled={busy} onclick={now}>Zugriff erlauben und sichern</button>
          </div>
        {:else if autoState.folder}
          <p class="check-line" aria-live="polite">
            <span aria-hidden="true">{autoState.folder.count ? '✓' : '–'}</span>
            {#if autoState.folder.count}
              Im Ordner {autoState.folder.count === 1 ? 'liegt 1 automatisches Backup' : `liegen ${autoState.folder.count} automatische Backups`},
              das neueste vom {dayTime(autoState.folder.newestAt!)}.
            {:else}
              Im Ordner liegt noch kein automatisches Backup.
            {/if}
          </p>
        {/if}
        <details class="tips">
          <summary>So läuft es zuverlässig</summary>
          <ul>
            <li>
              Die App schreibt das Backup selbst, sobald sie geöffnet ist und eines fällig ist. Ist sie geschlossen, kann
              sie nichts tun: Öffne sie also mindestens einmal pro Intervall. Ein verpasstes Backup holt sie beim
              nächsten Öffnen sofort nach.
            </li>
            <li>
              Fragt der Browser, ob die App den Ordner weiter nutzen darf, „Bei jedem Besuch erlauben“ wählen. Als
              installierte App (Symbol „Installieren“ in der Adressleiste) merkt sich Chrome die Freigabe dauerhaft.
            </li>
            <li>
              Den Ordner vom Nextcloud-Client synchronisieren lassen, z. B. „Nextcloud/Lotlinie-Backups“. Jede Datei
              wird nach dem Schreiben zurückgelesen und geprüft; erst danach werden alte Backups aufgeräumt.
            </li>
            <li>Die Zeile oben zeigt, was tatsächlich im Ordner liegt. Ab und zu auch in der Nextcloud nachsehen.</li>
          </ul>
        </details>
      {:else if folderSupported}
        <p>
          Noch kein <button type="button" class="link-btn" onclick={toLocation}>Speicherort</button> gewählt. Bis dahin
          erinnert die App auf der Startseite, wenn ein Backup fällig ist.
        </p>
      {:else}
        <p>
          Dieser Browser erlaubt keinen festen Backup-Ordner. Wenn ein Backup fällig ist, erscheint auf der Startseite
          ein Hinweis; „Jetzt sichern“ speichert die Datei dann
          {isIos() ? 'über das Teilen-Menü: dort die Nextcloud-App wählen und den Backup-Ordner.' : 'als Download.'}
        </p>
        {#if !isIos()}
          <p class="muted small">
            Tipp für Android: In der Nextcloud-App lässt sich unter „Automatisches Hochladen“ der Download-Ordner
            einrichten. Dann landen die Backups von selbst in der Nextcloud.
          </p>
        {/if}
      {/if}

      {#if c.lastError}<p class="error" role="alert">{c.lastError}</p>{/if}
    {/if}

    <dl class="facts">
      <div><dt>{c.dir ? 'Letztes Backup im Ordner' : 'Letztes Backup'}</dt><dd>{last ? dayTime(last) : 'noch nie'}</dd></div>
      {#if c.enabled && next}<div><dt>Nächstes Backup</dt><dd>ab {day(next)}, sofern sich etwas geändert hat</dd></div>{/if}
    </dl>
    <button type="button" class="btn small" disabled={busy} onclick={now}>Jetzt sichern</button>
    <p class="muted small">Automatische Backups sind unverschlüsselt, weil das Passwort nirgends gespeichert wird.</p>
  {/if}
</section>
