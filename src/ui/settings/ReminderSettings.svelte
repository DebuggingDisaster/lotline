<script lang="ts">
  import { today } from '../../lib/date';
  import { buildIcs, reminderFilename, WEEKDAYS } from '../../lib/ics';
  import { showToast } from '../dialogs.svelte';
  import { saveExport, savedMessage } from '../exporting';
  import { router } from '../router.svelte';

  let frequency = $state<'daily' | 'weekly'>('daily');
  let weekday = $state(1);
  let time = $state('07:30');

  async function download(e: SubmitEvent) {
    e.preventDefault();
    const ics = buildIcs({ frequency, weekday, time }, today(), new Date());
    const r = await saveExport(ics, reminderFilename(), 'text/calendar;charset=utf-8');
    if (r) showToast(`${savedMessage('Kalenderdatei', r)} Jetzt in der Kalender-App öffnen.`, undefined, 6000);
  }
</script>

<section class="card" id="erinnerung" aria-labelledby="rem-title">
  <h2 id="rem-title" tabindex="-1">Erinnerung</h2>
  <p class="muted small">
    Die App kann keine Benachrichtigungen senden, weil dafür ein Server nötig wäre. Stattdessen erstellt sie einen
    wiederkehrenden Termin für deinen Kalender, mit Alarm zur gewählten Zeit. Der Termin enthält keine Messwerte.
  </p>
  <form class="stack" onsubmit={download}>
    <fieldset class="segmented">
      <legend class="sr-only">Häufigkeit</legend>
      <label><input type="radio" bind:group={frequency} value="daily" /><span>Täglich</span></label>
      <label><input type="radio" bind:group={frequency} value="weekly" /><span>Wöchentlich</span></label>
    </fieldset>
    <div class="row">
      {#if frequency === 'weekly'}
        <label class="field grow">
          <span>Wochentag</span>
          <select bind:value={weekday}>
            {#each WEEKDAYS as w, i (w)}<option value={i + 1}>{w}</option>{/each}
          </select>
        </label>
      {/if}
      <label class="field grow">
        <span>Uhrzeit</span>
        <input type="time" bind:value={time} required />
      </label>
    </div>
    <button class="btn">Kalenderdatei erstellen (.ics)</button>
  </form>
  <p class="muted small">
    Nach dem Import gehört der Termin deinem Kalender: Ändern oder löschen lässt er sich nur dort. Eine neue Datei mit
    anderen Einstellungen ersetzt in vielen Kalendern den alten Termin.
  </p>
</section>

<section class="card" aria-labelledby="report-title">
  <h2 id="report-title" tabindex="-1">Bericht</h2>
  <p class="muted small">Diagramme, Trend und Vergleiche auf A4 zum Drucken oder als PDF, etwa für einen Arzttermin.</p>
  <a class="btn" href={router.href('bericht')}>Bericht erstellen</a>
</section>
