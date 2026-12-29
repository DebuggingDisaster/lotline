<script lang="ts">
  /**
   * Synchronisation zwischen Geräten über einen geteilten Ordner (z. B. Nextcloud).
   * Getrennt vom Backup: eigener Ordner, eigene Dateien.
   */
  import { device } from '../../db/device';
  import { formatDate, toIsoDate } from '../../lib/date';
  import { describeCounts, syncFilename } from '../../lib/sync';
  import { showToast } from '../dialogs.svelte';
  import { isIos } from '../files';
  import { chooseSyncFolder, folderSupported, SameFolderError } from '../folder.svelte';
  import { live } from '../live.svelte';
  import { importSyncFiles, shareOwnSyncFile, syncUi, syncWithFolder } from '../sync.svelte';

  // In Live-Abfragen nur lesen; angelegt wird die Gerätekennung beim Öffnen des Abschnitts.
  const cfg = live(() => device.syncIfExists());
  $effect(() => {
    void device.sync();
  });
  const c = $derived(cfg.value);
  let name = $state('');
  let busy = $state(false);

  $effect(() => {
    if (c && !name) name = c.deviceName;
  });

  const peers = $derived(c ? Object.entries(c.peers).sort(([, a], [, b]) => b.readAt - a.readAt) : []);
  const stamp = (ms: number) => `${formatDate(toIsoDate(new Date(ms)))}, ${new Date(ms).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}`;

  async function saveName() {
    const clean = name.trim().replace(/\s+/g, ' ').slice(0, 30);
    if (!clean || clean === c?.deviceName) return;
    name = clean;
    await device.updateSync({ deviceName: clean });
    showToast(`Gerätename: „${clean}“.`, undefined, 3000);
  }

  async function run(fn: () => Promise<unknown>) {
    busy = true;
    try {
      await fn();
    } catch (e) {
      if (e instanceof SameFolderError) showToast(e.message, undefined, 6000);
      else {
        console.error(e);
        showToast('Das hat nicht geklappt.');
      }
    } finally {
      busy = false;
    }
  }

  const pickFolder = () =>
    run(async () => {
      if (await chooseSyncFolder()) await syncWithFolder(true);
    });

  function pickFiles(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const files = [...(input.files ?? [])];
    input.value = '';
    if (files.length) void run(() => importSyncFiles(files));
  }

  const share = () =>
    run(async () => {
      if (await shareOwnSyncFile()) showToast('Eigene Sync-Datei gespeichert.', undefined, 4000);
    });
</script>

<section class="card" id="sync" aria-labelledby="sync-title">
  <h2 id="sync-title" tabindex="-1">Synchronisation</h2>
  <p class="muted small">
    Gleicht die Daten zwischen deinen Geräten über einen gemeinsamen Ordner ab, z. B. in Nextcloud. Jedes Gerät legt
    dort seine eigene Sync-Datei ab und liest die der anderen. Bei Änderungen auf mehreren Geräten gewinnt pro Eintrag
    die jüngste. Sync-Dateien sind keine Backups und liegen in einem eigenen Ordner.
  </p>

  {#if c}
    <label class="field">
      <span>Name dieses Geräts</span>
      <input bind:value={name} maxlength="30" onchange={saveName} />
    </label>
    <p class="muted small">Eigene Sync-Datei: <code>{syncFilename({ id: c.deviceId, name: c.deviceName })}</code></p>

    {#if folderSupported}
      <h3 class="sub">Sync-Ordner</h3>
      {#if c.dir}
        <div class="location">
          <span class="folder-icon" aria-hidden="true">🔄</span>
          <div>
            <strong class="folder-name">{c.dirName}</strong>
            <span class="muted small">
              {syncUi.running ? 'gleicht ab …' : c.lastSyncAt ? `zuletzt abgeglichen: ${stamp(c.lastSyncAt)}` : 'noch nicht abgeglichen'}
            </span>
          </div>
        </div>
        <label class="check">
          <input type="checkbox" checked={c.auto} onchange={(e) => device.updateSync({ auto: e.currentTarget.checked })} />
          Automatisch abgleichen, solange die App geöffnet ist
        </label>
        <div class="row">
          <button type="button" class="btn small primary" disabled={busy || syncUi.running} onclick={() => run(() => syncWithFolder(true))}>
            {syncUi.needsPermission ? 'Zugriff erlauben und abgleichen' : 'Jetzt abgleichen'}
          </button>
          <button type="button" class="btn small" disabled={busy} onclick={pickFolder}>Anderen Ordner wählen …</button>
          <button type="button" class="btn small" disabled={busy} onclick={() => device.updateSync({ dir: null, dirName: '', seen: {}, lastWrittenHash: '' })}>
            Ordner entfernen
          </button>
        </div>
      {:else}
        <p>Noch kein Sync-Ordner gewählt.</p>
        <button type="button" class="btn" disabled={busy} onclick={pickFolder}>Sync-Ordner wählen …</button>
        <p class="muted small">
          Am besten einen eigenen Ordner, den der Nextcloud-Client synchronisiert, z. B. „Nextcloud/Lotlinie-Sync“. Er muss
          sich vom Backup-Ordner unterscheiden.
        </p>
      {/if}
    {/if}

    {#if syncUi.pending}
      <div class="notice" role="alert">
        <p>
          Der Abgleich mit „{syncUi.pending.device}“ würde {syncUi.pending.counts.deleted} Einträge löschen
          ({describeCounts(syncUi.pending.counts)}). Er wurde deshalb angehalten.
        </p>
        <button type="button" class="btn small" onclick={() => run(() => syncWithFolder(true))}>Prüfen …</button>
      </div>
    {/if}
    {#if c.lastError}<p class="error" role="alert">{c.lastError}</p>{/if}

    {#if !folderSupported || !c.dir}
      <h3 class="sub">{folderSupported ? 'Oder von Hand' : 'Abgleichen'}</h3>
      <ol class="steps">
        <li>
          <label class="btn small file-btn">
            Sync-Datei eines anderen Geräts einlesen …
            <input type="file" accept=".json,application/json" multiple onchange={pickFiles} />
          </label>
          <span class="muted small">
            {isIos() ? 'In der Dateiauswahl unter „Durchsuchen“ den Nextcloud-Ordner öffnen.' : 'Die Datei z. B. aus dem Nextcloud-Ordner wählen.'}
          </span>
        </li>
        <li>
          <button type="button" class="btn small" disabled={busy} onclick={share}>Eigene Sync-Datei speichern</button>
          <span class="muted small">
            {isIos() || !folderSupported
              ? 'Im Teilen-Menü die Nextcloud-App bzw. „In Dateien sichern“ wählen und in den Sync-Ordner legen. Eine ältere Datei dieses Geräts dort ersetzen.'
              : 'Die Datei in den gemeinsamen Ordner legen und eine ältere Datei dieses Geräts ersetzen.'}
          </span>
        </li>
      </ol>
    {/if}

    {#if peers.length}
      <h3 class="sub">Andere Geräte</h3>
      <ul class="list">
        {#each peers as [id, p] (id)}
          <li>
            <span class="grow"><strong>{p.name}</strong><br /><span class="muted small">Stand vom {stamp(new Date(p.writtenAt).getTime())}, eingelesen {stamp(p.readAt)}</span></span>
          </li>
        {/each}
      </ul>
    {/if}
    <p class="muted small">
      Sync-Dateien sind unverschlüsselt. Sie liegen nur in dem Ordner, den du wählst; bei Nextcloud also auf deinem
      eigenen Server.
    </p>
  {/if}
</section>
