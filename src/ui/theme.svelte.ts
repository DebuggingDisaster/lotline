/** Beobachtet das aktive Farbschema, damit Diagramme ihre Farben neu laden. */
export const themeState = $state({ version: 0 });

if (typeof window !== 'undefined') {
  const bump = () => (themeState.version += 1);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', bump);
  new MutationObserver(bump).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
}

export interface ChartColors {
  point: string;
  pointFill: string;
  avg: string;
  trend: string;
  goal: string;
  previous: string;
  grid: string;
  axis: string;
  text: string;
  surface: string;
}

export function chartColors(el: Element = document.documentElement): ChartColors {
  const cs = getComputedStyle(el);
  const v = (name: string) => cs.getPropertyValue(name).trim();
  return {
    point: v('--chart-point'),
    pointFill: v('--chart-point-fill'),
    avg: v('--chart-avg'),
    trend: v('--chart-trend'),
    goal: v('--chart-goal'),
    previous: v('--chart-prev'),
    grid: v('--chart-grid'),
    axis: v('--text-muted'),
    text: v('--text'),
    surface: v('--surface'),
  };
}

export function prefersReducedMotion(): boolean {
  return matchMedia('(prefers-reduced-motion: reduce)').matches;
}
