<script lang="ts">
  import { store, ValidationError } from '../../db';
  import { DEFAULT_TAGS, TAG_COLORS, type Tag } from '../../lib/model';
  import { confirmDialog, showToast } from '../dialogs.svelte';
  import { live } from '../live.svelte';

  const tags = live(() => store.tags());
  let newName = $state('');
  let error = $state('');
  let editing = $state<string | null>(null);
  let editName = $state('');

  const suggestions = $derived(
    DEFAULT_TAGS.filter((s) => !(tags.value ?? []).some((t) => t.name.toLowerCase() === s.name.toLowerCase())),
  );

  async function run(fn: () => Promise<unknown>) {
    error = '';
    try {
      await fn();
      return true;
    } catch (e) {
      error = e instanceof ValidationError ? e.message : 'Das hat nicht geklappt.';
      return false;
    }
  }

  async function add(e: SubmitEvent) {
    e.preventDefault();
    if (await run(() => store.addTag(newName))) newName = '';
  }

  function startEdit(t: Tag) {
    editing = t.id;
    editName = t.name;
  }

  async function saveEdit(t: Tag) {
    if (await run(() => store.updateTag(t.id, { name: editName }))) editing = null;
  }

  async function remove(t: Tag) {
    const n = await store.countDaysWithTag(t.id);
    const ok = await confirmDialog({
      title: `Tag „${t.name}“ löschen?`,
      message:
        n === 0
          ? 'Der Tag ist keinem Tag zugeordnet.'
          : `Der Tag wird von ${n} ${n === 1 ? 'Tag' : 'Tagen'} entfernt. Messwerte und Notizen bleiben erhalten.`,
      confirmLabel: 'Löschen',
      danger: true,
    });
    if (ok && (await run(() => store.deleteTag(t.id)))) showToast(`Tag „${t.name}“ gelöscht.`, undefined, 4000);
  }

  function nextColor(t: Tag) {
    const i = TAG_COLORS.indexOf(t.color);
    void run(() => store.updateTag(t.id, { color: TAG_COLORS[(i + 1) % TAG_COLORS.length]! }));
  }
</script>

<section class="card" id="tags" aria-labelledby="tags-title">
  <h2 id="tags-title" tabindex="-1">Tags</h2>
  <p class="muted">Tags markieren besondere Tage, etwa Urlaub. Sie erscheinen im Verlauf und im Diagramm.</p>
  <ul class="list">
    {#each tags.value ?? [] as t (t.id)}
      <li>
        <button
          type="button"
          class="swatch"
          style:background={t.color}
          aria-label="Farbe von {t.name} wechseln"
          onclick={() => nextColor(t)}
        ></button>
        {#if editing === t.id}
          <form class="grow row" onsubmit={(e) => { e.preventDefault(); void saveEdit(t); }}>
            <label class="sr-only" for="tag-edit">Neuer Name</label>
            <input id="tag-edit" class="grow" bind:value={editName} maxlength="40" />
            <button class="btn small primary">Speichern</button>
            <button type="button" class="btn small" onclick={() => (editing = null)}>Abbrechen</button>
          </form>
        {:else}
          <span class="grow">{t.name}</span>
          <button type="button" class="btn small" onclick={() => startEdit(t)}>Umbenennen<span class="sr-only">: {t.name}</span></button>
          <button type="button" class="btn small danger-text" onclick={() => remove(t)}>Löschen<span class="sr-only">: {t.name}</span></button>
        {/if}
      </li>
    {/each}
  </ul>
  <form class="row" onsubmit={add}>
    <label class="sr-only" for="tag-new">Neuer Tag</label>
    <input id="tag-new" class="grow" placeholder="Neuer Tag" bind:value={newName} maxlength="40" />
    <button class="btn">Hinzufügen</button>
  </form>
  {#if suggestions.length}
    <p class="muted small">
      Vorschläge:
      {#each suggestions as s (s.id)}
        <button type="button" class="link-btn" onclick={() => run(() => store.addTag(s.name, s.color))}>{s.name}</button>{' '}
      {/each}
    </p>
  {/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
</section>
