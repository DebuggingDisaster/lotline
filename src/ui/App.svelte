<script lang="ts">
  import type { Component } from 'svelte';
  import { APP } from '../../app.config';
  import { store } from '../db';
  import ConfirmHost from './ConfirmHost.svelte';
  import { live } from './live.svelte';
  import NavIcon from './NavIcon.svelte';
  import { router, SECTIONS, type PageId } from './router.svelte';
  import ToastHost from './ToastHost.svelte';
  import UpdateBanner from './UpdateBanner.svelte';
  import Auswertung from './views/Auswertung.svelte';
  import Bericht from './views/Bericht.svelte';
  import Eingabe from './views/Eingabe.svelte';
  import Einstellungen from './views/Einstellungen.svelte';
  import Import from './views/Import.svelte';
  import Verlauf from './views/Verlauf.svelte';

  const views: Partial<Record<PageId, Component>> = {
    eingabe: Eingabe,
    auswertung: Auswertung,
    verlauf: Verlauf,
    einstellungen: Einstellungen,
    import: Import,
    bericht: Bericht,
  };
  const View = $derived(views[router.page] ?? Eingabe);
  const label = $derived(SECTIONS.find((s) => s.id === router.section)?.label ?? '');

  const settings = live(() => store.settings());
  $effect(() => {
    const theme = settings.value?.theme ?? 'system';
    if (theme === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = theme;
  });

  let main: HTMLElement;
  let first = true;

  // Nach einem Bereichswechsel den Fokus auf die Überschrift setzen, damit Screenreader ihn ansagen.
  $effect(() => {
    void router.page;
    document.title = `${label} · ${APP.name}`;
    if (first) {
      first = false;
      return;
    }
    queueMicrotask(() => main.querySelector<HTMLElement>('h1')?.focus());
  });
</script>

<a class="skip" href="#inhalt" onclick={(e) => { e.preventDefault(); main.querySelector<HTMLElement>('h1')?.focus(); }}>Zum Inhalt springen</a>

<div class="shell">
  <nav aria-label="Bereiche">
    <span class="brand" aria-hidden="true">{APP.name}</span>
    <ul>
      {#each SECTIONS as s (s.id)}
        <li>
          <a href={router.href(s.id)} aria-current={router.section === s.id ? 'page' : undefined}>
            <NavIcon id={s.id} />
            <span>{s.label}</span>
          </a>
        </li>
      {/each}
    </ul>
  </nav>

  <main id="inhalt" bind:this={main}>
    <UpdateBanner />
    {#key router.page}
      <View />
    {/key}
  </main>
</div>

<ConfirmHost />
<ToastHost />
