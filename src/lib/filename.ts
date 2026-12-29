/**
 * Eindeutiger Dateiname: Gibt es "x.json" schon, wird "x (2).json", "x (3).json" …
 * vergeben. So überschreibt ein Export nie eine vorhandene Datei.
 */
export function uniqueName(name: string, existing: ReadonlySet<string>): string {
  if (!existing.has(name)) return name;
  const dot = name.lastIndexOf('.');
  // Mehrteilige Endungen wie ".verschluesselt.json" zusammenhalten.
  const multi = /\.verschluesselt\.json$/.exec(name);
  const ext = multi ? multi[0] : dot > 0 ? name.slice(dot) : '';
  const base = name.slice(0, name.length - ext.length);
  for (let i = 2; ; i++) {
    const candidate = `${base} (${i})${ext}`;
    if (!existing.has(candidate)) return candidate;
  }
}

/** Für Dateinamen: "Körperfett (%)" → "koerperfett". */
export function slug(s: string): string {
  return s
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}
