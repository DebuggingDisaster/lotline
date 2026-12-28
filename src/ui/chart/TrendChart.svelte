<script lang="ts" module>
  export interface View {
    min: number;
    max: number;
  }
</script>

<script lang="ts">
  import uPlot from 'uplot';
  import 'uplot/dist/uPlot.min.css';
  import { onDestroy } from 'svelte';
  import { axisDecimals, buildChartSeries, tagRuns, toSeconds, yRange, type PreviousYearSeries } from '../../lib/chartData';
  import { dayNumber, formatLongDate, type IsoDate } from '../../lib/date';
  import type { Day, Goal, Metric, Tag } from '../../lib/model';
  import { formatNumber } from '../../lib/number';
  import type { Point, Trend } from '../../lib/trend';
  import { chartColors, themeState } from '../theme.svelte';

  interface Props {
    metric: Metric;
    points: Point[];
    days: Day[];
    tags: Tag[];
    goal?: Goal | undefined;
    trend?: Trend | undefined;
    showTags?: boolean;
    today: IsoDate;
    /** Sichtbarer Zeitraum in Sekunden; wird bei Zoom und Verschieben aktualisiert. */
    view: View;
    /** Grenzen für Zoom und Verschieben. */
    limits: View;
    syncKey?: string | undefined;
    height?: number;
    /** Doppelklick oder Doppeltippen setzt die Ansicht zurück. */
    onreset?: () => void;
    /** Ohne Zoom, Verschieben und Tooltip (Bericht). */
    interactive?: boolean;
    /** 7-Tage-Durchschnitt des Vorjahres, um ein Jahr verschoben. */
    previous?: PreviousYearSeries | undefined;
  }

  let {
    metric,
    points,
    days,
    tags,
    goal,
    trend,
    showTags = true,
    today,
    view = $bindable(),
    limits,
    syncKey,
    height = 280,
    onreset,
    interactive = true,
    previous,
  }: Props = $props();

  const DAY = 86_400;
  const MIN_SPAN = 7 * DAY;

  let wrap: HTMLDivElement;
  let host: HTMLDivElement;
  let tip: HTMLDivElement;
  let u: uPlot | null = null;
  let live = $state('');
  let keyIdx = -1;
  /** Nur das Diagramm unter Zeiger oder Fokus zeigt einen Tooltip (wichtig im Vergleich). */
  let active = false;

  const series = $derived(buildChartSeries(points));
  const dayMap = $derived(new Map(days.map((d) => [d.date, d])));
  const tagMap = $derived(new Map(tags.map((t) => [t.id, t])));
  const runs = $derived(tagRuns(days.filter((d) => d.tagIds.length > 0)));
  const laneOrder = $derived([...new Set(runs.map((r) => r.tagId))].filter((id) => tagMap.has(id)));
  const allMin = $derived(points.length ? Math.min(...points.map((p) => p.value)) : null);
  const allMax = $derived(points.length ? Math.max(...points.map((p) => p.value)) : null);

  function clampView(v: View): View {
    let span = Math.max(MIN_SPAN, Math.min(v.max - v.min, limits.max - limits.min));
    let min = v.min;
    let max = min + span;
    if (min < limits.min) {
      min = limits.min;
      max = min + span;
    }
    if (max > limits.max) {
      max = limits.max;
      min = max - span;
    }
    return { min, max };
  }

  function setView(v: View) {
    const c = clampView(v);
    if (Math.abs(c.min - view.min) > 1 || Math.abs(c.max - view.max) > 1) view = c;
  }

  // ---------- Zeichnen ----------

  function drawExtras(self: uPlot) {
    const ctx = self.ctx;
    const { left, top, width, height: h } = self.bbox;
    const c = chartColors(wrap);
    const pr = uPlot.pxRatio || devicePixelRatio || 1;
    ctx.save();
    ctx.beginPath();
    ctx.rect(left, top, width, h);
    ctx.clip();

    // Tags als Bänder am unteren Rand, je Tag eine eigene Spur.
    if (showTags && laneOrder.length) {
      const laneH = 5 * pr;
      const gap = 2 * pr;
      ctx.font = `${10 * pr}px system-ui, sans-serif`;
      ctx.textBaseline = 'bottom';
      for (const r of runs) {
        const lane = laneOrder.indexOf(r.tagId);
        const tag = tagMap.get(r.tagId);
        if (lane < 0 || !tag) continue;
        const x0 = self.valToPos(toSeconds(r.from) - DAY / 2, 'x', true);
        const x1 = self.valToPos(toSeconds(r.to) + DAY / 2, 'x', true);
        const y = top + h - (lane + 1) * (laneH + gap);
        ctx.fillStyle = tag.color;
        ctx.globalAlpha = 0.85;
        ctx.fillRect(x0, y, Math.max(x1 - x0, 3 * pr), laneH);
        ctx.globalAlpha = 1;
      }
    }

    // Zielwert als feine waagerechte Linie mit Beschriftung.
    if (goal) {
      const [ymin, ymax] = [self.scales.y!.min!, self.scales.y!.max!];
      ctx.fillStyle = c.goal;
      ctx.font = `${11 * pr}px system-ui, sans-serif`;
      const label = `Ziel ${formatNumber(goal.target, metric.decimals)} ${metric.unit}`;
      if (goal.target >= ymin && goal.target <= ymax) {
        const y = Math.round(self.valToPos(goal.target, 'y', true)) + 0.5;
        ctx.strokeStyle = c.goal;
        ctx.lineWidth = 1 * pr;
        ctx.setLineDash([2 * pr, 3 * pr]);
        ctx.beginPath();
        ctx.moveTo(left, y);
        ctx.lineTo(left + width, y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.textAlign = 'right';
        ctx.textBaseline = 'bottom';
        ctx.fillText(label, left + width - 4 * pr, y - 3 * pr);
      } else {
        ctx.textAlign = 'right';
        const above = goal.target > ymax;
        ctx.textBaseline = above ? 'top' : 'bottom';
        ctx.fillText(`${label} ${above ? '↑' : '↓'}`, left + width - 4 * pr, above ? top + 4 * pr : top + h - 4 * pr - (showTags ? laneOrder.length * 7 * pr : 0));
      }
    }

    // Vorjahr: dünne, durchgezogene Linie in neutraler Farbe (unter den übrigen Linien gut zu unterscheiden).
    if (previous) {
      ctx.strokeStyle = c.previous;
      ctx.lineWidth = 1.5 * pr;
      ctx.setLineDash([]);
      ctx.lineJoin = 'round';
      ctx.beginPath();
      let open = false;
      previous.dates.forEach((d, i) => {
        const v = previous.avg[i];
        if (!d || v === null || v === undefined) {
          open = false;
          return;
        }
        const x = self.valToPos(toSeconds(d), 'x', true);
        const y = self.valToPos(v, 'y', true);
        if (open) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
        open = true;
      });
      ctx.stroke();
    }

    // Trendgerade gestrichelt über das Zeitfenster.
    if (trend?.ok) {
      const t0 = dayNumber(today);
      const at = (date: IsoDate) => trend.valueToday + trend.slope * (dayNumber(date) - t0);
      ctx.strokeStyle = c.trend;
      ctx.lineWidth = 2 * pr;
      ctx.setLineDash([6 * pr, 5 * pr]);
      ctx.beginPath();
      ctx.moveTo(self.valToPos(toSeconds(trend.from), 'x', true), self.valToPos(at(trend.from), 'y', true));
      ctx.lineTo(self.valToPos(toSeconds(today), 'x', true), self.valToPos(at(today), 'y', true));
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  // ---------- Tooltip ----------

  function describe(idx: number): string[] | null {
    const date = series.dates[idx];
    const value = series.values[idx];
    if (!date || value === null || value === undefined) return null;
    const lines = [formatLongDate(date), `Messwert: ${formatNumber(value, metric.decimals)} ${metric.unit}`];
    const avg = series.avg[idx];
    if (avg !== null && avg !== undefined) lines.push(`Ø 7 Tage: ${formatNumber(avg, metric.decimals)} ${metric.unit}`);
    const prev = previous?.byDate.get(date);
    if (prev !== undefined) lines.push(`Vorjahr Ø 7 Tage: ${formatNumber(prev, metric.decimals)} ${metric.unit}`);
    const day = dayMap.get(date);
    if (day?.tagIds.length) lines.push(`Tags: ${day.tagIds.flatMap((id) => tagMap.get(id)?.name ?? []).join(', ')}`);
    if (day?.note) lines.push(`Notiz: ${day.note.length > 160 ? `${day.note.slice(0, 160)} …` : day.note}`);
    return lines;
  }

  function showTip(self: uPlot) {
    const idx = self.cursor.idxs?.[1] ?? self.cursor.idx;
    const lines = idx === null || idx === undefined ? null : describe(idx);
    if (!active || !lines || self.cursor.left === undefined || self.cursor.left < 0) {
      tip.hidden = true;
      return;
    }
    // Nur Text, nie HTML.
    tip.replaceChildren(
      ...lines.map((l, i) => {
        const el = document.createElement(i === 0 ? 'strong' : 'span');
        el.textContent = l;
        return el;
      }),
    );
    tip.hidden = false;
    const x = self.valToPos(series.x[idx!]!, 'x');
    const y = self.valToPos(series.values[idx!]!, 'y');
    const overRect = self.over.getBoundingClientRect();
    const wrapRect = wrap.getBoundingClientRect();
    const ox = overRect.left - wrapRect.left;
    const oy = overRect.top - wrapRect.top;
    const tw = tip.offsetWidth;
    const th = tip.offsetHeight;
    let left = ox + x + 12;
    if (left + tw > wrapRect.width) left = ox + x - tw - 12;
    left = Math.max(0, left);
    let topPos = oy + y - th - 12;
    if (topPos < 0) topPos = oy + y + 12;
    tip.style.transform = `translate(${Math.round(left)}px, ${Math.round(topPos)}px)`;
  }

  // ---------- Aufbau ----------

  function build() {
    u?.destroy();
    u = null;
    if (!host) return;
    const c = chartColors(wrap);
    const width = Math.max(host.clientWidth, 200);
    const yr = (self: uPlot, dmin: number | null, dmax: number | null): uPlot.Range.MinMax => {
      let lo = dmin ?? allMin;
      let hi = dmax ?? allMax;
      // Sichtbare Vorjahreswerte einbeziehen, damit die Linie nicht abgeschnitten wird.
      if (previous && lo !== null && hi !== null) {
        const xmin = self.scales.x?.min ?? view.min;
        const xmax = self.scales.x?.max ?? view.max;
        previous.dates.forEach((d, i) => {
          const v = previous.avg[i];
          if (!d || v === null || v === undefined) return;
          const x = toSeconds(d);
          if (x < xmin || x > xmax) return;
          lo = Math.min(lo!, v);
          hi = Math.max(hi!, v);
        });
      }
      return yRange(lo, hi, metric.minSpan);
    };
    const opts: uPlot.Options = {
      width,
      height,
      pxAlign: 0,
      legend: { show: false },
      padding: [12, 8, 0, 0],
      cursor: {
        y: false,
        drag: { x: false, y: false, setScale: false },
        points: { size: 9, width: 2, fill: c.surface },
        ...(syncKey ? { sync: { key: syncKey, setSeries: false, scales: ['x', null] } } : {}),
      },
      scales: {
        x: { time: true, auto: false, range: (_s, min, max) => [min ?? view.min, max ?? view.max] },
        y: { auto: true, range: yr },
      },
      axes: [
        {
          stroke: c.axis,
          grid: { show: false },
          ticks: { show: true, stroke: c.grid, width: 1, size: 4 },
          size: 30,
          space: 72,
          font: '12px system-ui, sans-serif',
          values: (_s, splits, _ax, _space, incr) => splits.map((v) => formatTick(v, incr)),
        },
        {
          stroke: c.axis,
          grid: { show: true, stroke: c.grid, width: 1 },
          ticks: { show: false },
          space: 36,
          size: 44,
          font: '12px system-ui, sans-serif',
          values: (_s, splits) => {
            const step = splits.length > 1 ? Math.abs(splits[1]! - splits[0]!) : 1;
            return splits.map((v) => formatNumber(v, axisDecimals(step)));
          },
        },
      ],
      series: [
        {},
        {
          label: 'Messwert',
          stroke: c.point,
          fill: c.pointFill,
          width: 0,
          paths: () => null,
          points: { show: true, size: points.length > 400 ? 4 : 6, width: 1.25, stroke: c.point, fill: c.pointFill },
        },
        {
          label: 'Ø 7 Tage',
          stroke: c.avg,
          width: 2.5,
          spanGaps: false,
          paths: uPlot.paths.spline!(),
          points: { show: false },
        },
      ],
      hooks: {
        draw: [drawExtras],
        setCursor: [showTip],
        setScale: [
          (self, key) => {
            if (key !== 'x') return;
            const min = self.scales.x!.min!;
            const max = self.scales.x!.max!;
            if (Math.abs(min - view.min) > 1 || Math.abs(max - view.max) > 1) view = { min, max };
          },
        ],
      },
    };
    u = new uPlot(opts, [series.x, series.values, series.avg] as uPlot.AlignedData, host);
    u.setScale('x', { min: view.min, max: view.max });
    if (interactive) attachGestures(u);
  }

  function formatTick(sec: number, incr: number): string {
    const d = new Date(sec * 1000);
    if (incr >= 365 * DAY) return String(d.getFullYear());
    if (incr >= 28 * DAY) {
      const m = d.toLocaleDateString('de-DE', { month: 'short' });
      return d.getMonth() === 0 ? `${m} ${String(d.getFullYear()).slice(2)}` : m;
    }
    return d.toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });
  }

  // ---------- Zoom und Verschieben ----------

  function attachGestures(self: uPlot) {
    const over = self.over;
    over.style.touchAction = 'pan-y';
    over.addEventListener('pointerenter', () => (active = true));
    over.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse') active = false;
    });
    const pointers = new Map<number, { x: number; y: number }>();
    let start: { view: View; x: number; dist: number; center: number; moved: boolean } | null = null;

    const valAt = (clientX: number) => {
      const r = over.getBoundingClientRect();
      return self.posToVal(clientX - r.left, 'x');
    };
    const begin = () => {
      const pts = [...pointers.values()];
      const x = pts.reduce((s, p) => s + p.x, 0) / pts.length;
      const dist = pts.length > 1 ? Math.abs(pts[0]!.x - pts[1]!.x) : 0;
      start = { view: { ...view }, x, dist, center: valAt(x), moved: false };
    };

    over.addEventListener('pointerdown', (e) => {
      active = true;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      over.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      begin();
    });
    over.addEventListener('pointermove', (e) => {
      if (!pointers.has(e.pointerId) || !start) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const pts = [...pointers.values()];
      const width = over.getBoundingClientRect().width || 1;
      if (pts.length >= 2) {
        const dist = Math.max(Math.abs(pts[0]!.x - pts[1]!.x), 10);
        const span = (start.view.max - start.view.min) * (start.dist / dist);
        const frac = (start.center - start.view.min) / (start.view.max - start.view.min);
        start.moved = true;
        setView({ min: start.center - span * frac, max: start.center - span * frac + span });
      } else {
        const dx = pts[0]!.x - start.x;
        if (!start.moved && Math.abs(dx) < 6) return;
        start.moved = true;
        const shift = (-dx / width) * (start.view.max - start.view.min);
        setView({ min: start.view.min + shift, max: start.view.max + shift });
      }
    });
    const end = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId)) return;
      const wasTap = start && !start.moved && pointers.size === 1;
      pointers.delete(e.pointerId);
      if (wasTap && e.pointerType !== 'mouse') {
        const r = over.getBoundingClientRect();
        self.setCursor({ left: e.clientX - r.left, top: e.clientY - r.top });
      }
      if (pointers.size) begin();
      else start = null;
    };
    over.addEventListener('pointerup', end);
    over.addEventListener('pointercancel', end);
    over.addEventListener(
      'wheel',
      (e) => {
        // Nur mit Strg (auch Trackpad-Zoom) oder Umschalt, damit die Seite normal scrollt.
        if (!e.ctrlKey && !e.shiftKey) return;
        e.preventDefault();
        zoomAt(valAt(e.clientX), e.deltaY > 0 ? 1.25 : 0.8);
      },
      { passive: false },
    );
    over.addEventListener('dblclick', () => dispatchReset());
  }

  function zoomAt(center: number, factor: number) {
    const span = (view.max - view.min) * factor;
    const frac = (center - view.min) / (view.max - view.min);
    setView({ min: center - span * frac, max: center - span * frac + span });
  }

  /** Zeichenfläche des Diagramms, z. B. zum Teilen als Bild. */
  export function canvas(): HTMLCanvasElement | null {
    return u?.ctx.canvas ?? null;
  }

  export function zoom(factor: number) {
    zoomAt((view.min + view.max) / 2, factor);
  }

  function dispatchReset() {
    onreset?.();
  }

  // ---------- Tastatur ----------

  function onKey(e: KeyboardEvent) {
    if (!u || !points.length) return;
    const visible: number[] = [];
    series.x.forEach((x, i) => {
      if (series.values[i] !== null && x >= view.min && x <= view.max) visible.push(i);
    });
    if (!visible.length) return;
    let pos = visible.indexOf(keyIdx);
    if (e.key === 'ArrowLeft') pos = pos < 0 ? visible.length - 1 : Math.max(0, pos - 1);
    else if (e.key === 'ArrowRight') pos = pos < 0 ? visible.length - 1 : Math.min(visible.length - 1, pos + 1);
    else if (e.key === 'Home') pos = 0;
    else if (e.key === 'End') pos = visible.length - 1;
    else if (e.key === '+' || e.key === '=') return zoom(0.8);
    else if (e.key === '-') return zoom(1.25);
    else if (e.key === 'Escape') {
      keyIdx = -1;
      u.setCursor({ left: -10, top: -10 });
      return;
    } else return;
    e.preventDefault();
    active = true;
    keyIdx = visible[pos]!;
    u.setCursor({ left: u.valToPos(series.x[keyIdx]!, 'x'), top: u.valToPos(series.values[keyIdx]!, 'y') });
    live = describe(keyIdx)?.join('. ') ?? '';
  }

  // ---------- Lebenszyklus ----------

  // Neu aufbauen, wenn sich Daten, Farben oder Darstellung ändern.
  $effect(() => {
    void series;
    void previous;
    void themeState.version;
    void metric;
    void height;
    build();
  });

  // Nur neu zeichnen, wenn sich Ziel, Trend oder Tags ändern.
  $effect(() => {
    void goal;
    void trend;
    void showTags;
    void runs;
    u?.redraw(false, false);
  });

  // Ansicht von außen (Zeitraum, Vergleich, Zurücksetzen) übernehmen.
  $effect(() => {
    const v = view;
    if (u && (Math.abs(u.scales.x!.min! - v.min) > 1 || Math.abs(u.scales.x!.max! - v.max) > 1)) {
      u.setScale('x', { min: v.min, max: v.max });
    }
  });

  $effect(() => {
    const ro = new ResizeObserver(() => {
      if (u && host.clientWidth > 0 && Math.abs(u.width - host.clientWidth) > 1) u.setSize({ width: host.clientWidth, height });
    });
    ro.observe(host);
    return () => ro.disconnect();
  });

  onDestroy(() => u?.destroy());

  const summary = $derived(
    points.length === 0
      ? `Diagramm ${metric.name}: keine Werte.`
      : `Diagramm ${metric.name} vom ${formatLongDate(points[0]!.date)} bis ${formatLongDate(points[points.length - 1]!.date)}, ${points.length} ${points.length === 1 ? 'Wert' : 'Werte'}.${interactive ? ' Pfeiltasten wählen einen Messpunkt, Plus und Minus zoomen.' : ''}`,
  );
</script>

<!-- Fokussierbares Diagramm mit Pfeiltasten-Bedienung (role="application"), daher bewusst interaktiv. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
  class="chart"
  bind:this={wrap}
  role={interactive ? 'application' : 'img'}
  aria-roledescription="Diagramm"
  aria-label={summary}
  tabindex={interactive ? 0 : -1}
  onkeydown={onKey}
  onblur={() => {
    keyIdx = -1;
    active = false;
    u?.setCursor({ left: -10, top: -10 });
  }}
>
  <div bind:this={host} class="plot"></div>
  <div bind:this={tip} class="chart-tip" hidden aria-hidden="true"></div>
  <p class="sr-only" aria-live="polite">{live}</p>
</div>
