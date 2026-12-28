import type { MonthKey } from '../../lib/calendar';

/** Ansicht des Verlaufs; bleibt beim Wechsel zwischen Bereichen erhalten. */
export const historyView = $state<{ mode: 'list' | 'calendar'; month: MonthKey | null }>({ mode: 'list', month: null });
