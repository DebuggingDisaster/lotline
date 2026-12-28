<script lang="ts">
  import { editState } from './dialogs.svelte';
  import { applyUpdate, pwaState } from './pwa.svelte';
</script>

{#if pwaState.needRefresh}
  <aside class="update-banner" aria-label="Aktualisierung">
    <p>Neue Version verfügbar.</p>
    {#if editState.dirty}
      <p class="small">Bitte zuerst die laufende Eingabe speichern.</p>
    {:else}
      <button type="button" class="btn small primary" onclick={applyUpdate}>Jetzt aktualisieren</button>
    {/if}
    <button type="button" class="icon-btn" aria-label="Später" onclick={() => (pwaState.needRefresh = false)}>×</button>
  </aside>
{/if}
