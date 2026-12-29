<script lang="ts">
  /**
   * Speicherort für Backups und Exporte. Der Ordner wird über den Ordnerdialog
   * gewählt; einen getippten Pfad erlaubt der Browser nicht, und er nennt nur den
   * Ordnernamen, nie den vollständigen Pfad.
   */
  import { device } from '../../db/device';
  import { refreshAutoBackup, runAutoBackupIfDue } from '../autoBackup.svelte';
  import { showToast } from '../dialogs.svelte';
  import { isIos } from '../files';
  import { chooseFolder, folderSupported, forgetFolder, permission, SameFolderError } from '../folder.svelte';
  import { live } from '../live.svelte';

  const config = live(() => device.autoBackup());
  const c = $derived(config.value);
  let access = $state<PermissionState | null>(null);
  let busy = $state(false);

  $effect(() => {
    const dir = c?.dir;
    access = null;
    if (dir) void permission(dir, false).then((p) => (access = p));
  });

  async function pick() {
    busy = true;
    try {
      if (await chooseFolder()) {
        const cfg = await device.autoBackup();
        if (cfg.dir) access = await permission(cfg.dir, true);
        showToast(`Speicherort: „${cfg.dirName}“.`, undefined, 4000);
      }
    } catch (e) {
      if (e instanceof SameFolderError) showToast(e.message, undefined, 6000);
      else {
        console.error(e);
        showToast('Der Ordner konnte nicht gewählt werden.');
      }
    } finally {
      busy = false;
      // Ist ein automatisches Backup fällig, gleich in den neuen Ordner schreiben.
      await runAutoBackupIfDue();
    }
  }

  async function allow() {
    if (c?.dir) access = await permission(c.dir, true);
    await refreshAutoBackup();
  }

  async function remove() {
    await forgetFolder();
    await refreshAutoBackup();
  }
</script>

<section class="card" id="speicherort" aria-labelledby="loc-title">
  <h2 id="loc-title" tabindex="-1">Speicherort</h2>
  {#if c}
    {#if folderSupported}
      {#if c.dir}
        <div class="location">
          <span class="folder-icon" aria-hidden="true">📁</span>
          <div>
            <strong class="folder-name">{c.dirName}</strong>
            <span class="muted small">
              {access === 'granted' ? 'Zugriff erlaubt' : access === null ? 'wird geprüft …' : 'Zugriff muss bestätigt werden'}
            </span>
          </div>
        </div>
        {#if access && access !== 'granted'}
          <button type="button" class="btn small primary" onclick={allow}>Zugriff erlauben</button>
        {/if}
        <label class="check">
          <input
            type="checkbox"
            checked={c.exportToFolder}
            onchange={(e) => device.updateAutoBackup({ exportToFolder: e.currentTarget.checked })}
          />
          Auch manuelle Exporte in diesen Ordner speichern
        </label>
        <div class="row">
          <button type="button" class="btn small" disabled={busy} onclick={pick}>Anderen Ordner wählen …</button>
          <button type="button" class="btn small" disabled={busy} onclick={remove}>Ordner entfernen</button>
        </div>
      {:else}
        <p>Kein Ordner gewählt. Exporte landen im Download-Ordner des Browsers.</p>
        <button type="button" class="btn" disabled={busy} onclick={pick}>Ordner wählen …</button>
      {/if}
      <p class="muted small">
        Der Ordner wird über den Ordnerdialog gewählt. Aus Sicherheitsgründen zeigt der Browser der App nur den
        Ordnernamen, nicht den vollständigen Pfad; ein eindeutiger Name wie „Lotlinie-Backups“ hilft beim Wiederfinden.
        Gleichnamige Dateien werden nie überschrieben, sondern bekommen „(2)“ angehängt.
      </p>
    {:else if isIos()}
      <p>
        Beim Speichern öffnet sich das Teilen-Menü. Dort „In Dateien sichern“ wählen und den gewünschten Ordner
        festlegen, z. B. in iCloud Drive.
      </p>
      <p class="muted small">Einen festen Ordner, den die App selbst beschreibt, erlaubt iOS nicht.</p>
    {:else}
      <p>Exporte landen im Download-Ordner des Browsers.</p>
      <p class="muted small">
        Dieser Browser erlaubt keinen festen Ordner. In den Browser-Einstellungen lässt sich meist festlegen, dass er
        vor jedem Download nach dem Speicherort fragt. Ein frei wählbarer Ordner funktioniert mit Chrome, Edge oder
        Brave am Desktop.
      </p>
    {/if}
  {/if}
</section>
