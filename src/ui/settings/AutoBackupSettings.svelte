<script lang="ts">
  import { store } from '../../db';
  import { device } from '../../db/device';
  import { FREQUENCIES, KEEP_OPTIONS, nextDueAt, type BackupFrequency } from '../../lib/autoBackup';
  import { formatDate, toIsoDate } from '../../lib/date';
  import {
    autoState,
    chooseFolder,
    folderSupported,
    forgetFolder,
    updateAutoBackupConfig,
    writeToFolder,
  } from '../autoBackup.svelte';
  import { showToast } from '../dialogs.svelte';
  import { exportJson } from '../exporting';
  import { isIos } from '../files';
  import { live } from '../live.svelte';

  const data = live(async () => {
    const [config, settings] = await Promise.all([device.autoBackup(), store.settings()]);
    return { config, settings };
  });
  const c = $derived(data.value?.config);
  const last = $derived(data.value?.settings.lastBackupAt ?? null);
  const next = $derived(c ? nextDueAt(last, c.frequency) : null);
  const day = (ms: number) => formatDate(toIsoDate(new Date(ms)));
  let busy = $state(false);

  async function pick() {
    busy = true;
    try {
      if (await chooseFolder()) {
        // Gleich ein erstes Backup schreiben; so ist die Freigabe auch geprüft.
        if (await writeToFolder(true)) showToast(`Backup gespeichert in „${autoState.config?.dirName}“.`, undefined, 4000);
      }
    } catch (e) {
      console.error(e);
      showToast('Der Ordner konnte nicht gewählt werden.');
    } finally {
      busy = false;
    }
  }

  async function now() {
    busy = true;
    try {
      const ok = c?.dir ? await writeToFolder(true) : await exportJson();
      if (ok) showToast(c?.dir ? `Backup gespeichert in „${c.dirName}“.` : 'Backup erstellt.', undefined, 4000);
    } finally {
      busy = false;
    }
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
      {#if folderSupported}
        {#if c.dir}
          <p>Ordner: <strong>{c.dirName}</strong></p>
          <div class="row">
            <button type="button" class="btn small" disabled={busy} onclick={pick}>Anderen Ordner wählen …</button>
            <button type="button" class="btn small" disabled={busy} onclick={forgetFolder}>Ordner entfernen</button>
          </div>
          <label class="field inline">
            <span>Aufbewahren</span>
            <select value={c.keep} onchange={(e) => updateAutoBackupConfig({ keep: Number(e.currentTarget.value) })}>
              {#each KEEP_OPTIONS as k (k)}<option value={k}>{k === 0 ? 'alle Backups' : `die letzten ${k} Backups`}</option>{/each}
            </select>
          </label>
          <p class="muted small">
            Die App schreibt bei Fälligkeit selbst eine Datei „lotlinie-auto-JJJJ-MM-TT.json“ in diesen Ordner, wenn sie
            geöffnet ist. Ältere automatische Backups werden entfernt; andere Dateien bleiben unberührt. Nach einem Neustart
            des Browsers fragt er manchmal einmal nach, ob die App den Ordner weiter nutzen darf.
          </p>
        {:else}
          <p>Noch kein Ordner gewählt. Bis dahin erinnert die App auf der Startseite, wenn ein Backup fällig ist.</p>
          <button type="button" class="btn" disabled={busy} onclick={pick}>Ordner wählen …</button>
          <p class="muted small">
            Gut geeignet ist ein Ordner, der ohnehin gesichert oder synchronisiert wird, etwa in deiner Cloud oder auf
            einem USB-Stick.
          </p>
        {/if}
      {:else}
        <p>
          Dieser Browser erlaubt keinen festen Backup-Ordner. Wenn ein Backup fällig ist, erscheint auf der Startseite
          ein Hinweis. „Jetzt sichern“ speichert die Datei dann
          {isIos() ? 'über das Teilen-Menü: Dort lässt sich z. B. „In Dateien sichern“ und ein beliebiger Ordner wählen.' : 'als Download. Je nach Browser lässt sich dabei der Ort wählen, sonst landet sie im Download-Ordner.'}
        </p>
      {/if}

      {#if c.lastError}<p class="error" role="alert">{c.lastError}</p>{/if}
    {/if}

    <dl class="facts">
      <div><dt>Letztes Backup</dt><dd>{last ? day(last) : 'noch nie'}</dd></div>
      {#if c.enabled && next}<div><dt>Nächstes Backup</dt><dd>ab {day(next)}, sofern sich etwas geändert hat</dd></div>{/if}
    </dl>
    <button type="button" class="btn small" disabled={busy} onclick={now}>Jetzt sichern</button>
    <p class="muted small">Automatische Backups sind unverschlüsselt, weil das Passwort nirgends gespeichert wird.</p>
  {/if}
</section>
