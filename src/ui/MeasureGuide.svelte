<script lang="ts">
  let { open = $bindable(false) }: { open: boolean } = $props();
  let dialog: HTMLDialogElement;

  $effect(() => {
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  });
</script>

<dialog bind:this={dialog} aria-labelledby="guide-title" onclose={() => (open = false)} class="guide">
  <h2 id="guide-title">Bauchumfang messen</h2>
  <svg viewBox="0 0 240 260" role="img" aria-labelledby="guide-svg-title">
    <title id="guide-svg-title">
      Schematischer Oberkörper von vorn. Das Maßband liegt waagerecht auf halber Höhe zwischen unterster Rippe und
      Beckenkamm.
    </title>
    <!-- Umriss Oberkörper -->
    <path
      class="body"
      d="M78 18 C70 50 62 70 64 100 C66 125 72 140 70 160 C68 185 66 205 72 240 L168 240 C174 205 172 185 170 160 C168 140 174 125 176 100 C178 70 170 50 162 18"
    />
    <!-- Rippenbogen -->
    <path class="bone" d="M72 92 C95 112 145 112 168 92" />
    <!-- Beckenkamm -->
    <path class="bone" d="M70 168 C82 156 92 152 100 156 M170 168 C158 156 148 152 140 156" />
    <!-- Maßband -->
    <rect class="tape" x="62" y="124" width="116" height="10" rx="2" />
    <path class="tick" d="M80 124v5M95 124v4M110 124v5M125 124v4M140 124v5M155 124v4" />
    <!-- Beschriftung -->
    <g class="label">
      <line x1="168" y1="100" x2="200" y2="82" />
      <text x="202" y="80">unterste</text>
      <text x="202" y="92">Rippe</text>
      <line x1="178" y1="129" x2="200" y2="129" />
      <text x="202" y="126">Maß-</text>
      <text x="202" y="138">band</text>
      <line x1="168" y1="162" x2="200" y2="176" />
      <text x="202" y="176">Becken-</text>
      <text x="202" y="188">kamm</text>
    </g>
    <!-- Halbe Höhe -->
    <g class="half">
      <line x1="40" y1="106" x2="40" y2="160" />
      <line x1="34" y1="106" x2="46" y2="106" />
      <line x1="34" y1="160" x2="46" y2="160" />
      <line x1="36" y1="129" x2="44" y2="129" />
      <text x="8" y="100">½</text>
    </g>
  </svg>
  <ol>
    <li>Im Stehen messen, Bauch entspannt.</li>
    <li>Das Maßband auf mittlerer Höhe zwischen unterster Rippe und Beckenkamm anlegen.</li>
    <li>Es liegt waagerecht und eng an, ohne die Haut einzudrücken.</li>
    <li>Nach normalem Ausatmen ablesen.</li>
  </ol>
  <p class="hint">Immer an derselben Stelle und möglichst zur gleichen Tageszeit messen, dann sind die Werte vergleichbar.</p>
  <div class="actions">
    <button type="button" class="btn primary" onclick={() => (open = false)}>Schließen</button>
  </div>
</dialog>

<style>
  svg {
    display: block;
    width: 100%;
    max-width: 18rem;
    margin: 0 auto 0.5rem;
  }
  .body {
    fill: color-mix(in srgb, var(--text) 6%, transparent);
    stroke: var(--text-muted);
    stroke-width: 2;
  }
  .bone {
    fill: none;
    stroke: var(--text-muted);
    stroke-width: 2;
    stroke-dasharray: 5 4;
  }
  .tape {
    fill: var(--accent);
    opacity: 0.9;
  }
  .tick {
    stroke: var(--accent-contrast);
    stroke-width: 1.5;
  }
  .label line,
  .half line {
    stroke: var(--text-muted);
    stroke-width: 1.2;
  }
  .label text,
  .half text {
    fill: var(--text);
    font-size: 11px;
  }
  .half text {
    font-size: 16px;
  }
  ol {
    padding-left: 1.25rem;
    margin: 0.5rem 0;
  }
  li + li {
    margin-top: 0.25rem;
  }
</style>
