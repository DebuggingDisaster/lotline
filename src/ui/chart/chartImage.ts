/**
 * Setzt ein oder zwei Diagramme mit Titel, Zeitraum, Legende und Fußzeile zu
 * einem PNG zusammen, z. B. zum Teilen per Nachricht. Farben folgen dem aktuellen
 * Farbschema; die Legende ist in Worten beschrieben, nicht nur über Farbe.
 */
export interface ChartImagePart {
  label?: string;
  canvas: HTMLCanvasElement;
}

export interface ChartImageOptions {
  title: string;
  subtitle: string;
  parts: ChartImagePart[];
  legend: string;
  footer: string;
}

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width > width && line) {
      lines.push(line);
      line = w;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

export async function composeChartImage(o: ChartImageOptions): Promise<Blob> {
  const first = o.parts[0]!.canvas;
  const scale = first.width / Math.max(1, first.clientWidth || first.width);
  const width = Math.max(...o.parts.map((p) => p.canvas.width));
  const pad = 16 * scale;
  const cs = getComputedStyle(document.documentElement);
  const color = (v: string, fallback: string) => cs.getPropertyValue(v).trim() || fallback;
  const bg = color('--surface', '#ffffff');
  const text = color('--text', '#16191d');
  const muted = color('--text-muted', '#565e68');
  const font = (px: number, weight = 400) => `${weight} ${Math.round(px * scale)}px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`;

  // Höhe vorab messen
  const measure = document.createElement('canvas').getContext('2d')!;
  measure.font = font(12);
  const legendLines = wrap(measure, o.legend, width - 2 * pad);
  const lh = (px: number) => px * 1.4 * scale;
  let height = pad + lh(18) + lh(13) + 8 * scale;
  for (const p of o.parts) height += (p.label ? lh(14) : 0) + p.canvas.height + 8 * scale;
  height += legendLines.length * lh(12) + lh(11) + pad;

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width + 0);
  canvas.height = Math.round(height);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textBaseline = 'top';

  let y = pad;
  ctx.fillStyle = text;
  ctx.font = font(18, 650);
  ctx.fillText(o.title, pad, y);
  y += lh(18);
  ctx.fillStyle = muted;
  ctx.font = font(13);
  ctx.fillText(o.subtitle, pad, y);
  y += lh(13) + 8 * scale;

  for (const p of o.parts) {
    if (p.label) {
      ctx.fillStyle = text;
      ctx.font = font(14, 600);
      ctx.fillText(p.label, pad, y);
      y += lh(14);
    }
    ctx.drawImage(p.canvas, 0, y);
    y += p.canvas.height + 8 * scale;
  }

  ctx.fillStyle = muted;
  ctx.font = font(12);
  for (const l of legendLines) {
    ctx.fillText(l, pad, y);
    y += lh(12);
  }
  ctx.font = font(11);
  ctx.fillText(o.footer, pad, y);

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG fehlgeschlagen'))), 'image/png'));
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
