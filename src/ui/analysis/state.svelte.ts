import type { RangeKey } from '../../lib/chartData';

/** Bedienzustand der Auswertung; bleibt beim Wechsel zwischen Bereichen erhalten. */
export const analysis = $state<{
  mode: 'single' | 'compare';
  metricId: string;
  compareA: string;
  compareB: string;
  range: RangeKey;
  showTags: boolean;
}>({
  mode: 'single',
  metricId: 'weight',
  compareA: 'weight',
  compareB: 'waist',
  range: '90',
  showTags: true,
});
