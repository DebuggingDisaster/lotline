<script lang="ts">
  import { APP } from '../../app.config';
  import NavIcon from './NavIcon.svelte';
  import { router, SECTIONS } from './router.svelte';
  import Auswertung from './views/Auswertung.svelte';
  import Eingabe from './views/Eingabe.svelte';
  import Einstellungen from './views/Einstellungen.svelte';
  import Verlauf from './views/Verlauf.svelte';

  const views = { eingabe: Eingabe, auswertung: Auswertung, verlauf: Verlauf, einstellungen: Einstellungen };
  const View = $derived(views[router.current]);
  const label = $derived(SECTIONS.find((s) => s.id === router.current)?.label ?? '');

  let main: HTMLElement;
  let first = true;

  // Nach einem Bereichswechsel den Fokus auf die Überschrift setzen, damit Screenreader ihn ansagen.
  $effect(() => {
    void router.current;
    document.title = `${label} · ${APP.name}`;
    if (first) {
      first = false;
      return;
    }
    main.querySelector<HTMLElement>('h1')?.focus();
  });
</script>

<a class="skip" href="#inhalt">Zum Inhalt springen</a>

<div class="shell">
  <nav aria-label="Bereiche">
    <span class="brand" aria-hidden="true">{APP.name}</span>
    <ul>
      {#each SECTIONS as s (s.id)}
        <li>
          <a href={router.href(s.id)} aria-current={router.current === s.id ? 'page' : undefined}>
            <NavIcon id={s.id} />
            <span>{s.label}</span>
          </a>
        </li>
      {/each}
    </ul>
  </nav>

  <main id="inhalt" bind:this={main}>
    <View />
  </main>
</div>
