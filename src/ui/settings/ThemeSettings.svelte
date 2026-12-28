<script lang="ts">
  import { store } from '../../db';
  import type { Theme } from '../../lib/model';
  import { live } from '../live.svelte';

  const settings = live(() => store.settings());
  const options: { value: Theme; label: string }[] = [
    { value: 'system', label: 'Wie im System' },
    { value: 'light', label: 'Hell' },
    { value: 'dark', label: 'Dunkel' },
  ];
</script>

<section class="card" id="darstellung" aria-labelledby="theme-title">
  <h2 id="theme-title" tabindex="-1">Darstellung</h2>
  <fieldset class="segmented">
    <legend class="sr-only">Farbschema</legend>
    {#each options as o (o.value)}
      <label>
        <input
          type="radio"
          name="theme"
          value={o.value}
          checked={settings.value?.theme === o.value}
          onchange={() => store.updateSettings({ theme: o.value })}
        />
        <span>{o.label}</span>
      </label>
    {/each}
  </fieldset>
</section>
