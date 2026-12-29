import type { CustomRange, RangeKey } from '../../lib/chartData';
import { addDays, today } from '../../lib/date';

/** Bedienzustand der Auswertung; bleibt beim Wechsel zwischen Bereichen erhalten. */
export const analysis = $state<{
  mode: 'single' | 'compare';
  metricId: string;
  compareA: string;
  compareB: string;
  range: RangeKey;
  custom: CustomRange;
  showTags: boolean;
  /** Vorjahr als zusätzliche Linie (nur Einzelansicht). */
  previousYear: boolean;
}>({
  mode: 'single',
  metricId: 'weight',
  compareA: 'weight',
  compareB: 'waist',
  range: '30',
  custom: { from: addDays(today(), -29), to: today() },
  showTags: true,
  previousYear: false,
});
