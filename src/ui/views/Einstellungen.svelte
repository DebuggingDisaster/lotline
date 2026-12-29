<script lang="ts">
  import AutoBackupSettings from '../settings/AutoBackupSettings.svelte';
  import BackupSettings from '../settings/BackupSettings.svelte';
  import GoalSettings from '../settings/GoalSettings.svelte';
  import MetricSettings from '../settings/MetricSettings.svelte';
  import ReminderSettings from '../settings/ReminderSettings.svelte';
  import StorageLocation from '../settings/StorageLocation.svelte';
  import StorageSettings from '../settings/StorageSettings.svelte';
  import SyncSettings from '../settings/SyncSettings.svelte';
  import TagSettings from '../settings/TagSettings.svelte';
  import { router } from '../router.svelte';

  const SECTIONS_TOC: [string, string][] = [
    ['speicherort', 'Speicherort'],
    ['sicherung', 'Sicherung'],
    ['auto-backup', 'Autom. Backup'],
    ['sync', 'Synchronisation'],
    ['ziele', 'Ziele'],
    ['messgroessen', 'Messgrößen'],
    ['tags', 'Tags'],
    ['erinnerung', 'Erinnerung'],
    ['speicher', 'Speicher'],
    ['darstellung', 'Darstellung'],
  ];

  $effect(() => {
    const id = router.params.get('abschnitt');
    if (id) queueMicrotask(() => document.getElementById(id)?.scrollIntoView({ block: 'start' }));
  });
  import ThemeSettings from '../settings/ThemeSettings.svelte';
</script>

<h1 tabindex="-1">Einstellungen</h1>

<ul class="toc chips" aria-label="Springen zu">
  {#each SECTIONS_TOC as [id, label] (id)}
    <li>
      <button
        type="button"
        class="chip"
        onclick={() => {
          const el = document.getElementById(id);
          el?.scrollIntoView({ block: 'start' });
          el?.querySelector<HTMLElement>('h2')?.focus();
        }}>{label}</button
      >
    </li>
  {/each}
</ul>

<div class="stack">
  <GoalSettings />
  <MetricSettings />
  <TagSettings />
  <StorageLocation />
  <BackupSettings />
  <AutoBackupSettings />
  <SyncSettings />
  <ReminderSettings />
  <StorageSettings />
  <ThemeSettings />
</div>
