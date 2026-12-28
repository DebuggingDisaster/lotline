<script lang="ts">
  import { store } from '../../db';
  import { cryptoAvailable, encryptText } from '../../lib/crypto';
  import { showToast } from '../dialogs.svelte';
  import { backupJson, exportFilename } from '../exporting';
  import { saveFile } from '../files';

  let { onclose }: { onclose: () => void } = $props();

  const MIN = 10;
  let pw1 = $state('');
  let pw2 = $state('');
  let understood = $state(false);
  let busy = $state(false);
  let error = $state('');
  let dialog: HTMLDialogElement;

  $effect(() => dialog.showModal());

  const problem = $derived(
    pw1.length < MIN ? `Mindestens ${MIN} Zeichen.` : pw1 !== pw2 ? 'Die Passwörter stimmen nicht überein.' : !understood ? 'Bitte den Hinweis bestätigen.' : '',
  );

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    if (problem) {
      error = problem;
      return;
    }
    busy = true;
    error = '';
    try {
      const file = await encryptText(await backupJson(), pw1);
      // Passwort sofort vergessen; es wird nirgends gespeichert.
      pw1 = pw2 = '';
      const ok = await saveFile(JSON.stringify(file, null, 2), exportFilename('encrypted'), 'application/json');
      if (ok) {
        await store.markBackup();
        showToast('Verschlüsseltes Backup erstellt.', undefined, 4000);
        dialog.close();
      }
    } catch (err) {
      console.error(err);
      error = 'Verschlüsseln fehlgeschlagen.';
    } finally {
      busy = false;
    }
  }
</script>

<dialog bind:this={dialog} aria-labelledby="enc-title" {onclose}>
  <form class="stack" onsubmit={submit}>
    <h2 id="enc-title" tabindex="-1">Verschlüsseltes Backup</h2>
    {#if !cryptoAvailable()}
      <p class="error">Verschlüsselung ist nur über eine sichere Verbindung (https) verfügbar.</p>
    {:else}
      <p class="notice"><span><strong>Wichtig:</strong> Ohne Passwort ist das Backup verloren. Es lässt sich nicht zurücksetzen oder wiederherstellen. Das Passwort wird nicht gespeichert.</span></p>
      <label class="field">
        <span>Passwort</span>
        <input type="password" autocomplete="new-password" bind:value={pw1} minlength={MIN} required />
      </label>
      <label class="field">
        <span>Passwort wiederholen</span>
        <input type="password" autocomplete="new-password" bind:value={pw2} required />
      </label>
      <p class="muted small">Mindestens {MIN} Zeichen. Ein Satz aus mehreren Wörtern ist sicher und leicht zu merken.</p>
      <label class="check">
        <input type="checkbox" bind:checked={understood} /> Ich habe verstanden, dass das Backup ohne Passwort verloren ist.
      </label>
      {#if error}<p class="error" role="alert">{error}</p>{/if}
    {/if}
    <div class="actions">
      <button type="button" class="btn" onclick={() => dialog.close()}>Abbrechen</button>
      {#if cryptoAvailable()}
        <button class="btn primary" disabled={busy}>{busy ? 'Verschlüsselt …' : 'Verschlüsseln und speichern'}</button>
      {/if}
    </div>
  </form>
</dialog>
