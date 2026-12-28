<script lang="ts">
  import type { Tag } from '../lib/model';

  let { tags, selected = $bindable([]), disabled = false }: { tags: Tag[]; selected: string[]; disabled?: boolean } = $props();

  function toggle(id: string) {
    selected = selected.includes(id) ? selected.filter((t) => t !== id) : [...selected, id];
  }
</script>

<div class="chips">
  {#each tags as t (t.id)}
    <button type="button" class="chip" aria-pressed={selected.includes(t.id)} {disabled} onclick={() => toggle(t.id)}>
      <span class="dot" style:background={t.color} aria-hidden="true"></span>
      {t.name}
      {#if selected.includes(t.id)}<span aria-hidden="true">✓</span>{/if}
    </button>
  {:else}
    <p class="muted">Noch keine Tags.</p>
  {/each}
</div>
