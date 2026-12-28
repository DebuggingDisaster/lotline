<script lang="ts">
  import { dismissToast, toastState } from './dialogs.svelte';

  async function act() {
    const t = toastState.toast;
    dismissToast();
    await t?.action?.();
  }
</script>

<div class="toast-region" role="status" aria-live="polite">
  {#if toastState.toast}
    {#key toastState.toast.id}
      <div class="toast">
        <span>{toastState.toast.message}</span>
        {#if toastState.toast.actionLabel}
          <button type="button" class="btn small" onclick={act}>{toastState.toast.actionLabel}</button>
        {/if}
        <button type="button" class="icon-btn" aria-label="Hinweis schließen" onclick={dismissToast}>×</button>
      </div>
    {/key}
  {/if}
</div>
