/** Einfache Hash-Navigation: funktioniert unter jedem `base` und offline. */

export const SECTIONS = [
  { id: 'eingabe', label: 'Eingabe' },
  { id: 'auswertung', label: 'Auswertung' },
  { id: 'verlauf', label: 'Verlauf' },
  { id: 'einstellungen', label: 'Einstellungen' },
] as const;

export type SectionId = (typeof SECTIONS)[number]['id'];

function fromHash(hash: string): SectionId {
  const id = hash.replace(/^#\/?/, '');
  return SECTIONS.find((s) => s.id === id)?.id ?? 'eingabe';
}

class Router {
  current = $state<SectionId>(fromHash(location.hash));

  constructor() {
    addEventListener('hashchange', () => {
      this.current = fromHash(location.hash);
    });
  }

  href(id: SectionId): string {
    return `#/${id}`;
  }
}

export const router = new Router();
