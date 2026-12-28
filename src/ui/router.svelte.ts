/** Einfache Hash-Navigation: funktioniert unter jedem `base` und offline. */

export const SECTIONS = [
  { id: 'eingabe', label: 'Eingabe' },
  { id: 'auswertung', label: 'Auswertung' },
  { id: 'verlauf', label: 'Verlauf' },
  { id: 'einstellungen', label: 'Einstellungen' },
] as const;

export type SectionId = (typeof SECTIONS)[number]['id'];
/** Unterseiten, die nicht in der Navigation stehen, aber zu einem Bereich gehören. */
export type PageId = SectionId | 'bericht' | 'import';

const PAGES: Record<PageId, SectionId> = {
  eingabe: 'eingabe',
  auswertung: 'auswertung',
  verlauf: 'verlauf',
  einstellungen: 'einstellungen',
  bericht: 'einstellungen',
  import: 'einstellungen',
};

interface Route {
  page: PageId;
  params: URLSearchParams;
}

function parse(hash: string): Route {
  const raw = hash.replace(/^#\/?/, '');
  const [path = '', query = ''] = raw.split('?');
  const page = (path in PAGES ? path : 'eingabe') as PageId;
  return { page, params: new URLSearchParams(query) };
}

class Router {
  route = $state<Route>(parse(location.hash));
  page = $derived(this.route.page);
  section = $derived(PAGES[this.route.page]);
  params = $derived(this.route.params);

  constructor() {
    addEventListener('hashchange', () => {
      this.route = parse(location.hash);
    });
  }

  href(page: PageId, params?: Record<string, string>): string {
    const q = params ? `?${new URLSearchParams(params)}` : '';
    return `#/${page}${q}`;
  }

  go(page: PageId, params?: Record<string, string>): void {
    location.hash = this.href(page, params);
  }
}

export const router = new Router();
