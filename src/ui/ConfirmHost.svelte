<script lang="ts">
  import { dialogState } from './dialogs.svelte';

  let dialog: HTMLDialogElement;
  let typed = $state('');
  const req = $derived(dialogState.confirm);
  const canConfirm = $derived(!req?.typeToConfirm || typed.trim() === req.typeToConfirm);

  $effect(() => {
    if (req) {
      typed = '';
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  });

  /**
   * Schließen per Escape zählt als Abbrechen. Das close-Ereignis kommt verzögert an;
   * folgt direkt ein zweiter Dialog, ist der Dialog dann schon wieder offen und
   * das Ereignis darf den neuen Dialog nicht abbrechen.
   */
  function onclose() {
    if (!dialog.open && dialogState.confirm) finish(false);
  }

  function finish(ok: boolean) {
    const r = dialogState.confirm;
    dialogState.confirm = null;
    r?.resolve(ok);
  }
</script>

<dialog bind:this={dialog} aria-labelledby="confirm-title" {onclose}>
  {#if req}
    <form
      method="dialog"
      onsubmit={(e) => {
        e.preventDefault();
        if (canConfirm) finish(true);
      }}
    >
      <h2 id="confirm-title">{req.title}</h2>
      <p class="pre">{req.message}</p>
      {#if req.details?.length}
        <ul>
          {#each req.details as line, i (i)}
            <li>{line}</li>
          {/each}
        </ul>
      {/if}
      {#if req.typeToConfirm}
        <label class="field">
          <span>Zur Bestätigung „{req.typeToConfirm}“ eintippen</span>
          <input bind:value={typed} autocomplete="off" />
        </label>
      {/if}
      <div class="actions">
        <button type="button" class="btn" onclick={() => finish(false)}>{req.cancelLabel ?? 'Abbrechen'}</button>
        <button type="submit" class={['btn', req.danger ? 'danger' : 'primary']} disabled={!canConfirm}>
          {req.confirmLabel ?? 'OK'}
        </button>
      </div>
    </form>
  {/if}
</dialog>
