<script lang="ts">
  import type { SectionId } from './router.svelte';

  let { id }: { id: SectionId } = $props();
</script>

<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">
  {#if id === 'eingabe'}
    <path d="M12 5v14M5 12h14" />
  {:else if id === 'auswertung'}
    <path d="M4 19h16" />
    <path d="M5 15l4-4 3 3 7-7" />
  {:else if id === 'verlauf'}
    <path d="M8 6h12M8 12h12M8 18h12" />
    <circle cx="4" cy="6" r="1" />
    <circle cx="4" cy="12" r="1" />
    <circle cx="4" cy="18" r="1" />
  {:else}
    <circle cx="12" cy="12" r="3" />
    <path
      d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8"
    />
  {/if}
</svg>

<style>
  svg {
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
</style>
