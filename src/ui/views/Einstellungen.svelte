<script lang="ts">
  import BackupSettings from '../settings/BackupSettings.svelte';
  import GoalSettings from '../settings/GoalSettings.svelte';
  import TagSettings from '../settings/TagSettings.svelte';
  import { router } from '../router.svelte';

  $effect(() => {
    const id = router.params.get('abschnitt');
    if (id) queueMicrotask(() => document.getElementById(id)?.scrollIntoView({ block: 'start' }));
  });
  import ThemeSettings from '../settings/ThemeSettings.svelte';
</script>

<h1 tabindex="-1">Einstellungen</h1>

<div class="stack">
  <GoalSettings />
  <TagSettings />
  <BackupSettings />
  <ThemeSettings />
</div>
