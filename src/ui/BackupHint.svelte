<script lang="ts">
  import { store } from '../db';
  import { live } from './live.svelte';
  import { router } from './router.svelte';

  const DAY = 86_400_000;

  const state = live(async () => {
    const [s, last] = await Promise.all([store.settings(), store.lastChangeAt()]);
    if (last === 0) return null;
    const backup = s.lastBackupAt;
    if (backup !== null && last <= backup) return null;
    if (backup !== null && Date.now() - backup < 30 * DAY) return null;
    return backup === null ? 'never' : 'old';
  });
</script>

{#if state.value}
  <aside class="notice" aria-label="Hinweis zur Sicherung">
    <p>
      {state.value === 'never'
        ? 'Du hast noch keine Sicherung exportiert.'
        : 'Deine letzte Sicherung ist über 30 Tage alt.'}
      Die Daten liegen nur auf diesem Gerät.
    </p>
    <a class="btn small" href={router.href('einstellungen', { abschnitt: 'sicherung' })}>Jetzt sichern</a>
  </aside>
{/if}
