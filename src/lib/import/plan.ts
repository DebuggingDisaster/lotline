import { formatDate, isIsoDate, type IsoDate } from '../date';
import { newId } from '../id';
import { DEFAULT_SETTINGS, TAG_COLORS, inRange, roundTo, type Day, type Entry, type Goal, type Metric, type Settings, type Tag } from '../model';
import { formatNumber } from '../number';
import type { ImportData, IncomingEntry, IncomingMetric } from './types';

/** Vorhandener Datenbestand, gegen den geplant wird. */
export interface Snapshot {
  metrics: Metric[];
  entries: Entry[];
  days: Day[];
  tags: Tag[];
  goals: Goal[];
  settings: Settings;
}

export type Status = 'new' | 'identical' | 'conflict' | 'invalid';

export interface PlanItem<T> {
  status: Status;
  /** Lesbare Beschreibung für die Vorschau (wird als Text ausgegeben). */
  label: string;
  value?: T;
  reason?: string;
}

export type DuplicateMode = 'earliest' | 'average';

export interface PlanOptions {
  /** Mehrere Werte für dieselbe Messgröße und denselben Tag. */
  duplicates: DuplicateMode;
}

export interface ImportPlan {
  newMetrics: Metric[];
  /** Abweichende Definitionen vorhandener Messgrößen (nur aus Backups). */
  metricUpdates: PlanItem<Metric>[];
  newTags: Tag[];
  entries: PlanItem<{ metricId: string; date: IsoDate; value: number }>[];
  days: PlanItem<{ date: IsoDate; note: string; tagIds: string[] }>[];
  goals: PlanItem<Goal>[];
  settings: PlanItem<Partial<Pick<Settings, 'heightCm' | 'theme'>>>[];
  problems: PlanItem<never>[];
  counts: Record<Status, number>;
  /** Zusammengefasste Mehrfachwerte (Anzahl verworfener Einzelwerte). */
  merged: number;
}

const NOTE_MAX = 2000;

export function planImport(existing: Snapshot, data: ImportData, options: PlanOptions = { duplicates: 'earliest' }): ImportPlan {
  const plan: ImportPlan = {
    newMetrics: [],
    metricUpdates: [],
    newTags: [],
    entries: [],
    days: [],
    goals: [],
    settings: [],
    problems: data.problems.map((p) => ({ status: 'invalid', label: p.where, reason: p.reason })),
    counts: { new: 0, identical: 0, conflict: 0, invalid: 0 },
    merged: 0,
  };

  // ---- Messgrößen zuordnen ----
  const byId = new Map(existing.metrics.map((m) => [m.id, m]));
  const byNameUnit = new Map(existing.metrics.map((m) => [key(m.name, m.unit), m]));
  const byName = new Map(existing.metrics.map((m) => [m.name.trim().toLowerCase(), m]));
  const target = new Map<string, Metric | { invalid: string }>();
  let sortOrder = existing.metrics.reduce((max, m) => Math.max(max, m.sortOrder), -1) + 1;

  for (const inc of data.metrics) {
    const known = (inc.id !== undefined ? byId.get(inc.id) : undefined) ?? byNameUnit.get(key(inc.name, inc.unit));
    if (known) {
      if (known.unit.trim().toLowerCase() !== inc.unit.trim().toLowerCase()) {
        target.set(inc.ref, { invalid: `Einheit passt nicht (Datei: ${inc.unit}, App: ${known.unit})` });
      } else {
        target.set(inc.ref, known);
        const update = definitionUpdate(known, inc, existing.entries);
        if (update) plan.metricUpdates.push(update);
      }
      continue;
    }
    const sameName = byName.get(inc.name.trim().toLowerCase());
    if (sameName) {
      target.set(inc.ref, { invalid: `„${inc.name}“ gibt es schon mit der Einheit ${sameName.unit}, nicht ${inc.unit}` });
      continue;
    }
    const values = data.entries.filter((e) => e.ref === inc.ref).map((e) => e.value);
    const metric = newMetric(inc, values, sortOrder, new Set([...byId.keys(), ...plan.newMetrics.map((m) => m.id)]));
    sortOrder += 1;
    plan.newMetrics.push(metric);
    byName.set(metric.name.toLowerCase(), metric);
    target.set(inc.ref, metric);
  }

  // ---- Werte ----
  const existingEntries = new Map(existing.entries.map((e) => [`${e.metricId}|${e.date}`, e]));
  const groups = new Map<string, IncomingEntry[]>();
  for (const e of data.entries) {
    const k = `${e.ref}|${e.date}`;
    const g = groups.get(k);
    if (g) g.push(e);
    else groups.set(k, [e]);
  }
  for (const group of groups.values()) {
    const first = group[0]!;
    const t = target.get(first.ref);
    const where = first.where ? `${first.where}: ` : '';
    if (!t) {
      plan.entries.push({ status: 'invalid', label: `${where}${first.date}`, reason: 'unbekannte Messgröße' });
      continue;
    }
    if ('invalid' in t) {
      plan.entries.push({ status: 'invalid', label: `${where}${first.date}`, reason: t.invalid });
      continue;
    }
    if (!isIsoDate(first.date)) {
      plan.entries.push({ status: 'invalid', label: `${where}${t.name}`, reason: `ungültiges Datum „${first.date}“` });
      continue;
    }
    const date = first.date;
    if (group.length > 1) plan.merged += group.length - 1;
    const raw = group.length === 1 ? first.value : collapse(group, options.duplicates);
    const value = roundTo(raw, t.decimals);
    const label = `${t.name}, ${formatDate(date)}: ${formatNumber(value, t.decimals)} ${t.unit}`;
    if (!inRange(t, value)) {
      plan.entries.push({
        status: 'invalid',
        label: `${where}${label}`,
        reason: `außerhalb von ${formatNumber(t.min, 0)} bis ${formatNumber(t.max, 0)} ${t.unit}`,
      });
      continue;
    }
    const ex = existingEntries.get(`${t.id}|${date}`);
    const item = { metricId: t.id, date, value };
    if (!ex) plan.entries.push({ status: 'new', label, value: item });
    else if (ex.value === value) plan.entries.push({ status: 'identical', label, value: item });
    else {
      plan.entries.push({
        status: 'conflict',
        label: `${label} (vorhanden: ${formatNumber(ex.value, t.decimals)} ${t.unit})`,
        value: item,
      });
    }
  }

  // ---- Tags ----
  const tagByName = new Map(existing.tags.map((t) => [t.name.toLowerCase(), t]));
  const tagDefs = new Map(data.tags.map((t) => [t.name.trim().toLowerCase(), t]));
  const tagIds = new Set(existing.tags.map((t) => t.id));
  const resolveTag = (name: string): Tag | undefined => {
    const clean = name.trim().replace(/\s+/g, ' ');
    if (clean === '' || clean.length > 40 || clean.includes(',')) return undefined;
    const k = clean.toLowerCase();
    let tag = tagByName.get(k);
    if (!tag) {
      const def = tagDefs.get(k);
      const color = def?.color;
      const id = def?.id && !tagIds.has(def.id) ? def.id : `t-${newId()}`;
      tagIds.add(id);
      tag = {
        id,
        name: clean,
        color: color && /^#[0-9a-f]{6}$/i.test(color) ? color : TAG_COLORS[(existing.tags.length + plan.newTags.length) % TAG_COLORS.length]!,
      };
      tagByName.set(k, tag);
      plan.newTags.push(tag);
    }
    return tag;
  };

  // Auch Tags, die keinem Tag zugeordnet sind, übernehmen.
  for (const t of data.tags) resolveTag(t.name);

  // ---- Tage (Notiz und Tags) ----
  const existingDays = new Map(existing.days.map((d) => [d.date, d]));
  const tagNameById = new Map(existing.tags.map((t) => [t.id, t.name.toLowerCase()]));
  const seenDays = new Set<string>();
  for (const d of data.days) {
    const where = d.where ? `${d.where}: ` : '';
    if (!isIsoDate(d.date)) {
      plan.days.push({ status: 'invalid', label: `${where}Notiz/Tags`, reason: `ungültiges Datum „${d.date}“` });
      continue;
    }
    if (seenDays.has(d.date)) {
      plan.days.push({ status: 'invalid', label: `${where}${formatDate(d.date)}`, reason: 'Tag doppelt in der Datei' });
      continue;
    }
    seenDays.add(d.date);
    const note = d.note.trim();
    if (note.length > NOTE_MAX) {
      plan.days.push({ status: 'invalid', label: `${where}${formatDate(d.date)}`, reason: 'Notiz zu lang' });
      continue;
    }
    const tags: Tag[] = [];
    let badTag = '';
    for (const name of d.tags) {
      const t = resolveTag(name);
      if (!t) badTag = name;
      else if (!tags.includes(t)) tags.push(t);
    }
    if (badTag) {
      plan.days.push({ status: 'invalid', label: `${where}${formatDate(d.date)}`, reason: `ungültiger Tag „${badTag}“` });
      continue;
    }
    if (note === '' && tags.length === 0) continue;
    const label = `Notiz/Tags am ${formatDate(d.date)}${tags.length ? ` (${tags.map((t) => t.name).join(', ')})` : ''}`;
    const value = { date: d.date, note, tagIds: tags.map((t) => t.id) };
    const ex = existingDays.get(d.date);
    if (!ex) {
      plan.days.push({ status: 'new', label, value });
      continue;
    }
    const exNames = ex.tagIds.map((id) => tagNameById.get(id) ?? id).sort();
    const inNames = tags.map((t) => t.name.toLowerCase()).sort();
    const same = ex.note === note && exNames.length === inNames.length && exNames.every((n, i) => n === inNames[i]);
    plan.days.push({ status: same ? 'identical' : 'conflict', label, value });
  }

  // ---- Ziele ----
  const existingGoals = new Map(existing.goals.map((g) => [g.metricId, g]));
  for (const g of data.goals) {
    const t = target.get(g.ref);
    if (!t || 'invalid' in t) {
      plan.goals.push({ status: 'invalid', label: 'Ziel', reason: 'unbekannte Messgröße' });
      continue;
    }
    const label = `Ziel ${t.name}: ${formatNumber(g.target, t.decimals)} ${t.unit}`;
    if (!inRange(t, g.target) || !inRange(t, g.startValue) || !isIsoDate(g.startDate)) {
      plan.goals.push({ status: 'invalid', label, reason: 'ungültige Angaben' });
      continue;
    }
    const value: Goal = { metricId: t.id, target: g.target, startValue: g.startValue, startDate: g.startDate };
    const ex = existingGoals.get(t.id);
    if (!ex) plan.goals.push({ status: 'new', label, value });
    else if (ex.target === value.target && ex.startValue === value.startValue && ex.startDate === value.startDate) {
      plan.goals.push({ status: 'identical', label, value });
    } else plan.goals.push({ status: 'conflict', label, value });
  }

  // ---- Einstellungen ----
  const s = data.settings;
  if (s?.heightCm !== undefined && s.heightCm !== null) {
    const label = `Körpergröße: ${formatNumber(s.heightCm, 0)} cm`;
    if (!(s.heightCm >= 50 && s.heightCm <= 250)) plan.settings.push({ status: 'invalid', label, reason: 'ungültig' });
    else if (existing.settings.heightCm === null) plan.settings.push({ status: 'new', label, value: { heightCm: s.heightCm } });
    else if (existing.settings.heightCm === s.heightCm) plan.settings.push({ status: 'identical', label });
    else plan.settings.push({ status: 'conflict', label, value: { heightCm: s.heightCm } });
  }
  if (s?.theme !== undefined && s.theme !== existing.settings.theme) {
    const label = `Farbschema: ${{ system: 'wie im System', light: 'hell', dark: 'dunkel' }[s.theme]}`;
    const status = existing.settings.theme === DEFAULT_SETTINGS.theme ? 'new' : 'conflict';
    plan.settings.push({ status, label, value: { theme: s.theme } });
  }

  for (const list of [plan.metricUpdates, plan.entries, plan.days, plan.goals, plan.settings, plan.problems] as PlanItem<unknown>[][]) {
    for (const item of list) plan.counts[item.status] += 1;
  }
  return plan;
}

const DEFINITION_FIELDS = ['name', 'decimals', 'min', 'max', 'minSpan', 'trendProfile', 'archived', 'sortOrder'] as const;

/** Vergleicht eine vorhandene Messgröße mit der Beschreibung aus einem Backup. */
function definitionUpdate(known: Metric, inc: IncomingMetric, entries: Entry[]): PlanItem<Metric> | undefined {
  if (inc.id === undefined) return undefined;
  const next: Metric = { ...known };
  for (const f of DEFINITION_FIELDS) {
    const v = inc[f];
    if (v !== undefined) (next as unknown as Record<string, unknown>)[f] = f === 'name' ? String(v).trim() : v;
  }
  if (DEFINITION_FIELDS.every((f) => next[f] === known[f])) return undefined;
  const label = `Messgröße ${known.name}${next.name !== known.name ? ` → ${next.name}` : ''}: Einstellungen`;
  if (!(next.min < next.max) || !(next.decimals >= 0 && next.decimals <= 3) || !(next.minSpan > 0) || next.name === '') {
    return { status: 'invalid', label, reason: 'ungültige Angaben' };
  }
  const outside = entries.some((e) => e.metricId === known.id && !inRange(next, e.value));
  if (outside) return { status: 'invalid', label, reason: 'Bereich passt nicht zu vorhandenen Werten' };
  return { status: 'conflict', label, value: next };
}

function key(name: string, unit: string): string {
  return `${name.trim().toLowerCase()}|${unit.trim().toLowerCase()}`;
}

function collapse(group: IncomingEntry[], mode: DuplicateMode): number {
  if (mode === 'average') return group.reduce((s, e) => s + e.value, 0) / group.length;
  // Frühester Wert: nach Uhrzeit, sonst nach Reihenfolge in der Datei.
  let best = group[0]!;
  for (const e of group) if ((e.time ?? '') < (best.time ?? '')) best = e;
  return best.value;
}

function decimalsOf(values: number[]): number {
  let d = 0;
  for (const v of values) {
    const s = String(v);
    const i = s.indexOf('.');
    if (i >= 0) d = Math.max(d, s.length - i - 1);
  }
  return Math.min(d, 3);
}

function newMetric(inc: IncomingMetric, values: number[], sortOrder: number, taken: Set<string>): Metric {
  const lo = values.length ? Math.min(...values) : 0;
  const hi = values.length ? Math.max(...values) : 100;
  const min = inc.min ?? Math.min(0, Math.floor(lo));
  const max = inc.max ?? Math.max(Math.ceil(hi * 2), min + 1);
  const id = inc.id && !taken.has(inc.id) ? inc.id : `m-${newId()}`;
  return {
    id,
    name: inc.name.trim(),
    unit: inc.unit.trim(),
    decimals: inc.decimals ?? decimalsOf(values),
    min,
    max,
    minSpan: inc.minSpan ?? 1,
    trendProfile: inc.trendProfile ?? 'frequent',
    sortOrder,
    archived: inc.archived ?? false,
  };
}
