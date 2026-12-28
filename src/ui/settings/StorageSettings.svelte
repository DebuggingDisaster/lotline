<script lang="ts">
  import { APP } from '../../../app.config';
  import { store } from '../../db';
  import { formatNumber } from '../../lib/number';
  import { confirmDialog, showToast } from '../dialogs.svelte';
  import { exportJson } from '../exporting';
  import { pwaState } from '../pwa.svelte';
  import { persistState, requestPersist } from '../storage.svelte';

  let usage = $state<string>('');

  $effect(() => {
    void navigator.storage?.estimate?.().then((e) => {
      if (e.usage !== undefined) usage = `${formatNumber(e.usage / 1024 / 1024, 1)} MB belegt`;
    });
  });

  async function deleteAll() {
    const [settings, last] = await Promise.all([store.settings(), store.lastChangeAt()]);
    if (last > 0 && (settings.lastBackupAt === null || last > settings.lastBackupAt)) {
      const backup = await confirmDialog({
        title: 'Vorher ein Backup exportieren?',
        message: 'Es gibt Angaben, die in keinem Backup enthalten sind. Nach dem Löschen lassen sie sich nicht wiederherstellen.',
        confirmLabel: 'Backup exportieren',
        cancelLabel: 'Ohne Backup weiter',
      });
      if (backup && !(await exportJson())) return;
    }
    const first = await confirmDialog({
      title: 'Alle Daten löschen?',
      message: 'Alle Messwerte, Notizen, Tags, Ziele, eigenen Messgrößen und Einstellungen auf diesem Gerät werden gelöscht.',
      confirmLabel: 'Weiter',
      danger: true,
    });
    if (!first) return;
    const second = await confirmDialog({
      title: 'Wirklich alles löschen?',
      message: 'Das lässt sich nicht rückgängig machen.',
      confirmLabel: 'Alles löschen',
      danger: true,
      typeToConfirm: 'LÖSCHEN',
    });
    if (!second) return;
    await store.clearAll();
    showToast('Alle Daten wurden gelöscht.');
  }
</script>

<section class="card" id="speicher" aria-labelledby="storage-title">
  <h2 id="storage-title" tabindex="-1">Speicher und Datenschutz</h2>
  <p>
    Die Daten liegen nur in diesem Browser auf diesem Gerät. Es gibt keinen Server, kein Konto und keine Analyse.
  </p>
  <dl class="facts">
    <div>
      <dt>Dauerhafter Speicher</dt>
      <dd>
        {#if persistState.persisted === null}unbekannt
        {:else if persistState.persisted}gewährt: Der Browser löscht die Daten nicht von sich aus
        {:else}nicht gewährt: Der Browser könnte bei Speichermangel Daten löschen{/if}
      </dd>
    </div>
    {#if usage}<div><dt>Belegt</dt><dd>{usage}</dd></div>{/if}
    <div><dt>Offline nutzbar</dt><dd>{pwaState.offlineReady || navigator.serviceWorker?.controller ? 'ja' : 'nach dem ersten Laden'}</dd></div>
  </dl>
  {#if persistState.persisted === false}
    <button type="button" class="btn small" onclick={requestPersist}>Dauerhaften Speicher anfragen</button>
    <p class="muted small">
      Manche Browser gewähren das erst, wenn die App installiert ist oder häufig genutzt wird. Regelmäßige Backups schützen
      in jedem Fall.
    </p>
  {/if}
  <p class="muted small">
    Wichtig: Die Daten gehören zu dieser Adresse. Ändert sich die Adresse der App, sind sie dort nicht mehr sichtbar.
    Vorher ein Backup exportieren. Interne Namen: Datenbank „{APP.id}-daten“, Cache „{APP.id}“.
  </p>

  <h3 class="danger-title">Alle Daten löschen</h3>
  <button type="button" class="btn danger-text" onclick={deleteAll}>Alle Daten löschen …</button>
</section>
